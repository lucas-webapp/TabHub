// LA BIBLIOTHÈQUE DE L'APPAREIL — ce qu'il y a derrière la fenêtre « Mes morceaux » (voir ui/morceaux.js).
//
// POURQUOI. TabHub ne gardait que ses onglets ouverts : fermer un onglet sans être connecté au nuage, c'était perdre le morceau (d'où
// une question à chaque fois). Ici, tout morceau ouvert est RANGÉ tout seul, et le reste une fois son onglet fermé.
//
// INDEXEDDB, pas localStorage : celui-ci est plafonné vers 5 Mo, déjà partagés entre le brouillon et les versions précédentes. Deux
// magasins : les FICHES (titre, date, taille : lues d'un coup pour dessiner la liste) et les CONTENUS (le morceau entier, lu un par un).
//
// SI INDEXEDDB MANQUE (navigation privée, stockage refusé), `disponible()` rend faux et rien ici ne lève : l'application garde alors ses
// anciens garde-fous, au lieu de promettre un rangement qui n'aurait pas lieu.

const BDD = 'tabhub_bibliotheque';
let connexion = null;

function ouvrirBdd() {
    if (connexion) return connexion;
    connexion = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined' || !indexedDB) { reject(new Error('IndexedDB indisponible')); return; }
        const req = indexedDB.open(BDD, 1);
        req.onupgradeneeded = () => {
            req.result.createObjectStore('fiches', { keyPath: 'id' });
            req.result.createObjectStore('contenus');
        };
        req.onsuccess = () => {
            // Une autre fenêtre demande une version plus récente : on cède la place au lieu de la bloquer.
            req.result.onversionchange = () => { req.result.close(); connexion = null; };
            req.result.onclose = () => { connexion = null; };      // Safari ferme parfois la base d'une page restée en arrière-plan
            resolve(req.result);
        };
        req.onerror = () => reject(req.error);
    });
    connexion.catch(() => { connexion = null; });
    return connexion;
}

/** Une transaction sur les deux magasins : la fiche et son contenu s'écrivent ensemble, ou pas du tout. */
async function transaction(mode, action) {
    const bdd = await ouvrirBdd();
    return new Promise((resolve, reject) => {
        const tx = bdd.transaction(['fiches', 'contenus'], mode);
        const req = action(tx.objectStore('fiches'), tx.objectStore('contenus'));
        tx.oncomplete = () => resolve(req?.result);
        tx.onabort = tx.onerror = () => reject(tx.error || new Error('Écriture refusée'));
    });
}

export function creerBibliotheque() {
    const fiches = new Map();       // la liste se dessine d'un trait, sans attendre : elle vit donc aussi en mémoire
    let ok = false;

    const api = {
        disponible: () => ok,
        fiche: (id) => fiches.get(id) || null,
        fiches: () => [...fiches.values()],

        /** (Re)lit les fiches. À refaire à l'ouverture de la fenêtre : une autre fenêtre de l'application a pu écrire. */
        async charger() {
            try {
                const liste = await transaction('readonly', (f) => f.getAll());
                fiches.clear();
                for (const x of liste) fiches.set(x.id, x);
                ok = true;
            } catch (e) { ok = false; }
            return ok;
        },

        /** Range un morceau. `fiche` décrit, `partition` est le contenu. Rend faux — sans lever — si l'écriture a échoué. */
        async ranger(fiche, partition) {
            try {
                const json = JSON.stringify(partition);
                await transaction('readwrite', (f, c) => { c.put(json, fiche.id); return f.put(fiche); });
                fiches.set(fiche.id, fiche);
                return true;
            } catch (e) { return false; }
        },

        /** Change la fiche seule (corbeille). */
        async noter(id, champs) {
            const fiche = fiches.get(id);
            if (!fiche) return false;
            const suite = { ...fiche, ...champs };
            try { await transaction('readwrite', (f) => f.put(suite)); fiches.set(id, suite); return true; } catch (e) { return false; }
        },

        /** Le morceau, ou null s'il n'est pas (ou plus lisible) ici. */
        async lire(id) {
            try { const json = await transaction('readonly', (f, c) => c.get(id)); return json ? JSON.parse(json) : null; } catch (e) { return null; }
        },
    };
    return api;
}

