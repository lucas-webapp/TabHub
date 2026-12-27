// LOT 2 — SON : ce qui sort des haut-parleurs est-il ce qui est écrit ? Le signal est enregistré puis analysé (_socle/son.js).
const { test, expect, ouvrir, taper, controler, choisirSignature } = require('../_socle/appli');
const { NOMS, PAR_SIGNATURE, MORCEAUX, attendu, ouvrirMorceau } = require('../_socle/corpus');
const { recopier } = require('../_socle/recopie');
const S = require('../_socle/son');

// « manche » s'écoute en S3 : des notes qui résonnent ensemble battent, et le détecteur d'attaques prendrait ces battements pour des coups.
const SANS_LONG = NOMS.filter((n) => n !== 'long' && n !== 'manche');
async function pret(page, nom, { piano = false } = {}) {
    await S.preparerEcoute(page); if (piano) await S.servirPiano(page);
    await ouvrir(page); if (nom) await ouvrirMorceau(page, nom);
    await S.reveiller(page, { piano });
}
const tempo = async (page, bpm) => { await page.locator('#champ-tempo').fill(String(bpm)); await page.locator('#champ-tempo').press('Enter'); };
const vitesse = async (page, v) => { await page.locator('#btn-vitesse').click(); await page.locator(`.panneau-vitesses [data-valeur="${v}"]`).click(); await page.locator('.panneau-ok').click(); };
const reglerVolume = async (page, id, v) => { await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Son"]').click(); await page.locator(id).fill(String(v)); await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click(); };
/** Le niveau entre deux instants du signal, en décibels. */
const dB = (s, a, b) => 20 * Math.log10(S.energie(s.x, a * s.sr, b * s.sr) + 1e-9);

// Des doubles à 46 Hz ne durent que sept vibrations : trop peu pour en lire la hauteur au quart de ton. Les attaques, elles, se comptent à la bonne fenêtre.
const GRAVE_ET_BREF = { N: 4096, hauteurs: false, tolerance: 0.045 };
test.describe('S1 — tout le corpus, note à note', () => {
    // Dans le grave, une fenêtre d'analyse courte prend les vibrations de la corde pour des attaques : la basse en demande une longue.
    // Au piano, les morceaux « par signature » n'apprendraient rien de plus : c'est le même calcul des instants, déjà écouté au son de secours.
    for (const piano of [false, true]) for (const nom of SANS_LONG.filter((n) => !piano || !PAR_SIGNATURE.includes(n))) test(`« ${nom} », ${piano ? 'piano' : 'son de secours'} @unique`, async ({ page }) => {
        await pret(page, nom, { piano }); const a = attendu(nom);
        S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a, { piano, N: nom === 'basse' ? 4096 : 1024, ...(nom === 'recopie' ? GRAVE_ET_BREF : {}) });
    });
});

test.describe('S1 — la partition recopiée au clavier s\'entend', () => {
    for (const piano of [false, true]) test(`tapée note à note puis jouée, ${piano ? 'piano' : 'son de secours'} @unique`, async ({ page }) => {
        test.setTimeout(120_000); await pret(page, null, { piano });
        await page.evaluate(() => { const e = window.app.editeur; e.nouveau('basse4'); e.definirTempo(100); });
        await recopier(page);
        // L'aperçu de la dernière note tapée résonne encore : sans attendre qu'il s'éteigne, il est pris pour une attaque de la lecture (une fois sur deux, 27/12).
        await page.waitForTimeout(1500);
        const a = attendu('recopie'); S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a, { piano, ...GRAVE_ET_BREF });
    });
    test('une basse s\'entend sur un petit haut-parleur, même sans le piano @unique', async ({ page }) => {
        // Ce qu'un téléphone rend d'une note : ce qui dépasse 200 Hz. Le mi grave d'une basse contre une note du milieu de la guitare.
        const niveau = async (note) => { const s = await (async () => { await S.debuterEcoute(page); await page.waitForTimeout(150); await page.evaluate((x) => window.app.lecteur.synthe.triggerAttackRelease(x, 0.5), note); await page.waitForTimeout(700); return S.finirEcoute(page); })();
            const rc = 1 / (2 * Math.PI * 200), al = rc / (rc + 1 / s.sr); let u = s.x, v;
            for (let tour = 0; tour < 2; tour++) { v = new Float32Array(u.length); for (let i = 1; i < u.length; i++) v[i] = al * (v[i - 1] + u[i] - u[i - 1]); u = v; } return 20 * Math.log10(S.energie(u, 0, u.length) + 1e-9); };
        await pret(page, null); await page.evaluate(() => { const e = window.app.editeur; e.nouveau('basse4'); window.app.lecteur.regarderInstrument(e.partition); }); const milieu = await niveau('E3'), basse = await niveau('E1');
        expect(milieu, 'la note du milieu s\'entend').toBeGreaterThan(-60); expect(milieu - basse, 'écart en décibels').toBeLessThan(13);
    });
});

