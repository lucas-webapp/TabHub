// Banc des DÉFAUTS TROUVÉS EN EXPLORANT (23/12) : un robot qui clique au hasard, le clavier seul, de petits écrans, des noms tordus.
// Un défaut par bloc ; chacun a été vu en vrai avant d'être corrigé. Le robot lui-même est dans le lot 7 (singe.spec.js).
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('trouvés en explorant');

const pret = (p) => p.evaluate(() => window.app._bibliothequePrete);
const focus = (p) => p.evaluate(() => { const a = document.activeElement; return a.id || (a.closest('[data-id]') ? a.classList[a.classList.length - 1] : a.textContent.trim().slice(0, 30)); });
const morceaux = (p, titres) => p.evaluate(async (titres) => { const a = window.app; for (const [i, t] of titres.entries()) { if (i) a.nouvelOnglet(); a.editeur.definirMeta('titre', t); a.editeur.saisirChiffre(5); } await a.rangerOuverts(); }, titres);

(async () => {
    plan(24);
    const A = await ouvrirApp({ viewport: { width: 1000, height: 750 } }), p = A.page;
    try {
        await pret(p);
        // ===== 1. LE CURSEUR RESTE VISIBLE quand on raccourcit le silence dans lequel on visait un temps =========================
        const viser = (suite) => p.evaluate(async (suite) => {
            const m = await import('/src/model/score.js'), e = window.app.editeur, s = (v) => m.creerEvenement({ valeur: v }, []); e.placerCurseur(0, 0, 0, 0);
            e.partition.mesures[0].voix[0].evenements = [Object.assign(s(1), { silence: true })]; e.prevenir('document'); e.placerCurseur(0, 0, 0, 0, 3);
            const avant = e.curseur.decalage; e.partition.mesures[0].voix[0].evenements = suite.map((v) => (v < 0 ? m.creerEvenement({ valeur: -v }, [m.creerNote(0, 5)]) : Object.assign(s(v), { silence: true }))); e.prevenir('edition');
            return { avant, c: { ...e.curseur }, negatif: /width="-/.test(document.getElementById('feuille').innerHTML) };
        }, suite);
        const a = await viser([2, 2]);
        exiger(a.avant === 3, 'préalable : on vise le quatrième temps d\'un silence de ronde');
        check(!a.negatif && a.c.evenement === 1 && a.c.decalage === 1, `ronde coupée en deux blanches : le curseur suit l'instant visé, dessiné à l'endroit (${JSON.stringify(a.c)})`);
        const b = await viser([2, -2]); check(!b.negatif && b.c.evenement === 1 && b.c.decalage === 0, 'l\'instant est désormais pris par une note : c\'est elle qu\'on vise');
        const c = await viser([4]); check(!c.negatif && c.c.evenement === 0 && c.c.decalage === 0, 'plus rien à cet endroit : on vise la dernière figure, le curseur ne disparaît pas');

        const d = await p.evaluate(async () => { const m = await import('/src/model/score.js'), e = window.app.editeur; e.partition.mesures[0].voix[0].evenements = [Object.assign(m.creerEvenement({ valeur: 1 }, []), { silence: true })]; e.prevenir('document'); e.placerCurseur(0, 0, 0, 0, 3); e.allerAMesure(1); return e.curseur; });
        check(d.mesure === 1 && !d.decalage, 'changer de mesure ne garde pas le temps visé dans la précédente');

        // ===== 2. DEUX CORDES QUI GLISSENT EN MÊME TEMPS, sans les échantillons du piano =========================================
        await p.click('#btn-jouer'); await p.waitForTimeout(400); await p.click('#btn-stop');
        for (const [nom, note] of [['bend', { bend: { demiTons: 2 } }], ['slide', { lien: 'slide' }]]) {
            const n = await p.evaluate(async (note) => {
                const m = await import('/src/model/score.js'), e = window.app.editeur, l = window.app.lecteur; l._voixBend.length = 1; window.__voix = new Set();
                e.partition.mesures[0].voix[0].evenements = [5, 7, 5, 7].map((f) => m.creerEvenement({ valeur: 4 }, [0, 1].map((k) => Object.assign(m.creerNote(k, f), structuredClone(note))))); e.prevenir('document');
                const o = l._voixGlissante.bind(l); window.__n = 0; l._voixGlissante = (...a) => { const v = o(...a); window.__voix.add(v); window.__n++; return v; };
            }, note);
            await p.click('#btn-jouer'); await p.waitForFunction(() => window.__n >= 4, null, { timeout: 6000 }).catch(() => {}); await p.click('#btn-stop');
            const v = await p.evaluate(() => ({ n: window.__n, voix: window.__voix.size })); check(v.voix === 2 && v.n >= 4, `${nom} sur deux cordes : chacune a sa voix, aucune note perdue (${JSON.stringify(v)})`);
        }

        // ===== 3. CLAVIER SEUL ==================================================================================================
        await p.evaluate(() => { window.app.editeur.remplacer({ ...structuredClone(window.app.editeur.partition), mesures: window.app.editeur.partition.mesures.slice(1) }); }); await morceaux(p, ['Alpha', 'Bêta', 'Gamma']);
        await p.focus('#zone-partition'); await p.keyboard.press('Control+o'); await p.waitForTimeout(250);
        exiger(await p.isVisible('#fenetre-morceaux'), 'Ctrl+O ouvre « Mes morceaux »');
        await p.focus('#morceaux-recherche'); await p.keyboard.type('bet'); await p.keyboard.press('Escape');
        check(await p.isVisible('#fenetre-morceaux') && await p.inputValue('#morceaux-recherche') === '', 'Échap vide d\'abord la recherche, sans fermer la fenêtre');
        await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); check(await focus(p) === 'morceau-ouvrir', 'les flèches passent de la recherche à la liste');
        await p.focus('.morceau-menu'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); check(await focus(p) === 'morceau-menu', 'fermer le menu « ⋯ » par Échap rend le focus à son bouton');
        await p.evaluate(() => window.app.fenetreMorceaux.rafraichir()); check(await focus(p) === 'morceau-menu', 'et la liste qui se redessine toute seule ne le perd pas');
        await p.focus('#morceaux-recherche'); await p.keyboard.type('alp'); await p.keyboard.press('Enter'); await p.waitForTimeout(250);
        check(!(await p.isVisible('#fenetre-morceaux')) && await p.evaluate(() => window.app.editeur.partition.meta.titre) === 'Alpha', 'Entrée ouvre le premier morceau trouvé');
        await p.click('#btn-fichiers'); check(await focus(p) === 'Nouvelle tablature', 'ouvrir le menu Fichiers y met le clavier');
        await p.keyboard.press('ArrowUp'); const f1 = await focus(p); await p.keyboard.press('Tab'); check(f1 === 'Exporter…' && await focus(p) === 'Nouvelle tablature', 'flèches et Tab y tournent en rond, sans toucher la partition');
        await p.keyboard.press('Escape'); check(!(await p.isVisible('#popover-fichiers')) && await focus(p) === 'btn-fichiers', 'Échap le ferme et rend le focus');

        // ===== 4. LES DOSSIERS ==================================================================================================
        const noms = await p.evaluate(() => { const r = window.app.rangement, id = window.app.editeur.partition.meta.creeLe; for (const n of ['__proto__', 'constructor', 'Rock/Live']) r.creer(n); r.deplacer([id], 'Rock/Live'); return r.dossiers(); });
        check(noms.join() === '__proto__,constructor,Rock,Rock/Live', `un dossier peut porter un nom du langage sans casser le rangement (${noms})`);
        await p.evaluate(() => window.app.ouvrirMorceaux()); await p.waitForTimeout(150);
        const rock = await p.evaluate(() => { const g = document.querySelector('[data-dossier="Rock"]'); return [g.querySelector('.dossier-nombre').textContent, /Dossier vide/.test(g.textContent)]; });
        check(rock[0] === '1' && !rock[1], 'un dossier compte ses sous-dossiers, et ne se dit pas « vide » quand il en a');
        await p.keyboard.press('Escape');

        // ===== 5. BEAUCOUP D'ONGLETS ============================================================================================
        await morceaux(p, ['Alpha', ...Array.from({ length: 11 }, (_, i) => 'Un onglet au titre long ' + i)]);
        const visible = () => p.evaluate(() => { const o = document.querySelector('.onglet.actif').getBoundingClientRect(), n = document.getElementById('btn-nouvel-onglet').getBoundingClientRect(); return o.left >= 0 && o.right <= n.left + 1 && n.right <= innerWidth; });
        check(await visible(), 'quatorze onglets : celui qu\'on vient d\'ouvrir est visible, et le « + » aussi');
        await p.evaluate(() => window.app.activerOnglet(0)); check(await visible(), 'revenir au premier le ramène à l\'écran');
        check(A.erreurs.length === 0, 'aucune erreur JavaScript' + (A.erreurs.length ? ' — ' + A.erreurs.join(' | ') : ''));
    } finally { await A.fermer(); }

    // ===== 6. LE PLUS PETIT TÉLÉPHONE ===========================================================================================
    const T = await ouvrirApp({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
    try {
        await pret(T.page); await morceaux(T.page, ['Un titre bien trop long pour un si petit écran']);
        for (const [nom, f] of [['fenetre-morceaux', () => window.app.ouvrirMorceaux()], ['fenetre-reglages', () => { window.app.remplirReglages(); window.app.ouvrirFenetre('fenetre-reglages'); }], ['fenetre-exporter', () => window.app.ouvrirExport()]]) {
            await T.page.evaluate(() => window.app.fermerFenetres()); await T.page.evaluate(f); await T.page.waitForTimeout(150);
            const dehors = await T.page.evaluate((nom) => { const w = document.querySelector(`#${nom} .fenetre`).getBoundingClientRect(); const pages = nom === 'fenetre-reglages' ? [...document.querySelectorAll('.reglages-onglet:not([hidden])')] : [null]; return pages.flatMap((o) => { o?.click(); return [...document.querySelectorAll(`#${nom} :is(button, input, select):not(.reglages-onglet)`)].filter((b) => b.offsetParent).filter((b) => { const q = b.getBoundingClientRect(); return q.left < w.left || q.right > w.right; }); }).map((b) => b.id || b.textContent); }, nom);
            check(dehors.length === 0, `320 px, ${nom} : rien ne dépasse — ${dehors}`);
        }
    } finally { await T.fermer(); }
    bilan();
})().catch((e) => { console.error(e); process.exit(1); });
