// LOT 2, SUITE — LES PIÈGES DU SON : départs, arrêts, boucles, effets enchaînés, et le trait orange par rapport aux notes. Chacun vise un endroit où
// le moteur peut se tromper sans que le corpus de son.spec.js le voie.
const { test, expect, ouvrir } = require('../_socle/appli');
const { attendu, ouvrirMorceau } = require('../_socle/corpus');
const S = require('../_socle/son');

async function pret(page, { piano = false, reveil = true } = {}) { await S.preparerEcoute(page); if (piano) await S.servirPiano(page); await ouvrir(page); if (reveil) await S.reveiller(page, { piano }); }
/** Écrit des mesures : chaque mesure est une liste de voix, chaque voix une liste de [valeur, notes], une note [corde, case, {effets}]. */
const ecrire = (page, mesures, meta = {}) => page.evaluate(async ({ mesures, meta }) => {
    const m = await import('/src/model/score.js'), e = window.app.editeur, p = structuredClone(e.partition), modele = p.mesures[0];
    p.mesures = mesures.map((voix) => ({ ...structuredClone(modele), id: 'm' + Math.random(), voix: voix.map((evts) => ({ ...structuredClone(modele.voix[0]), evenements: evts.map(([valeur, notes]) => {
        const v = m.creerEvenement({ valeur }, (notes || []).map(([c, f, plus]) => Object.assign(m.creerNote(c, f), plus))); if (!notes) v.silence = true; return v; }) })) }));
    Object.assign(p.meta, { tempo: 120, ternaire: false }, meta); if (meta.reprises) for (const [i, r] of Object.entries(meta.reprises)) Object.assign(p.mesures[i], r); delete p.meta.reprises;
    e.remplacer(p); await new Promise((r) => requestAnimationFrame(r));
}, { mesures, meta });
const N = (f) => [4, [[0, f]]], etat = (page) => page.evaluate(() => window.app.lecteur.etat);
const dB = (s, a, b) => 20 * Math.log10(S.energie(s.x, a * s.sr, b * s.sr) + 1e-9);

