// LOT 1 — ÉCRITURE, troisième partie : de vrais morceaux écrits AU CLAVIER dans chaque famille de mesure (E9), et ce qui les entoure (E10 à E13).
// Le corpus « par signature » passe aussi, tout seul, dans les lots son, affichage et fichiers.
const { test, expect, taper, controler, contenu } = require('../_socle/appli');
const { MORCEAUX, PAR_SIGNATURE, mesuresDe, ouvrirMorceau } = require('../_socle/corpus');

const sain = async (page, ou, o) => expect(await controler(page, o), ou).toEqual([]);
const outil = (page, id) => page.locator(`#barre-outils [data-action="${id}"]`);
const liste = (page) => page.locator('select[aria-label="Signature rythmique"]');
const ecrit = (page) => page.evaluate(() => window.app.editeur.partition.mesures.map((m) => m.voix[0].evenements.map((e) => `${e.duree.valeur}${e.duree.points ? '.' : ''}${e.duree.nolet ? `(${e.duree.nolet.dans}:${e.duree.nolet.valent})` : ''}:${e.silence ? 'r' : e.notes.map((n) => n.corde + '/' + n.frette).sort().join('+')}`).join(' ')));
const compact = (e) => `${e.valeur}${e.point ? '.' : ''}:${e.notes.length ? e.notes.map((n) => n.corde + '/' + n.frette).sort().join('+') : 'r'}`;
/** Les ligatures dessinées de la mesure, en nombre de notes par groupe — relevées par le moteur lui-même. */
const ligatures = (page, i) => page.evaluate(async (i) => {
    const L = await import('/src/engine/layout.js'), M = await import('/src/model/score.js'), D = await import('/src/model/duration.js'), p = window.app.editeur.partition;
    return L.grouperLigatures(p.mesures[i].voix[0].evenements.map((ref) => ({ ref, crochets: D.crochetsDe(ref.duree.valeur), estSilence: ref.silence })), M.signatureEffective(p, i)).map((g) => g.length).join('+');
}, i);

/** Choisit la signature dans la liste, ou l'écrit dans « Autre… ». */
async function signature(page, { battements, unite, groupes }) {
    const nom = `${battements}/${unite}${groupes ? ` (${groupes.join('+')})` : ''}`;
    if (await liste(page).locator(`option[value="${nom}"]`).count()) { await liste(page).selectOption(nom); return; }
    await liste(page).selectOption('autre');
    await page.locator('#fenetre-dialogue input').fill(groupes ? `${groupes.join('+')}/${unite}` : `${battements}/${unite}`);
    await page.locator('#fenetre-dialogue [data-choix="__ok"]').click(); await page.waitForTimeout(80);
}

/** Écrit un morceau comme on le fait : la figure, la corde, la case — l'avance fait le reste. */
async function ecrireAuClavier(page, nom) {
    let corde = 0;
    for (const voix of mesuresDe(MORCEAUX[nom])) for (const e of voix[0]) {
        for (const n of e.notes) {
            if (n.corde !== corde) { await taper(page, Array(Math.abs(n.corde - corde)).fill(n.corde > corde ? 'ArrowDown' : 'ArrowUp')); corde = n.corde; }
            await taper(page, String(n.frette), 'ArrowLeft');
        }
        await outil(page, 'duree' + e.valeur).click();
        const point = await page.evaluate(() => !!window.app.editeur.evenementCourant().duree.points);
        if (point !== e.point) await taper(page, '.');
        await taper(page, 'ArrowRight');
    }
}

test.describe('E9 — un morceau de chaque famille, écrit au clavier', () => {
    for (const nom of PAR_SIGNATURE.filter((n) => !MORCEAUX[n].champs[0].levee)) test(`« ${nom} » : ce qu'on tape est ce qui s'écrit @unique`, async ({ appli: page }) => {
        test.setTimeout(120_000);
        const s = MORCEAUX[nom].champs[0].signature, voulu = mesuresDe(MORCEAUX[nom]).map((v) => v[0].map(compact).join(' '));
        await signature(page, s); await ecrireAuClavier(page, nom);
        expect((await ecrit(page)).slice(0, voulu.length)).toEqual(voulu);
        await sain(page, 'morceau écrit');
        expect((await contenu(page)).mesures[0].signature).toEqual(s);
    });
});

