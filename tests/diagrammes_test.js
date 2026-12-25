// DIAGRAMMES D'ACCORDS : la position dessinée doit SONNER l'accord écrit, sur tout accordage, et tenir dans la main.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('diagrammes d\'accords');

(async () => {
    plan(20);
    const { page, erreurs, fermer } = await ouvrirApp();
    try {
        const p = (nom, cordes, capo) => page.evaluate(async ([n, c, k]) => { const r = (await import('/src/model/diagrammes.js')).positionAccord(n, c || [64, 59, 55, 50, 45, 40], k || 0); return r && [...r.cases].reverse().map((f) => f ?? 'x').join(' '); }, [nom, cordes, capo]);
        const lus = {}; for (const n of ['C', 'Am', 'G', 'Em', 'F', 'D/F#']) lus[n] = await p(n);
        check(JSON.stringify(lus) === JSON.stringify({ C: 'x 3 2 0 1 0', Am: 'x 0 2 2 1 0', G: '3 2 0 0 0 3', Em: '0 2 2 0 0 0', F: '1 3 3 2 1 1', 'D/F#': '2 x 0 2 3 2' }), `les positions que tout le monde connaît (${JSON.stringify(lus)})`);
        check(await p('F#m') === '2 4 4 2 2 2' && await p('Bb') === 'x 1 3 3 3 1' && await p('C9') === 'x 3 2 3 3 3', 'les barrés et les formes qu\'on déplace');
        check(await p('A', null, 2) === '3 2 0 0 0 3', 'capodastre en 2 : un la SONNE avec la forme de sol, et les cases se comptent depuis le capo');
        check(await p('Ab', [63, 58, 54, 49, 44, 39]) === 'x 0 2 2 2 0', 'guitare un demi-ton plus bas : un la bémol se fait en forme de la');
        check(await p('G', [62, 59, 55, 50, 43, 38]) === 'x 0 0 0 0 0', 'open de sol : tout à vide');
        const inconnus = []; for (const n of ['', 'N.C.', 'Coucou', 'X7', 'Cmaj7#11b9', 'C/Z']) if (await p(n) !== null) inconnus.push(n);
        check(!inconnus.length, `un nom illisible n'a pas de diagramme, plutôt qu'un faux (${inconnus})`);
        check(await p('C6/9') !== null && await p('CM7') === await p('Cmaj7') && await p('C-7') === await p('Cm7') && await p('B°7') === await p('Bdim7'), 'les autres écritures courantes se lisent aussi, « 6/9 » n\'est pas une basse');
        check(await p('Am', [43, 38, 33, 28]) === null, 'pas de diagramme à la basse');

        // --- Tous les accords, toutes les fondamentales, cinq accordages, avec et sans capo : relus comme des NOTES ---------------------
        const faux = await page.evaluate(async () => {
            const { positionAccord, lireAccord } = await import('/src/model/diagrammes.js'), l = [];
            const suf = '|m|7|maj7|m7|mmaj7|m7b5|dim|dim7|aug|7#5|sus4|sus2|7sus4|6|m6|6/9|add9|madd9|9|maj9|m9|7b9|7#9|7b5|11|m11|13|5'.split('|');
            for (const c of [[64, 59, 55, 50, 45, 40], [64, 59, 55, 50, 45, 38], [62, 59, 55, 50, 43, 38], [62, 57, 55, 50, 45, 38], [62, 57, 53, 48, 43, 36]]) for (const k of [0, 3]) for (const r of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) for (const s of suf) {
                const a = lireAccord(r + s), x = positionAccord(r + s, c, k); if (!x) { l.push(`${r}${s} : rien`); continue; }
                const notes = x.cases.map((f, i) => (f == null ? null : (c[i] + k + f) % 12)).filter((v) => v != null), sons = a.degres.map((d) => (a.fondamentale + d) % 12), tenues = x.cases.filter((f) => f > 0);
                const quinte = (a.fondamentale + 7) % 12;
                if (notes.some((v) => !sons.includes(v)) || sons.some((v) => v !== quinte && !notes.includes(v)) || notes[notes.length - 1] !== a.basse || (tenues.length && Math.max(...tenues) - Math.min(...tenues) > 3)) l.push(`${r}${s} ${c} capo ${k} : ${x.cases}`);
            }
            return l;
        });
        check(!faux.length, `3 480 accords relus : chacun ne sonne que ses notes, les a toutes (sauf la quinte), la bonne basse, quatre cases au plus${faux.length ? ' — ' + faux.slice(0, 4).join(' | ') : ''}`);

        // --- À l'écran ------------------------------------------------------------------------------------------------------------------
        const poser = (accords, instrument) => page.evaluate(async ([accords, instrument]) => {
            const m = await import('/src/model/score.js'), p = m.creerPartition(instrument || 'guitare');
            p.mesures = accords.map((l) => m.creerMesure({ voix: [{ evenements: l.map((n) => m.creerEvenement({ valeur: l.length }, [m.creerNote(1, 1)], n ? { accord: n } : {})) }] }));
            window.app.editeur.remplacer(p);
        }, [accords, instrument]);
        // Un diagramme, c'est son sillet ou son numéro : on compte les ronds et les traits de la bande des étiquettes.
        const grilles = () => page.evaluate(() => { const g = window.app.page.primitives.filter((p) => p.bande); return { grilles: g.filter((p) => p.t === 'ligne' && Math.abs(p.y1 - p.y2) < 1e-6 && Math.abs(p.x1 - p.x2) > 15).length / 5, haut: window.app.page.ancrages.systemes[0].hauteur }; });
        await poser([['Am', 'G'], ['Am', 'C'], ['Coucou'], [null]]);
        const premiere = await grilles(); check(premiere.grilles === 3, `par défaut, un diagramme la première fois que l'accord paraît (${premiere.grilles})`);
        await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Affichage"]').click();
        await page.locator('#champ-diagrammes').selectOption('chaque'); check((await grilles()).grilles === 4, 'à chaque nom, si on le demande');
        await page.locator('#champ-diagrammes').selectOption('non'); const sans = await grilles(); check(sans.grilles === 0 && sans.haut < premiere.haut, 'jamais : la place est rendue');
        await page.reload(); await page.waitForFunction(() => window.app?.page); check(await page.evaluate(() => window.app.diagrammes) === 'non', 'le choix survit au rechargement');
        await page.evaluate(() => window.app.appliquerDiagrammes('chaque'));
        await poser([['F#', 'C#m7', 'Bm7b5', 'Ebm'], ['A', 'E7#9', 'G', 'C'], ['Am', 'D', 'F', 'B'], ['Ab', 'Db', 'Gb', 'Cb']]);
        const chocs = await page.evaluate(() => {
            const boites = []; let b = null;
            for (const p of window.app.page.primitives.filter((q) => q.bande)) { if (p.t === 'texte' && /^[A-G]/.test(p.s)) { b = { nom: p.s, x1: p.x, x2: p.x, y1: p.y - 10, y2: p.y }; boites.push(b); } else if (b) for (const [x, y] of p.t === 'ligne' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.t === 'rect' ? [[p.x, p.y], [p.x + p.w, p.y + p.h]] : p.pts || []) { b.x1 = Math.min(b.x1, x); b.x2 = Math.max(b.x2, x); b.y1 = Math.min(b.y1, y); b.y2 = Math.max(b.y2, y); } }
            const l = []; boites.forEach((a, i) => boites.slice(i + 1).forEach((c) => { if (Math.min(a.x2, c.x2) - Math.max(a.x1, c.x1) > 0.5 && Math.min(a.y2, c.y2) - Math.max(a.y1, c.y1) > 0.5) l.push(`${a.nom}/${c.nom}`); }));
            const s = window.app.page.ancrages.systemes; return { l, n: boites.length, dehors: boites.filter((a) => a.x2 > window.app.page.largeur || !s.some((z) => a.y1 >= z.y - 0.5 && a.y2 <= z.yPortee)).map((a) => a.nom) };
        });
        check(chocs.n === 16 && !chocs.l.length, `seize accords serrés : aucun diagramme n'en recouvre un autre (${chocs.l.join(', ')})`); check(!chocs.dehors.length, `et aucun ne sort de sa ligne ou de la feuille (${chocs.dehors})`);
        const numero = await page.evaluate(() => window.app.page.primitives.filter((p) => p.bande && p.t === 'texte' && /^\d+$/.test(p.s)).map((p) => p.s)); check(numero.includes('4') && numero.includes('6'), `loin du sillet, la case est écrite à côté (${numero})`);
        const pdf = await page.evaluate(async () => { const i = await import('/src/io/pdf.js'), un = (d) => i.preparerPdf(window.app.editeur.partition, { ...window.app.optionsPdf?.(), diagrammes: d }); const compte = (r) => JSON.stringify(r).length; return [compte(un('chaque')), compte(un('non'))]; });
        check(pdf[0] > pdf[1] * 1.05, 'le PDF les imprime aussi');
        await poser([['Am', 'G'], ['C', 'F'], [null], [null]], 'basse4'); check((await grilles()).grilles === 0, 'à la basse : les noms, sans diagramme');
        await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Affichage"]').click(); check(await page.locator('#ligne-diagrammes').isHidden(), 'et le réglage, sans objet, n\'est pas proposé');
        exiger(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }
    bilan();
})().catch((e) => { console.error(e); process.exit(1); });
