// LOT 2 — LE SON DES EFFETS, un par un : chacun comparé à la même note sans effet, jouée juste avant. Au piano et au son de secours.
const { test, expect, ouvrir } = require('../_socle/appli');
const S = require('../_socle/son');

/** Joue `paires` : une noire de référence, un silence, la noire à effet, un silence… (corde 2, case 5 : mi4 = 64). Rend les mesures de chacune. */
async function ecouter(page, { piano, tempo = 100, instrument = 'guitare', evenements }) {
    await S.preparerEcoute(page); if (piano) await S.servirPiano(page); await ouvrir(page); await S.reveiller(page, { piano });
    const noires = await page.evaluate(async ({ tempo, instrument, evenements }) => {
        const M = await import('/src/model/score.js'), D = await import('/src/model/duration.js'), e = window.app.editeur; e.nouveau(instrument);
        const p = structuredClone(e.partition), modele = p.mesures[0], evs = evenements.map(([v, notes, plus = {}]) => M.creerEvenement({ valeur: v }, notes.map(([c, f, x]) => M.creerNote(c, f, x || {})), { silence: !notes.length, ...plus }));
        p.meta.tempo = tempo; p.mesures = []; let t = 0, l = [];
        const fermer = () => { if (t < 4 - 1e-9) for (; t < 4 - 1e-9; t += 0.5) l.push(M.creerEvenement({ valeur: 8 }, [], { silence: true })); p.mesures.push({ ...structuredClone(modele), id: 'e' + p.mesures.length, ...(p.mesures.length ? { signature: null, armure: null, mode: null } : {}), voix: [{ ...structuredClone(modele.voix[0]), evenements: l }] }); t = 0; l = []; };
        for (const v of evs) { l.push(v); t += D.dureeEnNoires(v.duree); if (t > 4 - 1e-9) fermer(); } if (l.length) fermer();
        e.remplacer(p); await new Promise((r) => requestAnimationFrame(r)); return p.mesures.length * 4;
    }, { tempo, instrument, evenements });
    const q = 60 / tempo, s = await S.ecouterLecture(page, noires * q + 0.3); expect(s.trous, 'enregistrement continu').toEqual([]);
    const t0 = S.attaques(s)[0];
    return { s, q, t0, attaques: S.attaques(s).map((t) => (t - t0) / q),
        /** Niveau en dB entre deux instants comptés en noires, et amplitude d'une hauteur. */
        dB: (a, b) => 20 * Math.log10(S.energie(s.x, (t0 + a * q) * s.sr, (t0 + b * q) * s.sr) + 1e-9), force: (a, b, midi) => S.amplitude(s, t0 + a * q, t0 + b * q, midi),
        haut: (a, b, de, vers) => { let m = [-1, 0]; for (let c = de; c <= vers; c += 0.05) { const f = S.amplitude(s, t0 + a * q, t0 + b * q, c); if (f > m[0]) m = [f, c]; } return m[1]; },
        /** Part du signal au-dessus de `hz` : ce qui dit si une note est sourde ou claire. */
        clarte: (a, b, midi) => [3, 4, 5].reduce((t, h) => t + S.amplitude(s, t0 + a * q, t0 + b * q, midi + 12 * Math.log2(h)), 0) / (S.amplitude(s, t0 + a * q, t0 + b * q, midi) + 1e-9) };
}
const N = [[1, 5]], R = [4, []], note = (x) => [[1, 5, x]];

