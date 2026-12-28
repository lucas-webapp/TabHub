// TRAVAILLER SANS CONNEXION : une copie de l'application sur l'appareil, servie quand le réseau manque.
//
// LE RÉSEAU D'ABORD, LA COPIE ENSUITE — l'inverse de l'habitude, et de TrainHub. Une copie servie d'abord oblige à changer un numéro à
// chaque livraison ; oublié une seule fois, tout le monde garde l'ancienne version sans le savoir. Ici, connecté, on a toujours la dernière.
//
// PAS DE LISTE DE FICHIERS À TENIR : la page dit elle-même ce qu'elle a chargé (voir main.js#preparerHorsConnexion). Un module ajouté
// demain est gardé sans que personne y pense.
//
// FIREBASE N'EST PAS GARDÉ, exprès : sans lui l'application travaille en local et se remet à jour à la prochaine ouverture connectée,
// ce qu'elle sait déjà faire (voir io/nuage.js#demarrer).

const COPIE = 'tabhub-appli-v1';
/** Piano et police : des fichiers qui ne changent jamais, donc gardés à part et servis sans rien redemander. */
const FIXES = 'tabhub-fixes-v1';
const HOTES_FIXES = ['tonejs.github.io', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const ACCUEIL = new URL('index.html', self.registration.scope).href;
/** Au-delà, un réseau qui ne répond pas vaut une absence de réseau : on ouvre la copie. */
const PATIENCE = 6000;

/**
 * Le réseau, et pas la réserve du navigateur : GitHub y laisse chaque fichier dix minutes, et un onglet rouvert ressort sa page sans rien demander. On
 * avait alors une vieille page avec le code du jour. `no-cache` fait vérifier : le serveur répond « inchangé » en quelques octets.
 */
const auReseau = (requete, ouverture) => fetch(requete.url, { credentials: 'same-origin', redirect: ouverture ? 'manual' : 'follow',
    cache: ['reload', 'no-store'].includes(requete.cache) ? requete.cache : 'no-cache' });

/** Une page ouverte depuis la copie y prend TOUS ses fichiers : la moitié de la nouvelle version et la moitié de l'ancienne ne marchent pas ensemble. */
const surCopie = new Set();

const estIci = (url) => url.origin === self.location.origin && url.href.startsWith(self.registration.scope);
/** Sans le `?v=…` : une seule copie par fichier, sinon chaque livraison laisserait la précédente derrière elle. */
const cleDe = (url) => (url.pathname === new URL(self.registration.scope).pathname ? ACCUEIL : url.origin + url.pathname);

async function garder(url, reponse) {
    if (!reponse.ok || reponse.type === 'opaque') return;
    // Une réponse redirigée est refusée pour ouvrir une page : on en garde le contenu, pas le détour.
    const propre = reponse.redirected ? new Response(await reponse.clone().blob(), { headers: reponse.headers }) : reponse.clone();
    await (await caches.open(COPIE)).put(cleDe(url), propre);
}
const copieDe = async (url) => (await caches.open(COPIE)).match(cleDe(url));

async function servirIci(evenement, url) {
    const ouverture = evenement.request.mode === 'navigate';
    if (!ouverture && surCopie.has(evenement.clientId)) { const c = await copieDe(url); if (c) return c; }
    const reseau = auReseau(evenement.request, ouverture).then((r) => { evenement.waitUntil(garder(url, r).catch(() => {})); return r; });
    const rendre = async () => {
        const c = await copieDe(url);
        if (c && ouverture) surCopie.add(evenement.resultingClientId);
        return c;
    };
    try {
        if (!ouverture) return await reseau;
        const r = await Promise.race([reseau, new Promise((ok) => setTimeout(ok, PATIENCE, null))]);
        // Trop lent, ou serveur en panne : la copie si elle existe, sinon ce que dira le réseau.
        return r && r.status < 500 ? r : (await rendre()) || r || await reseau;
    } catch (err) {
        reseau.catch(() => {});
        const c = await rendre();
        if (c) return c;
        throw err;
    }
}

async function servirFixe(url) {
    const boite = await caches.open(FIXES), la = await boite.match(url.href);
    if (la) return la;
    const r = await fetch(url.href, { mode: 'cors', credentials: 'omit' });
    if (r.ok) await boite.put(url.href, r.clone());
    return r;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
    // Seulement NOS anciennes copies : HarmoHub et TrainHub peuvent vivre à la même adresse.
    for (const nom of await caches.keys()) if (nom.startsWith('tabhub-') && nom !== COPIE && nom !== FIXES) await caches.delete(nom);
    await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;
    const url = new URL(e.request.url);
    // « Y a-t-il une nouvelle version ? » (main.js#surveillerVersion) : garder cette page-là la mêlerait aux fichiers de l'ancienne.
    if (url.searchParams.has('controle')) return;
    if (estIci(url)) e.respondWith(servirIci(e, url));
    else if (HOTES_FIXES.includes(url.hostname)) e.respondWith(servirFixe(url));
});

/** La page a fini de s'ouvrir et dit ce qu'elle a chargé : on garde ce qui manque, puis on répond si tout y est. */
self.addEventListener('message', (e) => {
    if (e.data?.type !== 'garder') return;
    e.waitUntil((async () => {
        const boite = await caches.open(COPIE);
        const resultats = await Promise.all([...new Set([ACCUEIL, ...e.data.urls])].map(async (adresse) => {
            const url = new URL(adresse);
            try {
                if (HOTES_FIXES.includes(url.hostname)) { await servirFixe(url).catch(() => {}); return true; }     // la doublure sonore suffit sans lui
                if (!estIci(url) || surCopie.has(e.source.id)) return true;
                if (!(await boite.match(cleDe(url))) || !e.data.suivi) await garder(url, await fetch(adresse, { cache: 'no-cache' }));
                return !!(await boite.match(cleDe(url)));
            } catch (err) { return !!(await boite.match(cleDe(url)).catch(() => null)); }
        }));
        e.source.postMessage({ type: 'garde', pret: resultats.every(Boolean) });
    })());
});
