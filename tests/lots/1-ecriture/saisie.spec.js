// LOT 1 — ÉCRITURE, première partie : ce qu'on tape au clavier (ou clique sur la portée) est-il ce qui s'écrit ? (E1, E2, E3, E4, E8)
const { test, expect, taper, taperPose, cases, controler, lieu, contenu } = require('../_socle/appli');
const { MORCEAUX, mesuresDe, ouvrirMorceau } = require('../_socle/corpus');

const sain = async (page, ou, o) => expect(await controler(page, o), ou).toEqual([]);
const outil = (page, id) => page.locator(`#barre-outils [data-action="${id}"]`);
const neuf = (page, instrument = 'guitare') => page.evaluate((i) => window.app.editeur.nouveau(i), instrument);
/** Toutes les notes du morceau, à la suite : « corde/case ». */
const notes = (page) => page.evaluate(() => window.app.editeur.partition.mesures.flatMap((m) => m.voix[0].evenements.flatMap((e) => e.notes.map((n) => `${n.corde}/${n.frette}`))));
/** Une case de 0 à 24 : au-delà de 9 on revient sur la case pour la compléter (« 1 », « ← », « 2 »), le geste annoncé par l'appli. */
const touches = (f) => (f < 10 ? [String(f)] : [String(f)[0], 'ArrowLeft', String(f)[1], 'ArrowRight']);

test.describe('E1 — la case tapée est la case écrite', () => {
    for (const [instrument, n] of [['guitare', 6], ['basse4', 4], ['basse5', 5]]) for (let corde = 0; corde < n; corde++) {
        test(`${instrument}, corde ${corde + 1}, cases 0 à 24 @unique`, async ({ appli: page }) => {
            await neuf(page, instrument);
            await taper(page, Array(corde).fill('ArrowDown'));
            await taperPose(page, Array.from({ length: 25 }, (_, f) => touches(f)).flat());
            expect(await notes(page)).toEqual(Array.from({ length: 25 }, (_, f) => `${corde}/${f}`));
            await sain(page, 'après 25 cases');
        });
    }
    test('avance allumée : deux chiffres enchaînés au clavier font les cases 10 à 24 @unique', async ({ appli: page }) => {
        for (let f = 10; f <= 24; f++) await taper(page, ...String(f));
        expect(await notes(page)).toEqual(Array.from({ length: 15 }, (_, i) => '0/' + (i + 10)));
        await sain(page, 'cases 10 à 24 enchaînées');
    });
    test('avance automatique éteinte : deux chiffres de suite font une case, et 25 n\'existe pas @unique', async ({ appli: page }) => {
        await page.evaluate(() => { window.app.editeur.avanceAuto = false; });
        await taper(page, '1', '7'); expect((await notes(page))).toEqual(['0/17']);
        await taper(page, 'ArrowRight', '2', '5'); expect((await notes(page))[1]).toBe('0/5');
        await sain(page, 'après 17 et 25');
    });
});

test.describe('E2 — la figure choisie est la figure écrite', () => {
    const ev = (page, i) => page.evaluate((k) => { const e = window.app.editeur.partition.mesures[0].voix[0].evenements[k]; return e && { ...e.duree, notes: e.notes.map((x) => x.frette) }; }, i);
    for (const v of [1, 2, 4, 8, 16, 32]) {
        test(`figure 1/${v} choisie avant d'écrire @unique`, async ({ appli: page }) => {
            await outil(page, 'duree' + v).click();
            await taper(page, '5');
            expect(await ev(page, 0)).toEqual({ valeur: v, points: 0, nolet: null, notes: [5] });
            await sain(page, 'une note');
            if (v > 1) { await taper(page, '7'); expect(await ev(page, 1)).toEqual({ valeur: v, points: 0, nolet: null, notes: [7] }); await sain(page, 'deux notes'); }
        });
        test(`figure 1/${v} donnée à une note déjà écrite @unique`, async ({ appli: page }) => {
            await taper(page, '5', 'ArrowLeft'); await outil(page, 'duree' + v).click();
            expect(await ev(page, 0)).toEqual({ valeur: v, points: 0, nolet: null, notes: [5] });
            await sain(page, 'redimensionnée');
        });
        test(`figure 1/${v} pointée @unique`, async ({ appli: page }) => {
            await taper(page, '5', 'ArrowLeft'); await outil(page, 'duree' + v).click(); await outil(page, 'point').click();
            expect(await ev(page, 0)).toEqual({ valeur: v, points: 1, nolet: null, notes: [5] });
            if (v > 1) { await sain(page, 'pointée'); await taper(page, 'ArrowRight', '7'); expect(await ev(page, 1)).toMatchObject({ valeur: v, points: 1, notes: [7] }); await sain(page, 'la suivante aussi', { mesuresJustes: v !== 2 }); }
            else await expect(page.locator('#message'), 'une ronde pointée ne tient pas dans 4/4 : c\'est dit').toHaveText(/\S/);
        });
        test(`figure 1/${v} en triolet @unique`, async ({ appli: page }) => {
            await taper(page, '5', 'ArrowLeft'); await outil(page, 'duree' + v).click(); await outil(page, 'triolet').click();
            if (v === 32) { await expect(page.locator('#message')).toHaveText(/plus courte/); await sain(page, 'refus'); return; }
            await taper(page, '7', '8');
            for (const [i, f] of [5, 7, 8].entries()) expect(await ev(page, i)).toEqual({ valeur: 2 * v, points: 0, nolet: { dans: 3, valent: 2 }, notes: [f] });
            await sain(page, 'triolet');
        });
    }
});