for (const piano of [false, true]) test.describe(`S18 — ${piano ? 'piano' : 'son de secours'}`, () => {
    test('accent, staccato, P.M., tapping, harmonique : force et tenue @unique', async ({ page }) => {
        const p = await ecouter(page, { piano, evenements: [[4, N], R, [4, N, { accent: true }], R, [4, N, { staccato: true }], R, [4, N, { palmMute: true }], R, [4, note({ tapping: true })], R, [4, note({ harmonique: true })], R] });
        const attaque = (t) => p.dB(t, t + 0.1), tenue = (t) => p.dB(t + 0.8, t + 0.95), ref = attaque(0);
        expect(attaque(2), 'accent : plus fort').toBeGreaterThan(ref + 1.8);
        expect(Math.abs(attaque(4) - ref), 'staccato : même attaque').toBeLessThan(1.5); expect(tenue(4), 'staccato : éteint avant la fin').toBeLessThan(tenue(0) - 10); expect(p.dB(4.35, 4.45), 'mais il tient sa moitié').toBeGreaterThan(p.dB(0.35, 0.45) - 2);
        expect(p.dB(6.5, 6.6), 'P.M. : plus court que le staccato').toBeLessThan(p.dB(4.5, 4.6) - 6); expect(p.clarte(6.02, 6.2, 64), 'et plus sourd').toBeLessThan(p.clarte(4.02, 4.2, 64) * 0.75);
        expect(attaque(6), 'sans disparaître').toBeGreaterThan(ref - 5);
        expect(attaque(8), 'tapping : un peu plus doux').toBeLessThan(ref - 1); expect(tenue(8), 'et tenu').toBeGreaterThan(tenue(0) - 5);
        expect(p.force(10.1, 10.8, 83), 'harmonique de la case 5 : deux octaves au-dessus de la corde à vide').toBeGreaterThan(3 * p.force(10.1, 10.8, 64));
    });
    test('P.M. sur une ronde : la corde étouffée s\'éteint, elle ne tient pas la mesure @unique', async ({ page }) => {
        const p = await ecouter(page, { piano, tempo: 90, evenements: [[1, N, { palmMute: true }], [4, N]] }); expect(p.dB(0.8, 1), 'une demi-seconde plus tard').toBeLessThan(p.dB(0, 0.1) - 25); expect(p.attaques.length).toBe(2);
    });
    test('note étouffée : un coup sec sans hauteur, accentué ou non, et un seul pour un accord @unique', async ({ page }) => {
        const x = { ghost: true }, p = await ecouter(page, { piano, evenements: [[4, note(x)], R, [4, note(x), { accent: true }], R, [4, [[1, 5, x], [2, 5, x], [3, 5, x]]], R, [4, N], R] });
        expect(p.dB(0.4, 0.8), 'rien ne tient').toBeLessThan(p.dB(0, 0.1) - 30); expect(p.dB(2, 2.1), 'accent').toBeGreaterThan(p.dB(0, 0.1) + 1.5);
        expect(await page.evaluate(() => window.app.lecteur._evenements.filter((e) => e.etouffee).map((e) => e.debut)), 'trois cordes étouffées : un coup, pas trois').toEqual([0, 2, 4]); expect(p.force(0.02, 0.15, 64), 'pas la hauteur de la note').toBeLessThan(0.2 * p.force(6.02, 6.15, 64));
    });
    test('bend ½, 1, 1½ : arrive juste, au niveau d\'une note simple, sans baver sur la suivante @unique', async ({ page }) => {
        const b = (d) => note({ bend: { demiTons: d } }), p = await ecouter(page, { piano, evenements: [[4, N], R, [4, b(1)], R, [4, b(2)], R, [4, b(3)], R] });
        for (const [t, d] of [[2, 1], [4, 2], [6, 3]]) {
            expect(Math.abs(p.haut(t + 0.03, t + 0.17, 62, 69) - 64), `bend ${d} : part de la note écrite`).toBeLessThan(0.35); expect(Math.abs(p.haut(t + 0.65, t + 0.95, 62, 69) - 64 - d), `bend ${d} : arrive`).toBeLessThan(0.15);
            expect(Math.abs(p.dB(t, t + 0.1) - p.dB(0, 0.1)), `bend ${d} : même attaque qu'une note simple`).toBeLessThan(3.5); expect(p.dB(t + 1.4, t + 1.6), `bend ${d} : éteint comme elle`).toBeLessThan(p.dB(1.4, 1.6) + 7);
        }
    });
    test('vibrato : ondule au-dessus de la note, puis s\'éteint comme les autres @unique', async ({ page }) => {
        const p = await ecouter(page, { piano, tempo: 60, evenements: [[4, N], R, [4, note({ vibrato: true })], R] }), h = []; for (let t = 2.2; t < 2.9; t += 0.03) h.push(p.haut(t, t + 0.06, 63, 66));
        expect(Math.max(...h) - Math.min(...h)).toBeGreaterThan(0.2); expect(Math.min(...h), 'jamais sous la note').toBeGreaterThan(63.7); expect(p.dB(3.3, 3.5)).toBeLessThan(p.dB(1.3, 1.5) + 7);
    });
    test('hammer, pull, glissé, prolongation @unique', async ({ page }) => {
        const l = (f, lien) => [[1, f, { lien }]], p = await ecouter(page, { piano, evenements: [[4, l(5, 'hammer')], [4, [[1, 7]]], [4, l(7, 'pull')], [4, N], [4, l(5, 'slide')], [4, [[1, 9]]], [4, l(5, 'tie')], [4, N], [4, N], [4, [[1, 7]]]] });
        // Les notes martelées et tirées, contre les mêmes notes pincées, plus loin.
        expect(p.dB(1.02, 1.12), 'hammer : la seconde note est plus douce').toBeLessThan(p.dB(9.02, 9.12) - 1.5); expect(p.dB(3.02, 3.12), 'pull : aussi').toBeLessThan(p.dB(8.02, 8.12) - 1.5);
        expect(p.attaques.some((t) => Math.abs(t - 1) < 0.08), 'mais elle s\'entend').toBe(true);
        for (const t of [5, 7]) expect(p.attaques.filter((a) => Math.abs(a - t) < 0.08), `temps ${t} : aucune attaque`).toEqual([]);
        expect(Math.abs(p.haut(4.05, 4.5, 62, 70) - 64), 'glissé : tient sa note').toBeLessThan(0.15); expect(Math.abs(p.haut(5.05, 5.6, 62, 70) - 68), 'puis arrive sur le temps').toBeLessThan(0.15); expect(p.dB(7.2, 7.5), 'la prolongation sonne encore').toBeGreaterThan(p.dB(6.2, 6.5) - 12);
    });
    test('mélanges : bend puis glissé, accord égrené qui glisse, P.M. vibré @unique', async ({ page }) => {
        const g = { lien: 'slide' }, p = await ecouter(page, { piano, evenements: [[4, [[1, 5, { bend: { demiTons: 2 }, lien: 'slide' }]]], [4, [[1, 9]]], R, R, [2, [[1, 5, g], [3, 5, g]], { arpege: 'haut' }], [2, [[1, 9], [3, 9]]], [4, note({ vibrato: true }), { palmMute: true }], R] });
        expect(Math.abs(p.haut(0.5, 0.62, 62, 70) - 66), 'poussée d\'un ton').toBeLessThan(0.4); expect(Math.abs(p.haut(1.1, 1.8, 62, 70) - 68), 'puis la note d\'arrivée').toBeLessThan(0.15);
        for (const [m, de] of [[68, 63], [59, 54]]) expect(Math.abs(p.haut(6.03, 6.4, de, m + 1.5) - m), `égrené puis glissé : ${m} atteint sur le temps`).toBeLessThan(0.15);
        expect(p.dB(8.7, 9), 'P.M. vibré : court quand même').toBeLessThan(p.dB(8, 8.1) - 20);
    });
    test('laisser sonner et accord égrené : à la basse aussi @unique', async ({ page }) => {
        const l = { laisserSonner: true }, p = await ecouter(page, { piano, instrument: 'basse4', tempo: 80, evenements: [[4, [[3, 5]], l], [4, [[2, 7]], l], [4, [[1, 7]], l], R, [2, [[3, 5], [2, 7], [1, 7]], { arpege: 'haut' }], [2, [[3, 5], [2, 7], [1, 7]], { arpege: 'bas' }]] });
        // La mi (corde 4, case 5 : la1 = 33), le mi2 (40), le la2 (45).
        expect(p.force(1.3, 1.9, 33), 'la première tient sous la deuxième').toBeGreaterThan(0.05 * p.force(0.1, 0.7, 33));
        const debut = (t, m) => p.force(t, t + 0.12, m); expect(debut(4, 33) / debut(4, 45), 'vers l\'aigu : le grave d\'abord').toBeGreaterThan(2 * debut(6, 33) / debut(6, 45));
    });
});
