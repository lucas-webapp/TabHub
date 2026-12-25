// DIAGRAMMES D'ACCORDS : d'un nom (« Am », « C7 », « G/B ») à une position jouable sur le manche.
//
// Les positions ouvertes que tout le monde connaît sont écrites en toutes lettres : un calcul trouverait des doigtés justes mais que
// personne ne joue. Tout le reste (accords barrés, accords rares, accordages ouverts, capodastre) est CALCULÉ sur l'accordage du morceau.
//
// GUITARE SEULEMENT : une basse ne se lit pas en diagrammes, un piano n'a pas de cases.

const NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Les intervalles de chaque suffixe, en demi-tons. La première écriture est celle de l'application, les autres celles qu'on rencontre. */
const QUALITES = [
    [[0, 4, 7], ['', 'maj', 'M', 'major']], [[0, 3, 7], ['m', 'min', '-', 'minor']],
    [[0, 4, 7, 10], ['7', 'dom7']], [[0, 4, 7, 11], ['maj7', 'M7', 'Maj7', 'Δ', 'Δ7', '7M', 'ma7']], [[0, 3, 7, 10], ['m7', 'min7', '-7']],
    [[0, 3, 7, 11], ['mmaj7', 'm(maj7)', 'mM7', 'm7M']], [[0, 3, 6, 10], ['m7b5', 'm7(b5)', 'm7♭5', 'ø', 'ø7']],
    [[0, 3, 6], ['dim', '°', 'o']], [[0, 3, 6, 9], ['dim7', '°7', 'o7']], [[0, 4, 8], ['aug', '+', '#5']], [[0, 4, 8, 10], ['7#5', 'aug7', '+7', '7+']],
    [[0, 5, 7], ['sus4', 'sus']], [[0, 2, 7], ['sus2']], [[0, 5, 7, 10], ['7sus4', '7sus']],
    [[0, 4, 7, 9], ['6']], [[0, 3, 7, 9], ['m6', 'min6']], [[0, 4, 7, 9, 2], ['6/9', '69']],
    [[0, 4, 7, 2], ['add9', 'add2']], [[0, 3, 7, 2], ['madd9', 'm(add9)']],
    [[0, 4, 7, 10, 2], ['9']], [[0, 4, 7, 11, 2], ['maj9', 'M9']], [[0, 3, 7, 10, 2], ['m9', 'min9']],
    [[0, 4, 7, 10, 1], ['7b9', '7(b9)', '7♭9']], [[0, 4, 7, 10, 3], ['7#9', '7(#9)', '7♯9']], [[0, 4, 6, 10], ['7b5', '7(b5)', '7♭5']],
    [[0, 5, 7, 10, 2], ['11', '9sus4']], [[0, 3, 7, 10, 5], ['m11', 'min11']], [[0, 4, 7, 10, 9], ['13']], [[0, 7], ['5']],
];
const PAR_SUFFIXE = new Map(QUALITES.flatMap(([degres, noms]) => noms.map((n) => [n, degres])));

