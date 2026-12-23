// LOT 3 — AFFICHAGE, troisième partie : les réglages du morceau neuf, l'unité du tempo et les boutons, sur les cinq écrans (A10, A11).
const { test, expect, contenu } = require('../_socle/appli');

const page_ = async (page, nom) => { await page.locator('#btn-reglages').click(); await page.locator(`.reglages-onglet[data-page="${nom}"]`).click(); };
const fermer = (page) => page.locator('#fenetre-reglages .btn-plein[data-fermer]').click();
const debord = (page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('.transport, header')].map((e) => (getComputedStyle(e).overflowX === 'visible' ? e.scrollWidth : 0))) - innerWidth);
const neuf = async (page) => { await page.locator('#btn-fichiers').click(); await page.locator('#popover-fichiers [data-action="nouveau"]').click(); const q = page.locator('#fenetre-dialogue .dialogue-actions button'); await page.waitForTimeout(150); if (await q.first().isVisible()) await q.last().click(); await page.waitForTimeout(150); };

test('A10 — Réglages > Nouveau : le morceau suivant en hérite, celui d\'avant ne change pas, et c\'est retenu', async ({ appli: page }) => {
    const avant = await contenu(page); await page_(page, 'Nouveau');
    await page.locator('#neuf-instrument').selectOption('basse4'); await page.locator('#neuf-signature').selectOption('6/8'); await page.locator('#neuf-tempo').fill('90'); await page.locator('#neuf-mesures').fill('12'); await page.locator('#neuf-artiste').fill('Moi'); await page.locator('#neuf-artiste').press('Tab');
    await fermer(page); expect(await contenu(page)).toEqual(avant); await neuf(page);
    const p = await contenu(page); expect(p.piste.instrument).toBe('basse4'); expect(p.mesures).toHaveLength(12); expect(p.mesures[0].signature).toMatchObject({ battements: 6, unite: 8 }); expect(p.meta).toMatchObject({ tempo: 90, artiste: 'Moi' });
    expect(p.mesures.every((m) => m.voix[0].evenements.length === 1), 'une pause par mesure').toBe(true);
    await page.reload(); await page.waitForFunction(() => window.app?.editeur); await page_(page, 'Nouveau'); expect(await page.locator('#neuf-signature').inputValue()).toBe('6/8');
    await page.locator('#neuf-tempo').fill('9999'); await page.locator('#neuf-tempo').press('Tab'); expect(+(await page.locator('#neuf-tempo').inputValue()), 'hors bornes : ramené').toBeLessThanOrEqual(400);
});
test('A10 — des réglages illisibles ne bloquent pas l\'ouverture @unique', async ({ appli: page }) => {
    for (const v of ['{', '[]', '3', '{"signature":"x","tempo":"y","mesures":-4,"instrument":"flute","artiste":{}}']) {
        await page.evaluate((v) => localStorage.setItem('tabhub.nouveau', v), v); await page.reload(); await page.waitForFunction(() => window.app?.editeur); await neuf(page); expect((await contenu(page)).mesures.length, v).toBeGreaterThan(0);
    }
});
test('A11 — l\'unité du tempo ne fait pas déborder la barre, et le champ reste utilisable', async ({ appli: page }) => {
    expect(await debord(page)).toBeLessThanOrEqual(1);
    for (const u of ['noirePointee', 'croche', 'blanche', 'noire']) { await page.evaluate((u) => window.app.editeur.definirUniteTempo(u), u); await page.waitForTimeout(60); expect(await debord(page), u).toBeLessThanOrEqual(1); const c = page.locator('#champ-tempo'); await c.scrollIntoViewIfNeeded(); expect((await c.boundingBox()).width).toBeGreaterThan(30); }
});
test('A11 — au téléphone : « Mes morceaux » en haut, « Enregistrer » dans Fichiers ; ailleurs l\'inverse', async ({ appli: page }) => {
    const tel = await page.evaluate(() => innerWidth < 500); await page.locator('#btn-fichiers').click(); await expect(page.locator('#popover-fichiers [data-action="enregistrer"]')).toBeVisible({ visible: tel });
});
test('A11 — téléphones étroits : rien ne dépasse de 320 à 430 px @unique', async ({ appli: page }) => {
    for (const l of [320, 340, 360, 375, 390, 414, 430]) { await page.setViewportSize({ width: l, height: 740 }); await page.waitForTimeout(120); expect(await debord(page), l + ' px').toBeLessThanOrEqual(1); }
});
