// LA FENÊTRE « MES MORCEAUX » — un seul endroit pour tout ce qu'on a écrit, comme dans HarmoHub (demande de l'utilisateur : « la gestion
// des fichiers comme sur HarmoHub »). Elle réunit ce que l'appareil a gardé (io/bibliotheque.js) et ce que le nuage contient.
//
// CE FICHIER NE FAIT QUE DESSINER ET ÉCOUTER : ce qu'est un morceau, où il se trouve et ce qu'il devient se décide dans main.js, à travers
// `actions`. TOUT EST ÉCRIT PAR `textContent` : un titre de morceau n'est jamais du HTML.
//
// UN GESTE PAR LIGNE : toucher la ligne OUVRE. Tout le reste est derrière « ⋯ » (ou le clic droit) — quatre icônes par ligne ne tiennent
// pas au doigt sur un téléphone, et feraient du bruit pour des gestes rares.
import { chercher, trier, libelleDossier } from '../io/bibliotheque.js';
import { demander, saisir } from './dialogue.js';
import { creerMenu } from './menu.js';

const CLE_TRI = 'tabhub.triMorceaux', CLE_REPLIES = 'tabhub.dossiersReplies';
const lireJson = (cle, defaut) => { try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch (e) { return defaut; } };
const garder = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { /* choix non retenu, sans gravité */ } };
const INSTRUMENTS = { guitare: 'Guitare', basse4: 'Basse', basse5: 'Basse 5 cordes', piano: 'Piano' };
const SANS = '';      // le groupe « Sans dossier »

function el(balise, classe, texte) { const e = document.createElement(balise); if (classe) e.className = classe; if (texte != null) e.textContent = texte; if (balise === 'button') e.type = 'button'; return e; }
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

function dateCourte(ms) {
    if (!ms) return '';
    const d = new Date(ms), a = new Date(), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === a.toDateString()) return `aujourd'hui ${h}`;
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.getFullYear() === a.getFullYear() ? {} : { year: 'numeric' }) });
}

/**
 * @param {HTMLElement} voile la fenêtre (#fenetre-morceaux)
 * @param {object} actions entrees(), dossiers(), et les gestes : ouvrir, nouveau, importer, renommer, dupliquer, exporter, supprimer,
 *   restaurer, deplacer, creerDossier, renommerDossier, retirerDossier.
 */
