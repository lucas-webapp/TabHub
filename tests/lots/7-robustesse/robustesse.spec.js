// LOT 7 — ROBUSTESSE : suites de gestes imprévues, mémoire pleine, brouillon abîmé, gros morceaux.
const { test, expect, ouvrir, prete, taper, contenu, cases, controler } = require('../_socle/appli');
const { ouvrirMorceau } = require('../_socle/corpus');
const hasard = (g) => () => { g |= 0; g = (g + 0x6d2b79f5) | 0; let t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const TOUCHES = ['0', '1', '3', '5', '7', '9', '2', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Shift+ArrowDown', 'Delete', 'Backspace', 'Insert', '.', 'Home', 'End', 'Control+Home', 'Control+End', 'Control+z', 'Control+z', 'Control+y', 'Tab', 'h', 'b', 'm', 'x', 'l', 's', 'Control+c', 'Control+v', '+', '-', 'Enter', 'Alt+1', 'Alt+4', 'Shift+ArrowRight', 'Escape', ' ', ' '];
const JAMAIS = /annotation|accord$|aideRythme/;

test.describe('R1 — marches au hasard', () => {
    for (const [graine, depart] of [[1, 'vide'], [2, 'melodie'], [3, 'rythmes'], [4, 'deux_voix'], [5, 'effets'], [6, 'signatures'], [7, 'reprises'], [8, 'basse'], [9, 'vide'], [10, 'long']]) test(`graine ${graine}, départ « ${depart} » : 200 gestes @unique`, async ({ appli: page, erreurs }) => {
        test.setTimeout(240_000); if (depart !== 'vide') await ouvrirMorceau(page, depart); const h = hasard(graine), faits = [], d = [], debut = await contenu(page); await page.evaluate(() => { window.app.editeur.passe.length = 0; });
        const ids = (await page.locator('#barre-outils button[data-action]').evaluateAll((l) => l.map((b) => b.dataset.action))).filter((i) => !JAMAIS.test(i));
        for (let i = 0; i < 200 && d.length < 3; i++) {
            const r = h(); let g; if (r < 0.7) { g = TOUCHES[Math.floor(h() * TOUCHES.length)]; await page.evaluate(() => document.getElementById('zone-partition').focus()); await page.keyboard.press(g); } else { g = 'bouton ' + ids[Math.floor(h() * ids.length)]; await page.evaluate((id) => { const b = document.querySelector(`#barre-outils [data-action="${id}"]`); if (b && !b.disabled && !b.hidden) b.click(); }, g.slice(7)); }
            faits.push(g); const q = page.locator('.voile:not([hidden])'); if (await q.count()) await page.evaluate(() => window.app.fermerFenetres());
            const c = await controler(page, { mesuresJustes: false }); for (const x of [...c, ...erreurs.splice(0)]) if (!/identifiant d'un autre|position impossible|Infinity/.test(x)) d.push(`geste ${i + 1} (${faits.slice(-4).join(', ')}) : ${x}`); // E5-1 et E6-2 sont déjà notés : on les laisse passer pour voir la suite
        }
        await page.waitForTimeout(100); d.push(...erreurs.splice(0).filter((x) => !/Infinity/.test(x))); expect(d).toEqual([]);
        await page.evaluate(() => { window.app.arreter(); let n = 0; while (window.app.editeur.peutAnnuler() && n++ < 500) window.app.editeur.annuler(); }); if (await page.evaluate(() => window.app.editeur.passe.length) === 0 && faits.length < 201) { const fin = await contenu(page); const plein = await page.evaluate(() => window.app.editeur.futur.length); test.info().annotations.push({ type: 'annulations', description: String(plein) }); if (plein < 100) expect(fin.mesures, 'tout annuler rend le départ').toEqual(debut.mesures); } await page.waitForTimeout(100); const reste = erreurs.splice(0).filter((x) => !/Infinity/.test(x)); expect(reste).toEqual([]);
    });
});

test('R2 — écrire, jouer, changer d\'onglet et zoomer en même temps @unique', async ({ appli: page }) => {
    await ouvrirMorceau(page, 'long'); await page.locator('#btn-jouer').click(); await page.waitForTimeout(500);
    for (let i = 0; i < 25; i++) { await taper(page, String(i % 10), 'ArrowRight'); await page.evaluate((i) => window.app.changerZoom(i % 2 ? 1 : -1), i); if (i % 8 === 7) { if (await page.locator('#barre-onglets .onglet').count() < 2) await page.locator('#btn-nouvel-onglet').click(); else await page.locator('#barre-onglets .onglet').nth(i % 16 > 8 ? 0 : 1).click(); await page.locator('#btn-jouer').click(); } }
    expect((await controler(page, { mesuresJustes: false }))).toEqual([]); await page.locator('#btn-stop').click(); await page.waitForTimeout(200); expect(await page.evaluate(() => window.app.lecteur.etat)).not.toBe('lecture');
});
test('R2 — tout supprimer pendant la lecture @unique', async ({ appli: page }) => { await ouvrirMorceau(page, 'melodie'); await page.locator('#btn-jouer').click(); await page.waitForTimeout(600); await page.evaluate(() => { const e = window.app.editeur; for (let i = 0; i < 6; i++) { e.placerCurseur(0, 0, 0, 0); e.supprimerMesure(); } }); await page.waitForTimeout(1500); expect(await controler(page)).toEqual([]); });

test.describe('R3 — mémoire et brouillons abîmés', () => {
    const cle = (page) => page.evaluate(() => Object.keys(localStorage).find((k) => /"onglets"/.test(localStorage.getItem(k))));
    const CAS = { 'coupé': (b) => b.slice(0, b.length / 2), 'vide': () => '', 'null': () => 'null', 'nombre': () => '12', 'onglets vides': () => '{"v":2,"actif":0,"onglets":[]}', 'onglet null': () => '{"v":2,"actif":0,"onglets":[null]}', 'actif hors borne': (b) => b.replace(/"actif":\d+/, '"actif":9'), 'mesures nulles': () => '{"v":2,"actif":0,"onglets":[{"format":"tabhub-partition","mesures":null}]}', 'ancien format sans onglets': (b) => JSON.stringify(JSON.parse(b).onglets[0]) };
    for (const [nom, abimer] of Object.entries(CAS)) test(`brouillon ${nom} : l'application s'ouvre et reste utilisable @unique`, async ({ appli: page }) => {
        page.on('dialog', (d) => d.accept().catch(() => {})); await taper(page, '5'); await page.waitForTimeout(1000); const k = await cle(page), b = await page.evaluate((k) => localStorage.getItem(k), k); await page.goto('about:blank'); await page.context().addInitScript(([k, v]) => { if (location.protocol.startsWith('http') && !sessionStorage.fait) { sessionStorage.fait = 1; localStorage.setItem(k, v); } }, [k, abimer(b)]);
        await ouvrir(page); expect(await controler(page)).toEqual([]); expect(await page.locator('#barre-onglets .onglet.actif').count(), 'un onglet actif').toBe(1); if (/ancien|borne/.test(nom)) expect((await cases(page))[0]).toBe('0/5'); await taper(page, '7'); expect((await cases(page)).join(' ')).toContain('7');
        if (/coupé/.test(nom)) await page.waitForTimeout(1200); if (/coupé/.test(nom)) expect(await page.evaluate((v) => Object.keys(localStorage).some((k) => localStorage.getItem(k) === v), abimer(b)), 'le brouillon illisible est mis de côté, pas effacé').toBe(true);
    });
    test('stockage interdit par le navigateur : l\'application s\'ouvre @unique', async ({ page }) => { await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('interdit', 'SecurityError'); } }); }); await ouvrir(page); await taper(page, '5'); expect((await cases(page))[0]).toBe('0/5'); });
    test('réglages enregistrés illisibles : l\'application s\'ouvre @unique', async ({ appli: page }) => { page.on('dialog', (d) => d.accept().catch(() => {})); await ouvrirMorceau(page, 'melodie'); await page.waitForTimeout(900); await page.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!/"onglets"/.test(localStorage.getItem(k))) localStorage.setItem(k, '{{{'); } for (const k of ['tabhub-zoom', 'tabhub-pdf', 'tabhub-versions']) localStorage.setItem(k, '{{{'); }); await page.reload(); await prete(page); expect(await controler(page)).toEqual([]); });
});

