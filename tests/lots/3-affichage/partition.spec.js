// LOT 3 — AFFICHAGE, seconde partie : la partition dessinée (A3, A4, A5, A7, A8). Mesuré sur le SVG réellement affiché.
const { test, expect, taper, controler } = require('../_socle/appli');
const { NOMS, ouvrirMorceau } = require('../_socle/corpus');
const { graver } = require('../_socle/gravure');


for (const nom of NOMS) test(`A3, A4 — « ${nom} » : rien ne se recouvre, rien ne manque, rien ne sort`, async ({ appli: page }) => { await ouvrirMorceau(page, nom); expect(await graver(page)).toEqual([]); expect(await controler(page)).toEqual([]); });

test.describe('A5 — zooms et réglages d\'affichage', () => {
    test('tous les zooms', async ({ appli: page }) => {
        test.setTimeout(150_000); const d = [];
        for (const nom of ['rythmes', 'effets', 'long']) { await ouvrirMorceau(page, nom); for (const sens of [-1, 1]) for (let i = 0, avant = null; i < 14; i++) { await page.evaluate((s) => window.app.changerZoom(s), sens); await page.waitForTimeout(120); const S = await page.evaluate(() => window.app.page.geo.S); if (S === avant) break; avant = S; for (const x of await graver(page)) d.push(`${nom}, interligne ${S} : ${x}`); } }
        expect(d.slice(0, 15)).toEqual([]);
    });
    test('toutes les mesures par ligne', async ({ appli: page }) => {
        test.setTimeout(120_000); const d = [];
        for (const nom of ['rythmes', 'extremes', 'long']) { await ouvrirMorceau(page, nom); for (const v of await page.evaluate(() => window.app.boutonsMesuresLigne.map((x) => x.valeur))) { await page.evaluate((v) => window.app.boutonsMesuresLigne.find((x) => x.valeur === v).el.click(), v); await page.waitForTimeout(150); for (const x of await graver(page)) d.push(`${nom}, ${v || 'auto'} par ligne : ${x}`); } }
        expect(d.slice(0, 15)).toEqual([]);
    });
    test('espacements et chiffres poussés à bout', async ({ appli: page }) => {
        test.setTimeout(120_000); const d = [];
        for (const [quoi, o] of [['serré, grands chiffres', { ecartLignes: 1.6, chiffres: 'grande', numeros: 'lignes' }], ['aéré, petits chiffres', { ecartLignes: 9, ecartTab: 9.6, chiffres: 'petite', numeros: 'non' }]]) {
            await page.evaluate((o) => { for (const [k, v] of Object.entries(o)) window.app.prefs.ecrire(k, v); }, o);
            for (const nom of ['rythmes', 'accords', 'effets', 'deux_voix', 'extremes']) { await ouvrirMorceau(page, nom); for (const x of await graver(page)) d.push(`${quoi}, ${nom} : ${x}`); }
        }
        expect(d.slice(0, 15)).toEqual([]);
    });
    test('tablature seule, et barre d\'outils à gauche', async ({ appli: page }) => {
        const d = []; await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Affichage"]').click(); await page.locator('#champ-tab-seule').click(); await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click();
        for (const nom of ['rythmes', 'accords', 'effets', 'deux_voix', 'signatures', 'long']) { await ouvrirMorceau(page, nom); for (const x of await graver(page, { avecPortee: false })) d.push(`tab seule, ${nom} : ${x}`); }
        await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Affichage"]').click(); await page.locator('#champ-tab-seule').click(); 
        // Sur un écran étroit la barre reste en haut quoi qu'on choisisse : le réglage s'y cache. La préférence prise ailleurs, elle, ne doit rien abîmer.
        const etroit = await page.evaluate(() => innerWidth <= 720); await expect(page.locator('#champ-position-outils')).toBeVisible({ visible: !etroit });
        if (etroit) await page.evaluate(() => window.app.positionnerOutils('gauche')); else await page.locator('#champ-position-outils').selectOption('gauche');
        await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click(); await page.waitForTimeout(400);
        await ouvrirMorceau(page, 'long'); for (const x of await graver(page)) d.push('outils à gauche : ' + x);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'outils à gauche : la page tient').toBe(true); expect(d.slice(0, 15)).toEqual([]);
    });
});