test.describe('S11 — le trait orange et les notes', () => {
    for (const nom of ['rythmes', 'ternaire', 'reprises', 'piano']) test(`« ${nom} » : à l'attaque, le trait est SUR la note @unique`, async ({ page }) => {
        await ouvrir(page); await ouvrirMorceau(page, nom);
        const loin = await page.evaluate(async () => {
            const { aplatir } = await import('/src/model/score.js'), a = window.app, l = a.lecteur, r = []; l.etat = 'pause';
            for (const e of aplatir(a.editeur.partition)) { if (e.voix || e.ref.silence) continue; l.position = e.debut; const t = a.marquesLecture()[2], n = a.page.ancrages.evenements.find((x) => x.mesure === e.mesure && !x.voix && x.evenement === e.evenement); const d = t.x + t.w / 2 - n.x; if (Math.abs(d) > 1.5) r.push(`mesure ${e.mesure + 1}, n° ${e.evenement + 1} : ${d.toFixed(1)} px sur une case de ${(n.xFin - n.xDebut).toFixed(0)}`); }
            l.etat = 'arret'; return r;
        });
        expect(loin.slice(0, 4), `${loin.length} note(s) à côté`).toEqual([]);
    });
    test('le trait avance toujours vers la droite dans un système @unique', async ({ page }) => {
        await ouvrir(page); await ouvrirMorceau(page, 'rythmes');
        const reculs = await page.evaluate(async () => { const { dureeTotale } = await import('/src/model/score.js'), a = window.app, l = a.lecteur, r = []; l.etat = 'pause'; let av = null; for (let t = 0; t < dureeTotale(a.editeur.partition); t += 1 / 32) { l.position = t; const m = a.marquesLecture()[2]; if (!m) { r.push('rien à ' + t); continue; } if (av && av.y === m.y && m.x < av.x - 0.01) r.push(`${t} : ${(m.x - av.x).toFixed(1)}`); av = m; } l.etat = 'arret'; return r; });
        expect(reculs).toEqual([]);
    });
    test('en boucle, le trait ne passe jamais par la mesure d\'avant @unique', async ({ page }) => {
        await pret(page); await ecrire(page, [0, 2, 4, 5].map((k) => [[N(k), N(k + 2), N(k), N(k + 3)]])); await page.evaluate(() => { const a = window.app; a.lecteur.definirVitesse(0.5); a.poserBoucleSurMesure(1); window.__p = []; a.lecteur.surPosition((p, e) => e === 'lecture' && window.__p.push(p)); a.lecteur.definirTempo(300); a.editeur.partition.meta.tempo = 300; });
        // L'instant du retour ne dure qu'un tic : on interroge le moteur aux tics exacts plutôt que d'espérer qu'une image y tombe.
        await page.locator('#btn-jouer').click(); await page.waitForTimeout(300);
        const p = await page.evaluate(() => { const l = window.app.lecteur, h = window.Tone.Transport._clock, vrai = h.getTicksAtTime; const d = window.Tone.Transport.loopStart; h.getTicksAtTime = () => window.Tone.Time(d).toTicks(); const r = l._positionCourante(); h.getTicksAtTime = vrai; return [r, Math.min(...window.__p), Math.max(...window.__p)]; });
        await page.locator('#btn-stop').click(); expect(Math.min(p[0], p[1])).toBeGreaterThanOrEqual(4); expect(p[2]).toBeLessThan(8);
    });
    test('en boucle, à chaque tour, le trait est sur la note qu\'on entend @unique', async ({ page }) => {
        await pret(page); await ecrire(page, [0, 2, 4].map((k) => [[N(k), N(k + 2), N(k), N(k + 3)]])); await page.evaluate(() => { window.app.poserBoucleSurMesure(1); window.__t = []; const c = window.Tone.getContext().rawContext, l = window.app.lecteur, f = () => { if (l.etat === 'lecture') window.__t.push([c.currentTime - (l._retard || 0), l.position]); requestAnimationFrame(f); }; f(); });
        const s = await S.ecouterLecture(page, 5), t = await page.evaluate(() => window.__t), e = S.attaques(s); await page.locator('#btn-stop').click(); expect(e.length).toBeGreaterThan(7);
        const loin = e.slice(0, 9).map((x, i) => { const T = s.debut + x, v = t.filter((q) => Math.abs(q[0] - T) < 0.05).map((q) => (q[1] - 4 - i % 4) / 2 - (q[0] - T)); return Math.min(...v.map(Math.abs)); }).filter((d) => d > 0.05); expect(loin).toEqual([]);
    });
    test('casque sans fil : le trait attend le son (retard de sortie de 200 ms) @unique', async ({ page }) => {
        await page.addInitScript(() => Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => 0.2 }));
        await pret(page); await ecrire(page, [0, 2].map((k) => [[N(k), N(k + 2), N(k), N(k + 3)]])); await page.locator('#btn-jouer').click(); await page.waitForTimeout(1200);
        const ecart = await page.evaluate(() => { const l = window.app.lecteur, T = window.Tone, t = T.context.currentTime; return (T.Transport._clock.getTicksAtTime(t) / T.Transport.PPQ - l._positionCourante()) / 2; });
        await page.locator('#btn-stop').click(); expect(ecart).toBeGreaterThan(0.17); expect(ecart).toBeLessThan(0.24);
    });
});

