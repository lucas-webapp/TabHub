// LOT 4 — FICHIERS, seconde partie : lâcher des fichiers sur la fenêtre, exporter une sélection ou un dossier, retrouver ses dossiers ailleurs (F7, F8).
const fs = require('fs');
const { test, expect, contenu } = require('../_socle/appli');
const { ouvrirMorceau } = require('../_socle/corpus');
const F = require('../_socle/fichiers');

/** Lâche des fichiers sur la partition, comme depuis le bureau. */
const lacher = async (page, ...l) => {
    const d = await page.evaluateHandle((l) => { const t = new DataTransfer(); for (const [nom, type, texte] of l) t.items.add(new File([texte], nom, { type })); return t; }, l);
    await page.dispatchEvent('#zone-partition', 'dragover', { dataTransfer: d }); const annonce = await page.evaluate(() => document.body.classList.contains('depot'));
    await page.dispatchEvent('#zone-partition', 'drop', { dataTransfer: d }); await page.waitForTimeout(400); return annonce;
};
const json = async (page) => (await F.exporter(page, 'exporter-json')).octets.toString();
const telecharger = async (page, geste) => { const t = page.waitForEvent('download'); await geste(); return JSON.parse(fs.readFileSync(await (await t).path(), 'utf8')); };
/** Trois morceaux rangés : deux dans « Cours/Blues », un hors dossier. */
const preparer = (page) => page.evaluate(async () => {
    const M = await import('/src/model/score.js'), app = window.app, ids = [];
    for (const [i, titre] of ['Alpha', 'Beta', 'Gamma'].entries()) {
        const p = M.creerPartition(); p.meta.titre = titre; p.meta.creeLe = new Date(1.7e12 + i * 1000).toISOString(); Object.assign(p.mesures[0].voix[0].evenements[0], { silence: false, notes: [M.creerNote(0, i + 3)] });
        await app._rangerPartition(p); ids.push(app.bibliotheque.fiches().find((f) => f.titre === titre).id);
    }
    app.rangement.creer('Cours/Blues'); app.rangement.deplacer(ids.slice(0, 2), 'Cours/Blues'); return ids;
});

test.describe('F7 — lâcher un fichier sur la fenêtre', () => {
    test('un morceau lâché s\'ouvre à l\'identique ; un fichier quelconque ne change rien @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'sept_huit_322'); const avant = await contenu(page), t = await json(page);
        await page.evaluate(() => window.app.editeur.nouveau('guitare'));
        expect(await lacher(page, ['riff.json', 'application/json', t]), 'la fenêtre annonce qu\'on peut lâcher').toBe(true);
        const q = page.locator('#fenetre-dialogue .dialogue-actions button'); if (await q.first().isVisible()) await q.last().click(); await page.waitForTimeout(200);
        expect((await contenu(page)).mesures).toEqual(avant.mesures); expect(await page.evaluate(() => document.body.classList.contains('depot'))).toBe(false);
        await lacher(page, ['photo.png', 'image/png', 'xx']); await expect(page.locator('#message')).toHaveText(/\S/); expect((await contenu(page)).mesures).toEqual(avant.mesures);
    });
    test('un texte glissé n\'est pas un fichier : rien ne se passe @unique', async ({ appli: page }) => {
        const vu = await page.evaluate(() => { const t = new DataTransfer(); t.setData('text/plain', 'bonjour'); const e = new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true }); document.getElementById('zone-partition').dispatchEvent(e); return e.defaultPrevented; });
        expect(vu).toBe(false);
    });
});

test.describe('F8 — exporter une partie, et retrouver ses dossiers', () => {
    test('un dossier exporté d\'un geste : ses morceaux et leur rangement, rien d\'autre @unique', async ({ appli: page }) => {
        const ids = await preparer(page); await page.locator('#btn-fichiers').click(); await page.locator('#popover-fichiers [data-action="morceaux"]').click();
        const s = await telecharger(page, () => page.evaluate((l) => window.app.exporterPlusieurs(l), ids.slice(0, 2)));
        expect(s.morceaux.map((m) => m.meta.titre).sort()).toEqual(['Alpha', 'Beta']); expect(s.dossiers).toEqual({ [ids[0]]: 'Cours/Blues', [ids[1]]: 'Cours/Blues' });
    });
    test('sauvegarde complète relue sur un ordinateur vide : morceaux ET dossiers reviennent ; relue deux fois, rien ne double @unique', async ({ appli: page, browser }) => {
        await preparer(page); const s = await telecharger(page, () => F.menu(page, 'tout-exporter')); expect(s.morceaux).toHaveLength(3);
        const autre = await (await browser.newContext()).newPage(); await autre.goto(page.url()); await autre.waitForFunction(() => window.app?.editeur);
        const etat = () => autre.evaluate(() => window.app.bibliotheque.fiches().filter((f) => !f.supprimeLe && /Alpha|Beta|Gamma/.test(f.titre)).map((f) => f.titre + ' : ' + window.app.rangement.dossierDe(f.id)).sort());
        for (let i = 0; i < 2; i++) { await F.donner(autre, JSON.stringify(s), 'sauvegarde.json'); await autre.waitForTimeout(300); expect(await etat(), 'lecture ' + (i + 1)).toEqual(['Alpha : Cours/Blues', 'Beta : Cours/Blues', 'Gamma : ']); }
        await autre.context().close();
    });
    test('des dossiers bizarres dans le fichier ne cassent rien @unique', async ({ appli: page }) => {
        await preparer(page); const s = await telecharger(page, () => F.menu(page, 'tout-exporter')); await page.evaluate(() => { localStorage.clear(); });
        for (const dossiers of [null, 3, [], 'x', { a: 1 }, Object.fromEntries(s.morceaux.map((m, i) => [Object.keys(s.dossiers)[i] || 'z', { x: 1 }]))]) { await F.donner(page, JSON.stringify({ ...s, dossiers }), 'sauvegarde.json'); await page.waitForTimeout(150); }
        expect(await page.evaluate(() => window.app.bibliotheque.fiches().filter((f) => !f.supprimeLe && /^(Alpha|Beta|Gamma)$/.test(f.titre)).length)).toBe(3);
    });
});
test('F8 — sélection, « Nouveau dossier… » puis Annuler : la sélection reste, et sert encore @unique', async ({ appli: page }) => {
    const pannes = []; page.on('pageerror', (e) => pannes.push(e.message)); await preparer(page); await page.locator('#btn-morceaux').click();
    await page.locator('#morceaux-selection').click(); const l = page.locator('.morceau-ligne', { hasText: 'Gamma' }).first(); await l.click(); await page.locator('#morceaux-choix-deplacer').click(); await page.locator('#menu-morceau button', { hasText: 'Nouveau dossier' }).click(); await page.locator('#fenetre-dialogue button', { hasText: 'Annuler' }).click();
    await expect(page.locator('#morceaux-choix-nombre')).toHaveText('1 choisi'); await l.click(); await expect(page.locator('#morceaux-choix-nombre')).toHaveText('0 choisi'); expect(pannes).toEqual([]);
});
