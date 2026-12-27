// LOT 3 — AFFICHAGE, première partie : la page, les fenêtres et les menus tiennent-ils à l'écran, sur les cinq écrans ? (A1, A2, A6, A9)
const { test, expect, taper, commande, estTelephone } = require('../_socle/appli');
const { ouvrirMorceau } = require('../_socle/corpus');

/** Ce qui cloche dans une zone : débordements, boutons hors écran, recouverts ou au texte coupé. Ce qui se fait défiler est amené à l'écran d'abord. */
const inspecter = (page, racine = 'body') => page.evaluate(async (racine) => {
    const d = [], L = innerWidth, H = innerHeight, r = document.querySelector(racine), nom = (e) => e.id || e.dataset.action || (e.getAttribute('aria-label') || e.textContent || String(e.className.baseVal ?? e.className)).trim().slice(0, 40);
    if (document.documentElement.scrollWidth > L + 1) d.push(`la page est plus large que l'écran (${document.documentElement.scrollWidth} pour ${L})`);
    if (document.documentElement.scrollHeight > H + 1 && getComputedStyle(document.documentElement).overflowY !== 'hidden' && getComputedStyle(document.body).overflowY !== 'hidden') d.push(`la page est plus haute que l'écran (${document.documentElement.scrollHeight} pour ${H})`);
    for (const e of r.querySelectorAll('button, select, input, summary')) {
        if (e.disabled || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('.invisible') || e.closest('#feuille')) continue;
        if (e.type === 'file' || !e.getClientRects().length) continue;
        e.scrollIntoView({ block: 'nearest', inline: e.closest('#barre-outils, .barre-outils, .transport') ? 'center' : 'nearest', behavior: 'instant' }); /* centré : les flèches de défilement couvrent les bords */ await new Promise((f) => requestAnimationFrame(f));
        const b = e.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue;
        if (b.left < -1 || b.right > L + 1 || b.top < -1 || b.bottom > H + 1) { d.push(`${nom(e)} : hors de l'écran (${Math.round(b.left)},${Math.round(b.top)} → ${Math.round(b.right)},${Math.round(b.bottom)})`); continue; }
        const x = b.left + b.width / 2, y = b.top + b.height / 2, dessus = document.elementFromPoint(x, y);
        if (dessus && !e.contains(dessus) && !dessus.contains(e) && !(e.labels && [...e.labels].some((l) => l.contains(dessus)))) d.push(`${nom(e)} : caché sous ${nom(dessus) || dessus.tagName}`);
        if (e.tagName === 'BUTTON' && getComputedStyle(e).textOverflow !== 'ellipsis' && ![...e.children].some((c) => getComputedStyle(c).textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 2) d.push(`${nom(e)} : texte coupé ou débordant (${e.scrollWidth} pour ${e.clientWidth})`);
    }
    return d;
}, racine);
/** Une fenêtre ouverte tient dans l'écran, et tout son contenu reste atteignable. */
const cadree = (page, sel) => page.evaluate((sel) => { const b = document.querySelector(sel).getBoundingClientRect(), d = []; if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) d.push(`${sel} sort de l'écran : ${[b.left, b.top, b.right, b.bottom].map(Math.round)} pour ${innerWidth}×${innerHeight}`); return d; }, sel);

test('A1 — la page et ses barres tiennent à l\'écran', async ({ appli: page }) => {
    expect(await inspecter(page), 'morceau vide').toEqual([]);
    await ouvrirMorceau(page, 'long'); expect(await inspecter(page), 'morceau long').toEqual([]);
});