test.describe('S12 — les départs', () => {
    test('le tout premier départ, à froid : première note entière et à l\'heure @unique', async ({ page }) => {
        await pret(page, { reveil: false }); await ouvrirMorceau(page, 'long'); await page.evaluate(() => { window.__clic = 0; document.getElementById('btn-jouer').addEventListener('click', () => { window.__clic = performance.now(); }, true); window.__son.actif = true; });
        await page.locator('#btn-jouer').click(); await page.waitForTimeout(3500); const s = await S.finirEcoute(page), e = S.attaques(s), a = attendu('long');
        const pas = a.coups.slice(1, 6).map((c, i) => (c.t - a.coups[i].t) * a.spn), vus = e.slice(1, 6).map((t, i) => t - e[i]); console.log('à froid', JSON.stringify({ premier: e[0], vus, pas }));
        pas.forEach((p, i) => expect(Math.abs(vus[i] - p), `intervalle ${i + 1}`).toBeLessThan(0.03));
    });
    test('départ à chaud : du clic au premier son, moins de 0,3 s @unique', async ({ page }) => {
        await pret(page); await ouvrirMorceau(page, 'long'); const t = [];
        for (let i = 0; i < 4; i++) { await S.debuterEcoute(page); const clic = await page.evaluate(() => { const c = window.Tone.getContext().rawContext.currentTime; document.getElementById('btn-jouer').click(); return c; }); await page.waitForTimeout(700); const s = await S.finirEcoute(page); t.push(s.debut + S.attaques(s)[0] - clic); await page.locator('#btn-stop').click(); await page.waitForTimeout(500); }
        console.log('à chaud', t.map((x) => x.toFixed(3)).join(' ')); expect(Math.max(...t)).toBeLessThan(0.3);
    });
    test('double clic sur Lecture à froid : un seul moteur de son @unique', async ({ page }) => {
        await pret(page, { reveil: false }); await ecrire(page, [[[N(5), N(7), N(5), N(7)]]]);
        const n = await page.evaluate(async () => { let n = 0; const v = window.Tone.Destination.chain; window.Tone.Destination.chain = function (...a) { n++; return v.apply(this, a); }; const b = document.getElementById('btn-jouer'); b.click(); b.click(); await new Promise((r) => setTimeout(r, 900)); return n; });
        expect(n).toBeLessThanOrEqual(1);
    });
    test('Lecture puis Arrêter aussitôt, à froid : rien ne part @unique', async ({ page }) => {
        await pret(page, { reveil: false }); await ecrire(page, [[[N(5), N(7), N(5), N(7)]]]); await page.evaluate(() => { document.getElementById('btn-jouer').click(); document.getElementById('btn-stop').click(); }); await page.waitForTimeout(900); expect(await etat(page)).toBe('arret');
    });
    test('Arrêter AVANT tout premier Lecture : la musique part quand même @unique', async ({ page }) => {
        await pret(page, { reveil: false }); await ecrire(page, [[[N(5), N(7), N(5), N(7)]]]); await page.evaluate(() => { document.getElementById('btn-stop').click(); }); await page.locator('#btn-jouer').click(); await page.waitForTimeout(900); expect(await page.evaluate(() => [window.app.lecteur.etat, window.Tone.Transport.state, window.app.lecteur.position > 0.5])).toEqual(['lecture', 'started', true]); await page.locator('#btn-stop').click();
    });
    for (const [nom, bouton] of [['Arrêter', '#btn-stop'], ['Pause', '#btn-jouer']]) test(`${nom} pendant le décompte : silence, et rien ne démarre tout seul @unique`, async ({ page }) => {
        await pret(page); await ecrire(page, [[[N(5), N(7), N(5), N(7)]], [[N(5), N(7), N(5), N(7)]]]); await page.evaluate(() => { window.app.lecteur.decompteActif = true; });
        await S.debuterEcoute(page); await page.locator('#btn-jouer').click(); await page.waitForTimeout(700); await page.locator(bouton).click(); await page.waitForTimeout(3000); const s = await S.finirEcoute(page), e = S.attaques(s); expect(e.length, `attaques à ${e.map((x) => x.toFixed(2))}`).toBeLessThanOrEqual(2);
        expect(await page.evaluate(() => window.Tone.Transport.state)).not.toBe('started');
        // Et on peut repartir : de l'arrêt, un décompte complet puis la musique ; de la pause, la musique.
        await S.debuterEcoute(page); await page.locator('#btn-jouer').click(); await page.waitForTimeout(3200); const e2 = S.attaques(await S.finirEcoute(page)); await page.locator('#btn-stop').click(); expect(e2.length, `au second départ : ${e2.map((x) => x.toFixed(2))}`).toBeGreaterThanOrEqual(5); e2.slice(1).forEach((t, i) => expect(Math.abs(t - e2[i] - 0.5)).toBeLessThan(0.035));
    });
});

