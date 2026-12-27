// LOT 3 — LA NOTATION DES EFFETS : chaque signe est dessiné, à sa place, une seule fois, sans rien recouvrir ni être barré par une corde.
const { test, expect, controler } = require('../_socle/appli');
const { graver, planche } = require('../_socle/gravure');

/** Les signes de la page, en interlignes de portée, comptés depuis la première corde (négatif : au-dessus de la tablature). */
const signes = (page, iM) => page.evaluate((iM) => {
    const P = window.app.page, S = P.geo.S, m = P.ancrages.mesures.find((x) => x.index === iM), sys = P.ancrages.systemes[m.systeme];
    return { ST: P.geo.ST / S, bas: m.hauteurTab / S, notes: P.ancrages.evenements.filter((e) => e.mesure === iM).map((e) => e.x), l: P.primitives.slice(sys.debutPrimitives, sys.finPrimitives).flatMap((p) => {
        const x = p.x ?? p.x1 ?? p.pts?.[0]?.[0] ?? (p.d ? parseFloat(p.d.slice(2)) : null), y = p.y ?? p.y1 ?? p.pts?.[0]?.[1] ?? (p.d ? parseFloat(p.d.split(' ')[2]) : null);
        return x >= m.x - 1 && x <= m.xFin + 1 ? [{ t: p.t, s: p.s, nom: p.nom, x, y: (y - m.yTab) / S, y2: p.y2 !== undefined ? (p.y2 - m.yTab) / S : undefined, d: p.d, pointille: !!p.pointille }] : []; }) };
}, iM);
const mots = (g, s) => g.l.filter((p) => p.t === 'texte' && p.s === s);
/** Un mot touche-t-il une corde ? Son encre monte d'environ 0,75 interligne au-dessus de sa ligne de base. */
const barre = (g, p) => { for (let c = 0; c * g.ST <= g.bas + 0.01; c++) if (c * g.ST > p.y - 0.75 && c * g.ST < p.y - 0.05) return true; return false; };

for (const inst of ['guitare', 'basse4']) test.describe(`N — ${inst}`, () => {
    test('la planche entière : rien ne se recouvre, à toutes les mises en page @unique', async ({ appli: page }) => {
        test.setTimeout(120_000); await planche(page, inst); expect(await controler(page)).toEqual([]); const d = [];
        for (const n of [2, 3, 4, 8]) { await page.evaluate((n) => { const b = window.app.boutonsMesuresLigne.find((x) => x.valeur === n); b.el.click(); }, n); await page.waitForTimeout(200); for (const x of await graver(page)) d.push(`${n} par ligne : ${x}`); }
        expect(d).toEqual([]);
    });
    test('hammer, pull : la lettre entre les deux cases, sur la tablature seule @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 0), H = mots(g, 'H'), P = mots(g, 'P'); expect([H.length, P.length]).toEqual([2, 3]);
        const entre = (p, i) => p.x > g.notes[i] && p.x < g.notes[i + 1]; expect(entre(H[0], 0) && entre(H[1], 3) && entre(P[0], 1) && entre(P[1], 5) && entre(P[2], 6)).toBe(true);
        for (const p of [...H, ...P]) expect(barre(g, p), `« ${p.s} » n'est pas barré par une corde`).toBe(false);
    });
    test('glissé : un trait qui monte ou descend comme la hauteur ; prolongation : aucun mot @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 1); expect(mots(g, 'sl.').length, 'un par surface et par glissé').toBe(4);
        const traits = g.l.filter((p) => p.t === 'ligne' && p.y >= -0.6 && p.y2 !== undefined && Math.abs(p.y - p.y2) > 0.05 && Math.abs(p.y - p.y2) < g.ST).sort((a, b) => a.x - b.x);
        expect(traits.map((p) => (p.y > p.y2 ? 'monte' : 'descend')), 'sur la tablature').toEqual(['monte', 'descend']);
        expect(mots(g, 'sl.').every((p) => p.x < g.notes[4]), 'rien sur la note tenue').toBe(true);
    });
    test('bend : l\'amplitude au-dessus de la tablature, quelle que soit la corde @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 2), l = g.l.filter((p) => p.t === 'texte' && ['½', 'full', '1½'].includes(p.s)); expect(l.map((p) => p.s)).toEqual(['½', 'full', '1½', 'full']);
        for (const p of l) expect(p.y, `« ${p.s} » hors des cordes`).toBeLessThan(-0.5); expect(new Set(l.map((p) => p.y.toFixed(2))).size, 'tous à la même hauteur').toBe(1);
    });
    test('vibrato, harmonique, tapping @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 3), T = mots(g, 'T').filter((p) => Math.abs(p.x - g.notes[2]) < 2); expect(T.length).toBe(1); expect(T[0].y).toBeLessThan(0);
        const ondes = g.l.filter((p) => p.t === 'courbe' && p.y < 0 && p.d.split('C').length > 3); expect(ondes.length, 'une ondulation par note vibrée').toBe(2);
        expect(g.l.filter((p) => p.t === 'poly' && p.y < -1).length, 'tête en losange').toBe(1);
    });
    test('P.M. au-dessus de la tablature, accent, staccato, note étouffée @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 4), PM = mots(g, 'P.M.'); expect(PM.length, 'une fois pour les deux notes').toBe(1); expect(PM[0].y).toBeLessThan(0); expect(g.l.some((p) => p.pointille && Math.abs(p.y - PM[0].y) < 0.5), 'puis un pointillé').toBe(true);
        expect(mots(g, 'x').length).toBe(2); expect(g.l.filter((p) => /ACCENT/i.test(p.nom || '')).length).toBe(2); expect(g.l.filter((p) => /STACCATO/i.test(p.nom || '')).length).toBe(2);
    });
    test('laisser sonner, accord égrené dans les deux sens @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 5); expect(mots(g, 'laisser sonner').length).toBe(1); expect(mots(g, 'laisser sonner')[0].y).toBeLessThan(0);
        const pointes = g.l.filter((p) => p.t === 'poly'); expect(pointes.length, 'une flèche par accord et par surface').toBeGreaterThanOrEqual(4);
    });
    test('en accord : un seul « sl. », un seul « full », un trait par corde @unique', async ({ appli: page }) => {
        await planche(page, inst); const g = await signes(page, 7); expect(mots(g, 'full').length).toBe(1); expect(mots(g, 'sl.').length, 'un sur la portée, un sur la tablature').toBe(2);
        expect(g.l.filter((p) => p.t === 'ligne' && p.y > -0.6 && p.y2 !== undefined && p.y - p.y2 > 0.05 && p.y - p.y2 < g.ST).length, 'trois cordes, trois traits').toBe(3);
    });
    test('le geste qui passe la barre, puis la fin de ligne, garde son signe @unique', async ({ appli: page }) => {
        await planche(page, inst); const regler = (n) => page.evaluate((n) => window.app.boutonsMesuresLigne.find((x) => x.valeur === n).el.click(), n);
        for (const n of [2, 3]) { await regler(n); await page.waitForTimeout(200); const a = await signes(page, 8), b = await signes(page, 9); expect(mots(a, 'sl.').length + mots(b, 'sl.').length, `${n} par ligne : un « sl. » par surface`).toBe(2); expect(mots(b, 'H').length + mots(await signes(page, 10), 'H').length).toBe(1); }
    });
});