/** `{ fondamentale, basse, degres }` en demi-tons depuis do, ou `null` si le nom ne se lit pas : mieux vaut aucun diagramme qu'un faux. */
export function lireAccord(texte) {
    const brut = String(texte || '').trim().replace(/\s+/g, '');
    const m = /^([A-G])([#b♯♭]?)(.*)$/.exec(brut);
    if (!m) return null;
    const alter = (s) => (s === '#' || s === '♯' ? 1 : s === 'b' || s === '♭' ? -1 : 0);
    // « 6/9 » n'est pas une basse : seule une LETTRE après la barre en est une.
    const b = /^(.*)\/([A-G])([#b♯♭]?)$/.exec(m[3]);
    const degres = PAR_SUFFIXE.get(b ? b[1] : m[3]);
    if (!degres) return null;
    const fondamentale = (NOTES[m[1]] + alter(m[2]) + 12) % 12;
    return { fondamentale, basse: b ? (NOTES[b[2]] + alter(b[3]) + 12) % 12 : fondamentale, degres };
}

/** Positions ouvertes usuelles, du GRAVE à l'aigu comme on les écrit partout (`x` = corde muette) ; pour l'accordage standard. */
const USUELLES = {
    C: 'x32010', D: 'xx0232', E: '022100', F: '133211', G: '320003', A: 'x02220', B: 'x24442',
    Am: 'x02210', Bm: 'x24432', Cm: 'x35543', Dm: 'xx0231', Em: '022000', Fm: '133111', Gm: '355333',
    A7: 'x02020', B7: 'x21202', C7: 'x32310', D7: 'xx0212', E7: '020100', F7: '131211', G7: '320001',
    Am7: 'x02010', Bm7: 'x24232', Cm7: 'x35343', Dm7: 'xx0211', Em7: '022030', Fm7: '131111', Gm7: '353333',
    Cmaj7: 'x32000', Dmaj7: 'xx0222', Emaj7: '021100', Fmaj7: 'xx3210', Gmaj7: '320002', Amaj7: 'x02120', Bmaj7: 'x24342',
    Dsus4: 'xx0233', Dsus2: 'xx0230', Asus4: 'x02230', Asus2: 'x02200', Esus4: '022200', Cadd9: 'x32030',
    Csus4: 'x33011', Csus2: 'x30013', Gsus4: '330013', C6: 'x32210', D6: 'xx0202', G6: '320000', Dm6: 'xx0201', D7sus4: 'xx0213', D5: 'xx023x', Ddim: 'xx0131',
    Caug: 'x32110', Gadd9: '300203', 'F/A': 'x03211', 'F/C': 'x33211', 'Em/D': 'xx0000',
    'D/F#': '2x0232', 'G/B': 'x20003', 'C/G': '332010', 'C/E': '032010', 'Am/G': '302210',
};
const cle = (a) => `${a.fondamentale}:${a.basse}:${a.degres.join('.')}`;
const USUELLES_PAR_ACCORD = new Map(Object.entries(USUELLES).map(([nom, p]) => [cle(lireAccord(nom)), [...p].reverse().map((c) => (c === 'x' ? null : +c))]));

/**
 * LES FORMES QUI SE DÉPLACENT, le long du manche : fondamentale sur la corde grave (6) ou sur la suivante (5). Chaque nombre est l'écart à
 * la case de la fondamentale, du grave à l'aigu. C'est ainsi qu'on apprend les barrés, donc ainsi qu'on les reconnaît.
 */
const FORMES = [
    [[0, 4, 7], '6:0 2 2 1 0 0', '5:x 0 2 2 2 0'], [[0, 3, 7], '6:0 2 2 0 0 0', '5:x 0 2 2 1 0'],
    [[0, 4, 7, 10], '6:0 2 0 1 0 0', '5:x 0 2 0 2 0'], [[0, 3, 7, 10], '6:0 2 0 0 0 0', '5:x 0 2 0 1 0'],
    [[0, 4, 7, 11], '6:0 x 1 1 0 x', '5:x 0 2 1 2 0'], [[0, 3, 7, 11], '6:0 2 1 0 0 0', '5:x 0 2 1 1 0'],
    [[0, 5, 7], '6:0 2 2 2 0 0', '5:x 0 2 2 3 0'], [[0, 2, 7], '5:x 0 2 2 0 0'], [[0, 5, 7, 10], '6:0 2 0 2 0 0', '5:x 0 2 0 3 0'],
    [[0, 4, 7, 9], '6:0 2 2 1 2 0', '5:x 0 2 2 2 2'], [[0, 3, 7, 9], '6:0 2 2 0 2 0', '5:x 0 2 2 1 2'],
    [[0, 4, 7, 10, 2], '6:0 2 0 1 0 2', '5:x 0 -1 0 0 0'], [[0, 3, 7, 10, 2], '6:0 2 0 0 0 2', '5:x 0 -2 0 0 x'], [[0, 4, 7, 11, 2], '5:x 0 -1 1 0 x'],
    [[0, 4, 7, 10, 1], '5:x 0 -1 0 -1 x'], [[0, 4, 7, 10, 3], '5:x 0 -1 0 1 x'], [[0, 4, 7, 10, 9], '6:0 x 0 1 2 x'], [[0, 4, 7, 9, 2], '5:x 0 -1 -1 0 0'],
    [[0, 3, 6, 10], '5:x 0 1 0 1 x'], [[0, 3, 6], '5:x 0 1 2 1 x'], [[0, 3, 6, 9], '5:x 0 1 -1 1 x'], [[0, 4, 8], '5:x 0 -1 -2 -2 x'], [[0, 4, 8, 10], '6:0 x 0 1 1 x'],
    [[0, 7], '6:0 2 2 x x x', '5:x 0 2 2 x x'],
];

/** La forme la plus basse sur le manche, ou `null`. */
function formeDeplacee(a) {
    if (a.basse !== a.fondamentale) return null;
    const formes = FORMES.find(([d]) => d.join() === a.degres.join())?.slice(1) || [];
    return formes.map((f) => {
        const ecarts = f.slice(2).split(' ').map((x) => (x === 'x' ? null : +x)), creux = -Math.min(...ecarts.filter((x) => x != null));
        let case0 = (a.fondamentale - (f[0] === '6' ? 4 : 9) + 12) % 12;
        if (case0 < creux) case0 += 12;
        return { case0, cases: ecarts.map((x) => (x == null ? null : case0 + x)).reverse() };
    }).sort((x, y) => x.case0 - y.case0)[0]?.cases || null;
}
const STANDARD = [64, 59, 55, 50, 45, 40];

/** Doigts nécessaires, ou `null` si la main n'y arrive pas. Un barré tient toutes les cordes de la case la plus basse, s'il ne couvre pas de corde à vide. */
function doigts(cases) {
    const pris = cases.map((f, c) => ({ f, c })).filter((x) => x.f > 0);
    if (!pris.length) return { nombre: 0, barre: null };
    const bas = Math.min(...pris.map((x) => x.f)), tenus = pris.filter((x) => x.f === bas);
    const de = Math.min(...tenus.map((x) => x.c)), a = Math.max(...tenus.map((x) => x.c));
    const barre = tenus.length > 1 && !cases.some((f, c) => c >= de && c <= a && f === 0) && (pris.length > 4 || tenus.length > 2) ? { case: bas, de, a } : null;
    const nombre = barre ? pris.length - tenus.length + 1 : pris.length;
    return nombre > 4 ? null : { nombre, barre };
}

const cache = new Map();

/**
 * La position d'un accord : `{ cases, barre }`, une valeur par corde dans l'ordre du modèle (de l'AIGU au grave), `null` = corde muette,
 * 0 = à vide. Rend `null` si le nom est illisible ou l'accord injouable. Les cases se comptent depuis le capodastre, comme la tablature.
 */
export function positionAccord(texte, cordes, capo = 0) {
    const a = lireAccord(texte);
    if (!a || cordes.length !== 6) return null;
    const k = `${cle(a)}|${cordes}|${capo}`;
    if (!cache.has(k)) cache.set(k, chercher(a, cordes, capo));
    return cache.get(k);
}

function chercher(a, cordes, capo) {
    // Un capo, ou une guitare accordée plus bas d'un bloc, ne change pas les formes : seulement l'accord auquel elles correspondent.
    const ecart = cordes[0] - STANDARD[0];
    if (cordes.every((h, i) => h - STANDARD[i] === ecart)) {
        const de = (n) => (((n - ecart - capo) % 12) + 12) % 12;
        const forme = { fondamentale: de(a.fondamentale), basse: de(a.basse), degres: a.degres };
        const cases = USUELLES_PAR_ACCORD.get(cle(forme)) || formeDeplacee(forme);
        if (cases) return { cases, barre: doigts(cases)?.barre || null };
    }
    const sons = new Set(a.degres.map((d) => (a.fondamentale + d) % 12)); sons.add(a.basse);
    // Quand les doigts manquent, la quinte juste est la première note qu'on laisse : l'accord garde sa couleur sans elle.
    const quinte = a.degres.length > 3 && a.degres.includes(7) ? (a.fondamentale + 7) % 12 : null;
    let mieux = null;
    for (let position = 1; position <= 10; position++) {
        const choix = cordes.map((h) => [null, 0, 1, 2, 3].reduce((l, d) => {
            const f = d === null ? null : position + d;
            if (f === null) l.push(null); else if (sons.has((h + capo + f) % 12)) l.push(f);
            return l;
        }, sons.has((h + capo) % 12) ? [0] : []));
        const cases = [];
        const essayer = (c) => {
            if (c === 6) { const s = noter(cases, cordes, capo, a, sons, quinte); if (s && (!mieux || s.note > mieux.note)) mieux = { ...s, cases: [...cases] }; return; }
            for (const f of choix[c]) { cases[c] = f; essayer(c + 1); }
        };
        essayer(0);
    }
    return mieux && { cases: mieux.cases, barre: mieux.barre };
}

/** Une note d'autant meilleure que la position est pleine, basse sur le manche et facile à tenir ; `null` si elle ne sonne pas l'accord. */
function noter(cases, cordes, capo, a, sons, quinte) {
    const jouees = cases.map((f, c) => c).filter((c) => cases[c] != null);
    if (jouees.length < Math.min(4, sons.size + 1) || (cordes[jouees[jouees.length - 1]] + capo + cases[jouees[jouees.length - 1]]) % 12 !== a.basse) return null;
    const entendues = new Set(jouees.map((c) => (cordes[c] + capo + cases[c]) % 12));
    for (const s of sons) if (!entendues.has(s) && s !== quinte) return null;
    // Une corde muette AU MILIEU demande d'étouffer entre deux cordes qui sonnent : à éviter.
    const trous = jouees[jouees.length - 1] - jouees[0] + 1 - jouees.length, d = doigts(cases);
    if (!d || trous > 1) return null;
    const tenues = jouees.map((c) => cases[c]).filter((f) => f > 0), bas = tenues.length ? Math.min(...tenues) : 0, etendue = tenues.length ? Math.max(...tenues) - bas : 0;
    const aVide = jouees.length - tenues.length;
    // Une corde à vide loin sur le manche mélange deux couleurs : elle ne compte en bien qu'en première position.
    return { barre: d.barre, note: jouees.length * 3 - bas * 1.3 - d.nombre - etendue * 0.6 - trous * 5 - (cases[0] == null ? 2 : 0) - (d.barre && aVide ? 4 : 0) + (bas <= 3 ? aVide * 0.5 : -aVide * 3) + (entendues.has(quinte ?? a.fondamentale) ? 0.5 : 0) };
}

/** Quelles notes portent un diagramme : `'chaque'` nom, `'premiere'` fois que l'accord paraît, ou aucune. Rend évènement → position. */
export function diagrammesDuMorceau(partition, mode) {
    const poses = new Map(), vus = new Set();
    const cordes = partition.piste.accordage.cordes;
    if (cordes.length !== 6 || (mode !== 'chaque' && mode !== 'premiere')) return poses;
    for (const mesure of partition.mesures) {
        // L'ordre de LECTURE : la première voix d'abord ne serait pas la première fois si l'autre porte le nom plus tôt, mais le cas est sans conséquence.
        for (const voix of mesure.voix) for (const e of voix.evenements) {
            const nom = (e.accord || '').trim();
            if (!nom || (mode === 'premiere' && vus.has(nom))) continue;
            const p = positionAccord(nom, cordes, partition.piste.capo || 0);
            if (!p) continue;
            vus.add(nom); poses.set(e, p);
        }
    }
    return poses;
}
