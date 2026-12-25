// LA PLACE DES ALTÉRATIONS ET DE LA PREMIÈRE NOTE (« Corriger le triolet ») : un triolet en tête de mesure touchait la barre, et son dièse
// recouvrait la note d'avant. On lit le DESSIN (les glyphes posés), pas les calculs : c'est lui qui se recouvrait.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, plan, bilan } = creerHarnais('place des altérations');

(async () => {
    plan(20);
    const { page, erreurs, fermer } = await ouvrirApp();
    try {
        await page.evaluate(async () => {
            const S = await import('/src/model/score.js'), L = await import('/src/engine/layout.js'), G = await import('/src/engine/glyphs.js');
            const crochets = new Set([1, 2, 3].flatMap((n) => [G.crochet(n, -1), G.crochet(n, 1)])), alts = new Set(Object.values(G.ALTERATIONS)), tetes = new Set([1, 2, 4, 8].map((v) => G.teteDe(v)));
            const FIG = { u: { valeur: 4, points: 1 }, p: { valeur: 8, points: 1 }, n: { valeur: 4 }, c: { valeur: 8 }, d: { valeur: 16 }, q: { valeur: 32 }, t: { valeur: 8, nolet: { dans: 3, valent: 2 } } };
            // « t1/5 » : une croche de triolet, corde 1, case 5 (au piano : t0/61). Une voix = une chaîne, une mesure = une voix ou plusieurs.
            window.graver = (instrument, mesures, options = {}) => {
                const p = S.creerPartition(instrument);
                p.mesures = mesures.map((voix, i) => {
                    const m = S.creerMesure({ voix: [].concat(voix).map((v) => ({ evenements: v.split(' ').map((x) => { if (x[1] === '-') return S.creerEvenement({ points: 0, nolet: null, ...FIG[x[0]] }, []); const [corde, frette] = x.slice(1).split('/').map(Number); return S.creerEvenement({ points: 0, nolet: null, ...FIG[x[0]] }, [S.creerNote(corde, frette)]); }) })) });
                    if (!i) { m.signature = { battements: 4, unite: 4 }; m.armure = 0; m.mode = 'majeur'; }
                    return m;
                });
                const page = L.mettreEnPage(p, options), u = 8;
                const boite = (q) => { const b = G.boiteDe(q.traits); return { g: q.x + b.gauche * q.echelle, d: q.x + b.droite * q.echelle, h: q.y + b.haut * q.echelle, b: q.y + b.bas * q.echelle }; };
                const glyphes = page.primitives.filter((q) => q.t === 'glyphe'), A = glyphes.filter((q) => alts.has(q.traits)).map(boite), T = glyphes.filter((q) => tetes.has(q.traits)).map(boite);
                const masques = page.primitives.filter((q) => q.t === 'rect' && q.couleur === 'papier'), M = page.ancrages.mesures;
                const C = glyphes.filter((q) => crochets.has(q.traits)).map(boite);
                return {
                    crochets: C.length, accrochees: C.filter((c) => T.some((t) => c.g < t.g && Math.min(c.d, t.d) - Math.max(c.g, t.g) > 0.01 && Math.min(c.b, t.b) - Math.max(c.h, t.h) > 0.01)).length,
                    alterations: A.length, tetes: T.length,
                    recouvertes: A.filter((a) => T.some((t) => Math.min(a.d, t.d) - Math.max(a.g, t.g) > 0.01 && Math.min(a.b, t.b) > Math.max(a.h, t.h))).length,
                    // L'espace entre la barre qui ouvre chaque mesure (sauf la première de la ligne) et ce qui la suit : têtes, altérations, masques des chiffres.
                    apresBarre: M.slice(1).map((m) => Math.min(...[...A.map((x) => [x.g, x.d]), ...T.map((x) => [x.g, x.d]), ...masques.map((r) => [r.x, r.x + r.w])].filter(([, d]) => d > m.x).map(([g]) => g)) - m.x).map((x) => x / u),
                    largeurs: M.map((m) => +((m.xFin - m.x) / u).toFixed(3)),
                    x: M.map((m, i) => page.ancrages.evenements.filter((e) => e.mesure === i && !e.voix).map((e) => (e.x - m.x) / u)),
                    debuts: M.map((m, i) => page.ancrages.evenements.filter((e) => e.mesure === i && !e.voix).map((e) => (e.xDebut - m.x) / u)),
                    // La page grandit pour accueillir une mesure trop large : c'est la largeur DEMANDÉE qui compte.
                    deborde: Math.max(...M.map((m) => m.xFin)) > (options.largeurPage || page.largeur),
                };
            };
        });
        const graver = (i, m, o) => page.evaluate(([a, b, c]) => window.graver(a, b, c), [i, m, o]);
        const NOIRES = 'n1/1 n1/3 n0/0 n0/1', pres = (a, b) => Math.abs(a - b) < 0.005;
        const temoin = await graver('guitare', [NOIRES, NOIRES]);

        // --- Le cas signalé : triolet en tête de mesure, dièse sur sa deuxième note ---
        const triolet = await graver('guitare', [NOIRES, 't1/1 t1/2 t1/3 n1/1 n0/0 n0/1']);
        check(triolet.alterations === 2 && triolet.recouvertes === 0, `le dièse du triolet ne recouvre plus la note d'avant (${triolet.recouvertes}/${triolet.alterations})`);
        check(triolet.apresBarre[0] >= 0.29, `la première note et son chiffre laissent un blanc après la barre (${triolet.apresBarre[0].toFixed(2)} interligne)`);
        const pas = triolet.debuts[1].filter((_, i) => i === 0 || i >= 3), ecarts = pas.slice(1).map((x, i) => x - pas[i]);
        check(Math.max(...ecarts) - Math.min(...ecarts) < 0.005, `les temps restent égaux entre eux (${ecarts.map((e) => e.toFixed(2))})`);
        check(triolet.largeurs[1] - temoin.largeurs[1] < 0.6, `et la mesure ne s'élargit presque pas (${temoin.largeurs[1]} → ${triolet.largeurs[1]})`);
        const nature = await graver('guitare', [NOIRES, 't2/0 t2/2 t2/4 n0/0 n0/1 n0/3', 'd1/1 d1/3 d1/5 d1/6 n0/0 n0/1 n0/3']);
        check(nature.apresBarre.every((x) => x >= 0.29) && nature.largeurs.slice(1).every((l) => pres(l, 21.4)), `sans altération, le recul se prend sur la fin de la mesure, qui garde sa largeur (${nature.largeurs.slice(1)})`);

        // --- Première note altérée ---
        const croche = await graver('guitare', [NOIRES, 'c1/2 c1/3 n1/1 n0/0 n0/1']);
        check(croche.apresBarre[0] >= 0.29, `un dièse en tête de mesure ne chevauche pas la barre (${croche.apresBarre[0].toFixed(2)})`);
        const deux = await graver('guitare', [NOIRES, 'd0/12 d0/13 d0/12 d0/10 n1/1 n0/0 n0/1']);
        check(deux.apresBarre[0] >= 0.29, `une case à deux chiffres non plus (${deux.apresBarre[0].toFixed(2)})`);

        // --- Doubles croches chromatiques : le temps ne suffit pas, la mesure s'élargit ---
        const chroma = await graver('guitare', [NOIRES, 'd1/1 d1/2 d1/3 d1/4 n0/0 n0/1 n0/3']);
        check(chroma.alterations === 2 && chroma.recouvertes === 0, 'doubles croches chromatiques : rien ne se recouvre');
        const t = chroma.debuts[1].filter((_, i) => i === 0 || i >= 4), e = t.slice(1).map((x, i) => x - t[i]);
        check(Math.max(...e) - Math.min(...e) < 0.005, `et les temps restent égaux entre eux (${e.map((x) => x.toFixed(2))})`);

        // --- Ce qui n'avait pas de défaut ne bouge pas d'un pixel ---
        const calme = await graver('guitare', [NOIRES, 'c1/1 c1/3 c0/0 c0/1 n1/1 n0/0', 'n1/1 n1/2 n0/0 n0/1']);
        check(calme.largeurs.slice(1).every((l) => pres(l, 21.4)), `croches naturelles, ou dièse sur une noire : la largeur de toujours (${calme.largeurs.slice(1)})`);
        check([1.05, 3.55, 6.05, 8.55, 12.1, 17.1].every((x, i) => pres(calme.x[1][i], x)), `et les notes à leur place de toujours (${calme.x[1].map((x) => x.toFixed(2))})`);
        check(temoin.largeurs[0] === triolet.largeurs[0] && temoin.x[0].every((x, i) => pres(x, triolet.x[0][i])), 'les mesures voisines ne bougent pas');

        // --- Une double SEULE en fin de temps : son crochet tombait sur la note suivante, à la même hauteur ou plus haute ---
        const seule = await graver('guitare', [NOIRES, 'd3/3 d3/3 c- p- d3/2 d3/3 d3/3 u-', 'p- d3/2 d3/3 d3/2 d4/3 p4/2 c4/2 c4/3 c3/3']);
        check(seule.crochets === 3 && !seule.accrochees, `le crochet d'une double isolée ne touche pas la note d'après (${seule.accrochees}/${seule.crochets})`);
        check(seule.largeurs.slice(1).every((l) => pres(l, 21.4)), `et c'est sa hampe qui se retourne : aucune note ne bouge pour lui (${seule.largeurs.slice(1)})`);

        // --- Le cas extrême est plafonné ---
        const triples = await graver('guitare', [NOIRES, Array.from({ length: 32 }, (_, i) => `q1/${1 + (i % 4)}`).join(' ')]);
        // Deux fois vingt interlignes, la marge d'avant la barre, et ce que les chiffres serrés réclament en plus (desserrerChiffres).
        check(triples.largeurs[1] <= 45, `trente-deux triples chromatiques : la mesure double à peu près, sans plus (${triples.largeurs[1]})`);
        const etroite = await graver('guitare', [NOIRES, Array.from({ length: 16 }, (_, i) => `d0/${1 + (i % 4)}`).join(' ')], { largeurPage: 380 });
        check(!etroite.deborde, 'et sur un écran étroit, elle ne sort pas de la page');

        // --- Piano, TAB seule ---
        const piano = await graver('piano', [['n0/72 n0/76 n0/79 n0/76', 'n0/48 n0/50 n0/52 n0/53'], ['t0/72 t0/73 t0/74 n0/76 n0/77 n0/79', 'c0/49 c0/50 n0/52 n0/53 n0/55']]);
        check(piano.alterations === 2 && piano.recouvertes === 0 && piano.apresBarre[0] >= 0.29, `au piano aussi, chaque main sur sa portée (${piano.recouvertes}, ${piano.apresBarre[0].toFixed(2)})`);
        const mains = []; for (const f of [54, 53]) mains.push((await graver('piano', [['n0/72 n0/76 n0/79 n0/76', 'n0/48 n0/50 n0/52 n0/53'], ['d0/72 d0/74 d0/76 d0/77 d0/72 d0/74 d0/76 d0/77 n0/77 n0/79', `n0/48 c0/52 c0/${f} n0/52 n0/53`]])).largeurs[1]);
        check(pres(mains[0], mains[1]), `un dièse à la main gauche ne pousse pas les doubles croches de la droite (${mains})`);
        const tab = await graver('guitare', [NOIRES, 'd1/1 d1/2 d1/3 d1/4 n1/2 n0/2 n0/4'], { avecPortee: false });
        check(pres(tab.largeurs[1], 21.4), `sans portée, aucune place gardée pour des altérations qu'on ne voit pas (${tab.largeurs[1]})`);
        check(!erreurs.length, `aucune erreur (${erreurs})`);
    } finally { await fermer(); }
    bilan();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