test('E2 — Alt+3, le raccourci annoncé par le bouton Triolet, fait un triolet @unique', async ({ appli: page }) => {
    await expect(outil(page, 'triolet')).toHaveAttribute('title', /Alt\+3/);
    await taper(page, '5', 'ArrowLeft', 'Alt+3');
    expect((await contenu(page)).mesures[0].voix[0].evenements[0].duree.nolet).toEqual({ dans: 3, valent: 2 });
});

test.describe('E3 — accords, deux voix, piano', () => {
    test('accord de trois puis de six notes avec Maj + flèche @unique', async ({ appli: page }) => {
        await taper(page, '3', 'Shift+ArrowDown', '2', 'Shift+ArrowDown', '0');
        expect((await cases(page))[0]).toBe('0/3+1/2+2/0');
        await taper(page, ...Array(5).fill('ArrowDown'), '3', ...[2, 0, 0, 0, 3].flatMap((f) => ['Shift+ArrowUp', String(f)]));
        expect((await cases(page))[1]).toBe('0/3+1/0+2/0+3/0+4/2+5/3');
        await sain(page, 'accords');
    });
    test('deux voix : chacune garde son rythme @unique', async ({ appli: page }) => {
        await outil(page, 'duree4').click(); await taperPose(page, '1', '2', '3', '4');
        await taper(page, 'Control+Home', 'Alt+v');
        expect(await page.evaluate(() => window.app.editeur.curseur)).toMatchObject({ mesure: 0, voix: 1, evenement: 0 });
        await outil(page, 'duree2').click(); await taper(page, ...Array(5).fill('ArrowDown'), '0', '3');
        expect(await cases(page, 0, 0)).toEqual(['0/1', '0/2', '0/3', '0/4']);
        expect(await cases(page, 0, 1)).toEqual(['5/0', '5/3']);
        await sain(page, 'deux voix');
    });
    // Piano : pas de la portée -> hauteur, recalculés ici. Ligne du bas de la clé de sol = mi4 (64), de la clé de fa = sol2 (43).
    const GAMME = [0, 2, 4, 5, 7, 9, 11], DIESES = [3, 0, 4, 1, 5, 2, 6], BEMOLS = [6, 2, 5, 1, 4, 0, 3];
    const hauteur = (diatonique, armure) => { const l = ((diatonique % 7) + 7) % 7, o = Math.floor(diatonique / 7);
        return 12 * (o + 1) + GAMME[l] + (armure > 0 && DIESES.slice(0, armure).includes(l) ? 1 : 0) - (armure < 0 && BEMOLS.slice(0, -armure).includes(l) ? 1 : 0); };
    for (const armure of [0, 3, -4]) test(`piano, armure ${armure} : chaque ligne et interligne donne sa hauteur @bureau`, async ({ appli: page }) => {
        await neuf(page, 'piano'); await page.evaluate((a) => window.app.editeur.definirTonalite(a, 'majeur'), armure);
        for (const [clef, bas] of [['yPortee', 4 * 7 + 2], ['yPorteeFa', 2 * 7 + 4]]) for (let pas = -2; pas <= 10; pas++) {
            await neuf(page, 'piano'); await page.evaluate((a) => window.app.editeur.definirTonalite(a, 'majeur'), armure); await page.waitForTimeout(60);
            const p = await page.evaluate(({ clef, pas }) => { const a = window.app, s = a.page.ancrages.systemes[0], b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / a.page.largeur;
                const e = a.page.ancrages.evenements.find((x) => x.mesure === 0); return { x: b.left + (e.x + 4) * k, y: b.top + (s[clef] + (4 - pas / 2) * a.page.geo.S) * k }; }, { clef, pas });
            await page.mouse.click(p.x, p.y); await page.waitForTimeout(40);
            const ecrit = await page.evaluate(() => window.app.editeur.partition.mesures[0].voix.flatMap((v) => v.evenements.flatMap((e) => e.notes.map((n) => n.frette))));
            expect(ecrit, `${clef === 'yPortee' ? 'clé de sol' : 'clé de fa'}, ${pas} demi-interlignes au-dessus de la ligne du bas`).toEqual([hauteur(bas + pas, armure)]);
        }
        await sain(page, 'piano');
    });
});