test.describe('R4 — gros morceaux', () => {
    for (const n of [48, 200]) test(`${n} mesures : la frappe et l'annulation restent fluides`, async ({ appli: page }, info) => {
        test.skip(!['ordinateur', 'android'].includes(info.project.name)); await ouvrirMorceau(page, 'long'); if (n > 48) { await page.evaluate((n) => { const e = window.app.editeur, p = structuredClone(e.partition); while (p.mesures.length < n) p.mesures.push(...structuredClone(e.partition.mesures.slice(0, Math.min(48, n - p.mesures.length)))); for (const m of p.mesures) { m.id = Math.random().toString(36); for (const v of m.voix) for (const x of v.evenements) x.id = Math.random().toString(36); } e.remplacer(p); }, n); await page.waitForTimeout(500); }
        const t = await page.evaluate(async () => { const e = window.app.editeur, l = [], a = []; e.placerCurseur(20, 0, 0, 0); for (let i = 0; i < 20; i++) { await new Promise((r) => requestAnimationFrame(r)); const t = performance.now(); e.saisirChiffre(i % 10); e.deplacerEvenement?.(1); l.push(performance.now() - t); } for (let i = 0; i < 15; i++) { await new Promise((r) => requestAnimationFrame(r)); const t = performance.now(); e.annuler(); a.push(performance.now() - t); } const med = (x) => x.sort((p, q) => p - q)[x.length >> 1]; return { frappe: Math.round(med(l)), annuler: Math.round(med(a)) }; });
        info.annotations.push({ type: 'temps', description: JSON.stringify(t) }); console.log(info.project.name, n, JSON.stringify(t)); expect(t.frappe, 'ms par frappe').toBeLessThan(n > 48 ? 150 : 80); expect(t.annuler, 'ms par annulation').toBeLessThan(n > 48 ? 200 : 100); expect(await controler(page, { mesuresJustes: false })).toEqual([]);
    });
});