test.describe('S13 — boucles et reprises', () => {
    test('boucle commencée à contretemps en ternaire : elle part sur le contretemps qu\'on entend @unique', async ({ page }) => {
        await pret(page); const c = (f) => [8, [[0, f]]]; await ecrire(page, [[[1, 3, 5, 7, 8, 7, 5, 3].map(c)]], { ternaire: true });
        const r = await page.evaluate(() => { const a = window.app, l = a.lecteur, T = window.Tone.Transport; l.definirBoucle(a.editeur.partition, 0, 0, { debutDansMesure: 0.5, finDansMesure: 2.5 }); l.programmer(a.editeur.partition); return [T.loopStart, T.loopEnd].map((x) => window.Tone.Time(x).toTicks() / T.PPQ); });
        expect(Math.abs(r[0] - 2 / 3)).toBeLessThan(0.02); expect(Math.abs(r[1] - 8 / 3)).toBeLessThan(0.02);
    });
    test('poser puis retirer une boucle au deuxième passage d\'une reprise : la musique ne saute pas ailleurs @unique', async ({ page }) => {
        await pret(page); await ouvrirMorceau(page, 'reprises'); await page.locator('#btn-jouer').click();
        await page.waitForFunction(() => { const l = window.app.lecteur, p = l._parcours?.passages; if (!p) return false; const i = p.findIndex((x, k) => p.findIndex((y) => y.mesure === x.mesure) < k), t = window.Tone.Transport.ticks / window.Tone.Transport.PPQ; return t > p[i].offset + 1 && t < p[i].offset + p[i].longueur - 0.5; }, null, { timeout: 30_000 });
        const r = await page.evaluate(async () => { const pause = () => new Promise((f) => setTimeout(f, 60)), a = window.app, l = a.lecteur, T = window.Tone.Transport, ou = () => l._sonneDepuisJoue(T.ticks / T.PPQ); const v = [ou()], m = l._mesureALaPosition(a.editeur.partition, v[0]); a.poserBoucleSurMesure(m); await pause(); v.push(ou()); l.retirerBoucle(a.editeur.partition); await pause(); v.push(ou()); return v; });
        await page.locator('#btn-stop').click(); expect(Math.abs(r[1] - r[0]), `avant ${r[0]}, boucle posée ${r[1]}`).toBeLessThan(0.5); expect(Math.abs(r[2] - r[0]), `retirée ${r[2]}`).toBeLessThan(0.5);
    });
    test('fermer l\'aide rythmique ne laisse pas de boucle fantôme @unique', async ({ page }) => {
        await pret(page); await ouvrirMorceau(page, 'reprises'); await page.evaluate(async () => { const a = window.app; a.poserBoucleSurMesure(1); a.ouvrirAideRythme(0); await a.basculerBoucleRythme(); await new Promise((r) => setTimeout(r, 300)); a.arreterBoucleRythme(); });
        expect(await page.evaluate(() => { const b = window.app.lecteur.boucleLecture; return b && [b.debut, b.fin]; }), 'la boucle posée avant est retrouvée').toEqual([1, 1]);
        await page.evaluate(async () => { const a = window.app; a.lecteur.retirerBoucle(); await a.basculerBoucleRythme(); a.arreterBoucleRythme(); }); expect(await page.evaluate(() => window.app.lecteur.boucleLecture)).toBeNull();
    });
});

test.describe('S14 — effets enchaînés', () => {
    const CAS = { 'glissé puis liaison': [[[0, 5, { lien: 'slide' }]], [[0, 7, { lien: 'tie' }]], [[0, 7]], [[0, 3]]], 'liaison puis glissé': [[[0, 5, { lien: 'tie' }]], [[0, 5, { lien: 'slide' }]], [[0, 7]], [[0, 3]]] };
    for (const piano of [false, true]) for (const [nom, l] of Object.entries(CAS)) test(`${nom} : une seule attaque, ${piano ? 'piano' : 'secours'} @unique`, async ({ page }) => {
        await pret(page, { piano }); await ecrire(page, [[l.map((n) => [4, n])]]); await page.locator('#btn-jouer').waitFor(); const n = await page.evaluate(() => { const l = window.app.lecteur; l.programmer(window.app.editeur.partition); return l._evenements.map((e) => [e.debut, e.duree]); }); expect(n).toEqual([[0, 3], [3, 1]]);
    });
    test('glissé en ternaire : il arrive sur la croche qu\'on entend @unique', async ({ page }) => {
        await pret(page); await ecrire(page, [[[[8, [[0, 5, { lien: 'slide' }]]], [8, [[0, 7]]], N(3), N(3), N(3)]]], { ternaire: true });
        const a = await page.evaluate(() => { const l = window.app.lecteur; l.programmer(window.app.editeur.partition); return l._evenements[0].glisse.etapes[0].arriveeA; }); expect(Math.abs(a - 2 / 3)).toBeLessThan(0.01);
    });
    test('liaison puis bend : le bend s\'entend, à sa place @unique', async ({ page }) => {
        await pret(page); await ecrire(page, [[[[2, [[0, 5, { lien: 'tie' }]]], [2, [[0, 5, { bend: { demiTons: 2 } }]]]]]]); const s = await S.ecouterLecture(page, 2.4), t = S.attaques(s)[0]; expect(S.attaques(s).length).toBe(1);
        expect(Math.abs(S.presence(s, t + 0.3, t + 0.9, 69).ecart), 'la note tenue').toBeLessThan(30); expect(Math.abs(S.presence(s, t + 1.7, t + 1.95, 71).ecart), 'puis poussée d\'un ton').toBeLessThan(40);
    });
    for (const piano of [false, true]) test(`le glissé qui finit le morceau n'est pas coupé avant la fin, ${piano ? 'piano' : 'secours'} @unique`, async ({ page }) => {
        await pret(page, { piano }); await ecrire(page, [[[N(3), N(3), [4, [[0, 5, { lien: 'slide' }]]], N(7)]]]); const s = await S.ecouterLecture(page, 2.6), t = S.attaques(s)[0]; const avant = dB(s, t + 1.8, t + 1.86), fin = dB(s, t + 1.93, t + 1.985); console.log('fin du glissé', piano, avant.toFixed(1), fin.toFixed(1)); expect(fin).toBeGreaterThan(avant - 6);
    });
});