test.describe('A7 — textes difficiles', () => {
    const LONG = 'Une très longue chanson dont le titre ne finit jamais, même sur un grand écran d\'ordinateur, et qui continue encore un peu';
    for (const [nom, titre, artiste] of [['longs', LONG, LONG], ['vides', '', ''], ['accents et emoji', 'Été à Þórshöfn 🎸 « çà »', 'Ünïcode & <b>gras</b>']]) test(`titre et artiste ${nom}`, async ({ appli: page }) => {
        await ouvrirMorceau(page, 'rythmes'); await page.evaluate(([t, a]) => { window.app.editeur.definirMeta('titre', t); window.app.editeur.definirMeta('sousTitre', t); window.app.editeur.definirMeta('artiste', a); }, [titre, artiste]); await page.waitForTimeout(150); expect(await graver(page)).toEqual([]);
        if (titre.includes('🎸')) expect(await page.locator('#feuille svg').textContent()).toContain('<b>gras</b>');
    });
    test('sections et accords longs, sur chaque note', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); await page.evaluate(() => { const e = window.app.editeur; e.partition.mesures.forEach((m, i) => { m.annotation = 'Refrain instrumental avec solo n° ' + i; m.voix[0].evenements.forEach((x) => { x.accord = 'C#m7b5/G#'; }); }); e.prevenir('document'); }); await page.waitForTimeout(150); expect(await graver(page)).toEqual([]);
    });
});

test.describe('A8 — on voit ce qu\'on fait', () => {
    const vu = (page) => page.evaluate(() => { const a = window.app, c = a.editeur.curseur, e = a.page.ancrages.evenements.find((x) => x.mesure === c.mesure && x.voix === c.voix && x.evenement === c.evenement), s = document.querySelector('#feuille svg').getBoundingClientRect(), k = s.width / a.page.largeur, z = document.getElementById('zone-partition').getBoundingClientRect(), y = s.top + e.yTab * k, x = s.left + e.x * k; return y > z.top && y < z.bottom && x > z.left && x < z.right && document.elementFromPoint(x, y)?.closest('#zone-partition') !== null; });
    test('le curseur reste visible en écrivant et en se déplaçant', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'long'); for (const t of ['Control+End', 'Control+Home']) { await taper(page, t); await page.waitForTimeout(700); expect(await vu(page), t).toBe(true); }
        await taper(page, 'Control+End'); for (let i = 0; i < 4; i++) { await taper(page, '3', '5', '7', '8', '3', '5', '7', '8'); await page.waitForTimeout(500); expect(await vu(page), `après ${8 * (i + 1)} notes au bout`).toBe(true); }
    });
    test('la lecture fait défiler la partition', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'long'); await page.evaluate(() => window.app.editeur.definirTempo(240)); await page.locator('#btn-jouer').click(); const caches = [];
        for (let i = 0; i < 12; i++) { await page.waitForTimeout(1200); const voir = () => page.evaluate(() => { const a = window.app, pos = a.lecteur.position, m = Math.floor(pos / 4), s = a.page.ancrages.systemes[a.page.ancrages.mesures.find((x) => x.index === m)?.systeme ?? 0], b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / a.page.largeur, z = document.getElementById('zone-partition').getBoundingClientRect(), y = b.top + (s.y + s.hauteur / 2) * k; return { etat: a.lecteur.etat, m: m + 1, vu: y > z.top && y < z.bottom }; }); let r = await voir(); if (!r.vu) { await page.waitForTimeout(400); r = await voir(); } /* le temps du défilement */ if (r.etat === 'lecture' && !r.vu) caches.push(r.m); }
        expect(caches, 'mesures jouées sans être à l\'écran').toEqual([]);
    });
});