const fichier = (a) => (page) => require('../_socle/fichiers').menu(page, a);
const bouton = (s) => async (page) => { await page.locator(s).first().click(); };
const FENETRES = {
    Réglages: ['#fenetre-reglages', bouton('#btn-reglages')], Aide: ['#fenetre-aide', bouton('#btn-aide')], Rythme: ['#fenetre-rythme', async (page) => (await commande(page, 'aideRythme')).click()],
    PDF: ['#fenetre-pdf', fichier('pdf')], Versions: ['#fenetre-versions', fichier('versions')], Nuage: ['#fenetre-nuage', (page) => page.evaluate(() => window.app.ouvrirNuage())],
    Exporter: ['#fenetre-exporter', fichier('exporter')], 'Mes morceaux': ['#fenetre-morceaux', fichier('morceaux')],
    };
for (const [nom, [sel, ouvrir]] of Object.entries(FENETRES)) test.describe(`A2 — fenêtre ${nom}`, () => {
    const lancer = async (page) => { await ouvrirMorceau(page, 'melodie'); test.skip(nom === 'Aide' && !(await page.locator('#btn-aide').isVisible()), 'raccourcis clavier : pas de bouton sur un écran tactile, c\'est voulu'); await ouvrir(page); await expect(page.locator(sel)).toBeVisible(); await page.waitForTimeout(350); };
    test('tient dans l\'écran, rien de caché ni de coupé', async ({ appli: page }) => { await lancer(page); expect(await cadree(page, sel + ' .fenetre')).toEqual([]); expect(await inspecter(page, sel)).toEqual([]); });
    test('se ferme par la croix', async ({ appli: page }) => { await lancer(page); const c = page.locator(`${sel} .fenetre-tete button, ${sel} [data-choix]`).first(); await c.click(); await expect(page.locator(sel)).toBeHidden(); });
    test('se ferme par Échap @bureau', async ({ appli: page }) => { await lancer(page); await page.keyboard.press('Escape'); await expect(page.locator(sel)).toBeHidden({ timeout: 1500 }); });
    test('se ferme en cliquant à côté', async ({ appli: page }) => { await lancer(page); const b = await page.locator(sel + ' .fenetre').boundingBox(), v = page.viewportSize();
        const p = b.y > 6 ? [v.width / 2, b.y / 2] : b.x > 6 ? [b.x / 2, v.height / 2] : null; test.skip(!p, 'la fenêtre occupe tout l\'écran : il n\'y a pas d\'à-côté'); await page.mouse.click(...p); await expect(page.locator(sel)).toBeHidden({ timeout: 1500 }); });
});

const MENUS = { Fichiers: ['#popover-fichiers', '#btn-fichiers'], Affichage: ['#groupe-mesures-ligne', '#btn-mesures-ligne-bascule'], Effets: ['.groupe-outils[data-groupe="effet"]', '.btn-effets-bascule'], Repères: ['.groupe-outils[data-groupe="repere"]', '.btn-reperes-bascule'] };
/** Au téléphone (src/ui/telephone.js) : le panneau « Affichage », et deux popovers que toucher la partition ne ferme pas, exprès — on y choisit la note suivante. */
const MENUS_TEL = { Affichage: ['#panneau-vue', '#tel-vue', 'à côté'], Effets: ['#tel-tiroir', '.tel-outil[data-tiroir="effets"]', 'son bouton'], Repères: ['#tel-tiroir', '.tel-outil[data-tiroir="reperes"]', 'son bouton'] };
for (const [nom, bureau] of Object.entries(MENUS)) test(`A2 — menu ${nom} : entier à l'écran, se referme à côté et par Échap`, async ({ appli: page }) => {
    await ouvrirMorceau(page, 'melodie'); const [sel, b, autre = 'à côté'] = ((await estTelephone(page)) && MENUS_TEL[nom]) || bureau; if (!(await page.locator(b).isVisible())) { expect(await page.locator(sel).isVisible(), 'pas replié ici : son contenu doit être visible').toBe(true); return; }
    for (const fermer of [autre, 'Échap']) {
        await page.locator(b).click(); await expect(page.locator(sel)).toBeVisible(); expect(await cadree(page, sel)).toEqual([]); expect(await inspecter(page, sel)).toEqual([]);
        if (fermer === 'Échap') await page.keyboard.press('Escape'); else if (fermer === 'son bouton') await page.locator(b).click(); else { const z = await page.locator('#zone-partition').boundingBox(), m = await page.locator(sel).boundingBox(); await page.mouse.click(z.x + 6, m.y > z.y + 40 ? z.y + 12 : z.y + z.height - 12); }
        await expect(page.locator(sel), 'fermé : ' + fermer).toBeHidden({ timeout: 1500 });
    }
});
test('A2 — menu du clic droit entier à l\'écran, même près des bords @bureau', async ({ appli: page }) => {
    await ouvrirMorceau(page, 'long'); const z = await page.locator('#zone-partition').boundingBox();
    for (const [fx, fy] of [[0.2, 0.4], [0.95, 0.9], [0.5, 0.95]]) { await page.mouse.click(z.x + z.width * fx, z.y + z.height * fy, { button: 'right' }); if (await page.locator('#menu-contextuel').isVisible()) { expect(await cadree(page, '#menu-contextuel')).toEqual([]); expect(await inspecter(page, '#menu-contextuel')).toEqual([]); await page.keyboard.press('Escape'); await expect(page.locator('#menu-contextuel')).toBeHidden(); } else expect((await page.evaluate(() => !!window.app.page))).toBe(true); }
});

