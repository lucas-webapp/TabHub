// Banc de « MES MORCEAUX » : la bibliothèque de l'appareil (src/io/bibliotheque.js), sa fenêtre (src/ui/morceaux.js) et ce qui les relie.
//
// CE QU'IL PROTÈGE. Demande de l'utilisateur : « la gestion des fichiers comme sur HarmoHub ». Et derrière la fenêtre, une promesse plus
// importante : FERMER UN ONGLET NE PERD PLUS RIEN, même sans nuage. D'où l'essentiel ici : ce qui est écrit se range tout seul, se
// retrouve après rechargement, et aucun geste (supprimer, retirer un dossier, rouvrir un vieux fichier) ne détruit de travail.
const creerHarnais = require('./_harness.js');
const { ouvrirApp, avecFauxFirebase } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('mes morceaux');

const attendre = (page, f, arg) => page.waitForFunction(f, arg, { timeout: 6000 }).then(() => true, () => false);
const ecrire = (page, titre, cases = [5]) => page.evaluate(({ titre, cases }) => { const e = window.app.editeur; e.definirMeta('titre', titre); e.placerCurseur(0, 0, 0, 0); for (const c of cases) e.saisirChiffre(c); }, { titre, cases });
const lignes = (page, zone = '#morceaux-liste') => page.$$eval(`${zone} .morceau-ligne:not(.corbeille *) .morceau-titre`, (l) => l.filter((e) => !e.closest('details:not([open])')).map((e) => e.textContent));
const ouvrirListe = async (page) => { await page.evaluate(() => window.app.ouvrirMorceaux()); await page.waitForTimeout(60); };
const menu = async (page, titre, action) => { await page.click(`.morceau-ligne:has-text("${titre}") .morceau-menu`); await page.click(`#menu-morceau button:has-text("${action}")`); await page.waitForTimeout(80); };
const saisie = async (page, texte) => { await page.fill('#fenetre-dialogue input', texte); await page.keyboard.press('Enter'); await page.waitForTimeout(150); };
const onglets = (page) => page.evaluate(() => window.app.titresOnglets());