test.describe('S2 — le rythme à tous les tempos', () => {
    for (const nom of ['rythmes', 'ternaire', 'melodie']) for (const bpm of [60, 200]) test(`« ${nom} » à ${bpm} @unique`, async ({ page }) => {
        await pret(page, nom); await tempo(page, bpm); const a = attendu(nom); a.spn = 60 / bpm;
        S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a, { hauteurs: bpm < 200 });
    });
    test('48 mesures : le décalage ne s\'accumule pas @unique', async ({ page }) => {
        test.setTimeout(240_000); await pret(page, 'long'); const a = attendu('long');
        S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a, { hauteurs: false });
    });
});

test.describe('S3 — effets', () => {
    for (const piano of [false, true]) test(`bend et glissé arrivent juste, hammer plus doux, ${piano ? 'piano' : 'secours'} @unique`, async ({ page }) => {
        await pret(page, 'effets', { piano }); const a = attendu('effets'), s = await S.ecouterLecture(page, 9 * a.spn + 0.6), t0 = S.attaques(s)[0], q = a.spn;
        const juste = (de, fin, midi) => Math.abs(S.presence(s, t0 + de * q, t0 + fin * q, midi).ecart);
        expect(juste(2.05, 2.5, 60), 'glissé : départ do4').toBeLessThan(35);
        expect(juste(3.1, 3.7, 64), 'glissé : arrivée mi4, sur le temps').toBeLessThan(35);
        expect(juste(4.65, 4.95, 69), 'bend : arrivée un ton plus haut (la4)').toBeLessThan(35);
        // La note martelée (ré4, 62) contre la même note attaquée au coup d'après (mesure 1, n° 3).
        const f = (n) => S.amplitude(s, t0 + n * q + 0.03, t0 + n * q + 0.3, 62);
        expect(f(0.5), 'la note martelée est plus douce que la même note attaquée').toBeLessThan(f(1) * 0.9);
    });
});

test.describe('S3 — effets de manche', () => {
    for (const piano of [false, true]) test(`vibrato, harmoniques, accord égrené, laisser sonner, ${piano ? 'piano' : 'secours'} @unique`, async ({ page }) => {
        await pret(page, 'manche', { piano }); const a = attendu('manche'), s = await S.ecouterLecture(page, 18 * a.spn + 0.6), t0 = S.attaques(s)[0], q = a.spn;
        const force = (de, fin, midi) => S.amplitude(s, t0 + de, t0 + fin, midi);
        // LE VIBRATO, vu par la hauteur mesurée sur de courtes fenêtres : elle monte et redescend plusieurs fois, sans jamais passer sous la note.
        const hauteurs = []; for (let t = 2 * q + 0.25; t < 3.6 * q; t += 0.03) { let m = [-1, 0]; for (let c = 68.6; c <= 70; c += 0.05) { const f = force(t, t + 0.06, c); if (f > m[0]) m = [f, c]; } hauteurs.push(m[1]); }
        const milieu = (Math.max(...hauteurs) + Math.min(...hauteurs)) / 2; let passages = 0; for (let i = 1; i < hauteurs.length; i++) if ((hauteurs[i] > milieu) !== (hauteurs[i - 1] > milieu)) passages++;
        expect(Math.max(...hauteurs) - Math.min(...hauteurs), 'la hauteur ondule').toBeGreaterThan(0.2); expect(passages, 'plusieurs fois').toBeGreaterThan(6);
        // L'HARMONIQUE de la case 7 sonne une octave AU-DESSUS de la case.
        expect(force(5 * q + 0.1, 5 * q + 0.6, 69), 'corde de ré, case 7 : la4').toBeGreaterThan(3 * force(5 * q + 0.1, 5 * q + 0.6, 57));
        // L'ACCORD ÉGRENÉ : 60 ms après le début, la basse sonne déjà et l'aigu pas encore ; à l'envers, le contraire.
        const debut = (n, midi) => force(n * q + 0.005, n * q + 0.115, midi);
        expect(debut(8, 45), 'vers l\'aigu : la basse d\'abord').toBeGreaterThan(2 * debut(8, 64)); expect(debut(10, 67), 'vers le grave : l\'aigu d\'abord').toBeGreaterThan(2 * debut(10, 43));
        // LAISSER SONNER : le la de la première croche s'entend encore deux temps plus tard.
        expect(force(14 * q, 14 * q + 0.35, 45), 'la basse tient (elle s\'éteint d\'elle-même, mais elle est là)').toBeGreaterThan(0.05 * force(12 * q + 0.05, 12 * q + 0.4, 45));
    });
});