// ---------- LES DOSSIERS -----------------------------------------------------------------------------------------------------------
//
// À PART DES MORCEAUX : ranger n'est pas modifier. Un morceau déplacé ne doit ni changer de date, ni repartir en entier au nuage.
//
// CHAQUE CHOIX EST DATÉ (`t`), et une suppression est un choix comme un autre (`x`). C'est ce qui permet à deux appareils de réunir leurs
// rangements sans que l'un efface l'autre : pour chaque dossier et chaque morceau, le geste le plus récent gagne.
//
// UN SOUS-DOSSIER est un nom qui contient « / » (« Rock/Années 80 »), comme dans HarmoHub : rien de plus à enregistrer.
const CLE_RANGEMENT = 'tabhub.rangement.v1';
export const nettoyerDossier = (t) => String(t ?? '').split('/').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join('/').slice(0, 120);
export const libelleDossier = (d) => d.split('/').join(' › ');
const dans = (parent, d) => d === parent || d.startsWith(parent + '/');

function valide(r) {
    const liste = Array.isArray(r?.dossiers) ? r.dossiers.filter((x) => x && typeof x.n === 'string' && x.n && Number.isFinite(x.t)) : [];
    const ou = Object.create(null);
    for (const [id, x] of Object.entries(r?.ou && typeof r.ou === 'object' ? r.ou : {})) if (x && typeof x.d === 'string' && Number.isFinite(x.t)) ou[id] = { d: x.d, t: x.t };
    return { dossiers: liste.map(({ n, t, x }) => ({ n, t, x: !!x })), ou };
}
/** À date égale, l'ordre des textes tranche : les deux appareils doivent arriver au MÊME résultat, sinon ils se corrigent sans fin. */
const plusRecent = (a, b) => (!a || b.t > a.t || (b.t === a.t && JSON.stringify(b) > JSON.stringify(a)) ? b : a);

/** Réunit deux rangements (PUR). Le résultat est trié : deux appareils d'accord écrivent exactement le même texte. */
export function fusionnerRangements(a, b) {
    a = valide(a); b = valide(b);
    // SANS PROTOTYPE : un dossier peut s'appeler « constructor » ou « __proto__ ». Sur un objet ordinaire, ces noms-là tombaient sur ceux du
    // langage, et le rangement entier devenait illisible, ce jour-là et tous les suivants.
    const d = Object.create(null), ou = Object.create(null);
    for (const x of [...a.dossiers, ...b.dossiers]) d[x.n] = plusRecent(d[x.n], x);
    for (const src of [a.ou, b.ou]) for (const id of Object.keys(src)) ou[id] = plusRecent(ou[id], src[id]);
    return { dossiers: Object.keys(d).sort().map((n) => d[n]), ou: Object.fromEntries(Object.keys(ou).sort().map((id) => [id, ou[id]])) };
}

