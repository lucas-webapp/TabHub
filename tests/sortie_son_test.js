// La SORTIE du son : le limiteur (défaut S8-1) et la tête de lecture (S10-1).
//   • des accords pleins et le métronome dépassaient le maximum (crête 1,26) : la sortie ne doit jamais dépasser 1 ;
//   • un passage CALME garde exactement son volume, et l'écart entre deux notes ne bouge pas ;
//   • la tête de lecture attend le premier son : elle ne part ni pendant le dixième de seconde du lancement, ni pendant le décompte.
// Rendu HORS LIGNE (Tone.Offline) : mesuré sur le signal exact, sans dépendre de la charge de la machine.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('sortie du son');

(async () => {
    plan(8);
    const { page, erreurs, fermer } = await ouvrirApp();
    try {
        await page.click('#btn-jouer'); await page.waitForTimeout(300); await page.click('#btn-stop');   // charge et arme Tone
        const r = await page.evaluate(async () => {
            const T = window.Tone, l = window.app.lecteur;
            const rendre = async (limite, niveaux) => (await T.Offline(() => {
                const D = T.getDestination();
                if (limite) l._poserLimiteur(new Proxy(T, { get: (t, k) => (k === 'Destination' ? D : t[k]) }));
                niveaux.forEach(([t, duree, amp], i) => { const o = new T.Oscillator(440 + 110 * i, 'sine'), g = new T.Gain(amp).connect(D); o.connect(g); o.start(t).stop(t + duree); });
            }, 2.2, 1)).getChannelData(0);
            const pic = (x, a, b) => { let m = 0; for (let i = Math.round(a * 44100); i < Math.round(b * 44100); i++) m = Math.max(m, Math.abs(x[i])); return m; };
            const debut = (x, a) => { let i = Math.round(a * 44100); while (i < x.length && Math.abs(x[i]) < 0.02) i++; return i / 44100; };
            const calme = [[0.1, 0.5, 0.3], [1.2, 0.5, 0.45]], fort = [[0.1, 1, 0.9], [0.1, 1, 0.8], [1.4, 0.4, 3]];
            const c0 = await rendre(false, calme), c1 = await rendre(true, calme), f0 = await rendre(false, fort), f1 = await rendre(true, fort);
            const dB = (a, b) => 20 * Math.log10(a / b);
            return { sr: T.context.sampleRate, avant: pic(f0, 0, 2.2), apres: pic(f1, 0, 2.2), tenu: pic(f1, 0.6, 1),
                calme: [dB(pic(c1, 0.3, 0.6), pic(c0, 0.3, 0.6)), dB(pic(c1, 1.4, 1.7), pic(c0, 1.4, 1.7))],
                ecart: (debut(c1, 1) - debut(c1, 0)) - (debut(c0, 1) - debut(c0, 0)), retard: debut(c1, 0) - debut(c0, 0) };
        });
        exiger(r.avant > 1.5 && r.apres <= 1, `des sons très forts ensemble ne dépassent jamais le maximum (${r.avant.toFixed(2)} → ${r.apres.toFixed(2)})`);
        check(r.tenu > 0.65, `et restent forts (${r.tenu.toFixed(2)})`);
        check(r.calme.every(d => Math.abs(d) < 0.2), `un passage calme garde son volume (${r.calme.map(d => d.toFixed(2)).join(' et ')} dB d'écart)`);
        check(Math.abs(r.ecart) < 0.001, `l'écart entre deux notes ne bouge pas (${(r.ecart * 1000).toFixed(2)} ms)`);
        check(r.retard < 0.012, `et le retard commun est inaudible (${(r.retard * 1000).toFixed(1)} ms)`);

        // --- La tête de lecture --------------------------------------------------------------------------
        const tete = await page.evaluate(async () => {
            const l = window.app.lecteur, T = window.Tone, suivre = async (duree) => {
                const vus = []; const t0 = performance.now();
                while (performance.now() - t0 < duree) { await new Promise(requestAnimationFrame); vus.push({ apres: T.context.currentTime - l._depart.instant, pos: l.position }); }
                l.arreter(); await new Promise(f => setTimeout(f, 100)); return vus;
            };
            const e = window.app.editeur; e.nouveau('guitare'); e.definirTempo(120); e.saisirChiffre(5);
            l.decompteActif = false; await l.jouer(e.partition, 0); const simple = await suivre(700);
            l.decompteActif = true; await l.jouer(e.partition, 0); const decompte = await suivre(2700); l.decompteActif = false;
            await l.jouer(e.partition, 2); const milieu = await suivre(300);
            return { simple, decompte, milieu };
        });
        const avant = (l) => l.filter(v => v.apres < 0), ecartMax = (l, d) => Math.max(...l.filter(v => v.apres > 0.03).map(v => Math.abs(v.pos - d - v.apres * 2)));
        exiger(avant(tete.decompte).length > 20 && avant(tete.decompte).every(v => v.pos === 0), 'pendant le décompte, la tête attend au départ');
        check([...avant(tete.simple)].every(v => v.pos === 0) && avant(tete.milieu).every(v => v.pos === 2), 'au lancement aussi, y compris depuis le milieu du morceau');
        // Une image de retard au plus, en noires : 0,12 = 60 ms à 120 BPM. L'ancienne avance valait 0,2.
        check([[tete.simple, 0], [tete.decompte, 0], [tete.milieu, 2]].every(([l, d]) => ecartMax(l, d) < 0.12), `puis elle suit ce qu'on entend (écart le plus grand : ${[[tete.simple, 0], [tete.decompte, 0], [tete.milieu, 2]].map(([l, d]) => (ecartMax(l, d) * 500).toFixed(0)).join(', ')} ms)`);

        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }
    bilan();
})().catch(err => { console.error(err); process.exit(1); });
