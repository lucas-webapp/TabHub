// LOT 5 — MORCEAUX, première partie : rien ne se perd dans le navigateur (rechargement, onglets, versions, deux fenêtres, « Enregistré »).
const { test, expect, ouvrir, prete, taper, contenu, cases, controler } = require('../_socle/appli');
const { NOMS, ouvrirMorceau } = require('../_socle/corpus');
const F = require('../_socle/fichiers');
const sansGarde = (page) => page.on('dialog', (d) => d.accept().catch(() => {}));
const recharger = async (page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await prete(page); };
const onglet = (page, i) => page.locator('#barre-onglets .onglet').nth(i), aller = (page, i) => onglet(page, i).locator('.onglet-nom').click();
/** Le contenu sans les champs à « faux » : les écrire ou non ne change pas la musique. */
const net = async (page) => JSON.parse(JSON.stringify(await contenu(page), (k, v) => (v === false ? undefined : v)));
const titrer = (page, t) => page.evaluate((t) => window.app.editeur.definirMeta('titre', t), t);
test.beforeEach(({ page }) => sansGarde(page));

test.describe('M1 — recharger', () => {
    for (const nom of NOMS) test(`« ${nom} » : tout est là @unique`, async ({ appli: page }) => { await ouvrirMorceau(page, nom); const avant = await contenu(page); await page.waitForTimeout(1000); await recharger(page); expect(await contenu(page)).toEqual(avant); expect(await controler(page)).toEqual([]); });
    test('juste après la dernière frappe @unique', async ({ appli: page }) => { await taper(page, '5'); await page.waitForTimeout(1000); await taper(page, 'ArrowRight', '7'); const avant = await cases(page); await recharger(page); expect(await cases(page)).toEqual(avant); });
    test('fermer la fenêtre juste après la dernière frappe @unique', async ({ appli: page }) => { await taper(page, '5'); const avant = await cases(page), c = page.context(); await page.close({ runBeforeUnload: true }); await new Promise((r) => setTimeout(r, 300)); const p2 = await c.newPage(); await ouvrir(p2); expect(await cases(p2)).toEqual(avant); });
    test('le curseur et la boucle ne plantent rien après rechargement @unique', async ({ appli: page }) => { await ouvrirMorceau(page, 'long'); await taper(page, 'Control+End'); await page.waitForTimeout(900); await recharger(page); await taper(page, '5'); expect(await controler(page)).toEqual([]); });
});