test.describe('S5 — arrêter, reprendre', () => {
    for (const piano of [false, true]) for (const bouton of ['#btn-stop', '#btn-jouer']) test(`${bouton === '#btn-stop' ? 'Arrêter' : 'Pause'} coupe le son, ${piano ? 'piano' : 'secours'} @unique`, async ({ page }) => {
        await pret(page, 'accords', { piano }); await S.debuterEcoute(page); await page.locator('#btn-jouer').click(); await page.waitForTimeout(1500);
        const t = await page.evaluate(() => window.Tone.getContext().rawContext.currentTime); await page.locator(bouton).click(); await page.waitForTimeout(3000);
        const s = await S.finirEcoute(page), c = t - s.debut;
        expect(dB(s, c - 0.8, c), 'ça jouait').toBeGreaterThan(-45);
        expect(dB(s, c + 1.3, c + 2.6), 'silence une fois la seconde d\'extinction passée').toBeLessThan(dB(s, c - 0.8, c) - 40);
        expect(S.attaques(s).filter((x) => x > c + 0.35).length, 'plus aucune attaque').toBe(0);
    });
    test('pause puis reprise : rien de répété, rien de sauté @unique', async ({ page }) => {
        await pret(page, 'melodie'); const a = attendu('melodie'); await S.debuterEcoute(page); await page.locator('#btn-jouer').click(); await page.waitForTimeout(1750);
        await page.locator('#btn-jouer').click(); await page.waitForTimeout(1500); await page.locator('#btn-jouer').click(); await page.waitForTimeout(a.duree * a.spn * 1000 - 1000);
        const e = S.attaques(await S.finirEcoute(page)); expect(e.length).toBe(a.coups.length);
        const ecarts = e.slice(1).map((t, i) => t - e[i]), voulus = a.coups.slice(1).map((c, i) => (c.t - a.coups[i].t) * a.spn);
        expect(ecarts.filter((x, i) => Math.abs(x - voulus[i]) > 0.03).length, 'un seul intervalle allongé : celui de la pause').toBe(1);
    });
    test('dix Lecture / Arrêter rapides, puis le morceau sort normalement @unique', async ({ page }) => {
        await pret(page, 'melodie'); for (let i = 0; i < 10; i++) { await page.locator('#btn-jouer').click(); await page.waitForTimeout(40 + 25 * i); await page.locator('#btn-stop').click(); await page.waitForTimeout(30); }
        await page.waitForTimeout(1500); const a = attendu('melodie'); S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a);
    });
});

