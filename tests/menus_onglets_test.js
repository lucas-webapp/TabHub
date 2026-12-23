// Banc du BOUTON ANNULER après une suppression, des MENUS AU CLIC DROIT (onglets, dossiers, vide, partition) et des RÉGLAGES EN ONGLETS.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('annuler, clic droit, réglages en onglets');

const titres = (p) => p.evaluate(() => window.app.titresOnglets().join('|'));
const actif = (p) => p.evaluate(() => window.app.editeur.partition.meta.titre);
const menu = (p) => p.evaluate(() => [...document.querySelectorAll('#menu-morceau:not([hidden]) button')].map((b) => b.textContent));
const choisir = async (p, texte) => { await p.locator('#menu-morceau button', { hasText: texte }).first().click(); await p.waitForTimeout(350); };
const poser = (p, l) => p.evaluate(async (l) => { const a = window.app; await a._bibliothequePrete; for (const [i, t] of l.entries()) { if (i) a.nouvelOnglet(); a.editeur.definirMeta('titre', t); a.editeur.saisirChiffre(5); } await a.rangerOuverts(); }, l);

(async () => {
    plan(30);
    const A = await ouvrirApp({ viewport: { width: 1100, height: 800 } }), p = A.page;
    try {
        await poser(p, ['Alpha', 'Bêta', 'Gamma']); await p.evaluate(() => window.app.activerOnglet(0)); await p.waitForTimeout(150);
        const surOnglet = async (i) => { await p.locator('.onglet').nth(i).click({ button: 'right' }); await p.waitForTimeout(120); };

        // ===== 1. LE CLIC DROIT SUR UN ONGLET, ET ANNULER ==========================================================================
        await surOnglet(1);
        const m = await menu(p);
        exiger(m.length >= 7, `clic droit sur un onglet : ${m.join(', ')}`);
        check(['Renommer', 'Dupliquer', 'Exporter en .json', 'Fermer', 'Fermer les autres onglets', 'Nouvel onglet', 'Supprimer ce morceau'].every((x) => m.includes(x)), 'il propose les gestes attendus');
        check(await actif(p) === 'Alpha', 'sans changer de morceau');
        await p.keyboard.press('Escape'); check((await menu(p)).length === 0 && await titres(p) === 'Alpha|Bêta|Gamma', 'Échap le ferme, rien n\'a bougé');

        await surOnglet(1); await choisir(p, 'Supprimer ce morceau');
        check(await titres(p) === 'Alpha|Gamma', 'supprimer retire l\'onglet');
        check(/« Bêta » supprimé/.test(await p.textContent('#message')) && await p.isVisible('#message button'), 'le message propose « Annuler »');
        await p.click('#message button'); await p.waitForTimeout(500);
        check((await titres(p)).split('|').sort().join() === 'Alpha,Bêta,Gamma', 'Annuler rend le morceau, onglet compris');
        check(await actif(p) === 'Alpha', 'et on n\'a pas quitté celui qu\'on regardait');
        check(await p.evaluate(() => window.app.morceauxConnus().filter((e) => e.supprime).length) === 0, 'plus rien dans « Supprimés »');
        check(await p.evaluate(() => { const o = window.app.partitionsParOnglet().find((x) => x.meta.titre === 'Bêta'); return o.mesures[0].voix[0].evenements[0].notes[0].frette; }) === 5, 'ses notes sont là');

        const n = await p.evaluate(() => window.app.titresOnglets().indexOf('Gamma')); await surOnglet(n); await choisir(p, 'Dupliquer');
        check(await actif(p) === 'Gamma (copie)', 'Dupliquer ouvre la copie');
        await surOnglet(0); await choisir(p, 'Renommer'); await p.keyboard.type('Alpha 2'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
        check((await titres(p)).startsWith('Alpha 2|'), 'Renommer écrit le titre sur l\'onglet');
        await surOnglet(0); await choisir(p, 'Fermer les autres'); await p.waitForTimeout(400);
        check(await titres(p) === 'Alpha 2', 'Fermer les autres ne garde que celui-là');
        check(await p.evaluate(() => window.app.morceauxConnus().filter((e) => !e.supprime).length) === 4, 'et ne supprime rien');
        await surOnglet(0); check(!(await menu(p)).includes('Fermer'), 'un seul onglet : « Fermer » n\'est pas proposé'); await p.keyboard.press('Escape');

        // ===== 2. DANS « MES MORCEAUX » =============================================================================================
        await p.evaluate(() => { window.app.rangement.creer('Rock'); return window.app.ouvrirMorceaux(); }); await p.waitForTimeout(250);
        await p.locator('[data-dossier="Rock"] > summary').click({ button: 'right' }); check((await menu(p)).join() === 'Nouveau sous-dossier…,Replier,Renommer…,Exporter le dossier,Retirer le dossier…', 'clic droit sur un dossier');
        await choisir(p, 'Replier'); check(await p.evaluate(() => !document.querySelector('[data-dossier="Rock"]').open), 'il se replie depuis le menu');
        const bas = await p.evaluate(() => { const r = document.getElementById('morceaux-liste').getBoundingClientRect(), d = [...document.querySelectorAll('#morceaux-liste > *')].pop().getBoundingClientRect(); return { x: r.left + 40, y: Math.min(r.bottom - 6, d.bottom + 12), libre: r.bottom - d.bottom }; });
        if (bas.libre > 14) { await p.mouse.click(bas.x, bas.y, { button: 'right' }); check((await menu(p)).join() === 'Nouveau morceau,Nouveau dossier…,Importer…', 'clic droit dans le vide : ce qu\'on peut créer'); await p.keyboard.press('Escape'); }
        else { await p.dispatchEvent('#morceaux-liste', 'contextmenu', { clientX: 300, clientY: 300 }); check((await menu(p)).join() === 'Nouveau morceau,Nouveau dossier…,Importer…', 'clic droit dans le vide : ce qu\'on peut créer'); await p.keyboard.press('Escape'); }
        await p.evaluate(() => { const l = window.app.morceauxConnus().filter((e) => /Bêta|Gamma/.test(e.titre)); return window.app.supprimerMorceaux(l); }); await p.waitForTimeout(200);
        check(/3 morceaux supprimés/.test(await p.textContent('#message')), 'plusieurs à la fois : un seul message');
        await p.click('#message button'); await p.waitForTimeout(500);
        check(await p.isVisible('#fenetre-morceaux') && await p.locator('.morceau-ligne[data-id]').count() === 4, 'Annuler les rend tous, sans fermer la fenêtre');
        await p.keyboard.press('Escape');

        // ===== 3. SUR LA PARTITION ==================================================================================================
        await p.evaluate(() => { const e = window.app.editeur; e.ajouterMesure(true); e.ajouterMesure(true); }); await p.waitForTimeout(200);
        const surMesure = async (i) => { const q = await p.evaluate((i) => { const a = window.app.page.ancrages.evenements.find((x) => x.mesure === i), s = document.querySelector('#feuille svg').getBoundingClientRect(), k = s.width / window.app.page.largeur; return { x: s.left + a.x * k, y: s.top + (a.yTab + 6) * k }; }, i); await p.mouse.click(q.x, q.y, { button: 'right' }); await p.waitForTimeout(120); };
        const item = async (t) => { await p.locator('#menu-contextuel button', { hasText: t }).first().click(); await p.waitForTimeout(350); };
        await surMesure(1); await item('Mettre cette mesure en boucle'); check(await p.evaluate(() => window.app.lecteur.boucleLecture?.debut) === 1, 'clic droit : la mesure passe en boucle');
        await surMesure(1); await item('Retirer la boucle'); check(await p.evaluate(() => window.app.lecteur.boucleLecture) === null, 'et le même endroit la retire');
        await surMesure(0); await item('Mettre cette mesure'); await surMesure(2); await item('Lire à partir d\'ici');
        const l = await p.evaluate(() => [window.app.lecteur.etat, window.app.lecteur.position, window.app.lecteur.boucleLecture]); await p.click('#btn-stop');
        check(l[0] === 'lecture' && l[1] >= 8 && l[1] < 11, `« Lire à partir d'ici » part de la mesure 3 (${l[1]?.toFixed(2)})`); check(l[2] === null, 'une boucle posée ailleurs s\'efface');

        // ===== 4. LES RÉGLAGES EN ONGLETS ===========================================================================================
        await p.click('#btn-reglages'); await p.waitForTimeout(200);
        const vus = () => p.evaluate(() => [...document.querySelectorAll('.reglages-pages > .rubrique')].filter((x) => x.offsetParent).map((x) => x.dataset.onglet).join());
        const noms = await p.evaluate(() => [...document.querySelectorAll('.reglages-onglet:not([hidden])')].map((b) => b.dataset.page)); check(noms.join() === 'Instrument,Son,Affichage,Nouveau,Fichiers,Apparence,Avancé', noms.join(', '));
        const taille = () => p.evaluate(() => Math.round(document.querySelector('.fenetre-reglages').getBoundingClientRect().height)), h = await taille(); let fixe = true, seule = true;
        for (const x of noms) { await p.click(`.reglages-onglet[data-page="${x}"]`); seule &&= await vus() === x; fixe &&= await taille() === h; }
        check(seule && fixe, 'une page à la fois, et la fenêtre ne change pas de taille');
        await p.click('.reglages-onglet[data-page="Son"]'); await p.keyboard.press('ArrowDown'); check(await vus() === 'Affichage' && await p.evaluate(() => document.activeElement.dataset.page) === 'Affichage', 'les flèches passent d\'un onglet à l\'autre');
        await p.reload(); await p.waitForFunction(() => window.app?.page); await p.click('#btn-reglages'); check(await vus() === 'Affichage', 'le dernier onglet regardé est retenu');
        check(A.erreurs.length === 0, 'aucune erreur JavaScript' + (A.erreurs.length ? ' — ' + A.erreurs.join(' | ') : ''));
        if (process.argv[2]) { await p.screenshot({ path: process.argv[2] + '1.png' }); await p.click('.reglages-onglet[data-page="Fichiers"]'); await p.screenshot({ path: process.argv[2] + '3.png' }); await p.keyboard.press('Escape'); await p.locator('.onglet').first().click({ button: 'right' }); await p.waitForTimeout(150); await p.screenshot({ path: process.argv[2] + '4.png' }); }
    } finally { await A.fermer(); }
    const T = await ouvrirApp({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    try {
        await T.page.tap('#btn-reglages'); await T.page.waitForTimeout(200);
        const r = await T.page.evaluate(() => { const b = document.querySelector('.reglages-onglets').getBoundingClientRect(), c = document.querySelector('.reglages-pages').getBoundingClientRect(); return { dessus: b.bottom <= c.top, h: document.querySelector('.reglages-onglet').offsetHeight, larg: document.documentElement.scrollWidth <= innerWidth }; });
        check(r.dessus && r.larg && r.h >= 40, `au téléphone, les onglets passent au-dessus (${r.h} px de haut)`);
        if (process.argv[2]) await T.page.screenshot({ path: process.argv[2] + '2.png' });
    } finally { await T.fermer(); }
    bilan();
})().catch((e) => { console.error(e); process.exit(1); });