test.describe('E4 — cliquer sur une note y place le curseur', () => {
    for (const nom of ['melodie', 'rythmes', 'accords', 'basse', 'deux_voix', 'ternaire', 'effets', 'reprises', 'signatures', 'levee', 'extremes']) test(`${nom} @bureau`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom);
        const nCordes = MORCEAUX[nom].instrument === 'guitare' ? 6 : 4, rates = [];
        for (const [iM, m] of mesuresDe(MORCEAUX[nom]).entries()) for (let iE = 0; iE < m[0].length; iE++) for (let c = 0; c < nCordes; c++) {
            const p = await lieu(page, iM, iE, c); await page.mouse.click(p.x, p.y);
            const k = await page.evaluate(() => window.app.editeur.curseur);
            if (k.mesure !== iM || k.evenement !== iE || k.corde !== c) rates.push(`mesure ${iM + 1}, n° ${iE + 1}, corde ${c + 1} → mesure ${k.mesure + 1}, n° ${k.evenement + 1}, corde ${k.corde + 1}, voix ${k.voix + 1}`);
        }
        expect(rates).toEqual([]);
        await sain(page, 'après tous les clics');
    });
});

test.describe('E8 — écrire au milieu', () => {
    for (const [nom, bouton, fenetre] of [['Rythme', '[data-action="aideRythme"]', '#fenetre-rythme'], ['Réglages', '#btn-reglages', '#fenetre-reglages'], ['Aide', '#btn-aide', '#fenetre-aide']])
        test(`fenêtre ${nom} ouverte : le clavier n'écrit pas derrière elle @unique`, async ({ appli: page }) => {
            await taper(page, '5', 'ArrowLeft'); const avant = (await contenu(page)).mesures;
            await page.locator(bouton).click(); await expect(page.locator(fenetre)).toBeVisible();
            for (const t of ['7', '3', 'r', 'Delete']) await page.keyboard.press(t);
            expect((await contenu(page)).mesures).toEqual(avant);
        });
    test('dans un silence : il se coupe, le reste ne bouge pas @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'rythmes');       // mesure 4 : soupir, croche 0/7, demi-soupir, blanche 0/5
        const autres = (await contenu(page)).mesures.slice(0, 3);
        await page.evaluate(() => window.app.editeur.placerCurseur(3, 0, 1, 0)); await outil(page, 'duree8').click(); await taper(page, '4');
        const c = await cases(page, 3); expect(c.filter((x) => x !== '_')).toEqual(['1/4', '0/7', '0/5']);
        expect((await contenu(page)).mesures.slice(0, 3)).toEqual(autres); await sain(page, 'silence coupé');
    });
    test('cliquer au milieu d\'un long silence écrit à cet endroit @bureau', async ({ appli: page }) => {
        await outil(page, 'duree4').click(); await taper(page, '1');         // une noire, puis trois temps de silence
        const p = await page.evaluate(() => { const a = window.app, e = a.page.ancrages.evenements.filter((x) => x.mesure === 0), b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / a.page.largeur;
            const d = e[1], f = e[e.length - 1]; return { x: b.left + (d.xDebut + (f.xFin - d.xDebut) * 0.7) * k, y: b.top + d.yTab * k }; });
        await page.mouse.click(p.x, p.y); await taper(page, '9');
        const c = await cases(page); expect(c.filter((x) => x !== '_'), c.join(' ')).toEqual(['0/1', '0/9']);
        expect(c.indexOf('0/9'), 'la note n\'est pas collée à la première').toBeGreaterThan(1); await sain(page, 'visée dans le silence');
    });
    test('insérer dans une mesure pleine : rien n\'est perdu, la dette se dit et se règle des deux façons @unique', async ({ appli: page }) => {
        for (const [touche, garde] of [['Alt+r', true], ['Alt+a', false]]) {
            await ouvrirMorceau(page, 'melodie');
            await page.evaluate(() => window.app.editeur.placerCurseur(0, 1, 0, 0)); await outil(page, 'duree4').click(); await taper(page, 'Enter', '7');
            expect(await cases(page, 0)).toEqual(['0/0', '0/3', '0/7', '1/1', '1/3']);
            await expect(page.locator('#message'), 'le débordement est annoncé').toHaveText(/\S/);
            await taper(page, 'Control+Home', touche); await sain(page, 'dette réglée par ' + touche);
            if (garde) expect((await notes(page)).slice(0, 5)).toEqual(['0/0', '0/3', '0/7', '1/1', '1/3']);
        }
    });
    test('écrire au bout du morceau l\'allonge sans rien réécrire @unique', async ({ appli: page }) => {
        await outil(page, 'duree4').click();
        const suite = Array.from({ length: 24 }, (_, i) => String(i % 10)); await taperPose(page, suite);
        expect(await notes(page)).toEqual(suite.map((f) => '0/' + f)); await sain(page, '24 noires');
    });
    test('effacer une note ne touche pas aux autres @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 3, 1, 0)); await taper(page, 'Delete');
        expect((await cases(page, 1)).filter((x) => x !== '_')).toEqual(['2/0', '2/2', '1/0', '1/3', '0/0', '0/1', '0/3']); await sain(page, 'effacée');
    });
});
