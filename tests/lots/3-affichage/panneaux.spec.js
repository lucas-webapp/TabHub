// LOT 3 — AFFICHAGE, quatrième partie : les panneaux posés à côté de leur bouton (ui/panneau.js) — tempo, métronome, signature, questions sur
// place, effets du clic droit — sur les cinq écrans (A12).
const { test, expect, contenu, taper, choisirSignature, controler, commande, affiche, estTelephone } = require('../_socle/appli');

const etroit = (page) => page.viewportSize().width <= 720;
const panneau = (page) => page.locator('.panneau');
const ouvreTempo = (page) => page.locator(etroit(page) ? '#champ-tempo' : '#btn-unite-tempo').click();
const OUVRIR = {
    Tempo: ouvreTempo, Métronome: (p) => p.locator('#btn-metronome-options').click(), Signature: async (p) => (await commande(p, 'signature')).click(),
    'Aller à': (p) => p.evaluate(() => { window.app.allerAUneMesure(); }), Reprises: (p) => p.evaluate(() => { window.app.demanderNbFois(); }),
    'Ajouter des mesures': (p) => p.evaluate(() => { window.app.ajouterDesMesures(); }), 'N-olet': (p) => p.evaluate(() => { window.app.choisirNolet(); }), Annotation: async (p) => (await commande(p, 'annotation')).click(), 'Nom d\'accord': async (p) => (await commande(p, 'accord')).click(),
};
const bords = (page) => page.evaluate(() => { const p = document.querySelector('.panneau'), b = p.getBoundingClientRect(), c = p.querySelector('.panneau-corps');
    return { dedans: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, large: c.scrollWidth - c.clientWidth, page: document.documentElement.scrollWidth - innerWidth, feuille: p.classList.contains('panneau-feuille'), bas: innerHeight - b.bottom,
        coupes: [...p.querySelectorAll('button')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent) }; });