test.describe('S6 — vitesse, tempo, boucle', () => {
    for (const v of [75, 50, 25]) test(`vitesse ${v} % @unique`, async ({ page }) => {
        await pret(page, 'reprises'); await vitesse(page, v); const a = attendu('reprises'); a.spn *= 100 / v; test.setTimeout(120_000);
        S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a);
        expect(await page.evaluate(() => window.app.editeur.partition.meta.tempo), 'le tempo écrit n\'a pas bougé').toBe(140);
    });
    test('tempo changé pendant la lecture @unique', async ({ page }) => {
        await pret(page, 'melodie'); await S.debuterEcoute(page); await page.locator('#btn-jouer').click(); await page.waitForTimeout(1300); await tempo(page, 60); await page.waitForTimeout(12_000);
        const e = S.attaques(await S.finirEcoute(page)); expect(e.length, 'aucune note perdue ni doublée').toBe(attendu('melodie').coups.length);
        const d = e.slice(1).map((t, i) => t - e[i]); expect(d[0]).toBeCloseTo(0.5, 1); expect(d[6], 'croches à 60').toBeCloseTo(0.5, 1); expect(d[12], 'blanches à 60').toBeCloseTo(2, 1);
    });
    test('boucle d\'une mesure : ni trou ni note doublée au retour @unique', async ({ page }) => {
        await pret(page, 'melodie'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 2, 0)); await S.debuterEcoute(page); await taper(page, 'Alt+Space'); await page.waitForTimeout(7000);
        const s = await S.finirEcoute(page), e = S.attaques(s), d = e.slice(1).map((t, i) => t - e[i]);
        expect(e.length).toBeGreaterThan(20); expect(d.map((x) => Math.round(x * 1000)).filter((x) => Math.abs(x - 250) > 30), 'toutes les croches à 250 ms, tours compris').toEqual([]);
        for (const k of [0, 8, 16]) expect(Math.abs(S.presence(s, e[k] + 0.03, e[k] + 0.22, 55).ecart), `tour ${k / 8 + 1} : sol3`).toBeLessThan(25);
    });
    test('reculer le tempo d\'écriture pendant une boucle garde la boucle @unique', async ({ page }) => {
        await pret(page, 'melodie'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 2, 0)); await taper(page, 'Alt+Space'); await page.waitForTimeout(700); await taper(page, 'Delete'); await S.debuterEcoute(page); await page.waitForTimeout(4300);
        const s = await S.finirEcoute(page); expect(S.attaques(s).length, 'la boucle tourne encore, sans la note effacée').toBeGreaterThan(10); expect(await page.evaluate(() => window.app.lecteur.etat)).toBe('lecture');
    });
});

test.describe('S7 — métronome et décompte', () => {
    // Un morceau de silences : on n'entend que les clics. Les temps par mesure sont ceux de la signature.
    for (const [b, u, temps, noires] of [[4, 4, 4, 1], [3, 4, 3, 1], [2, 4, 2, 1], [5, 4, 5, 1], [6, 8, 2, 1.5], [3, 8, 1, 1.5], [9, 8, 3, 1.5], [12, 8, 4, 1.5], [7, 8, 7, 0.5], [2, 2, 2, 2]]) test(`métronome à ${b}/${u} @unique`, async ({ page }) => {
        await pret(page); await choisirSignature(page, { battements: b, unite: u }); await page.locator('#btn-metronome').click();
        const mesure = (b * 4 / u) * 0.5, s = await S.ecouterLecture(page, 2 * mesure + 0.35), e = S.attaques(s), attendus = [];
        for (let m = 0; m < 3; m++) for (let t = 0; t < temps; t++) attendus.push(m * mesure + t * noires * 0.5);
        const vus = e.filter((x) => x - e[0] < 2 * mesure - 0.05).map((x) => +(x - e[0]).toFixed(2)), voulus = attendus.filter((x) => x < 2 * mesure - 0.05);
        expect(vus.length, `${vus.join(' ')} pour ${voulus.join(' ')}`).toBe(voulus.length); vus.forEach((x, i) => expect(Math.abs(x - voulus[i])).toBeLessThan(0.035));
        const aigu = (t) => { const f = (hz) => S.presence(s, t, t + 0.03, 69 + 12 * Math.log2(hz / 440)).niveau; return f(1500) > Math.max(f(1000), f(1250)); };
        voulus.forEach((x, i) => expect(aigu(e[i]), `clic ${i + 1} ${i % temps ? 'ordinaire' : 'accentué'}`).toBe(i % temps === 0));
    });
    // Sept coups égaux ne disent pas où l'on est : les têtes de paquet se détachent, les croches entre elles s'effacent.
    for (const [nom, groupes] of [['cinq_huit', [2, 3]], ['sept_huit', [2, 2, 3]], ['sept_huit_322', [3, 2, 2]], ['huit_huit', [3, 3, 2]], ['onze_huit', [3, 3, 3, 2]]]) test(`mesure irrégulière ${groupes.join('+')} : le métronome fait entendre les paquets @unique`, async ({ page }) => {
        await pret(page, nom); await page.evaluate(() => { const e = window.app.editeur; e.partition.mesures.forEach((m) => m.voix[0].evenements.forEach((x) => { x.notes = []; x.silence = true; })); e.prevenir('edition'); }); await page.locator('#btn-metronome').click();
        const n = groupes.reduce((a, b) => a + b), croche = 30 / MORCEAUX[nom].tempo, s = await S.ecouterLecture(page, 2 * n * croche + 0.3), e = S.attaques(s), tetes = new Set(); let k = 0; for (const g of groupes) { tetes.add(k); k += g; }
        expect(e.length).toBeGreaterThanOrEqual(2 * n);
        const force = (i) => S.energie(s.x, e[i] * s.sr, (e[i] + 0.04) * s.sr);
        for (let i = 0; i < 2 * n; i++) { expect(Math.abs(e[i] - e[0] - i * croche), `clic ${i + 1}`).toBeLessThan(0.03); }
        const forts = [...Array(2 * n).keys()].filter((i) => tetes.has(i % n)).map(force), faibles = [...Array(2 * n).keys()].filter((i) => !tetes.has(i % n)).map(force);
        expect(Math.min(...forts), 'la plus faible tête de paquet sonne plus fort que la plus forte des autres croches').toBeGreaterThan(Math.max(...faibles) * 1.2);
    });
    for (const [nom, mesures, clics] of [['melodie', 2, 8], ['gigue_6_8', 1, 2], ['gigue_6_8', 2, 4], ['sept_huit', 1, 7]]) test(`décompte de ${mesures} mesure(s) sur « ${nom} » : ${clics} clics, puis la musique pile après @unique`, async ({ page }) => {
        await pret(page, nom); await page.locator('#btn-reglages').click(); await page.locator('.reglages-onglet[data-page="Son"]').click(); await page.locator('#champ-mesures-decompte').selectOption(String(mesures)); await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click();
        await page.locator('#btn-decompte').click(); const a = attendu(nom), sig = MORCEAUX[nom].champs?.[0].signature || { battements: 4, unite: 4 }, avant = mesures * sig.battements * 4 / sig.unite * a.spn;
        const s = await S.ecouterLecture(page, avant + a.duree * a.spn + 1), e = S.attaques(s); expect(e.length).toBe(a.coups.length + clics); expect(Math.abs(e[clics] - e[0] - avant), 'la première note tombe pile après').toBeLessThan(0.035);
    });
    test('décompte : une mesure de clics, puis la musique pile après @unique', async ({ page }) => {
        await pret(page, 'melodie'); await page.locator('#btn-decompte').click(); const a = attendu('melodie'), s = await S.ecouterLecture(page, 2 + a.duree * a.spn + 1), e = S.attaques(s);
        expect(e.length).toBe(a.coups.length + 4); [0, 0.5, 1, 1.5, 2, 2.5].forEach((t, i) => expect(Math.abs(e[i] - e[0] - t), `attaque ${i + 1}`).toBeLessThan(0.035));
    });
});