test.describe('E10 — les croches se groupent selon la mesure', () => {
    for (const [s, attendu] of [['2/4', '2+2'], ['3/4', '2+2+2'], ['4/4', '2+2+2+2'], ['5/4', '2+2+2+2+2'], ['7/4', '2+2+2+2+2+2+2'], ['2/2', '2+2+2+2'], ['3/2', '2+2+2+2+2+2'], ['3/8', '3'], ['6/8', '3+3'], ['9/8', '3+3+3'], ['12/8', '3+3+3+3'],
        ['5/8', '3+2'], ['2+3/8', '2+3'], ['7/8', '2+2+3'], ['3+2+2/8', '3+2+2'], ['2+3+2/8', '2+3+2'], ['8/8', '3+3+2'], ['10/8', '3+3+2+2'], ['11/8', '3+3+3+2'], ['2+2+2+3/8', '2+2+2+3']]) test(`${s} : ${attendu} @unique`, async ({ appli: page }) => {
        const [haut, bas] = s.split('/'), g = haut.split('+').map(Number), battements = g.reduce((a, b) => a + b, 0);
        await signature(page, { battements, unite: +bas, ...(g.length > 1 ? { groupes: g } : {}) });
        await taper(page, Array.from({ length: battements * 8 / bas }, (_, i) => String(i % 7 + 3)));
        expect(await ligatures(page, 0)).toBe(attendu); await sain(page, s);
        // Une mesure vide n'a qu'UNE pause, quelle que soit la signature.
        const pauses = await page.evaluate(() => { const m = window.app.page.ancrages.mesures[2]; return window.app.page.primitives.filter((p) => p.t === 'glyphe' && /silence/i.test(p.nom || '') && p.x > m.x && p.x < m.xFin && p.y > m.yPortee - 5 && p.y < m.yPortee + 60).map((p) => p.nom); });
        expect(pauses).toHaveLength(1);
    });
    test('changer de signature en cours de morceau, puis revenir @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const avant = JSON.stringify((await contenu(page)).mesures);
        await page.evaluate(() => window.app.editeur.placerCurseur(3, 0, 0, 0)); await signature(page, { battements: 7, unite: 8, groupes: [3, 2, 2] });
        expect((await contenu(page)).mesures[3].signature).toEqual({ battements: 7, unite: 8, groupes: [3, 2, 2] }); await sain(page, '7/8 en mesure 4', { mesuresJustes: false });
        await taper(page, 'Control+z'); expect(JSON.stringify((await contenu(page)).mesures)).toBe(avant);
    });
    test('« Autre… » : une saisie incomprise le dit et ne change rien, Échap aussi @unique', async ({ appli: page }) => {
        for (const t of ['bonjour', '7', '7/9', '0/8', '40/8', '3+2/8 2+2']) {
            await liste(page).selectOption('autre'); await page.locator('#fenetre-dialogue input').fill(t); await page.locator('#fenetre-dialogue [data-choix="__ok"]').click();
            await expect(page.locator('#message'), t).toHaveText(/non comprise/); expect(await liste(page).inputValue(), t).toBe('4/4');
        }
        await liste(page).selectOption('autre'); await page.keyboard.press('Escape'); await page.waitForTimeout(80); expect(await liste(page).inputValue()).toBe('4/4');
        await signature(page, { battements: 11, unite: 8 }); expect(await liste(page).inputValue(), 'une signature hors liste s\'affiche quand même').toBe('11/8');
    });
    test('« Ternaire » disparaît là où il ne fait rien @unique', async ({ appli: page }) => {
        for (const [b, u, vu] of [[4, 4, true], [6, 8, false], [7, 8, false], [3, 4, true]]) { await signature(page, { battements: b, unite: u }); expect(await outil(page, 'ternaire').isVisible(), `${b}/${u}`).toBe(vu); }
        await outil(page, 'ternaire').click(); await signature(page, { battements: 6, unite: 8 }); expect(await outil(page, 'ternaire').isVisible(), 'allumé : il reste, pour pouvoir l\'éteindre').toBe(true);
    });
});