for (const [nom, ouvre] of Object.entries(OUVRIR)) test(`A12 — ${nom} : entier à l'écran, se ferme par Échap, à côté et par son bouton, sans rien changer`, async ({ appli: page }) => {
    
    await taper(page, '5'); const avant = JSON.stringify(await contenu(page)), curseur = () => page.evaluate(() => JSON.stringify(window.app.editeur.curseur)), c = await curseur();
    for (const fermer of ['Échap', 'à côté', 'bouton']) {
        await ouvre(page); await expect(panneau(page)).toHaveCount(1); await page.waitForTimeout(60);
        const b = await bords(page); expect(b).toMatchObject({ dedans: true, coupes: [] }); expect(b.large).toBeLessThanOrEqual(0); expect(b.page).toBeLessThanOrEqual(0); expect(b.feuille).toBe(etroit(page)); if (b.feuille) expect(b.bas).toBeLessThan(12);
        if (fermer === 'Échap') await page.keyboard.press('Escape'); else if (fermer === 'bouton') await page.locator('.panneau :is(.panneau-ok, .panneau-croix)').click();
        else { const z = await page.locator('#zone-partition').boundingBox(), m = await panneau(page).boundingBox(); await page.mouse.click(z.x + 10, m.y > z.y + 30 ? z.y + 14 : m.y > 30 ? 14 : z.y + z.height - 10); }
        await expect(panneau(page), fermer).toHaveCount(0); expect(await page.evaluate(() => document.querySelectorAll('.panneau-fond').length)).toBe(0);
    }
    expect(JSON.stringify(await contenu(page))).toBe(avant); expect(await curseur(), 'le clic à côté n\'a pas bougé le curseur').toBe(c);
    await taper(page, 'ArrowRight', '7'); expect(JSON.stringify(await contenu(page)), 'le clavier revient à la partition').not.toBe(avant);
});
test('A12 — un seul panneau à la fois ; son bouton le referme ; les touches n\'écrivent pas derrière @bureau', async ({ appli: page }) => {
    await page.evaluate(() => { document.getElementById('btn-signature').click(); document.getElementById('btn-metronome-options').click(); }); await expect(panneau(page)).toHaveCount(1); await expect(page.locator('#panneau-metronome')).toBeVisible();
    const avant = JSON.stringify(await contenu(page)); await page.keyboard.press('7'); await page.keyboard.press('Delete'); await page.keyboard.press('Control+z'); expect(JSON.stringify(await contenu(page))).toBe(avant);
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement.closest('.panneau')), 'le focus reste dans le panneau').toBe(true); }
    await page.evaluate(() => document.getElementById('btn-metronome-options').click()); await expect(panneau(page)).toHaveCount(0);
});
test('A12 — tempo : − et +, taper, figure et vitesse, un seul retour en arrière', async ({ appli: page }) => {
    const meta = async () => (await contenu(page)).meta, champ = page.locator('#panneau-tempo input'); await ouvreTempo(page);
    await page.locator('[aria-label="Tempo plus 5"]').click(); await page.locator('[aria-label="Tempo moins 1"]').click(); expect((await meta()).tempo).toBe(124); await expect(page.locator('#champ-tempo')).toHaveValue('124');
    await champ.fill('90'); await champ.press('Enter'); expect((await meta()).tempo).toBe(90); await champ.fill('abc'); await champ.press('Enter'); expect((await meta()).tempo).toBe(90); await champ.fill('9999'); await champ.press('Enter'); expect((await meta()).tempo).toBe(400);
    await page.locator('#panneau-tempo [data-valeur="noirePointee"]').click(); await champ.fill('80'); await champ.press('Enter'); expect(await meta()).toMatchObject({ tempo: 120, uniteTempo: 'noirePointee' });
    // Quatre appuis à 500 ms : 120 à la figure choisie, donc 180 à la noire. L'horloge est remplacée : la machine qui teste peut hoqueter.
    await page.evaluate(() => { const b = document.querySelector('.panneau-taper'), vrai = performance.now; let t = 1e6; performance.now = () => t; for (let i = 0; i < 4; i++) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); t += 500; } t += 5000; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); performance.now = vrai; });
    expect((await meta()).tempo).toBe(180); await expect(champ, 'après une longue pause, on recommence à compter').toHaveValue('120');
    await page.locator('#panneau-tempo [data-valeur="50"]').click(); expect(await page.evaluate(() => window.app.lecteur.vitesse)).toBe(0.5); await expect(page.locator('#panneau-tempo .panneau-aide')).toHaveText(/On entend 60.*écrit à 120/); expect((await meta()).tempo).toBe(180);
    await page.locator('.panneau .panneau-ok').click(); await expect(page.locator('#champ-tempo')).toHaveClass(/ralenti/);
});
test('A12 — métronome : le panneau, la barre et les Réglages disent la même chose', async ({ appli: page }) => {
    await page.locator('#btn-metronome-options').click(); const p = page.locator('#panneau-metronome');
    await p.locator('[aria-label="Pendant la lecture"]').click(); await p.locator('[aria-label="Clic aussi sur les croches"]').click(); await p.locator('[data-valeur="2"]').click(); await p.locator('input').fill('35');
    const etat = () => page.evaluate(() => { const l = window.app.lecteur; return [l.metronomeActif, l.metronomeSubdivision, l.decompteActif, l.mesuresDecompte, l.volumeMetronome]; }); expect(await etat()).toEqual([true, true, true, 2, 35]);
    await page.locator('.panneau .panneau-ok').click(); await expect(page.locator('#btn-metronome')).toHaveClass(/actif/); await expect(page.locator('#btn-metronome-options')).toHaveClass(/actif/);
    await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Son"]').click(); await expect(page.locator('#champ-volume-metronome')).toHaveValue('35');
    await page.reload(); await page.waitForFunction(() => window.app?.editeur); expect(await etat(), 'retenu au rechargement').toEqual([true, true, true, 2, 35]);
    await page.locator('#btn-metronome-options').click(); await expect(p.locator('[data-valeur="2"]')).toHaveClass(/actif/); await p.locator('[data-valeur="0"]').click(); expect((await etat())[2]).toBe(false);
});
test('A12 — signature : la grille, puis le découpage d\'un toucher', async ({ appli: page }) => {
    const sig = async () => (await contenu(page)).mesures[0].signature; await (await commande(page, 'signature')).click(); const p = page.locator('#panneau-signature'); await expect(p.locator('[data-valeur="4/4"]')).toHaveClass(/actif/); await expect(p.locator('.panneau-decoupages')).toHaveCount(0);
    for (const [s, n] of [['5/8', 2], ['7/8', 3], ['8/8', 4], ['10/8', 7], ['11/8', 9], ['9/8', 5]]) {
        await p.locator(`.panneau-signatures [data-valeur="${s}"]`).click(); const d = p.locator('.panneau-decoupages button'); await expect(d, s).toHaveCount(n); await expect(p.locator('.panneau-decoupages .actif'), s + ' : le découpage d\'usage est allumé').toHaveCount(1); expect(await sig()).toEqual({ battements: parseInt(s, 10), unite: 8 });
        for (const t of await d.allTextContents()) expect(t.split('+').reduce((a, b) => a + +b, 0)).toBe(parseInt(s, 10)); expect((await bords(page)).dedans).toBe(true);
    }
    await p.locator('[data-valeur="7/8"]').click(); await p.locator('[data-valeur="3+2+2"]').click(); expect(await sig()).toEqual({ battements: 7, unite: 8, groupes: [3, 2, 2] }); await p.locator('[data-valeur="2+2+3"]').click(); expect(await sig(), 'le découpage d\'usage ne s\'écrit pas').toEqual({ battements: 7, unite: 8 });
    await page.locator('.panneau .panneau-ok').click(); await expect(await affiche(page, 'signature')).toHaveText('7/8'); await choisirSignature(page, { battements: 3, unite: 4 }); await expect(await affiche(page, 'signature')).toHaveText('3/4'); expect(await controler(page)).toEqual([]);
});
test('A12 — questions sur place : − et +, Entrée, et n-olet défait', async ({ appli: page }) => {
    await page.evaluate(() => { window.app.ajouterDesMesures(); }); await page.locator('.panneau-champ').fill('2'); await page.locator('[aria-label="Un de plus"]').click(); await page.locator('.panneau-valider').click(); await expect(panneau(page)).toHaveCount(0); const n = (await contenu(page)).mesures.length; expect(n).toBe(7);
    await page.evaluate(() => { window.app.allerAUneMesure(); }); await page.locator('.panneau-champ').fill('6'); for (let i = 0; i < 4; i++) await page.locator('[aria-label="Un de plus"]').click(); await expect(page.locator('.panneau-champ'), 'jamais au-delà de la dernière').toHaveValue('7'); await page.locator('.panneau-champ').press('Enter'); expect(await page.evaluate(() => window.app.editeur.curseur.mesure)).toBe(6);
    await page.evaluate(() => { const e = window.app.editeur; e.placerCurseur(0, 0, 0, 0); e.saisirChiffre(5); e.placerCurseur(0, 0, 0, 0); window.app.dessiner(); window.app.choisirNolet(); }); await panneau(page).locator('button', { hasText: 'Quintolet' }).click(); expect((await contenu(page)).mesures[0].voix[0].evenements[0].duree.nolet).toMatchObject({ dans: 5 });
    await page.evaluate(() => { window.app.choisirNolet(); }); await expect(panneau(page).locator('.actif')).toHaveText(/Quintolet/); await panneau(page).locator('button', { hasText: 'Aucun' }).click(); expect((await contenu(page)).mesures[0].voix[0].evenements[0].duree.nolet ?? null).toBeNull(); expect(await controler(page)).toEqual([]);
});
test('A12 — effets en tête du menu du clic droit : posés, montrés, et le menu reste ouvert', async ({ appli: page }) => {
    await page.evaluate(() => { const e = window.app.editeur; e.saisirChiffre(5); e.placerCurseur(0, 0, 0, 0); window.app.dessiner(); });
    const ouvrir = () => page.evaluate(() => { const a = window.app.ancreDeLaNote(), b = a.getBoundingClientRect(); window.app.ouvrirMenuContextuel({ clientX: b.left + 4, clientY: b.top + 2, preventDefault() {}, stopPropagation() {} }); }), e = (id) => page.locator(`#menu-contextuel [data-effet="${id}"]`);
    if (await estTelephone(page)) {   // au téléphone le menu est court : il renvoie au popover, où les mêmes effets se posent à la suite
        const effets = page.locator('#menu-contextuel button', { hasText: 'Effets…' }), t = (id) => page.locator(`#tel-tiroir [data-action="${id}"]`);
        await ouvrir(); await expect(page.locator('.rangee-effets')).toHaveCount(0); await page.waitForTimeout(450); await effets.click(); await expect(page.locator('#tel-tiroir .tel-tuile')).toHaveCount(14);
        await t('palmMute').click(); await t('accent').click(); for (const id of ['palmMute', 'accent']) await expect(t(id)).toHaveClass(/actif/); await t('accent').click(); await expect(t('accent')).not.toHaveClass(/actif/); await expect(page.locator('#tel-tiroir')).toBeVisible();
        await page.keyboard.press('Escape'); await expect(page.locator('#tel-tiroir')).toBeHidden(); expect(await controler(page)).toEqual([]);
        await page.evaluate(() => window.app.editeur.placerCurseur(2, 0, 0, 0)); await page.waitForTimeout(100); await ouvrir(); await expect(effets, 'rien à poser sur un silence').toHaveCount(0); return;
    }
    await ouvrir(); await expect(page.locator('.rangee-effets button')).toHaveCount(14); await page.waitForTimeout(450); await e('palmMute').click(); await e('accent').click(); await expect(page.locator('#menu-contextuel')).toBeVisible(); for (const id of ['palmMute', 'accent']) await expect(e(id)).toHaveClass(/actif/);
    await e('accent').click(); await expect(e('accent')).not.toHaveClass(/actif/); await page.keyboard.press('Escape'); await expect(page.locator('#menu-contextuel')).toBeHidden(); expect(await controler(page)).toEqual([]);
    await page.evaluate(() => window.app.editeur.placerCurseur(2, 0, 0, 0)); await page.waitForTimeout(100); await ouvrir(); await expect(page.locator('.rangee-effets'), 'rien à poser sur un silence').toHaveCount(0);
});

