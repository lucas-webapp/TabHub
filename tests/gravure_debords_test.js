// Ce qu'on écrit se LIT EN ENTIER : rien ne sort de la feuille, rien ne se recouvre (défauts A3-1, A3-2, A3-3, A5-1, A6-1, A7-1, A7-2).
// Mesuré sur le SVG réellement affiché (boîte de chaque texte et de chaque tracé), pas sur le calcul du moteur : c'est l'encre qui compte.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('gravure — débords');

(async () => {
    plan(21);
    const { page, erreurs, fermer } = await ouvrirApp({ viewport: { width: 1280, height: 900 } });
    try {
        const graver = (nom) => page.evaluate(async (nom) => {
            const m = await import('/src/model/score.js'), app = window.app;
            const ev = (valeur, notes, plus = {}) => m.creerEvenement({ valeur, ...(plus.points ? { points: plus.points } : {}) }, notes.map(([c, f]) => m.creerNote(c, f)), plus.reste || {});
            const mes = (es, plus = {}) => m.creerMesure({ voix: [{ evenements: es }], ...plus });
            const faire = { instrument: 'guitare', mesures: [], meta: {}, tabSeule: false };
            const LONG = 'Une très longue chanson dont le titre ne finit jamais, même sur une grande feuille de papier, et qui continue encore un peu plus loin que prévu';
            const noires = () => mes([1, 2, 3, 4].map(f => ev(4, [[1, f]])));
            if (nom === 'ordinaire') faire.mesures = [noires(), noires(), noires(), noires()];
            if (nom === 'seize') faire.mesures = [mes(Array.from({ length: 16 }, (_, i) => ev(16, [[0, 12 + i % 4]]))), noires()];
            if (nom === 'aigu') { faire.mesures = [mes([ev(4, [[0, 24]]), ev(4, [[0, 22]]), ev(2, [[0, 24]])], { armure: -4, accord: null }), noires()]; }
            if (nom === 'grave') { faire.instrument = 'piano'; faire.mesures = [m.creerMesure({ voix: [{ evenements: [ev(1, [[0, 72]])] }, { evenements: [24, 28, 34, 21, 24, 28, 34, 21].map(h => ev(8, [[0, h]])) }] })]; }
            if (nom === 'tabseule') { faire.tabSeule = true; faire.mesures = [m.creerMesure({ voix: [{ evenements: Array.from({ length: 32 }, (_, i) => ev(32, [[i < 16 ? 0 : 5, 3 + i % 9]])) }] })]; }
            if (nom === 'titres') { faire.meta = { titre: LONG, sousTitre: LONG, artiste: LONG }; faire.mesures = [noires()]; }
            if (nom === 'accords') { const l = Array.from({ length: 8 }, () => ev(8, [[1, 3]])); l[2].accord = 'C#m7b5/G#'; l[3].accord = 'F#m7b5/C#'; l[4].accord = 'Bbmaj7#11'; l[7].accord = 'Bbmaj7#11/F#(add13)'; faire.mesures = [mes(l, { annotation: 'Refrain instrumental avec solo' }), mes([ev(1, [[1, 3]])], { annotation: 'Refrain instrumental avec chœurs' }), noires()]; }
            const p = m.creerPartition(faire.instrument); Object.assign(p.meta, { titre: 'Essai', artiste: '', sousTitre: '' }, faire.meta); p.mesures = faire.mesures;
            app.appliquerTabSeule(faire.tabSeule); app.editeur.remplacer(p); await new Promise(r => setTimeout(r, 250));
            const svg = document.querySelector('#feuille svg'), S = svg.getBoundingClientRect(), eps = 1;
            // Le fond coloré de la mesure et le curseur ne sont pas de l'encre.
            const encre = [...svg.querySelectorAll('text, path, line, circle, ellipse, polygon, use')].map(e => ({ e, b: e.getBoundingClientRect() })).filter(x => x.b.width || x.b.height);
            const dehors = encre.filter(({ b }) => b.left < S.left - eps || b.right > S.right + eps || b.top < S.top - eps || b.bottom > S.bottom + eps).map(({ e }) => e.textContent || e.tagName);
            const textes = encre.filter(x => x.e.tagName === 'text' && /[\p{L}\p{N}]/u.test(x.e.textContent) && !/[\uE000-\uF8FF]/.test(x.e.textContent));
            const choc = [];
            for (let i = 0; i < textes.length; i++) for (let j = i + 1; j < textes.length; j++) {
                const a = textes[i].b, b = textes[j].b, x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                if (x > 0.5 && y > Math.min(a.height, b.height) * 0.45) choc.push(`${textes[i].e.textContent} / ${textes[j].e.textContent}`);
            }
            const lu = textes.map(x => x.e.textContent).join(' ').replace(/\s+/g, ' '), g = app.page;
            const tete = [...svg.querySelectorAll('text')].find(e => /majeur|mineur/.test(e.textContent))?.getBoundingClientRect();
            const sys = g.ancrages.systemes[0], k = S.width / g.largeur;
            const der = g.ancrages.systemes[g.ancrages.systemes.length - 1];
            // L'encre du dernier système reste DANS sa hauteur réservée : c'est elle qui fixe le bas de la feuille et la place du système suivant.
            const depasse = Math.round(Math.max(...encre.map(x => x.b.bottom)) - S.top - (der.y + der.hauteur) * k);
            if (depasse > 1) dehors.push(`${depasse} px sous la dernière ligne`);
            return { dehors, choc: choc.slice(0, 5), lu, LONG, hauteur: g.hauteur, largeur: g.largeur, S: g.geo.S, mesures: g.ancrages.mesures.map(a => a.xFin - a.x), systemeY: sys.y,
                hautNotes: Math.min(...encre.filter(x => x.b.top > S.top + 4 && x.e.tagName !== 'text').map(x => x.b.top)) - S.top, basTonalite: tete ? tete.bottom - S.top : null,
                debord: document.getElementById('zone-partition').scrollWidth - document.getElementById('zone-partition').clientWidth, k };
        }, nom);

        const net = (r) => !r.dehors.length && !r.choc.length, dire = (r) => ` — dehors : ${r.dehors.join(', ') || 'rien'} ; recouverts : ${r.choc.join(', ') || 'rien'}`;
        const ordinaire = await graver('ordinaire');
        exiger(net(ordinaire), 'un morceau ordinaire : tout dedans, rien de recouvert' + dire(ordinaire));
        check(ordinaire.mesures.slice(1).every(l => Math.abs(l / ordinaire.S - 21.4) < 0.1), `et ses mesures gardent leur largeur fixe (${ordinaire.mesures.map(l => (l / ordinaire.S).toFixed(1)).join(' ')} interlignes)`);

        const seize = await graver('seize');
        check(net(seize), 'seize doubles-croches, cases 12 à 15 : chaque nombre se lit' + dire(seize));
        const aigu = await graver('aigu');
        check(net(aigu), 'notes très aiguës : tout dedans' + dire(aigu));
        const pousse = await page.evaluate(() => { const s = window.app.page.ancrages.systemes[0]; return s.yPortee; });
        await graver('ordinaire'); const normal = await page.evaluate(() => window.app.page.ancrages.systemes[0].yPortee);
        check(pousse > normal + 5, `et la portée descend pour laisser le texte de la tonalité libre (${normal.toFixed(0)} → ${pousse.toFixed(0)})`);
        const grave = await graver('grave');
        check(net(grave), 'AU PIANO, do1, mi1, si♭1 et la0 : têtes et lignes supplémentaires dans la feuille' + dire(grave));
        const tab = await graver('tabseule');
        check(net(tab), 'TABLATURE SEULE : hampes et barres de croches entières en bas' + dire(tab));
        const accords = await graver('accords');
        check(net(accords), 'accords et sections longs côte à côte : étagés, jamais l\'un sur l\'autre' + dire(accords));
        check(['C#m7b5/G#', 'F#m7b5/C#', 'Refrain instrumental avec solo', 'avec chœurs'].every(t => accords.lu.includes(t)), 'et aucun n\'est raccourci');
        const titres = await graver('titres');
        check(net(titres), 'titre, sous-titre et artiste de 140 lettres : à la ligne, sans déborder' + dire(titres));
        check(titres.lu.split(titres.LONG).length === 4, 'et lisibles jusqu\'au dernier mot, tous les trois');

        // --- Les mêmes au téléphone, puis sur le plus petit écran -------------------------------------------------
        await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
        for (const nom of ['titres', 'accords', 'aigu', 'tabseule', 'grave']) { const r = await graver(nom); check(net(r), `au téléphone, « ${nom} »` + dire(r)); }
        await page.setViewportSize({ width: 320, height: 640 }); await page.waitForTimeout(300);
        for (const nom of ['ordinaire', 'titres', 'accords']) { const r = await graver(nom); check(r.debord <= 0 && net(r), `à 320 px, « ${nom} » tient dans l'écran (débord : ${r.debord} px)` + dire(r)); }

        // --- Un titre en un seul mot interminable se coupe aussi ------------------------------------------------------
        await page.evaluate(() => window.app.editeur.definirMeta('titre', 'Abracadabra'.repeat(14))); await page.waitForTimeout(250);
        const mot = await page.evaluate(() => { const s = document.querySelector('#feuille svg').getBoundingClientRect(); return [...document.querySelectorAll('#feuille svg text')].filter(e => /abra/i.test(e.textContent)).map(e => e.getBoundingClientRect()).every(b => b.left >= s.left - 1 && b.right <= s.right + 1); });
        check(mot, 'un mot plus long que la feuille est coupé, pas perdu dans la marge');

        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }
    bilan();
})().catch(err => { console.error(err); process.exit(1); });