export function creerFenetreMorceaux(voile, actions) {
    const q = (s) => voile.querySelector(s);
    const hote = q('#morceaux-liste'), recherche = q('#morceaux-recherche'), menu = document.getElementById('menu-morceau');
    let tri = lireJson(CLE_TRI, null); if (!['date', 'nom'].includes(tri?.critere)) tri = { critere: 'date', sens: 'desc' };
    const replies = new Set([].concat(lireJson(CLE_REPLIES, [])));
    let choix = null;                 // null = pas de sélection en cours ; sinon l'ensemble des identifiants cochés
    let corbeilleOuverte = false;

    // LA LISTE SE REDESSINE EN ENTIER, y compris toute seule (un rangement qui finit, le nuage qui répond) : le bouton qui avait le focus
    // n'existe plus, et le clavier repartait du haut de la page. On retient DE QUOI il s'agissait, et on le retrouve dans le nouveau dessin.
    function cleFocus(e) {
        const l = e?.closest?.('[data-id]'), g = e?.closest?.('[data-dossier]');
        if (!hote.contains(e) || (!l && !g)) return null;
        const quoi = e.tagName === 'SUMMARY' ? 'summary' : '.' + [...e.classList].pop();
        return (l ? `[data-id="${CSS.escape(l.dataset.id)}"] ` : `[data-dossier="${CSS.escape(g.dataset.dossier)}"] > ${quoi === 'summary' ? '' : 'summary > '}`) + quoi;
    }
    const reprendreFocus = (cle) => hote.querySelector(cle)?.focus({ preventScroll: true });

    // ---------- le menu « ⋯ » ----------
    const leMenu = creerMenu(menu, (panneau, ancre) => actions.positionner(panneau, ancre)), fermerMenu = leMenu.fermer;
    function ouvrirMenu(ancre, items) {
        // La ligne, ou le bouton « ⋯ », peut avoir été redessinée pendant que le menu était ouvert : on retrouve son équivalent.
        leMenu.ouvrir(ancre, items, () => { const cle = ancre instanceof Element ? cleFocus(ancre) : null; if (cle) reprendreFocus(cle); });
    }
    const auPoint = (ev) => ({ x: ev.clientX, y: ev.clientY });

    async function demanderDossier(ids) {
        const nom = await saisir({ titre: 'Nouveau dossier', texte: 'Un « / » dans le nom fait un sous-dossier : « Rock/Années 80 ».', etiquette: 'Nom du dossier', libelleOk: 'Créer' });
        if (nom == null) return;
        const cree = actions.creerDossier(nom);
        // La sélection ne s'efface qu'ici : effacée avant la réponse, « Annuler » laissait à l'écran des cases à cocher qui n'agissaient plus.
        if (cree && ids) { actions.deplacer(ids, cree); choix = null; }
        rafraichir();
    }
    function menuDeplacer(ancre, ids) {
        const ou = (d) => () => { actions.deplacer(ids, d); choix = null; rafraichir(); };
        ouvrirMenu(ancre, [{ texte: 'Sans dossier', faire: ou(SANS) }, ...actions.dossiers().map((d) => ({ texte: libelleDossier(d), faire: ou(d) })), null,
            { texte: 'Nouveau dossier…', faire: () => demanderDossier(ids) }]);
    }
    async function supprimer(liste) {
        if (!liste.length) return;
        const r = await demander({
            titre: liste.length > 1 ? `Supprimer ${liste.length} morceaux ?` : `Supprimer « ${liste[0].titre} » ?`,
            texte: 'Tu pourras les restaurer depuis « Supprimés », en bas de cette fenêtre.'.replace('les', liste.length > 1 ? 'les' : 'le'),
            boutons: [{ cle: 'annuler', libelle: 'Annuler' }, { cle: 'supprimer', libelle: 'Supprimer', style: 'danger' }],
        });
        if (r !== 'supprimer') return;
        choix = null;
        await actions.supprimer(liste);
        rafraichir();
    }
    const menuMorceau = (e, ancre) => ouvrirMenu(ancre, [
        { texte: e.ouvert ? 'Aller à l\'onglet' : 'Ouvrir', faire: () => actions.ouvrir(e) },
        { texte: 'Renommer…', faire: async () => {
            const t = await saisir({ titre: 'Renommer le morceau', etiquette: 'Titre', valeur: e.titre, libelleOk: 'Renommer' });
            if (t != null && t.trim() && t.trim() !== e.titre) { await actions.renommer(e, t.trim()); rafraichir(); }
        } },
        { texte: 'Dupliquer', faire: async () => { await actions.dupliquer(e); rafraichir(); } },
        { texte: 'Déplacer vers…', faire: () => menuDeplacer(ancre, [e.id]) },
        { texte: 'Exporter en .json', faire: () => actions.exporter(e) },
        null,
        { texte: 'Supprimer…', danger: true, faire: () => supprimer([e]) },
    ]);
    const menuDossier = (d, ancre) => ouvrirMenu(ancre, [
        { texte: 'Nouveau sous-dossier…', faire: async () => {
            const n = await saisir({ titre: `Nouveau dossier dans « ${libelleDossier(d)} »`, etiquette: 'Nom du dossier', libelleOk: 'Créer' });
            if (n?.trim()) { actions.creerDossier(`${d}/${n}`); rafraichir(); }
        } },
        { texte: replies.has(d) ? 'Déplier' : 'Replier', faire: () => { const g = hote.querySelector(`[data-dossier="${CSS.escape(d)}"]`); if (g) g.open = !g.open; } },
        { texte: 'Renommer…', faire: async () => {
            const n = await saisir({ titre: 'Renommer le dossier', etiquette: 'Nom du dossier', valeur: d, libelleOk: 'Renommer' });
            if (n != null) { actions.renommerDossier(d, n); rafraichir(); }
        } },
        null,
        { texte: 'Exporter le dossier', faire: () => actions.exporterPlusieurs(actions.entrees().filter((e) => !e.supprime && (e.dossier === d || e.dossier.startsWith(d + '/'))).map((e) => e.id)) },
        { texte: 'Retirer le dossier…', danger: true, faire: async () => {
            const r = await demander({ titre: `Retirer le dossier « ${libelleDossier(d)} » ?`, texte: 'Ses morceaux ne sont pas supprimés : ils remontent d\'un niveau.',
                boutons: [{ cle: 'annuler', libelle: 'Annuler' }, { cle: 'ok', libelle: 'Retirer', style: 'danger' }] });
            if (r === 'ok') { actions.retirerDossier(d); rafraichir(); }
        } },
    ]);

    // ---------- le dessin ----------
    function boutonMenu(nom, ouvrir) {
        const b = el('button', 'btn-icone morceau-menu', '⋯');
        b.setAttribute('aria-label', `Actions pour « ${nom} »`); b.title = 'Renommer, dupliquer, ranger, supprimer…'; b.setAttribute('aria-haspopup', 'menu');
        b.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); ouvrir(b); });
        return b;
    }
    function ligne(e) {
        const l = el('div', 'morceau-ligne' + (e.ouvert ? ' ouvert' : '')); l.setAttribute('role', 'listitem'); l.dataset.id = e.id;
        const b = el('button', 'morceau-ouvrir');
        const haut = el('span', 'morceau-titre', e.titre);
        // La date avant le nombre de mesures : au téléphone la fin de la ligne est coupée, et c'est la date qu'on cherche.
        const detail = [e.artiste, INSTRUMENTS[e.instrument], dateCourte(e.maj), e.mesures ? pluriel(e.mesures, 'mesure') : ''].filter(Boolean).join(' · ');
        b.append(haut, el('span', 'morceau-detail', detail));
        if (choix) {
            const c = el('input', 'morceau-coche'); c.type = 'checkbox'; c.checked = choix.has(e.id); c.setAttribute('aria-label', `Choisir « ${e.titre} »`); c.tabIndex = -1;
            l.classList.toggle('choisi', c.checked); b.setAttribute('aria-pressed', String(c.checked));
            // Pendant que des morceaux s'effacent, la liste cochée est encore à l'écran alors que la sélection est finie : le clic ne fait rien.
            const basculer = () => { if (!choix) return; if (choix.has(e.id)) choix.delete(e.id); else choix.add(e.id); rafraichir(); hote.querySelector(`[data-id="${CSS.escape(e.id)}"] .morceau-ouvrir`)?.focus(); };
            c.addEventListener('change', basculer); b.addEventListener('click', basculer);
            l.append(c, b);
        } else { b.title = e.ouvert ? 'Déjà ouvert : aller à son onglet' : 'Ouvrir'; b.addEventListener('click', () => actions.ouvrir(e)); l.append(b); }
        if (e.ouvert) l.append(el('span', 'morceau-marque', 'ouvert'));
        else if (!e.local) { const m = el('span', 'morceau-marque nuage', 'nuage'); m.title = 'Pas encore sur cet appareil : il faut du réseau pour l\'ouvrir'; l.append(m); }
        if (!choix) {
            l.append(boutonMenu(e.titre, (a) => menuMorceau(e, a)));
            l.addEventListener('contextmenu', (ev) => { ev.preventDefault(); menuMorceau(e, auPoint(ev)); });
            // Glisser vers un dossier : à la souris seulement. Au doigt, glisser veut dire défiler ; « Déplacer vers… » est dans le menu.
            if (matchMedia('(pointer: fine)').matches) {
                l.draggable = true;
                l.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData('text/x-tabhub-morceau', e.id); ev.dataTransfer.effectAllowed = 'move'; });
            }
        }
        return l;
    }
    function groupe(d, liste, total = liste.length, parent = false) {
        const g = el('details', 'morceaux-groupe'); g.open = !replies.has(d); g.dataset.dossier = d;
        g.style.setProperty('--niveau', d ? d.split('/').length - 1 : 0);
        const s = el('summary'); s.append(el('span', 'dossier-nom', d ? d.slice(d.lastIndexOf('/') + 1) : 'Sans dossier'), el('span', 'dossier-nombre', String(total)));
        if (d && !choix) {
            s.append(boutonMenu(libelleDossier(d), (a) => menuDossier(d, a)));
            s.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ev.stopPropagation(); menuDossier(d, auPoint(ev)); });
        }
        g.append(s, ...liste.map(ligne));
        if (!liste.length && !parent) g.append(el('p', 'liste-vide', 'Dossier vide'));
        g.addEventListener('toggle', () => {
            if (g.open === !replies.has(d)) return;         // l'évènement part aussi quand on DESSINE un dossier ouvert : rien n'a changé
            if (g.open) replies.delete(d); else replies.add(d);
            garder(CLE_REPLIES, [...replies]);
            rafraichir();                                   // ses sous-dossiers sont des blocs voisins : ils suivent
            hote.querySelector(`[data-dossier="${CSS.escape(d)}"] > summary`)?.focus({ preventScroll: true });
        });
        const survol = (ev) => { if (!ev.dataTransfer.types.includes('text/x-tabhub-morceau')) return; ev.preventDefault(); g.classList.add('cible'); };
        g.addEventListener('dragover', survol);
        g.addEventListener('dragleave', (ev) => { if (!g.contains(ev.relatedTarget)) g.classList.remove('cible'); });
        g.addEventListener('drop', (ev) => { const id = ev.dataTransfer.getData('text/x-tabhub-morceau'); g.classList.remove('cible'); if (!id) return; ev.preventDefault(); actions.deplacer([id], d); rafraichir(); });
        return g;
    }
    function rafraichir() {
        if (voile.hidden) return;
        const tout = actions.entrees(), vivants = tout.filter((e) => !e.supprime), jetes = trier(tout.filter((e) => e.supprime));
        if (choix) for (const id of [...choix]) if (!vivants.some((e) => e.id === id)) choix.delete(id);
        const trouves = trier(chercher(vivants, recherche.value), tri), cherche = !!recherche.value.trim(), dossiers = actions.dossiers();
        const defile = hote.scrollTop, blocs = [];
        // UNE RECHERCHE MONTRE UNE LISTE PLATE : ce qu'on cherche ne doit pas se cacher dans un dossier replié. Et sans aucun dossier, pas
        // de titre « Sans dossier » : il n'apprendrait rien.
        if (cherche || !dossiers.length) blocs.push(...trouves.map(ligne));
        else {
            for (const d of dossiers) if (![...replies].some((r) => r && d.startsWith(r + '/'))) {
                // Le nombre d'un dossier compte ses sous-dossiers : replié, il doit dire tout ce qu'il cache.
                blocs.push(groupe(d, trouves.filter((e) => e.dossier === d), trouves.filter((e) => e.dossier === d || e.dossier?.startsWith(d + '/')).length, dossiers.some((x) => x.startsWith(d + '/'))));
            }
            const sans = trouves.filter((e) => !e.dossier); if (sans.length) blocs.push(groupe(SANS, sans));
        }
        if (!trouves.length && (cherche || !dossiers.length)) blocs.push(el('p', 'liste-vide', cherche ? 'Aucun morceau ne correspond.' : 'Aucun morceau pour l\'instant. Ce que tu écris se range ici tout seul.'));
        if (jetes.length && !cherche && !choix) {
            const c = el('details', 'morceaux-groupe corbeille'); c.open = corbeilleOuverte;
            c.addEventListener('toggle', () => { corbeilleOuverte = c.open; });
            const s = el('summary'); s.append(el('span', 'dossier-nom', 'Supprimés'), el('span', 'dossier-nombre', String(jetes.length))); c.append(s);
            for (const e of jetes) {
                const l = el('div', 'morceau-ligne'), t = el('span', 'morceau-ouvrir'), r = el('button', 'btn-neutre', 'Restaurer');
                t.append(el('span', 'morceau-titre', e.titre), el('span', 'morceau-detail', dateCourte(e.maj)));
                r.setAttribute('aria-label', `Restaurer « ${e.titre} »`);
                r.addEventListener('click', async () => { r.disabled = true; await actions.restaurer(e); rafraichir(); });
                l.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ouvrirMenu(auPoint(ev), [{ texte: 'Restaurer', faire: () => r.click() }]); });
                l.append(t, r); c.append(l);
            }
            blocs.push(c);
        }
        const cle = cleFocus(document.activeElement);
        hote.replaceChildren(...blocs);
        if (cle) reprendreFocus(cle);
        hote.scrollTop = defile;
        q('#morceaux-nombre').textContent = vivants.length ? `(${vivants.length})` : '';
        for (const b of voile.querySelectorAll('[data-tri]')) {
            const actif = b.dataset.tri === tri.critere; b.setAttribute('aria-pressed', String(actif)); b.classList.toggle('actif', actif);
            b.textContent = { date: 'Date', nom: 'Nom' }[b.dataset.tri] + (actif ? (tri.sens === 'asc' ? ' ↑' : ' ↓') : '');
        }
        q('#morceaux-note').textContent = actions.note(); q('#morceaux-note').hidden = !actions.note();
        const barre = q('#morceaux-choix'); barre.hidden = !choix;
        q('#morceaux-selection').textContent = choix ? 'Terminer' : 'Sélectionner';
        q('#morceaux-selection').disabled = !choix && !vivants.length;
        if (choix) { q('#morceaux-choix-nombre').textContent = `${choix.size} choisi${choix.size > 1 ? 's' : ''}`; for (const b of barre.querySelectorAll('button')) b.disabled = !choix.size; }
    }

    // CLIC DROIT DANS LE VIDE de la liste : ce qu'on peut y créer.
    hote.addEventListener('contextmenu', (ev) => {
        if (ev.target.closest('.morceau-ligne, summary') || choix) return;
        ev.preventDefault();
        ouvrirMenu(auPoint(ev), [{ texte: 'Nouveau morceau', faire: () => actions.nouveau() }, { texte: 'Nouveau dossier…', faire: () => demanderDossier(null) }, null, { texte: 'Importer…', faire: () => actions.importer() }]);
    });
    recherche.addEventListener('input', rafraichir);
    recherche.addEventListener('keydown', (e) => {
        // Échap vide d'abord la recherche, puis ferme la fenêtre ; Entrée ouvre le premier trouvé ; ↓ passe à la liste.
        if (e.key === 'Escape' && recherche.value) { e.preventDefault(); e.stopPropagation(); recherche.value = ''; rafraichir(); }
        else if (e.key === 'Enter' && recherche.value.trim() && !choix && !e.isComposing) { e.preventDefault(); hote.querySelector('[data-id] .morceau-ouvrir')?.click(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); hote.querySelector('[data-id] .morceau-ouvrir')?.focus(); }
    });
    hote.addEventListener('keydown', (e) => {
        const pas = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!pas || !document.activeElement?.closest('[data-id], summary')) return;
        const l = [...hote.querySelectorAll('summary, [data-id] .morceau-ouvrir')].filter((x) => x.getClientRects().length);
        const ici = l.indexOf(document.activeElement.closest('summary') || document.activeElement.closest('[data-id]').querySelector('.morceau-ouvrir'));
        e.preventDefault(); (l[ici + pas] || (pas < 0 ? recherche : null))?.focus();
    });
    for (const b of voile.querySelectorAll('[data-tri]')) b.addEventListener('click', () => {
        // Le critère déjà actif s'inverse ; un autre prend son sens naturel : récents d'abord, A → Z.
        const c = b.dataset.tri;
        tri = { critere: c, sens: tri.critere === c ? (tri.sens === 'asc' ? 'desc' : 'asc') : (c === 'date' ? 'desc' : 'asc') };
        garder(CLE_TRI, tri); rafraichir();
    });
    q('#morceaux-nouveau').addEventListener('click', () => actions.nouveau());
    q('#morceaux-importer').addEventListener('click', () => actions.importer());
    q('#morceaux-dossier').addEventListener('click', () => demanderDossier(null));
    q('#morceaux-selection').addEventListener('click', () => { choix = choix ? null : new Set(); rafraichir(); });
    q('#morceaux-choix-deplacer').addEventListener('click', (e) => menuDeplacer(e.currentTarget, [...choix]));
    q('#morceaux-choix-exporter').addEventListener('click', () => actions.exporterPlusieurs([...choix]));
    q('#morceaux-choix-supprimer').addEventListener('click', () => supprimer(actions.entrees().filter((e) => choix.has(e.id))));

    return {
        rafraichir,
        ouvrir() { choix = null; corbeilleOuverte = false; recherche.value = ''; hote.scrollTop = 0; rafraichir(); },
        fermerMenu,
    };
}