test.describe('S8 — volumes', () => {
    test('volume général à 0 : silence complet @unique', async ({ page }) => {
        await pret(page, 'accords'); await page.locator('#btn-metronome').click(); await reglerVolume(page, '#champ-volume-general', 0); await page.waitForTimeout(300);
        expect(S.pic((await S.ecouterLecture(page, 3)).x)).toBeLessThan(0.001);
    });
    test('volume du métronome à 0 : la musique seule @unique', async ({ page }) => {
        await pret(page, 'melodie'); await page.locator('#btn-metronome').click(); await reglerVolume(page, '#champ-volume-metronome', 0); const a = attendu('melodie'); S.toutEntendu(await S.ecouterLecture(page, a.duree * a.spn + 1), a);
    });
    // Son de secours seulement : le niveau des vrais échantillons de piano n'est pas connu ici.
    test('volumes au maximum, accords pleins et métronome : pas de saturation @unique', async ({ page }) => {
        await pret(page, 'accords'); await page.locator('#btn-metronome').click(); await reglerVolume(page, '#champ-volume-metronome', 100); const s = await S.ecouterLecture(page, 5.5);
        expect(S.pic(s.x)).toBeGreaterThan(0.02); expect(S.pic(s.x), 'crête du signal').toBeLessThanOrEqual(1);
    });
});