test.describe('S15 — son de secours chargé', () => {
    test('accords de six cordes en croches, vite : aucune note abandonnée @unique', async ({ page }) => {
        const alertes = []; page.on('console', (m) => { if (/polyphony|dropped/i.test(m.text())) alertes.push(m.text()); });
        await pret(page); const A = [3, 3, 4, 5, 5, 3]; await ecrire(page, [0, 2].map((d) => [Array.from({ length: 8 }, () => [8, A.map((f, c) => [c, f + d])])]), { tempo: 180 }); await S.ecouterLecture(page, 3); expect(alertes.length, alertes[0]).toBe(0);
    });
    test('même hauteur sur deux voix, longue et courte : la longue tient @unique', async ({ page }) => {
        await pret(page); await ecrire(page, [[[[1, [[0, 5]]]], [[4, [[1, 10]]], [4], [2]]]]); const s = await S.ecouterLecture(page, 2.2), t = S.attaques(s)[0]; await ecrire(page, [[[[1, [[0, 5]]]]]]); const r = await S.ecouterLecture(page, 2.2), u = S.attaques(r)[0];
        const a = dB(s, t + 1.5, t + 1.8), b = dB(r, u + 1.5, u + 1.8); console.log('unisson', a.toFixed(1), b.toFixed(1)); expect(a).toBeGreaterThan(b - 4);
    });
});

test('S16 — écrire sans arrêt pendant la lecture : ni note doublée, ni perdue, ni décalée @unique', async ({ page }) => {
    await pret(page); await ouvrirMorceau(page, 'melodie'); const a = attendu('melodie'); await S.debuterEcoute(page); await page.locator('#btn-jouer').click();
    const fin = Date.now() + Math.min(9000, (a.duree * a.spn + 0.6) * 1000); let i = 0; while (Date.now() < fin) { await page.evaluate((i) => window.app.editeur.definirMeta('artiste', 'x' + i), i++); await page.waitForTimeout(90); }
    const s = await S.finirEcoute(page), d = S.confronter(s, a, { hauteurs: false }); await page.locator('#btn-stop').click(); console.log('reprogrammé', i, 'fois'); expect({ m: d.manquees, t: d.enTrop, d: d.decalages }).toEqual({ m: [], t: [], d: [] });
});
test('S17 — taper un tempo à trois chiffres pendant la lecture ne passe pas par 20 @unique', async ({ page }) => {
    await pret(page); await ouvrirMorceau(page, 'melodie'); await page.locator('#btn-jouer').click(); const vus = []; await page.locator('#champ-tempo').click(); await page.locator('#champ-tempo').press('Control+a'); for (const c of '140') { await page.keyboard.type(c); vus.push(await page.evaluate(() => Math.round(window.Tone.Transport.bpm.value))); } await page.waitForTimeout(700); vus.push(await page.evaluate(() => Math.round(window.Tone.Transport.bpm.value))); await page.locator('#btn-stop').click(); expect(vus[3]).toBe(140); expect(Math.min(...vus)).toBeGreaterThan(30);
});
test('la première note ne resonne pas après la fin du morceau @unique', async ({ page }) => {
    // Le hasard (un battement pile sur l'instant de l'arrêt) est joué ici à la main : le battement zéro, juste après la fin.
    await S.preparerEcoute(page); await ouvrir(page); await ouvrirMorceau(page, 'ternaire'); await S.reveiller(page);
    await page.evaluate(() => { window.app.lecteur.definirTempo(400); }); await page.locator('#btn-jouer').click(); await expect.poll(() => page.evaluate(() => window.app.lecteur.etat), { timeout: 8000 }).toBe('lecture'); await expect.poll(() => page.evaluate(() => window.app.lecteur.etat), { timeout: 8000 }).toBe('arret');
    expect(await page.evaluate(() => { let n = 0; const s = window.app.lecteur.synthe, o = s.triggerAttackRelease; s.triggerAttackRelease = () => { n++; }; Tone.Transport._processTick(Tone.now(), 0); s.triggerAttackRelease = o; return n; })).toBe(0);
    await page.locator('#btn-jouer').click(); await expect.poll(() => page.evaluate(() => window.app.lecteur.etat), { timeout: 4000 }).toBe('lecture');
});