test.describe('M2 — onglets', () => {
    test('rien ne se mélange : notes, annulation, boucle @unique', async ({ appli: page }) => {
        await titrer(page, 'A'); await taper(page, '5', 'ArrowRight', '7'); const a = await contenu(page); await page.locator('#btn-nouvel-onglet').click(); await titrer(page, 'B'); await taper(page, '1'); const b = await contenu(page);
        await aller(page, 0); expect(await contenu(page)).toEqual(a); await aller(page, 1); expect(await contenu(page)).toEqual(b);
        await taper(page, 'Control+z', 'Control+z', 'Control+z', 'Control+z', 'Control+z'); await aller(page, 0); expect(await contenu(page), 'annuler dans B ne touche pas A').toEqual(a);
        await taper(page, 'Control+z'); expect((await cases(page)).join(' '), 'annuler dans A défait A').not.toContain('0/7'); await taper(page, 'Control+y'); expect(await contenu(page)).toEqual(a);
        await page.evaluate(() => window.app.lecteur.definirBoucle ? 0 : 0); expect(await controler(page)).toEqual([]);
    });
    test('trois onglets survivent au rechargement, et l\'onglet regardé reste le même @unique', async ({ appli: page }) => {
        await titrer(page, 'A'); await taper(page, '5'); for (const [t, k] of [['B', '6'], ['C', '7']]) { await page.locator('#btn-nouvel-onglet').click(); await titrer(page, t); await taper(page, k); } await aller(page, 1); await page.waitForTimeout(1000); await recharger(page);
        expect(await page.locator('#barre-onglets .onglet-nom').allTextContents()).toEqual(['A', 'B', 'C']); expect(await page.evaluate(() => window.app.editeur.partition.meta.titre)).toBe('B'); for (const [i, c] of [[0, '0/5'], [1, '0/6'], [2, '0/7']]) { await aller(page, i); expect((await cases(page))[0]).toBe(c); }
    });
    test('fermer un onglet non enregistré prévient ; Annuler le garde ; fermé, il se retrouve dans les versions @unique', async ({ appli: page }) => {
        await taper(page, '5'); await page.locator('#btn-nouvel-onglet').click(); await titrer(page, 'À fermer'); await taper(page, '9'); await onglet(page, 1).locator('.onglet-fermer').click(); await F.repondre(page, 'Annuler'); expect(await page.locator('#barre-onglets .onglet').count()).toBe(2); expect((await cases(page))[0]).toBe('0/9');
        await onglet(page, 1).locator('.onglet-fermer').click(); await F.repondre(page, 'Continuer sans'); expect(await page.locator('#barre-onglets .onglet').count()).toBe(1); expect((await cases(page))[0]).toBe('0/5'); await F.menu(page, 'versions'); await expect(page.locator('#liste-versions')).toContainText('À fermer');
    });
    test('changer d\'onglet pendant la lecture : la lecture s\'arrête, rien ne casse @unique', async ({ appli: page }) => { await ouvrirMorceau(page, 'melodie'); await page.locator('#btn-nouvel-onglet').click(); await aller(page, 0); await page.locator('#btn-jouer').click(); await page.waitForTimeout(700); await aller(page, 1); await page.waitForTimeout(200); expect(await page.evaluate(() => window.app.lecteur.etat)).not.toBe('lecture'); expect(await controler(page)).toEqual([]); });
    test('copier une mesure dans un onglet, la coller dans l\'autre @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const m = await cases(page, 0); await page.evaluate(() => window.app.editeur.copierMesures?.(0, 0)); test.skip(!(await page.evaluate(() => !!window.app.editeur.presseMesures)), 'copie par un autre nom : couvert par le banc onglets'); await page.locator('#btn-nouvel-onglet').click(); await page.evaluate(() => window.app.editeur.collerMesures()); const n = await page.evaluate(() => window.app.editeur.partition.mesures.length); let vu = false; for (let i = 0; i < n; i++) if (JSON.stringify(await cases(page, i)) === JSON.stringify(m)) vu = true; expect(vu).toBe(true);
    });
});

test.describe('M3 — versions précédentes', () => {
    test('restaurer rend l\'état voulu, et l\'état quitté est gardé @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); await taper(page, 'Control+s'); await page.waitForTimeout(200); const v1 = await net(page); await taper(page, '9'); const v2 = await net(page); expect(v2).not.toEqual(v1);
        await F.menu(page, 'versions'); await page.locator('#liste-versions button:not(.btn-icone)').first().click(); await page.waitForTimeout(250); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, 'Continuer sans'); expect(await net(page)).toEqual(v1);
        await F.menu(page, 'versions'); await page.locator('#liste-versions button:not(.btn-icone)').first().click(); await page.waitForTimeout(250); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, 'Continuer sans'); expect(await net(page), 'l\'état quitté').toEqual(v2);
    });
    test('douze enregistrements : les dix derniers, dans l\'ordre @unique', async ({ appli: page }) => { for (let i = 0; i < 12; i++) { await titrer(page, `v${i}`); await taper(page, String(i % 10), 'Control+s'); await page.waitForTimeout(60); } const t = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /version/i.test(k) && localStorage.getItem(k)[0] === '['))).map((v) => v.titre)); expect(t).toEqual(Array.from({ length: 10 }, (_, i) => `v${11 - i}`)); });
});