test.describe('A13 — la tonalité', () => {
    const p = (page) => page.locator('#panneau-tonalite'), lue = (page, i = 0) => page.evaluate((i) => { const m = window.app.editeur.partition.mesures[i]; return m.armure === null ? null : `${m.armure}|${m.mode}`; }, i);
    test('trente tonalités rangées par note, celle du morceau allumée, un seul geste pour changer', async ({ appli: page }) => {
        await expect(await affiche(page, 'tonalite')).toHaveText('CM'); await (await commande(page, 'tonalite')).click(); const b = p(page).locator('[data-valeur]'); expect(await b.count()).toBe(30);
        for (const mode of ['Majeures', 'Mineures']) { const g = p(page).locator(`[role="group"][aria-label="${mode}"]`), l = await g.locator('button').evaluateAll((l) => l.map((x) => ({ n: x.firstChild.textContent, x: Math.round(x.getBoundingClientRect().left), y: Math.round(x.getBoundingClientRect().top) }))), nat = l.filter((x) => /^[A-G]m?$/.test(x.n));
            expect(nat.map((x) => x.n[0]).join('')).toBe('CDEFGAB'); expect(new Set(nat.map((x) => x.y)).size, 'sur une ligne').toBe(1); for (const x of l) expect(x.x, `${x.n} dans la colonne de sa note`).toBe(nat.find((n) => n.n[0] === x.n[0]).x); }
        await expect(p(page).locator('[data-valeur="0|majeur"]')).toHaveClass(/actif/); await p(page).locator('[data-valeur="-3|mineur"]').click(); expect(await lue(page)).toBe('-3|mineur'); await expect(p(page), 'il reste ouvert, pour comparer').toBeVisible();
        await expect(p(page).locator('.panneau-tonalite-ici')).toHaveText(/C mineur.*do mineur.*3 bémols à la clé : B E A/); await expect(await affiche(page, 'tonalite')).toHaveText('Cm'); await expect(p(page).locator('.panneau-segment.actif')).toHaveCount(1);
        await p(page).locator('button', { hasText: 'Relative' }).click(); expect(await lue(page)).toBe('-3|majeur'); await page.keyboard.press('Escape'); await expect(p(page)).toBeHidden(); await page.locator('#btn-annuler').click(); expect(await lue(page), 'Annuler défait un choix').toBe('-3|mineur'); expect(await controler(page)).toEqual([]);
    });
    test('un changement au milieu du morceau : posé là, puis retiré', async ({ appli: page }) => {
        await page.evaluate(() => { const e = window.app.editeur; e.ajouterMesure(); e.ajouterMesure(); e.placerCurseur(1, 0, 0, 0); }); await (await commande(page, 'tonalite')).click(); await expect(p(page)).toContainText('À partir de la mesure 2'); await expect(p(page).locator('button', { hasText: 'Retirer' })).toHaveCount(0);
        await p(page).locator('[data-valeur="2|majeur"]').click(); expect([await lue(page, 0), await lue(page, 1), await lue(page, 2)]).toEqual(['0|majeur', '2|majeur', null]); await p(page).locator('button', { hasText: 'Retirer ce changement' }).click(); expect(await lue(page, 1)).toBeNull(); await expect(await affiche(page, 'tonalite')).toHaveText('CM'); expect(await controler(page)).toEqual([]);
    });
    test('tout tient à l\'écran, et chaque case se touche au doigt', async ({ appli: page }) => {
        await (await commande(page, 'tonalite')).click(); const r = await p(page).evaluate((e) => { const b = e.getBoundingClientRect(); return { dehors: b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight, deborde: e.scrollWidth > e.clientWidth + 1, petites: matchMedia('(pointer: coarse)').matches ? [...e.querySelectorAll('[data-valeur]')].filter((x) => x.getBoundingClientRect().height < 40).length : 0, coupes: [...e.querySelectorAll('[data-valeur]')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent) }; });
        expect(r).toEqual({ dehors: false, deborde: false, petites: 0, coupes: [] });
    });
});