(async () => {
    plan(59);
    // ===== 1. LE RANGEMENT PAR DOSSIERS ET LA LISTE (pur) =====================================================================
    globalThis.localStorage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
    const B = await import('../src/io/bibliotheque.js');
    {
        const neuf = () => { globalThis.localStorage.m = {}; return B.creerRangement(); };
        const a = neuf(); a.creer(' Rock / Années 80 '); a.creer('Blues'); a.deplacer(['x', 'y'], 'Rock/Années 80');
        check(a.dossiers().join() === 'Blues,Rock,Rock/Années 80', 'un sous-dossier suppose son parent, dans l\'ordre de l\'arbre — ' + a.dossiers());
        a.renommer('Rock', 'Hard'); check(a.dossierDe('x') === 'Hard/Années 80' && !a.dossiers().includes('Rock'), 'renommer un dossier emmène ses sous-dossiers et leurs morceaux');
        check(a.renommer('Hard', 'Hard/Dedans') === false && a.dossierDe('x') === 'Hard/Années 80', 'un dossier ne se range pas dans lui-même');
        a.retirer('Hard/Années 80'); check(a.dossierDe('x') === 'Hard' && a.dossiers().includes('Hard'), 'retirer un sous-dossier fait remonter ses morceaux dans le parent');
        a.retirer('Hard'); check(a.dossierDe('x') === '' && a.dossiers().join() === 'Blues', 'puis « Sans dossier » : un morceau ne disparaît jamais avec son dossier');
        a.creer('Hard'); check(a.dossiers().includes('Hard'), 'un dossier retiré peut être recréé');
        // Deux appareils.
        const p = { dossiers: [{ n: 'A', t: 5 }, { n: 'B', t: 9, x: true }], ou: { i: { d: 'A', t: 5 }, j: { d: 'B', t: 1 } } }, q = { dossiers: [{ n: 'B', t: 3 }, { n: 'C', t: 2 }], ou: { i: { d: 'C', t: 8 }, k: { d: 'C', t: 1 } } };
        const pq = B.fusionnerRangements(p, q);
        check(JSON.stringify(pq) === JSON.stringify(B.fusionnerRangements(q, p)), 'deux appareils arrivent au même rangement, dans un sens comme dans l\'autre');
        check(pq.ou.i.d === 'C' && pq.dossiers.find((d) => d.n === 'B').x && pq.ou.k.d === 'C', 'le geste le plus récent gagne, une suppression comprise, et rien de l\'autre n\'est perdu');
        const r1 = { dossiers: [], ou: { i: { d: 'A', t: 5 } } }, r2 = { dossiers: [], ou: { i: { d: 'B', t: 5 } } };
        check(JSON.stringify(B.fusionnerRangements(r1, r2)) === JSON.stringify(B.fusionnerRangements(r2, r1)), 'même à date égale (sinon ils se corrigeraient sans fin)');
        check(B.fusionnerRangements({ dossiers: 3, ou: [null] }, 'x').dossiers.length === 0, 'un rangement illisible ne casse rien');
        const s = neuf(); s.creer('Vu'); s.deplacer(['z'], 'Vu'); s.recevoir({ rangement: { dossiers: [{ n: 'Vu', t: Date.now() + 9999, x: true }], ou: {} } });
        check(s.dossierDe('z') === '' && !s.dossiers().length, 'un dossier retiré sur un autre appareil : ses morceaux d\'ici reviennent « Sans dossier », ils ne disparaissent pas');
        check(neuf().exporter() === null, 'rien n\'est envoyé au nuage tant qu\'on n\'a rien rangé');
        const l = [{ id: '1', titre: 'Été 10', maj: 1 }, { id: '2', titre: 'été 2', maj: 3 }, { id: '3', titre: 'Zoo', artiste: 'Éric', maj: 2 }];
        check(B.trier(l, { critere: 'nom', sens: 'asc' }).map((e) => e.id).join('') === '213' && B.trier(l, { critere: 'date', sens: 'desc' }).map((e) => e.id).join('') === '231', 'le tri par nom suit les nombres (2 avant 10), celui par date met les récents d\'abord');
        check(B.chercher(l, 'ETE').length === 2 && B.chercher(l, 'eric zoo').length === 1, 'la recherche ignore accents, casse et ordre des mots');
    }

    // ===== 2. SANS NUAGE : ON ÉCRIT, ON FERME, ON RETROUVE =====================================================================
    const { page, erreurs, fermer } = await ouvrirApp();
    try {
        await page.evaluate(() => window.app._bibliothequePrete);
        await ouvrirListe(page);
        check((await lignes(page)).length === 0, 'une page blanche n\'est pas un morceau : la liste est vide');
        await page.keyboard.press('Escape');
        await ecrire(page, 'Alpha', [5, 7]);
        await page.evaluate(() => window.app.nouvelOnglet()); await ecrire(page, 'Bêta', [3]);
        exiger(await attendre(page, () => window.app.bibliotheque.fiches().length === 2), 'ce qu\'on écrit se range tout seul, sans rien demander');
        await page.evaluate(() => window.app.fermerOnglet(0)); await page.waitForTimeout(200);
        check((await onglets(page)).join() === 'Bêta' && await page.evaluate(() => document.getElementById('fenetre-dialogue')?.hidden !== false), 'fermer un onglet ne pose plus de question : le morceau est rangé');
        await page.waitForTimeout(900); await page.reload(); await page.waitForFunction(() => window.app?.page); await page.evaluate(() => window.app._bibliothequePrete);
        await page.click('#btn-fichiers'); await page.click('#popover-fichiers [data-action="morceaux"]'); await page.waitForTimeout(150);
        check((await lignes(page)).sort().join() === 'Alpha,Bêta', 'après rechargement, le morceau fermé est dans la liste — ' + await lignes(page));
        const dates = await page.evaluate(() => window.app.bibliotheque.fiches().map((f) => f.maj)); await page.evaluate(() => window.app.rangerOuverts());
        check(JSON.stringify(dates) === JSON.stringify(await page.evaluate(() => window.app.bibliotheque.fiches().map((f) => f.maj))), 'ouvrir l\'application ne rajeunit aucun morceau');
        await page.click('.morceau-ligne:has-text("Alpha") .morceau-ouvrir'); await page.waitForTimeout(200);
        const lu = await page.evaluate(() => [window.app.editeur.partition.meta.titre, window.app.editeur.partition.mesures[0].voix[0].evenements.slice(0, 2).map((e) => e.notes[0]?.frette).join(), !!document.querySelector('.voile:not([hidden])')]);
        exiger(lu[0] === 'Alpha' && lu[1] === '5,7' && !lu[2], 'toucher la ligne l\'ouvre dans un onglet, notes comprises — ' + lu);

        await ouvrirListe(page); await menu(page, 'Bêta', 'Renommer'); await saisie(page, 'Bêta deux');
        check((await onglets(page)).includes('Bêta deux'), 'renommer un morceau ouvert ailleurs renomme son onglet');
        await menu(page, 'Alpha', 'Dupliquer'); await page.waitForTimeout(100);
        check((await lignes(page)).includes('Alpha (copie)') && (await onglets(page)).length === 2, 'dupliquer crée une copie rangée, sans l\'ouvrir');
        await menu(page, 'Alpha (copie)', 'Renommer'); await saisie(page, '<b>Gamma</b>');
        check((await lignes(page)).includes('<b>Gamma</b>'), 'un morceau fermé se renomme aussi, et un titre n\'est jamais pris pour du HTML');
        await menu(page, 'Gamma', 'Renommer'); await saisie(page, 'Gamma');

        // --- dossiers
        await page.click('#morceaux-dossier'); await saisie(page, 'Rock/Live');
        const groupes = () => page.$$eval('.morceaux-groupe:not(.corbeille) > summary .dossier-nom', (l) => l.map((e) => e.textContent).join());
        check(await groupes() === 'Rock,Live,Sans dossier', 'un dossier et son sous-dossier apparaissent — ' + await groupes());
        await menu(page, 'Gamma', 'Déplacer'); await page.click('#menu-morceau button:has-text("Rock › Live")'); await page.waitForTimeout(80);
        check(await page.$eval('[data-dossier="Rock/Live"]', (g) => g.textContent.includes('Gamma')), '« Déplacer vers… » range le morceau');
        await page.dragAndDrop('.morceau-ligne:has-text("Alpha")', '[data-dossier="Rock"] > summary'); await page.waitForTimeout(100);
        check(await page.$eval('[data-dossier="Rock"]', (g) => g.textContent.includes('Alpha')), 'à la souris, on glisse un morceau dans un dossier');
        await page.click('[data-dossier="Rock"] > summary .dossier-nom'); await page.waitForTimeout(80);
        check(!(await lignes(page)).includes('Alpha') && !(await page.$('[data-dossier="Rock/Live"]')), 'replier un dossier cache aussitôt ses morceaux et ses sous-dossiers');
        await page.keyboard.press('Escape'); await ouvrirListe(page); check(!(await page.$('[data-dossier="Rock/Live"]')), 'et il le reste à la réouverture');
        await page.fill('#morceaux-recherche', 'gam'); check((await lignes(page)).join() === 'Gamma', 'la recherche trouve même dans un dossier replié');
        await page.fill('#morceaux-recherche', 'zzz'); check(/Aucun morceau ne correspond/.test(await page.textContent('#morceaux-liste')), 'et dit quand elle ne trouve rien');
        await page.fill('#morceaux-recherche', ''); await page.click('[data-dossier="Rock"] > summary .dossier-nom'); await ouvrirListe(page);
        await page.click('[data-dossier="Rock"] > summary .morceau-menu'); await page.keyboard.press('Escape'); await page.waitForTimeout(60);
        check(await page.evaluate(() => document.getElementById('menu-morceau').hidden && !document.getElementById('fenetre-morceaux').hidden), 'Échap ferme le menu, pas la fenêtre derrière');
        await page.click('[data-tri="nom"]'); await page.click('[data-tri="nom"]');
        check(/Nom ↓/.test(await page.textContent('[data-tri="nom"]')), 'et le bouton le dit');

        // --- supprimer, restaurer
        await page.click('#morceaux-selection'); await page.click('.morceau-ligne:has-text("Alpha") .morceau-ouvrir'); await page.click('.morceau-ligne:has-text("Gamma") .morceau-ouvrir');
        check(await page.textContent('#morceaux-choix-nombre') === '2 choisis' && (await onglets(page)).length === 2, 'en sélection, toucher coche au lieu d\'ouvrir');
        await page.click('#morceaux-choix-supprimer'); await page.click('#fenetre-dialogue [data-choix="supprimer"]'); await page.waitForTimeout(250);
        check((await lignes(page)).join() === 'Bêta deux' && (await onglets(page)).join() === 'Bêta deux', 'supprimer retire de la liste et ferme l\'onglet — ' + await lignes(page));
        await page.waitForTimeout(900); await page.reload(); await page.waitForFunction(() => window.app?.page); await page.evaluate(() => window.app._bibliothequePrete); await ouvrirListe(page);
        check(!(await lignes(page)).includes('Alpha'), 'et il ne revient pas au rechargement');
        await page.click('.corbeille > summary'); await page.click('.corbeille .morceau-ligne:has-text("Alpha") button'); await page.waitForTimeout(200);
        check((await lignes(page)).includes('Alpha') && await page.$eval('[data-dossier="Rock"]', (g) => g.textContent.includes('Alpha')), 'restaurer le remet, dans son dossier');
        await page.click('.morceau-ligne:has-text("Alpha") .morceau-ouvrir'); await page.waitForTimeout(150);
        check(await page.evaluate(() => window.app.editeur.partition.mesures[0].voix[0].evenements[1].notes[0]?.frette) === 7, 'avec ses notes');

        // --- un vieux fichier du même morceau
        const vieux = await page.evaluate(async () => {
            const a = window.app, p = JSON.parse(JSON.stringify(a.editeur.partition)); await a.rangerOuverts(); a.activerOnglet(0); const k = a.titresOnglets().indexOf('Alpha'); if (k > 0) await a.fermerOnglet(k);
            (await import('/src/io/versions.js')).viderVersions();      // fermer l'onglet l'a peut-être déjà archivé : ce n'est pas ce qu'on éprouve
            p.mesures[0].voix[0].evenements[1].notes = []; a._rangesIci.clear(); a.ouvrirDansNouvelOnglet(p); await a.rangerOuverts();
            const V = await import('/src/io/versions.js'); return V.lireVersions().some((v) => v.titre === 'Alpha' && v.partition.mesures[0].voix[0].evenements[1].notes[0]?.frette === 7);
        });
        check(vieux, 'rouvrir une vieille copie du même morceau ne détruit pas la récente : elle passe dans les versions précédentes');

        // --- le dernier onglet supprimé, et la bibliothèque interdite
        const refus = await page.evaluate(async () => { const a = window.app; a.bibliotheque.disponible = () => false; const r = await a.rangerOuverts(); return r; });
        check(refus === false, 'sans bibliothèque, l\'application ne prétend pas avoir rangé : les anciennes questions restent');
        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }

    // ===== 2 bis. AU TÉLÉPHONE, ET COUCHÉ : tout reste atteignable ================================================================
    for (const [w, h] of [[390, 844], [844, 390]]) {
        const T = await ouvrirApp({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
        try {
            await T.page.evaluate(async () => { const a = window.app; await a._bibliothequePrete; for (let i = 0; i < 12; i++) { a.nouvelOnglet(); a.editeur.definirMeta('titre', 'Un titre de morceau bien trop long pour la ligne ' + i); } await a.rangerOuverts(); await a.ouvrirMorceaux(); });
            const m = await T.page.evaluate(() => {
                const hors = [...document.querySelectorAll('#fenetre-morceaux button, #morceaux-recherche')].filter((b) => b.offsetParent && !b.closest('#morceaux-liste')).filter((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight; }).map((b) => b.id || b.textContent);
                const l = document.getElementById('morceaux-liste'); return { hors, defile: l.scrollHeight > l.clientHeight, haut: l.clientHeight, menu: document.querySelector('.morceau-menu').getBoundingClientRect().width };
            });
            check(m.hors.length === 0 && m.haut > 70, `${w} × ${h} : tous les boutons de la fenêtre sont à l'écran, la liste garde ${m.haut} px — ${m.hors}`);
            check(m.defile && m.menu >= 40, 'la liste défile, et « ⋯ » est assez large pour le doigt');
        } finally { await T.fermer(); }
    }

    // ===== 2 ter. IMPORTER ET EXPORTER : une seule entrée chacun ================================================================
    const I = await ouvrirApp();
    try {
        const p = I.page, fs = require('fs'), lu = async (t) => JSON.parse(fs.readFileSync(await (await t).path(), 'utf8'));
        const exporter = async (a) => { const t = p.waitForEvent('download'); await p.click('#btn-fichiers'); await p.click('#popover-fichiers [data-action="exporter"]'); await p.click(`#fenetre-exporter [data-action="${a}"]`); return lu(t); };
        const donner = async (...l) => { await p.setInputFiles('#entree-fichier', l.map(([name, c]) => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof c === 'string' ? c : JSON.stringify(c)) }))); await p.waitForTimeout(500); };
        const message = () => p.evaluate(() => document.body.innerText);
        await p.evaluate(() => window.app._bibliothequePrete); await ecrire(p, 'Un', [5]);
        const un = await exporter('exporter-json');
        check(un.meta.titre === 'Un' && await p.evaluate(() => document.getElementById('fenetre-exporter').hidden), 'exporter le morceau en .json, et la fenêtre se referme');
        await p.evaluate(() => window.app.nouvelOnglet()); await ecrire(p, 'Deux', [7]); await p.evaluate(async () => { await window.app.rangerOuverts(); await window.app.fermerOnglet(0); });
        const tout = await exporter('tout-exporter');
        check(tout.morceaux.map((m) => m.meta.titre).sort().join() === 'Deux,Un', 'la sauvegarde complète contient aussi les morceaux FERMÉS, sans nuage — ' + tout.morceaux.map((m) => m.meta.titre));
        const copie = (titre, n, tempo) => { const c = JSON.parse(JSON.stringify(un)); c.meta.titre = titre; if (n) c.meta.creeLe = `2025-01-0${n}T00:00:00.000Z`; if (tempo) c.meta.tempo = tempo; return c; };
        await donner(['a.json', copie('Trois', 3)], ['b.json', copie('Quatre', 4)], ['c.json', 'pas du json'], ['d.mid', 'MThd']);
        const n = await onglets(p), l = await lignes(p);
        check(n.length === 1 && l.includes('Trois') && l.includes('Quatre') && l.length === 4, 'plusieurs fichiers d\'un coup : rangés dans Mes morceaux, qui s\'ouvre, sans ouvrir d\'onglets — ' + l);
        check(/c\.json, d\.mid/.test(await message()), 'et ceux qu\'on n\'a pas pu prendre sont nommés');
        await p.keyboard.press('Escape'); await donner(['s.json', { ...tout, morceaux: [copie('Un', 0, 77), copie('Trois', 3)] }]);
        const un2 = await p.evaluate((id) => window.app.bibliotheque.lire(id), un.meta.creeLe), l2 = await lignes(p);
        check(un2.meta.tempo === un.meta.tempo && l2.length === 5 && l2.some((t) => /^Un \(sauvegarde du/.test(t)), 'une sauvegarde se relit par la même entrée : un contenu différent arrive À CÔTÉ, l\'identique n\'est pas doublé — ' + l2);
        await p.keyboard.press('Escape'); await p.evaluate(async (id) => { await window.app.bibliotheque.noter(id, { supprimeLe: Date.now() }); }, '2025-01-03T00:00:00.000Z');
        await donner(['a.json', copie('Trois', 3)], ['b.json', copie('Quatre', 4)]);
        check((await lignes(p)).includes('Trois'), 'réimporter un morceau mis à la corbeille le fait revenir');
        check(I.erreurs.length === 0, 'aucune erreur JavaScript à l\'import et à l\'export' + (I.erreurs.length ? ' — ' + I.erreurs.join(' | ') : ''));
    } finally { await I.fermer(); }

    // ===== 3. AVEC LE NUAGE ====================================================================================================
    const N = await ouvrirApp({ avant: avecFauxFirebase() });
    try {
        const p = N.page, doc = (id) => p.evaluate((id) => { const b = window.__backend.docs, k = Object.keys(b).find((x) => x.endsWith('tabhub__' + id.replace(/[^A-Za-z0-9_-]/g, '-'))); return k ? b[k] : null; }, id);
        await p.evaluate(() => window.app._bibliothequePrete); await ecrire(p, 'Hors ligne', [5]); await p.evaluate(() => window.app.rangerOuverts());
        const id = await p.evaluate(() => window.app.editeur.partition.meta.creeLe);
        await p.evaluate(() => { window.app.rangement.creer('Tiroir'); window.app.rangement.deplacer([window.app.editeur.partition.meta.creeLe], 'Tiroir'); window.app.nouvelOnglet(); }); await p.evaluate(() => window.app.fermerOnglet(0)); await p.waitForTimeout(100);
        check(!(await onglets(p)).includes('Hors ligne') && !(await doc(id)), 'un morceau écrit puis fermé sans être connecté n\'est encore que sur l\'appareil');
        await p.evaluate(() => window.app.nuage.connecter());
        exiger(await attendre(p, (id) => Object.keys(window.__backend.docs).some((k) => k.includes('tabhub__' + id.replace(/[^A-Za-z0-9_-]/g, '-'))), id), 'à la connexion il part au nuage, sans être rouvert');
        check(!(await onglets(p)).includes('Hors ligne'), 'et aucun onglet ne s\'ouvre tout seul');
        const meta = await attendre(p, () => Object.values(window.__backend.docs).some((d) => d.meta?.rangement?.dossiers?.some((x) => x.n === 'Tiroir')));
        check(meta, 'le rangement par dossiers part aussi au nuage');
        // Modifié depuis un autre appareil, morceau fermé ici.
        await p.evaluate((id) => { const b = window.__backend, k = Object.keys(b.docs).find((x) => x.includes('tabhub__' + id.replace(/[^A-Za-z0-9_-]/g, '-'))), i = k.slice(0, k.indexOf('__')), d = JSON.parse(b.docs[k].json), u = Date.now() + 5000;
            d.meta.titre = 'Changé ailleurs'; b.docs[k] = { ...b.docs[k], t: d.meta.titre, u, json: JSON.stringify(d) }; const c = Object.keys(b.docs[i].docs).find((x) => b.docs[i].docs[x].i === id); b.docs[i].docs[c] = { ...b.docs[i].docs[c], t: d.meta.titre, u }; b.notifier(i); }, id);
        await p.waitForTimeout(300);
        check(await p.evaluate(() => !document.querySelector('.voile:not([hidden])')), 'aucune fenêtre ne s\'ouvre toute seule pour des morceaux déjà sur l\'appareil');
        await ouvrirListe(p);
        check((await lignes(p)).includes('Changé ailleurs'), 'modifié sur un autre appareil, la liste montre son nouveau titre — ' + await lignes(p));
        await p.click('.morceau-ligne:has-text("Changé ailleurs") .morceau-ouvrir'); await p.waitForTimeout(300);
        check(await p.evaluate(() => window.app.editeur.partition.meta.titre) === 'Changé ailleurs', 'et l\'ouvrir donne la version du nuage, pas la vieille copie d\'ici');
        check(N.erreurs.length === 0, 'aucune erreur JavaScript avec le nuage' + (N.erreurs.length ? ' — ' + N.erreurs.join(' | ') : ''));
    } finally { await N.fermer(); }
    bilan();
})().catch((e) => { console.error(e); process.exit(1); });
