// LOT 1 — LES QUATORZE EFFETS, un par un : posés et retirés à la touche, au bouton de la palette et au clic droit, puis annulés d'un seul Ctrl+Z.
const { test, expect, taper, controler, contenu } = require('../_socle/appli');
const { exporter, donner, repondre } = require('../_socle/fichiers');

/** identifiant → [touche, ce qui doit être écrit (les étapes, dans l'ordre), l'élément du MusicXML]. Le dernier appui rend le morceau d'avant. */
const EFFETS = {
    hammer: ['h', ['lien:hammer'], /<hammer-on[^>]*type="start"/], pull: ['p', ['lien:pull'], /<pull-off[^>]*type="start"/], slide: ['s', ['lien:slide'], /<glissando[^>]*type="start"/], tie: ['t', ['lien:tie'], /<tied[^>]*type="start"/],
    bend: ['b', ['bend:1', 'bend:2', 'bend:3'], /<bend-alter>1</], palmMute: ['m', ['palmMute'], />P\.M\.</], ghost: ['x', ['ghost'], /<notehead[^>]*>x</], accent: ['a', ['accent'], /<accent/], staccato: ['Alt+s', ['staccato'], /<staccato/],
    vibrato: ['v', ['vibrato'], /<wavy-line[^>]*type="start"/], harmonique: ['o', ['harmonique'], /<harmonic/], tapping: ['k', ['tapping'], /<tap/], laisserSonner: ['l', ['laisserSonner'], /type="let-ring"/], arpege: ['e', ['arpege:haut', 'arpege:bas'], /<arpeggiate/],
};
/** Ce que portent la note visée et son temps, en un mot. */
const porte = (page) => page.evaluate(() => { const e = window.app.editeur.partition.mesures[0].voix[0].evenements[0], n = e.notes[0];
    return [n.lien && 'lien:' + n.lien, n.bend && 'bend:' + n.bend.demiTons, ...['ghost', 'vibrato', 'harmonique', 'tapping'].filter((k) => n[k]), ...['palmMute', 'accent', 'staccato', 'laisserSonner'].filter((k) => e[k]), e.arpege && 'arpege:' + e.arpege].filter(Boolean).join(' '); });
const net = async (page) => (await contenu(page)).mesures;
/** Deux accords de deux notes à une case d'intervalle, le curseur sur la première note : chaque effet y a un sens (la prolongation veut la même case). */
const poser = (page, id, inst) => page.evaluate(async ({ id, inst }) => { const e = window.app.editeur; e.nouveau(inst); const d = id === 'tie' ? 0 : id === 'pull' ? -2 : 2;
    for (const [k, f] of [[0, 7], [1, 7 + d]]) for (const c of [1, 2]) { e.placerCurseur(0, k, c, 0); e.poserFrette?.(f) ?? e.saisirChiffre(f); }
    e.placerCurseur(0, 0, 1, 0); window.app.dessiner(); }, { id, inst });

for (const inst of ['guitare', 'basse4']) for (const [id, [touche, etapes]] of Object.entries(EFFETS)) test(`M — ${id}, ${inst} : touche, bouton, clic droit, Annuler @unique`, async ({ appli: page }) => {
    await poser(page, id, inst); const avant = await net(page); expect(avant[0].voix[0].evenements.slice(0, 2).map((e) => e.notes.length), 'le décor').toEqual([2, 2]);
    const bouton = page.locator(`#barre-outils [data-action="${id}"]`);
    const faire = {
        touche: () => taper(page, touche),
        bouton: async () => { if (!(await bouton.isVisible())) await page.locator('.btn-effets-bascule').click(); await bouton.click(); await page.waitForTimeout(60); },
        'clic droit': async () => { const e = page.locator(`#menu-contextuel [data-effet="${id}"]`); if (!(await e.isVisible())) { await page.evaluate(() => { const b = window.app.ancreDeLaNote().getBoundingClientRect(); window.app.ouvrirMenuContextuel({ clientX: b.left + 4, clientY: b.top + 2, preventDefault() {}, stopPropagation() {} }); }); await page.waitForTimeout(450); } await e.click(); await page.waitForTimeout(60); },
    };
    for (const [nom, geste] of Object.entries(faire)) {
        for (const e of etapes) { await geste(); expect(await porte(page), nom).toBe(e); expect(await controler(page), nom).toEqual([]); if (nom === 'bouton') await expect(bouton, 'le bouton s\'allume').toHaveClass(/actif/); }
        await geste(); expect(await net(page), `${nom} : le dernier appui rend le morceau d'avant`).toEqual(avant);
        await page.keyboard.press('Escape');
    }
    await taper(page, touche); await taper(page, 'Control+z'); expect(await net(page), 'un seul Ctrl+Z').toEqual(avant);
});

test('M — tous à la fois : enregistrés, relus, rien ne se perd ni ne se mélange @unique', async ({ appli: page }) => {
    for (const [id, [touche, [etape], xml]] of Object.entries(EFFETS)) {
        await poser(page, id, 'guitare'); await taper(page, touche); const m = await net(page);
        const musicxml = (await exporter(page, 'musicxml-exporter')).octets.toString('utf8'); expect(xml.test(musicxml), `${id} dans le MusicXML`).toBe(true);
        const f = await exporter(page, 'exporter-json'); await page.evaluate(() => { window.app.editeur.nouveau('guitare'); window.app.travailExporte = true; });
        await donner(page, f.octets, 'effet.json'); if (await page.locator('#fenetre-dialogue').isVisible()) await repondre(page, /Remplacer|Ouvrir|Continuer|sans/i);
        expect(await porte(page), `${id} relu`).toBe(etape); expect(await net(page), `${id} relu, au détail près`).toEqual(m);
        await page.evaluate(() => { window.app.editeur.nouveau('guitare'); window.app.travailExporte = true; }); await donner(page, Buffer.from(musicxml), 'effet.musicxml', 'musicxml');
        if (await page.locator('#fenetre-dialogue').isVisible()) await repondre(page, /Remplacer|Ouvrir|Continuer|sans/i); await page.waitForTimeout(200); expect(await porte(page), `${id} relu depuis le MusicXML`).toBe(etape);
    }
});
