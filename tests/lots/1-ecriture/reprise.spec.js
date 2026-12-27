// LOT 1 — REPRENDRE APRÈS UNE ERREUR (27/12 : « lorsque je fais des erreurs, il reste très compliqué de reprendre l'écriture d'une mesure sans tout
// casser »). Les erreurs qu'on fait vraiment, corrigées par les gestes qui viennent à l'esprit ; la mesure reste juste, et un seul Ctrl+Z rend l'état d'avant.
const { test, expect, taper: touches, controler } = require('../_socle/appli');

/** Des touches, et des figures choisies au bouton : « f8 » la croche, « f16 » la double. */
async function taper(page, ...l) {
    for (const t of l) { const f = /^f(\d+)$/.exec(t); if (f) { await page.locator(`#barre-outils [data-action="duree${f[1]}"]`).click(); await page.waitForTimeout(60); } else await touches(page, t); }
}

/** La première mesure en clair : « > » le curseur, « corde/case:figure », « r » un silence. */
const lire = (page) => page.evaluate(() => { const e = window.app.editeur, c = e.curseur; return e.partition.mesures[0].voix[0].evenements.map((v, k) => (c.mesure === 0 && k === c.evenement ? '>' : '') + (v.notes.length ? v.notes.map((n) => `${n.corde}/${n.frette}`).join('+') : 'r') + ':' + v.duree.valeur + (v.duree.points ? '.' : '')).join(' '); });
const message = (page) => page.evaluate(() => { const m = document.querySelector('.message.visible'); return m ? m.innerText : ''; });
const neuf = (page) => page.evaluate(() => { const e = window.app.editeur; e.nouveau('guitare'); e.placerCurseur(0, 0, 2, 0); });
/** Fait le geste, vérifie le résultat, puis qu'Annuler rend exactement l'état d'avant, et Rétablir celui d'après. */
async function geste(page, faire, attendu) {
    const avant = (await lire(page)).replace('>', ''); await faire(); expect(await lire(page)).toBe(attendu); expect(await controler(page)).toEqual([]);
    await taper(page, 'Control+z'); expect((await lire(page)).replace('>', ''), 'Annuler').toBe(avant); await taper(page, 'Control+y'); expect((await lire(page)).replace('>', ''), 'Rétablir').toBe(attendu.replace('>', ''));
}
/** Le lasso, à la souris, du temps `a` au temps `z`, autour de la corde du milieu. `y` : décalage en interlignes de tablature. */
async function lasso(page, a, z, { haut = -0.45, bas = 0.45, corde = 2 } = {}) {
    const r = await page.evaluate(([a, z]) => { const P = window.app.page, e = P.ancrages.evenements.filter((x) => x.mesure === 0), f = document.querySelector('#feuille svg').getBoundingClientRect(), k = f.width / P.largeur; return { x1: f.left + e[a].x * k - 10, x2: f.left + e[z].x * k + 10, y: f.top + e[a].yTab * k, st: P.geo.ST * k }; }, [a, z]);
    await page.mouse.move(r.x1, r.y + (corde + haut) * r.st); await page.mouse.down(); await page.mouse.move((r.x1 + r.x2) / 2, r.y + corde * r.st, { steps: 4 }); await page.mouse.move(r.x2, r.y + (corde + bas) * r.st, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(80);
}
const choisies = (page) => page.evaluate(() => window.app.selectionNotes.size);

test.describe('R1 — reprendre d\'ici', () => {
    test('à la touche : le début reste, la suite se vide, et l\'on réécrit @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7', '5', '7', '5', '7', 'Home', 'ArrowRight', 'ArrowRight');
        expect(await lire(page)).toBe('2/5:8 2/7:8 >2/5:8 2/7:8 2/5:8 2/7:8 r:4');
        await geste(page, () => taper(page, 'Shift+Delete'), '2/5:8 2/7:8 >r:4 r:2'); await page.evaluate(() => window.app.editeur.placerCurseur(0, 2, 2, 0));
        await taper(page, 'f4', '.', '3', 'f8', '4'); expect(await lire(page)).toBe('2/5:8 2/7:8 2/3:4. 2/4:8 >r:4'); expect(await controler(page)).toEqual([]);
    });
    test('au bouton, et au clic droit @unique', async ({ appli: page }) => {
        for (const par of ['bouton', 'clic droit']) {
            await neuf(page); await taper(page, 'f8', '5', '7', '5', '7', 'Home', 'ArrowRight');
            if (par === 'bouton') { const b = page.locator('#barre-outils [data-action="viderSuite"]'); if (!(await b.isVisible())) await page.locator('.btn-reperes-bascule').click(); await b.click(); }
            else { await page.evaluate(() => { const b = window.app.ancreDeLaNote().getBoundingClientRect(); window.app.ouvrirMenuContextuel({ clientX: b.left + 4, clientY: b.top + 2, preventDefault() {}, stopPropagation() {} }); }); await page.waitForTimeout(450); await page.locator('#menu-contextuel button', { hasText: 'Reprendre d\'ici' }).click(); }
            await page.waitForTimeout(80); expect(await lire(page), par).toBe('2/5:8 >r:8 r:4 r:2'); expect(await controler(page)).toEqual([]);
        }
    });
    test('rien à vider : c\'est dit, et rien ne bouge @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7'); const avant = await lire(page); await taper(page, 'Shift+Delete'); expect(await lire(page)).toBe(avant); expect(await message(page)).toMatch(/plus de note après/i);
    });
    test('une mesure qui déborde retombe juste @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f4', '5', '7', '5', '7', 'Control+Home', 'f2'); expect((await controler(page)).length, 'elle déborde').toBeGreaterThan(0); expect(await message(page)).toMatch(/déborde/);
        await taper(page, 'ArrowRight', 'Shift+Delete'); expect(await lire(page)).toBe('2/5:2 >r:2'); expect(await controler(page)).toEqual([]); expect(await message(page), 'l\'avis s\'en va').not.toMatch(/déborde/);
    });
    test('proposé quand on réécrit par-dessus avec une autre figure @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f16', '5', '7', '5', '7', 'Home', 'f8', '3'); const b = page.locator('.message.visible button', { hasText: 'Vider la suite' }); await expect(b).toBeVisible(); await b.click(); await page.waitForTimeout(80);
        expect((await lire(page)).split(' ').filter((x) => !/r:/.test(x)), 'il ne reste que la note réécrite').toEqual(['2/3:8']); expect(await controler(page)).toEqual([]);
    });
});