test('A6 — redimensionner et tourner : le dessin suit', async ({ appli: page }) => {
    await ouvrirMorceau(page, 'long'); const v = page.viewportSize();
    const tient = () => page.evaluate(() => { const z = document.getElementById('zone-partition'), s = document.querySelector('#feuille svg').getBoundingClientRect(); return { zone: z.clientWidth, feuille: Math.round(s.width), debord: z.scrollWidth - z.clientWidth }; });
    for (const [w, h] of [[v.height, v.width], [v.width, v.height], [Math.max(320, Math.round(v.width * 0.75)), v.height], [v.width, v.height]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600); const t = await tient(); expect(t.debord, `${w}×${h} : ${JSON.stringify(t)}`).toBeLessThanOrEqual(2); expect(t.feuille, `${w}×${h} : la feuille occupe la largeur`).toBeGreaterThan(t.zone * 0.6); }
    expect(await inspecter(page), 'retour au départ').toEqual([]);
});

test('A9 — messages lisibles : dans l\'écran, texte dans le cadre', async ({ appli: page }) => {
    for (const t of ['Court', 'Aucun fichier exporté depuis 12 jours — ce travail n\'existe que dans ce navigateur. Exportez-le en .json pour le garder.', 'Exporté : Un_titre_sans_aucun_espace_et_vraiment_beaucoup_trop_long_pour_un_telephone_ou_meme_une_tablette.json']) {
        await page.evaluate((t) => window.app.message(t, 5000), t); await page.waitForTimeout(450);
        expect(await page.evaluate(() => { const m = document.getElementById('message'), b = m.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(m); const c = r.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && c.left >= b.left - 1 && c.right <= b.right + 1 && c.bottom <= b.bottom + 1; }), t).toBe(true);
    }
});
test('A9 — aperçu PDF : la page est visible et entière', async ({ appli: page }) => {
    await ouvrirMorceau(page, 'long'); await fichier('pdf')(page); await page.waitForTimeout(1200);
    const g = await page.evaluate(() => { const c = [...document.querySelectorAll('#fenetre-pdf canvas, #fenetre-pdf svg, #fenetre-pdf iframe, #fenetre-pdf img')].map((e) => ({ t: e.tagName, b: e.getBoundingClientRect() })).filter((x) => x.b.width > 100); return c.map((x) => ({ t: x.t, l: Math.round(x.b.left), r: Math.round(x.b.right), h: Math.round(x.b.height) })); });
    expect(g.length, 'une page est montrée').toBeGreaterThan(0); for (const x of g) { expect(x.l).toBeGreaterThanOrEqual(-1); expect(x.r).toBeLessThanOrEqual(page.viewportSize().width + 1); }
});