export function creerRangement() {
    let r = valide(null);
    try { r = fusionnerRangements(JSON.parse(localStorage.getItem(CLE_RANGEMENT)), null); } catch (e) { /* illisible : tout est « sans dossier » */ }
    let horloge = 0;
    const maintenant = () => (horloge = Math.max(Date.now(), horloge + 1));     // strictement croissante : deux gestes de suite restent ordonnés
    const garder = (suite) => { r = suite; try { localStorage.setItem(CLE_RANGEMENT, JSON.stringify(r)); } catch (e) { /* le choix ne sera pas retenu */ } };
    const poser = (dossiers, ou) => garder(fusionnerRangements(r, { dossiers, ou }));
    const vivants = () => r.dossiers.filter((x) => !x.x).map((x) => x.n);

    const api = {
        /** Les dossiers, parents compris (« A/B » suppose « A »), dans l'ordre de l'arbre. */
        dossiers() {
            const tous = new Set();
            for (const n of vivants()) { const b = n.split('/'); for (let i = 1; i <= b.length; i++) tous.add(b.slice(0, i).join('/')); }
            const cle = (n) => n.split('/');
            return [...tous].sort((x, y) => {
                const a = cle(x), b = cle(y);
                for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = a[i].localeCompare(b[i], 'fr', { numeric: true, sensitivity: 'base' }) || (a[i] < b[i] ? -1 : a[i] > b[i] ? 1 : 0); if (c) return c; }
                return a.length - b.length;
            });
        },
        /** Le dossier d'un morceau, '' s'il n'en a pas — ou si le sien n'existe plus : un morceau ne disparaît jamais de la liste. */
        dossierDe(id) { const d = r.ou[id]?.d || ''; return d && api.dossiers().includes(d) ? d : ''; },
        creer(nom) { const n = nettoyerDossier(nom); if (n && !api.dossiers().includes(n)) poser([{ n, t: maintenant() }], {}); return n; },
        deplacer(ids, dossier) { const t = maintenant(); poser([], Object.fromEntries(ids.map((id) => [id, { d: dossier || '', t }]))); },
        /** Renomme (ou déplace) un dossier, ses sous-dossiers et leurs morceaux avec lui. */
        renommer(ancien, nouveau) {
            const vers = nettoyerDossier(nouveau);
            if (!vers || vers === ancien || dans(ancien, vers)) return false;
            const change = (d) => vers + d.slice(ancien.length), t = maintenant(), touches = vivants().filter((n) => dans(ancien, n));
            const ou = {};
            for (const [id, x] of Object.entries(r.ou)) if (x.d && dans(ancien, x.d)) ou[id] = { d: change(x.d), t };
            poser([...touches.map((n) => ({ n, t, x: true })), ...[...new Set([ancien, ...touches])].map((n) => ({ n: change(n), t: t + 1 }))], ou);
            horloge = t + 1;
            return true;
        },
        /** Retire un dossier et ses sous-dossiers. LES MORCEAUX RESTENT : ils remontent dans le dossier parent, ou « Sans dossier ». */
        retirer(nom) {
            const parent = nom.includes('/') ? nom.slice(0, nom.lastIndexOf('/')) : '', t = maintenant(), ou = {};
            for (const [id, x] of Object.entries(r.ou)) if (x.d && dans(nom, x.d)) ou[id] = { d: parent, t };
            poser([...vivants().filter((n) => dans(nom, n)).map((n) => ({ n, t, x: true })), ...(parent ? [{ n: parent, t }] : [])], ou);
        },
        /** Pour le nuage : ce qu'on envoie (rien tant qu'on n'a rien rangé), et ce qu'on reçoit. */
        exporter: () => (r.dossiers.length || Object.keys(r.ou).length ? { rangement: r } : null),
        recevoir(meta) { if (!meta?.rangement) return false; const avant = JSON.stringify(r); garder(fusionnerRangements(r, meta.rangement)); return JSON.stringify(r) !== avant; },
    };
    return api;
}

// ---------- LA LISTE (pur : recherche et tri) ----------------------------------------------------------------------------------------

/** Sans casse ni accents : « ete » trouve « Été 2024 ». */
const simplifier = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function chercher(entrees, requete) {
    const mots = simplifier(requete).split(/\s+/).filter(Boolean);
    return mots.length ? entrees.filter((e) => { const t = simplifier(`${e.titre} ${e.artiste || ''} ${e.dossier || ''}`); return mots.every((m) => t.includes(m)); }) : entrees;
}

export function trier(entrees, { critere = 'date', sens = critere === 'date' ? 'desc' : 'asc' } = {}) {
    const nom = (a, b) => a.titre.localeCompare(b.titre, 'fr', { numeric: true, sensitivity: 'base' }), date = (a, b) => (a.maj || 0) - (b.maj || 0);
    const s = sens === 'desc' ? -1 : 1;
    return entrees.slice().sort((a, b) => (critere === 'nom' ? nom(a, b) * s || -date(a, b) : date(a, b) * s || nom(a, b)) || (a.id < b.id ? -1 : 1));
}