test.describe('E11 — n-olets', () => {
    for (const [nom, figure, voulu] of [['Duolet', '4.', '8(2:3)'], ['Quintolet', '4', '16(5:4)'], ['Sextolet', '4', '16(6:4)'], ['Septolet', '4', '16(7:4)'], ['Quintolet', '2', '8(5:4)'], ['Sextolet', '2', '8(6:4)']]) test(`${nom} sur une ${figure} : posé, rempli, défait @unique`, async ({ appli: page }) => {
        const n = +/\((\d)/.exec(voulu)[1]; if (nom === 'Duolet') await signature(page, { battements: 6, unite: 8 });
        await taper(page, '5', 'ArrowLeft'); await outil(page, 'duree' + parseInt(figure, 10)).click(); if (figure.endsWith('.')) await taper(page, '.');
        const avant = await ecrit(page);
        await page.evaluate(() => { window.app.choisirNolet(); }); await page.locator('#fenetre-dialogue button', { hasText: nom }).click(); await page.waitForTimeout(80);
        await taper(page, Array.from({ length: n - 1 }, (_, i) => String(i + 3)));
        expect((await ecrit(page))[0].split(' ').slice(0, n).map((x) => x.split(':0/')[0])).toEqual(Array(n).fill(voulu)); await sain(page, nom);
        await page.evaluate(() => { const e = window.app.editeur; e.placerCurseur(0, 0, 0, 0); }); await outil(page, 'triolet').click();
        expect((await ecrit(page))[0].split(' ')[0]).toBe(avant[0].split(' ')[0]); await sain(page, nom + ' défait');
    });
    test('en 6/8, le bouton « 3 » fait un duolet d\'une noire pointée @unique', async ({ appli: page }) => {
        await signature(page, { battements: 6, unite: 8 }); await taper(page, '5', 'ArrowLeft'); await outil(page, 'duree4').click(); await taper(page, '.'); await outil(page, 'triolet').click();
        expect((await ecrit(page))[0]).toMatch(/^8\(2:3\):0\/5 8\(2:3\):r/); await sain(page, 'duolet');
    });
});

test.describe('E12 — la figure du tempo', () => {
    const choisir = async (page, t) => { await page.locator('#btn-unite-tempo').click(); await page.locator('#menu-morceau button', { hasText: t }).first().click(); await page.waitForTimeout(80); };
    test('noire pointée = 60 : même vitesse, autre nombre, gardé au fichier @unique', async ({ appli: page }) => {
        await signature(page, { battements: 6, unite: 8 }); await choisir(page, 'Noire pointée'); const champ = page.locator('#champ-tempo');
        expect(await champ.inputValue()).toBe('80'); expect((await contenu(page)).meta.tempo).toBe(120);
        for (const v of [60, 63, 101]) { await champ.fill(String(v)); await champ.press('Enter'); expect((await contenu(page)).meta.tempo, v).toBe(v * 1.5); expect(await champ.inputValue()).toBe(String(v)); }
        const relu = await page.evaluate(async () => { const M = await import('/src/model/score.js'); return M.normaliser(JSON.parse(JSON.stringify(window.app.editeur.partition))).meta; });
        expect(relu).toMatchObject({ tempo: 151.5, uniteTempo: 'noirePointee' });
        const xml = await page.evaluate(async () => String((await import('/src/io/musicxml.js')).genererMusicXML(window.app.editeur.partition)));
        expect(xml.replace(/\s+/g, '')).toMatch(/<beat-unit>quarter<\/beat-unit><beat-unit-dot\/?>(<\/beat-unit-dot>)?<per-minute>101<\/per-minute>/);
        await taper(page, 'Control+z', 'Control+z', 'Control+z'); await choisir(page, /^Noire =/); expect((await contenu(page)).meta.uniteTempo).toBeUndefined();
    });
});

test.describe('E13 — répéter une mesure', () => {
    test('Ctrl+D répète la mesure juste après, sans emporter ce qui tient à sa place @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'reprises'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0)); const avant = await ecrit(page);
        await taper(page, 'Control+d'); const apres = await ecrit(page), m = (await contenu(page)).mesures;
        expect(apres).toEqual([avant[0], avant[1], avant[1], avant[2], avant[3]]); expect([m[1].repriseFin, m[2].repriseFin]).toEqual([false, true]); await sain(page, 'répétée');
        await taper(page, 'Control+z'); expect(await ecrit(page)).toEqual(avant);
        await ouvrirMorceau(page, 'levee'); await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 0, 0)); await taper(page, 'Control+d'); await expect(page.locator('#message')).toHaveText(/levée/); await sain(page, 'levée');
    });
});

