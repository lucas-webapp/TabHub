// Le clavier et l'écriture : ce que la grande passe du 23/12 avait trouvé de faux (groupe 2 de tests/reports/bugs.md).
//   • une fenêtre ouverte (Réglages, Aide, Rythme…) : aucune touche n'écrit dans la partition cachée, Échap ferme, Ctrl+S enregistre ;
//   • Alt+3 fait un triolet, comme son bouton l'annonce, et Alt+Maj+3 va au troisième onglet ;
//   • supprimer une mesure ne perd ni la signature ni la tonalité ; une mesure collée a sa propre identité (la boucle ne saute pas) ;
//   • au piano : on colle sans perdre les notes, et le clic juste sous la portée de fa écrit mi2, ré2 et do2 ;
//   • palm mute sur un silence ; triple-croche pointée : la mesure garde toujours sa somme.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('clavier, fenêtres et écriture');

(async () => {
    plan(24);
    const { page, erreurs, fermer } = await ouvrirApp();
    const contenu = () => page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures));
    const ouverte = (id) => page.evaluate((id) => !document.getElementById(id).hidden, id);
    const focusPartition = () => page.evaluate(() => document.getElementById('zone-partition').focus());
    try {
        // --- 0. « ? » AVANT tout clic sur le bouton d'aide, qui la remplissait -------------------------
        await focusPartition();
        await page.keyboard.press('Shift+?');
        check(await page.evaluate(() => /Triolet/i.test(document.getElementById('fenetre-aide').innerText)), 'l\'aide ouverte par « ? » est remplie');
        await page.keyboard.press('Escape');

        // --- 1. Une fenêtre ouverte retient le clavier -----------------------------------------------
        await focusPartition();
        await page.keyboard.press('Digit5');
        for (const [id, bouton] of [['fenetre-reglages', 'btn-reglages'], ['fenetre-aide', 'btn-aide']]) {
            const avant = await contenu();
            await page.click('#' + bouton);
            for (const t of ['Digit7', 'Digit3', 'Delete', 'Backspace', 'ArrowRight', 'KeyR']) await page.keyboard.press(t);
            exiger(await contenu() === avant, `${id} ouverte : aucune touche n'écrit derrière`);
            check(await page.evaluate((id) => document.getElementById(id).contains(document.activeElement), id), `${id} : le focus est DANS la fenêtre`);
            await page.keyboard.press('Escape');
            check(!(await ouverte(id)), `${id} : Échap la ferme`);
        }
        await page.click('#btn-reglages');
        // Le focus resté sur un bouton de la barre, dessous : la touche ne doit ni l'actionner ni écrire.
        const avantDessous = await contenu();
        await page.evaluate(() => { window.__clics = 0; const b = document.getElementById('btn-annuler'); b.disabled = false; b.addEventListener('click', () => { window.__clics++; }); b.focus(); });
        await page.keyboard.press('Enter');
        check(await page.evaluate(() => window.__clics) === 0 && await contenu() === avantDessous, 'une touche tapée hors de la fenêtre n\'actionne pas le bouton qui est dessous');
        await page.evaluate(() => { window.__enreg = 0; const v = window.app.enregistrer.bind(window.app); window.app.enregistrer = () => { window.__enreg++; return v(); }; });
        await page.keyboard.press('Control+s');
        check(await page.evaluate(() => window.__enreg) === 1 && await ouverte('fenetre-reglages'), 'Ctrl+S enregistre quand même, sans fermer la fenêtre');
        await page.keyboard.press('Escape');

        // --- 2. Alt+3 -----------------------------------------------------------------------------------
        await focusPartition();
        await page.evaluate(() => { const e = window.app.editeur; e.nouveau('guitare'); e.placerCurseur(0, 0, 0, 0); e.dureeCourante = { ...e.dureeCourante, valeur: 8 }; });
        const nuplet = () => page.evaluate(() => !!(window.app.editeur.dureeCourante.nolet || window.app.editeur.partition.mesures[0].voix[0].evenements[0].duree.nolet));
        const avantTriolet = await nuplet();
        await page.keyboard.press('Alt+Digit3');
        exiger(!avantTriolet && await nuplet(), 'Alt+3 fait un triolet, comme le bouton l\'annonce');
        await page.evaluate(() => { window.app.nouvelOnglet?.(); window.app.nouvelOnglet?.(); });
        const actif = () => page.evaluate(() => [window.app.ongletActif, window.app.onglets.length].join('/'));
        await page.keyboard.press('Alt+Digit1'); const a1 = await actif();
        await page.keyboard.press('Alt+Digit3'); const a2 = await actif();
        await page.keyboard.press('Alt+Shift+Digit3'); const a3 = await actif();
        await page.keyboard.press('Alt+Digit1');
        check([a1, a2, a3].join() === '0/3,0/3,2/3', 'Alt+1 va au premier onglet, Alt+3 n\'en change pas, Alt+Maj+3 va au troisième — ' + [a1, a2, a3].join(' '));

        // --- 3. Supprimer une mesure ; coller une mesure ------------------------------------------------
        const r = await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const e = window.app.editeur, s = [];
            const lire = () => e.partition.mesures.map((_, i) => { const g = m.signatureEffective(e.partition, i); return `${g.battements}/${g.unite}:${m.armureEffective(e.partition, i)}:${m.modeEffectif(e.partition, i)}`; });
            const monter = () => {
                e.nouveau('guitare');
                const M = (x = {}) => m.creerMesure(x);
                e.partition.mesures = [M({ signature: { battements: 3, unite: 4 }, armure: 2, mode: 'mineur' }), M(), M({ signature: { battements: 6, unite: 8 }, armure: -1, mode: 'majeur' }), M()];
                e.prevenir('document');
            };
            monter(); e.placerCurseur(0, 0, 0, 0); e.supprimerMesure(); s.push(lire());
            e.annuler(); s.push(lire());
            monter(); e.placerCurseur(2, 0, 0, 0); e.supprimerMesure(); s.push(lire());
            monter(); e.placerCurseur(1, 0, 0, 0); e.supprimerMesure(); s.push(lire());
            return s;
        });
        exiger(r[0].slice(0, 1).join() === '3/4:2:mineur', 'supprimer la première mesure : la suivante hérite de la signature, de la tonalité et du mode — ' + r[0].join(' '));
        check(r[1].join() === ['3/4:2:mineur', '3/4:2:mineur', '6/8:-1:majeur', '6/8:-1:majeur'].join(), 'Ctrl+Z rend tout');
        check(r[2].join() === ['3/4:2:mineur', '3/4:2:mineur', '6/8:-1:majeur'].join(), 'supprimer la mesure où commence un changement ne l\'annule pas pour la suite — ' + r[2].join(' '));
        check(r[3].join() === ['3/4:2:mineur', '6/8:-1:majeur', '6/8:-1:majeur'].join(), 'supprimer une mesure ordinaire ne change rien aux autres');

        const c = await page.evaluate(async () => {
            const e = window.app.editeur, sortie = {};
            const ids = () => e.partition.mesures.flatMap(m => [m.id, ...m.voix.flatMap(v => v.evenements.flatMap(x => [x.id, ...x.notes.map(n => n.id)]))]);
            for (const inst of ['guitare', 'piano']) {
                e.nouveau(inst); while (e.partition.mesures.length < 3) e.ajouterMesure();
                e.placerCurseur(0, 0, 0, 0);
                if (inst === 'piano') { const { creerNote } = await import('/src/model/score.js'); const v = e.partition.mesures[0].voix[0].evenements[0]; v.silence = false; v.notes = [creerNote(0, 71), creerNote(0, 67)]; e.prevenir('document'); } else e.saisirChiffre(5);
                e.copierMesures(0, 0); e.collerMesures(2);
                const lus = ids();
                sortie[inst] = { uniques: new Set(lus).size === lus.length, notes: e.partition.mesures[2].voix[0].evenements.flatMap(x => x.notes.map(n => n.frette)) };
            }
            // Copiée au piano, collée à la guitare : une hauteur n'est pas une case. Rien d'inventé, et on le dit.
            e.nouveau('guitare'); sortie.croise = { r: e.collerMesures(0), notes: e.partition.mesures[0].voix[0].evenements.flatMap(x => x.notes).length };
            return sortie;
        });
        exiger(c.guitare.uniques && c.piano.uniques, 'une mesure collée a ses propres identifiants (la boucle reste sur l\'originale)');
        check(c.guitare.notes.join() === '5', 'et ses notes, à la guitare');
        exiger(c.piano.notes.join() === '71,67', 'comme au piano, où elles étaient toutes effacées — ' + c.piano.notes.join());
        check(c.croise.notes === 0 && c.croise.r?.abandonnees === 2, 'du piano à la guitare : rien d\'inventé, deux notes comptées abandonnées — ' + JSON.stringify(c.croise));

        // --- 4. Au piano, le clic juste sous la portée de fa ----------------------------------------------
        await page.evaluate(() => { window.app.editeur.nouveau('piano'); });
        await page.waitForTimeout(300);
        for (const [pas, midi, nom] of [[5, 40, 'mi2'], [5.5, 38, 'ré2'], [6, 36, 'do2']]) {
            const p = await page.evaluate((pas) => {
                const a = window.app, svg = document.querySelector('#feuille svg'), b = svg.getBoundingClientRect(), m = a.page.ancrages.mesures[0], s = a.page.ancrages.systemes[0];
                a.editeur.nouveau('piano');
                return { x: b.left + (m.xNotes + 20) / a.page.largeur * b.width, y: b.top + (s.yPorteeFa + pas * a.page.geo.hauteurPortee / 4) / a.page.hauteur * b.height };
            }, pas);
            await page.waitForTimeout(150);
            await page.mouse.click(p.x, p.y);
            await page.waitForTimeout(150);
            const lues = await page.evaluate(() => window.app.editeur.partition.mesures.flatMap(m => m.voix.flatMap(v => v.evenements.flatMap(e => e.notes.map(n => n.frette)))));
            exiger(lues.join() === String(midi), `piano, clic sous la clé de fa : ${nom} — ${lues.join() || 'rien'}`);
        }

        // --- 5. Palm mute sur un silence ; triple-croche pointée ------------------------------------------
        const pm = await page.evaluate(() => {
            const e = window.app.editeur; e.nouveau('guitare'); e.placerCurseur(0, 0, 0, 0);
            e.partition.mesures[0].voix[0].evenements[0].palmMute = true; e.prevenir('document');
            const t = window.app.page.primitives.filter(p => p.s === 'P.M.'), s = window.app.page.ancrages.systemes[0];
            return { n: t.length, y: t[0]?.y, haut: s.yPortee, bas: s.yBas, svg: /Infinity|NaN/.test(document.querySelector('#feuille svg').outerHTML) };
        });
        exiger(pm.n === 1 && pm.y > pm.haut && pm.y < pm.bas && !pm.svg, 'palm mute sur un silence : le signe est écrit au-dessus de la tablature — ' + JSON.stringify(pm));
        const tp = await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const e = window.app.editeur, somme = () => m.dureeEcrite(e.partition.mesures[0], 0), sommes = [], figures = [];
            e.nouveau('guitare'); e.placerCurseur(0, 0, 0, 0); e.saisirChiffre(5); e.placerCurseur(0, 0, 0, 0);
            for (const g of [() => e.appliquerDuree(32), () => e.basculerPoint(), () => e.basculerPoint(), () => e.appliquerDuree(16), () => e.basculerPoint(), () => e.appliquerDuree(32), () => e.appliquerDuree(4)]) { g(); sommes.push(somme()); const d = e.partition.mesures[0].voix[0].evenements[0].duree; figures.push(d.valeur + '.'.repeat(d.points)); }
            return { sommes, figures: figures.join(' ') };
        });
        exiger(tp.sommes.every(s => Math.abs(s - 4) < 1e-9), 'triple-croche pointée, puis retirer le point : toujours 4 temps — ' + tp.sommes.join(' '));
        check(tp.figures.startsWith('32 32. 32'), 'et la triple-croche pointée s\'écrit bien quand la place existe — ' + tp.figures);

        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }
    bilan();
})().catch(err => { console.error(err); process.exit(1); });