test.describe('S9 — écrire et entendre', () => {
    for (const [nom, touches, midis] of [['une note', ['5'], [69]], ['une basse', ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', '3'], [43]]]) test(`taper ${nom} la fait entendre @unique`, async ({ page }) => {
        await pret(page); await S.debuterEcoute(page); await taper(page, touches); await page.waitForTimeout(600); const s = await S.finirEcoute(page), e = S.attaques(s);
        expect(e.length).toBe(1); for (const m of midis) expect(Math.abs(S.presence(s, e[0] + 0.03, e[0] + 0.3, m).ecart)).toBeLessThan(50);
    });
    test('écrire pendant la lecture ne l\'arrête pas et la note neuve s\'entend au passage @unique', async ({ page }) => {
        await pret(page, 'melodie'); await S.debuterEcoute(page); await page.locator('#btn-jouer').click(); await page.waitForTimeout(900);
        await page.evaluate(() => window.app.editeur.placerCurseur(3, 0, 0, 0)); await taper(page, '9'); await page.waitForTimeout(6700);
        const s = await S.finirEcoute(page), e = S.attaques(s), t = e[0] + 6; expect(await controler(page)).toEqual([]);
        expect(Math.abs(S.presence(s, t + 0.05, t + 0.4, 73).ecart), 'do#5 ajouté dans l\'accord de la mesure 4').toBeLessThan(25);
        for (const c of attendu('melodie').coups) expect(e.some((x) => Math.abs(x - e[0] - c.t * 0.5) < 0.04), `note du temps ${c.t}`).toBe(true);
    });
    for (const geste of ['suspendre', 'interrompre puis cliquer Lecture deux fois']) test(`après une mise en veille (${geste}), le son revient au clic sur Lecture @unique`, async ({ page }) => {
        await pret(page, 'melodie'); await page.locator('#btn-jouer').click(); await page.waitForTimeout(700); if (geste === 'suspendre') await page.locator('#btn-stop').click();
        await page.evaluate(() => window.Tone.getContext().rawContext.suspend()); await page.waitForTimeout(500); if (geste !== 'suspendre') await page.locator('#btn-jouer').click();
        const s = await S.ecouterLecture(page, 2.5); expect(S.attaques(s).length, 'on entend de nouveau des notes').toBeGreaterThan(3);
    });
});

test('S10 — la tête de lecture est sur la note qu\'on entend @unique', async ({ page }) => {
    const tous = [];
    for (const nom of ['rythmes', 'ternaire', 'reprises']) {
        if (nom === 'rythmes') await pret(page, nom); else await ouvrirMorceau(page, nom);
        const a = attendu(nom); await page.evaluate(() => { window.__tete = []; const c = window.Tone.getContext().rawContext, f = () => { const l = window.app.lecteur; if (l.etat === 'lecture') window.__tete.push([c.currentTime - (l._retard || 0), l.position]); if (window.__tete) requestAnimationFrame(f); }; requestAnimationFrame(f); });
        const s = await S.ecouterLecture(page, a.duree * a.spn + 1), tete = await page.evaluate(() => { const t = window.__tete; window.__tete = null; return t; }), e = S.attaques(s), defauts = [];
        // Le temps ÉCRIT de chaque coup : sans reprise ni ternaire c'est celui de l'attente ; sinon on compare au départ de la mesure (reprises) ou au demi-temps (ternaire).
        const ecrit = (c) => { if (nom === 'ternaire') { const r = c.t % 1; return Math.abs(r - 2 / 3) < 1e-6 ? c.t - r + 0.5 : c.t; } if (nom === 'reprises') { const i = Math.floor(c.t / 4); return MORCEAUX.reprises.parcours[i] * 4 + c.t % 4; } return c.t; };
        a.coups.forEach((c, i) => { const T = s.debut + e[i], /* au retour d'une reprise, l'image la plus proche peut être juste AVANT le saut : on garde la plus juste des images voisines (une vraie avance se voit sur toutes) */ pres = tete.filter((x) => Math.abs(x[0] - T) < 0.05), ecarts = (pres.length ? pres : [tete.reduce((m, x) => (Math.abs(x[0] - T) < Math.abs(m[0] - T) ? x : m))]).map((v) => (v[1] - ecrit(c)) * a.spn - (v[0] - T)), ecart = ecarts.reduce((m, x) => (Math.abs(x) < Math.abs(m) ? x : m)); if (Math.abs(ecart) > 0.06) defauts.push(`${nom}, coup ${i + 1} : la tête est ${Math.round(ecart * 1000)} ms ${ecart > 0 ? 'en avance' : 'en retard'}`); });
        tous.push(...defauts.slice(0, 3)); await page.locator('#btn-stop').click(); await page.waitForTimeout(200);
    }
    expect(tous).toEqual([]);
});