test.describe('E14 — la feuille reste lisible, et les mesures neuves ont la bonne taille', () => {
    for (const instrument of ['guitare', 'piano']) test(`${instrument} : le numéro de mesure ne passe pas derrière une note aiguë @unique`, async ({ appli: page }) => {
        await page.evaluate((i) => { const e = window.app.editeur; e.nouveau(i); }, instrument); await signature(page, { battements: 6, unite: 8 });
        for (const f of instrument === 'piano' ? [84, 91, 96] : [8, 12, 17, 22]) {
            const c = await page.evaluate((f) => {
                const e = window.app.editeur; for (const m of e.partition.mesures.slice(0, 3)) { const n = m.voix[0].evenements[0]; n.silence = false; n.notes = [{ corde: 0, frette: f }]; } e.prevenir('edition'); window.app.dessiner();
                const l = [...document.querySelectorAll('#feuille svg text')].filter((t) => /^[123]$/.test(t.textContent)).filter((t) => /sans-serif/.test(t.getAttribute('font-family') || getComputedStyle(t).fontFamily)).map((t) => t.getBoundingClientRect());
                const traces = [...document.querySelectorAll('#feuille svg path, #feuille svg polygon, #feuille svg line, #feuille svg ellipse, #feuille svg use')].map((x) => x.getBoundingClientRect()).filter((r) => r.width < 60 && r.height < 80);
                return { n: l.length, touches: l.filter((a) => traces.some((b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top + a.height * 0.25 < b.bottom && a.bottom - a.height * 0.25 > b.top)).length };
            }, f);
            expect(c.n, 'numéros trouvés').toBeGreaterThan(0); expect(c.touches, `note ${f}`).toBe(0);
        }
    });
    for (const [b, u] of [[2, 4], [5, 4], [6, 8], [7, 8], [3, 2]]) test(`mesures ajoutées en ${b}/${u} : au bout, avant la première, en série @unique`, async ({ appli: page }) => {
        await signature(page, { battements: b, unite: u });
        await page.evaluate(() => { const e = window.app.editeur; e.placerCurseur(3, 0, 0, 0); e.ajouterMesure(true, 3); e.placerCurseur(0, 0, 0, 0); e.ajouterMesure(false); e.placerCurseur(7, 0, 0, 0); });
        await taper(page, 'ArrowRight', 'ArrowRight'); const p = await contenu(page);
        expect(p.mesures.length).toBeGreaterThanOrEqual(8); expect(p.mesures[0].signature).toMatchObject({ battements: b, unite: u }); expect(p.mesures[1].signature).toBeNull(); await sain(page, 'mesures neuves');
    });
    test('« 2 », flèche, « 4 » tapés d\'une traite : deux notes, pas une case 24 @unique', async ({ appli: page }) => {
        await taper(page, '2', 'ArrowLeft', 'ArrowRight', '4'); expect((await ecrit(page))[0].split(' ').slice(0, 2)).toEqual(['8:0/2', '8:0/4']);
        await taper(page, '1', '2'); expect((await ecrit(page))[0].split(' ')[2], 'sans autre geste entre deux, c\'est toujours une case').toBe('8:0/12');
    });
    test('une mesure qui déborde se règle en raccourcissant la note @unique', async ({ appli: page }) => {
        await outil(page, 'duree2').click(); await taper(page, '.', '5', '3'); await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 1, 0)); expect(await page.evaluate(() => window.app.editeur.ecartMesure()), 'elle déborde').toBeGreaterThan(0);
        await outil(page, 'duree4').click(); await taper(page, '.'); expect(await page.evaluate(() => window.app.editeur.ecartMesure())).toBe(0); await sain(page, 'réglée');
    });
});