test.describe('R2 — effacer, retirer', () => {
    test('effacer une note d\'une mesure rouge la rend juste @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f4', '5', '7', '5', '7', 'Control+Home', 'f2', 'ArrowRight', 'Delete'); expect((await lire(page)).replace('>', '')).toBe('2/5:2 2/5:4 2/7:4'); expect(await controler(page)).toEqual([]);
    });
    test('Suppr sur un silence en trop : on propose de le retirer @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', 'r', '7', 'ArrowLeft', 'ArrowLeft', 'Delete'); const b = page.locator('.message.visible button', { hasText: 'Le retirer' }); await expect(b).toBeVisible();
        await b.click(); await page.waitForTimeout(80); expect((await lire(page)).replace('>', '')).toMatch(/^2\/5:8 2\/7:8 r/); expect(await controler(page)).toEqual([]);
    });
    test('retirer deux notes de suite ne laisse qu\'un silence à la fin @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7', '5', '7', '5', '7', 'Home', 'Control+Delete', 'Control+Delete'); expect(await lire(page)).toBe('>2/5:8 2/7:8 2/5:8 2/7:8 r:2'); expect(await controler(page)).toEqual([]);
    });
});

test.describe('R3 — la bonne case sur la mauvaise corde', () => {
    test('Alt+↓ et Alt+↑, juste après la frappe ou sur une note @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7'); await geste(page, () => taper(page, 'Alt+ArrowDown'), '2/5:8 3/7:8 >r:4 r:2'); await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 2, 0));
        await geste(page, () => taper(page, 'Alt+ArrowUp'), '>1/5:8 3/7:8 r:4 r:2'); await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 1, 0));
        await taper(page, 'Alt+ArrowUp', 'Alt+ArrowUp'); expect(await lire(page)).toBe('>0/5:8 3/7:8 r:4 r:2'); expect(await message(page)).toMatch(/Pas de corde plus aiguë/);
    });
    test('un lasso descend d\'une corde, d\'un bloc ; une corde déjà prise arrête tout @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7', '5'); await lasso(page, 0, 1); expect(await choisies(page)).toBe(2); await geste(page, () => taper(page, 'Alt+ArrowDown'), (await lire(page)).replace('2/5:8 2/7:8', '3/5:8 3/7:8'));
        await neuf(page); await page.evaluate(async () => { const M = await import('/src/model/score.js'), e = window.app.editeur; e.partition.mesures[0].voix[0].evenements[0] = M.creerEvenement({ valeur: 1 }, [M.creerNote(2, 5), M.creerNote(3, 5)]); e.prevenir('document'); e.placerCurseur(0, 0, 2, 0); });
        await taper(page, 'Alt+ArrowDown'); expect(await message(page)).toMatch(/déjà une note sur cette corde/); expect(await lire(page)).toBe('>2/5+3/5:1');
    });
});

test.describe('R4 — le lasso', () => {
    for (const par of ['clavier', 'bouton']) test(`quatre croches en doubles, au ${par} : d'un seul tenant, le vide après @unique`, async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7', '5', '7'); await lasso(page, 0, 3); expect(await choisies(page)).toBe(4);
        if (par === 'bouton') await page.locator('#barre-outils [data-action="duree16"]').click(); else await page.keyboard.press('-');
        await page.waitForTimeout(80); expect((await lire(page)).replace('>', '')).toMatch(/^2\/5:16 2\/7:16 2\/5:16 2\/7:16 r/); expect(await controler(page)).toEqual([]);
        await taper(page, 'Control+z'); expect((await lire(page)).replace('>', '')).toBe('2/5:8 2/7:8 2/5:8 2/7:8 r:2');
    });
    test('Suppr vide le passage et place le curseur au début du trou @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7', '5', '7'); await lasso(page, 1, 2); await taper(page, 'Delete'); expect(await lire(page)).toMatch(/^2\/5:8 >r/); await taper(page, '3', '4'); expect((await lire(page)).replace('>', '')).toBe('2/5:8 2/3:8 2/4:8 2/7:8 r:2'); expect(await controler(page)).toEqual([]);
    });
    test('parti juste au-dessus d\'une note, le trait sélectionne : il n\'étire plus la note @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7', '5', '7'); const avant = (await lire(page)).replace('>', ''); await lasso(page, 0, 3, { haut: -0.9, bas: 0.3 }); expect((await lire(page)).replace('>', '')).toBe(avant); expect(await choisies(page)).toBe(4);
    });
    test('ouvrir un autre morceau oublie les notes choisies dans le précédent @unique', async ({ appli: page }) => {
        await neuf(page); await taper(page, 'f8', '5', '7'); await lasso(page, 0, 1); expect(await choisies(page)).toBe(2); await neuf(page); expect(await choisies(page)).toBe(0);
    });
});
