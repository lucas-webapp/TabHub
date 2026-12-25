// LOT 3 — AFFICHAGE, seconde partie : la partition dessinée (A3, A4, A5, A7, A8). Mesuré sur le SVG réellement affiché.
const { test, expect, taper, controler } = require('../_socle/appli');
const { NOMS, ouvrirMorceau } = require('../_socle/corpus');

/** Défauts de gravure : textes qui se recouvrent, tracés hors feuille, notes hors de leur mesure, systèmes qui se touchent, chiffres et têtes manquants. */
const graver = (page, { avecPortee = true } = {}) => page.evaluate(({ avecPortee }) => {
    const app = window.app;
    // L'appli ne dessine que les lignes proches de l'écran : on lui fait tout dessiner, sinon les autres passeraient pour manquantes.
    app.systemesVisibles = () => app.page.ancrages.systemes; app.dessiner(); delete app.systemesVisibles;
    const P = app.page, p = app.editeur.partition, svg = document.querySelector('#feuille svg'), d = [], dire = (s) => { if (d.length < 10) d.push(s); };
    const k = P.largeur / svg.getBoundingClientRect().width, o = svg.getBoundingClientRect(), S = P.geo.S;
    // Le rectangle d'ENCRE d'un texte : sa largeur, et les 70 % de sa hauteur de caractère (la boîte du navigateur compte le vide au-dessus).
    const textes = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim() && getComputedStyle(t).opacity !== '0').map((t) => { const b = t.getBoundingClientRect(), h = parseFloat(t.getAttribute('font-size')) * 0.7; const x = (b.left - o.left) * k, w = b.width * k, my = (b.top + b.height / 2 - o.top) * k; return { s: t.textContent, x, y: my - h / 2, w, h }; });
    for (let i = 0; i < textes.length; i++) for (let j = i + 1; j < textes.length; j++) { const a = textes[i], b = textes[j], ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > 0.8 && oy > 0.8) dire(`« ${a.s} » et « ${b.s} » se recouvrent (${Math.round(a.x)},${Math.round(a.y)})`); }
    for (const t of textes) if (t.x < -0.5 || t.x + t.w > P.largeur + 0.5 || t.y < -0.5 || t.y + t.h > P.hauteur + 0.5) dire(`« ${t.s} » sort de la feuille`);
    for (const e of svg.querySelectorAll('path, line, rect, polygon')) { const b = e.getBoundingClientRect(); if ((!b.width && !b.height) || e.classList.contains('bande-boucle') || e.closest('#calque-lecture')) continue; /* tracé vide, piste de boucle (transparente) */ if ((b.left - o.left) * k < -1 || (b.right - o.left) * k > P.largeur + 1 || (b.top - o.top) * k < -1 || (b.bottom - o.top) * k > P.hauteur + 1) { dire(`un tracé <${e.tagName}> sort de la feuille (${[b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top].map((x) => Math.round(x * k))} pour ${Math.round(P.largeur)}×${Math.round(P.hauteur)})`); } }
    for (const a of P.ancrages.evenements) { const m = P.ancrages.mesures.find((x) => x.index === a.mesure); if (a.x < m.x || a.x > m.xFin) dire(`mesure ${a.mesure + 1} : une note est hors de sa mesure`); }
    const y = P.ancrages.systemes; for (let i = 1; i < y.length; i++) if (y[i].y < y[i - 1].y + y[i - 1].hauteur) dire(`les lignes ${i} et ${i + 1} se chevauchent`);
    const piano = p.piste.instrument === 'piano'; let notes = 0;
    for (const a of P.ancrages.evenements) for (const n of p.mesures[a.mesure].voix[a.voix].evenements[a.evenement].notes) { notes++; if (piano) continue; const yy = a.yTab + n.corde * P.geo.ST, v = n.ghost ? /^[x×✕]$/i : new RegExp(`^\\(?${n.frette}\\)?$`);
        if (!textes.some((t) => v.test(t.s.trim()) && Math.abs(t.x + t.w / 2 - a.x) < 1.6 * S && Math.abs(t.y + t.h / 2 - yy) < 0.7 * P.geo.ST) && !(n.ghost)) dire(`mesure ${a.mesure + 1}, n° ${a.evenement + 1} : la case ${n.frette} de la corde ${n.corde + 1} n'est pas dessinée à sa place`); }
    if (avecPortee) { const tetes = P.primitives.slice(P.ancrages.systemes[0].debutPrimitives).filter((q) => q.t === 'glyphe' && /TETE|notehead/i.test(q.nom || '')).length; const losanges = p.mesures.flatMap((m) => m.voix.flatMap((v) => v.evenements.flatMap((e) => e.notes))).filter((n) => n.harmonique && !n.ghost).length; if (tetes !== notes - losanges) dire(`${tetes} têtes de note sur la portée pour ${notes} notes écrites`); }
    return d;
}, { avecPortee });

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
    test('tablature seule, et barre d\'outils à gauche', async ({ appli: page }) => {
        const d = []; await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Affichage"]').click(); await page.locator('#champ-tab-seule').click(); await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click();
        for (const nom of ['rythmes', 'accords', 'effets', 'deux_voix', 'signatures', 'long']) { await ouvrirMorceau(page, nom); for (const x of await graver(page, { avecPortee: false })) d.push(`tab seule, ${nom} : ${x}`); }
        await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Affichage"]').click(); await page.locator('#champ-tab-seule').click(); await page.locator('#champ-position-outils').selectOption('gauche'); await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click(); await page.waitForTimeout(400);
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