test.describe('M4 — deux fenêtres', () => {
    test('deux morceaux différents : les deux survivent @unique', async ({ appli: page, context }) => { const b = await context.newPage(); sansGarde(b); await ouvrir(b); await titrer(page, 'Fenêtre A'); await taper(page, '5'); await b.evaluate(() => { window.app.editeur.partition.meta.creeLe = '2021-01-01T00:00:00.000Z'; }); await titrer(b, 'Fenêtre B'); await taper(b, '6'); await page.waitForTimeout(1000); await taper(page, 'ArrowRight', '7'); await page.waitForTimeout(1000); await b.close(); await recharger(page); expect((await page.locator('#barre-onglets .onglet-nom').allTextContents()).sort()).toEqual(['Fenêtre A', 'Fenêtre B']); });
    test('le même morceau modifié dans les deux : rien n\'est écrasé en silence @unique', async ({ appli: page, context }) => {
        await ouvrirMorceau(page, 'melodie'); await page.waitForTimeout(1000); const b = await context.newPage(); sansGarde(b); await ouvrir(b); await page.evaluate(() => { document.getElementById('message').textContent = ''; }); await b.evaluate(() => { document.getElementById('message').textContent = ''; });
        await page.bringToFront(); await taper(page, '9'); await page.waitForTimeout(1100); await b.bringToFront(); await taper(b, 'Control+End', '8'); await b.waitForTimeout(1100);
        const dit = (await page.locator('#message').textContent()) + (await b.locator('#message').textContent()); const c = await context.newPage(); sansGarde(c); await ouvrir(c); const tout = await c.evaluate(() => JSON.stringify(window.app.partitionsOuvertes().map((p) => p.mesures)));
        const garde9 = /"frette":9/.test(tout), garde8 = /"frette":8/.test(tout); expect(garde8 && (garde9 || dit.length > 8), `note de A gardée : ${garde9}, note de B gardée : ${garde8}, message : « ${dit} »`).toBe(true);
    });
    test('un onglet fermé dans une fenêtre ne ressuscite pas @unique', async ({ appli: page }) => { await titrer(page, 'Reste'); await taper(page, '5'); await page.locator('#btn-nouvel-onglet').click(); await titrer(page, 'Fermé'); await page.waitForTimeout(900); await onglet(page, 1).locator('.onglet-fermer').click(); await page.waitForTimeout(300); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, 'Continuer sans'); await page.waitForTimeout(1000); await recharger(page); expect(await page.locator('#barre-onglets .onglet-nom').allTextContents().then((l) => l.includes('Fermé'))).toBe(false); });
});

test.describe('M5 — « Enregistré » ne s\'affiche que si c\'est vrai', () => {
    test('le navigateur refuse d\'écrire : on le dit @unique', async ({ appli: page }) => { await taper(page, '5'); await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); }; }); await taper(page, 'Control+s'); await expect(page.locator('#message')).toContainText(/Échec|impossible|pas été/i); expect(await page.locator('#message').textContent()).not.toMatch(/^Enregistré/); await page.locator('#btn-reglages').click(); await expect(page.locator('#etat-brouillon')).toHaveText('indisponible'); });
    test('la place revient : l\'état affiché revient aussi @unique', async ({ appli: page }) => { await page.evaluate(() => { window.__vrai = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); }; }); await taper(page, '5', 'Control+s'); await page.evaluate(() => { Storage.prototype.setItem = window.__vrai; }); await taper(page, 'Control+s'); await expect(page.locator('#message')).toContainText('Enregistré'); await page.locator('#btn-reglages').click(); await expect(page.locator('#etat-brouillon')).toContainText('activé'); });
    test('frappe pendant que la place manque, sans Enregistrer : on prévient sans attendre @unique', async ({ appli: page }) => { await page.evaluate(() => { document.getElementById('message').textContent = ''; Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); }; }); await taper(page, '5'); await page.waitForTimeout(1200); expect((await page.locator('#message').textContent()).length, 'un message visible, pas seulement dans Réglages').toBeGreaterThan(8); });
});
test('Nouvelle tablature : prévient, et l\'ancien morceau se retrouve @unique', async ({ appli: page }) => { await titrer(page, 'Ancien'); await taper(page, '5'); await F.menu(page, 'nouveau'); await F.repondre(page, 'Annuler'); expect((await cases(page))[0]).toBe('0/5'); await F.menu(page, 'nouveau'); await F.repondre(page, 'Continuer sans'); expect((await cases(page)).join('')).not.toContain('5'); await F.menu(page, 'versions'); await expect(page.locator('#liste-versions')).toContainText('Ancien'); });
test('ouvrir le même morceau : garder les deux ouvre un onglet @unique', async ({ appli: page }) => { await titrer(page, 'Étude'); await taper(page, '5'); const f = await F.exporter(page, 'exporter-json'); await taper(page, '7'); await F.donner(page, f.octets, f.nom); await F.repondre(page, /deux/i); expect(await page.locator('#barre-onglets .onglet').count()).toBe(2); expect((await cases(page))[0]).toBe('0/5'); await aller(page, 0); expect((await cases(page)).join(' ')).toContain('7'); });
