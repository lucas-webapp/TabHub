// LE CORPUS : les mêmes morceaux témoins pour tous les lots (écrits, joués, affichés, exportés). Un défaut trouvé sur l'un se rejoue partout.
//
// ÉCRITURE COMPACTE, une chaîne par voix de mesure : « valeur[t][.]:notes[!effets] ».
//   8:0/5        croche, corde 0 (la plus aiguë), case 5          4.:r         noire pointée de silence
//   8t:1/3       croche de triolet                                4:0/0+1/1    accord
//   après une note : ~ liaison, h hammer, p pull, s slide, b bend d'un ton, x note fantôme, v vibrato, o harmonique, k tapping
//   après « ! » : m palm mute, a accent, s staccato, l laisser sonner, g accord égrené vers l'aigu, G vers le grave
//   au piano, la note est son numéro MIDI : 4:60
//
// CE QU'ON DOIT ENTENDRE est calculé ICI (`attendu`), à partir de cette écriture et d'accordages recopiés : volontairement SANS le code de
// l'application, sinon une erreur du modèle se retrouverait des deux côtés et ne se verrait pas.

const CORDES = { guitare: [64, 59, 55, 50, 45, 40], basse4: [43, 38, 33, 28], basse5: [43, 38, 33, 28, 23], piano: null };
const LIENS = { '~': 'tie', h: 'hammer', p: 'pull', s: 'slide' };

function lireEvenement(texte) {
    const [, valeur, t, point, corps, effets = ''] = /^(\d+)(t?)(\.?):([^!]+)(?:!(\w+))?$/.exec(texte) || (() => { throw new Error('corpus illisible : ' + texte); })();
    const noires = (4 / valeur) * (point ? 1.5 : 1) * (t ? 2 / 3 : 1);
    const notes = corps === 'r' ? [] : corps.split('+').map((n) => {
        const [, a, b, suffixe] = /^(\d+)(?:\/(\d+))?([~hpsbxvok]*)$/.exec(n) || (() => { throw new Error('note illisible : ' + n); })();
        return { corde: b === undefined ? 0 : +a, frette: b === undefined ? +a : +b, lien: LIENS[[...suffixe].find((c) => LIENS[c])] || null, bend: suffixe.includes('b') ? { demiTons: 2 } : null, ghost: suffixe.includes('x'),
            ...(suffixe.includes('v') ? { vibrato: true } : {}), ...(suffixe.includes('o') ? { harmonique: true } : {}), ...(suffixe.includes('k') ? { tapping: true } : {}) };
    });
    return { valeur: +valeur, triolet: !!t, point: !!point, noires, notes, palmMute: effets.includes('m'), accent: effets.includes('a'), staccato: effets.includes('s'),
        ...(effets.includes('l') ? { laisserSonner: true } : {}), ...(/g/i.test(effets) ? { arpege: effets.includes('g') ? 'haut' : 'bas' } : {}) };
}

const MORCEAUX = {
    melodie: { instrument: 'guitare', tempo: 120, mesures: ['4:0/0 4:0/3 4:1/1 4:1/3', '8:2/0 8:2/2 8:1/0 8:1/1 8:1/3 8:0/0 8:0/1 8:0/3', '2:3/2 2:4/3', '1:5/0'] },
    rythmes: { instrument: 'guitare', tempo: 96, mesures: ['8t:0/0 8t:0/2 8t:0/3 8t:0/5 8t:0/3 8t:0/2 4:0/0 4:r', '4.:1/1 8:1/3 4.:1/0 8:2/2', '16:2/0 16:2/2 16:2/4 16:2/5 8:r 8:2/4 8.:1/0 16:1/1 4:1/3', '4:r 8:0/7 8:r 2:0/5'] },
    accords: { instrument: 'guitare', tempo: 100, mesures: ['2:5/3+4/2+3/0+2/0+1/0+0/3 2:4/3+3/2+2/0+1/1+0/0', '4:3/0+2/2+1/3+0/2 4:3/0+2/2+1/1+0/1 2:5/0+4/2+3/2+2/1+1/0+0/0'] },
    basse: { instrument: 'basse4', tempo: 100, mesures: ['4:3/0 4:3/3 4:2/0 4:2/2', '8:3/5 8:3/5 8:2/7 8:2/5 4:1/7 4:0/5'] },
    // LA PARTITION QU'UN UTILISATEUR N'ARRIVAIT PAS À RECOPIER (25/12) : silences pointés, doubles isolées, étouffées, piqués. Voir 1-ecriture/recopie.spec.js.
    recopie: { instrument: 'basse4', tempo: 100, armure: 4, mesures: [
        '16:2/4 16:2/4 8:r 8.:r 16:2/2 16:2/4 16:2/4 4.:r',
        '8.:r 16:2/2 16:2/4 16:2/2 16:3/4 8.:3/0 8:3/2!s 8:3/4!s 8:2/4!s',
        '8:3/2!s 8.:r 16:3/4 16:3/5 16:r 8:1/6!s 8:r 8:1/2 16:2/4 16:1/2',
        '8:1/4 8:3/2 8:r 16:3/0x 16:3/2 16:r 16:3/0x 8:3/4!s 8:3/5!s 8:2/2!s',
        '16:2/4 16:2/4 8:r 8.:r 16:2/2 16:2/4 16:2/4 4.:r',
        '8.:r 16:2/2 16:2/4 16:2/2 16:3/4 8.:3/0 8:3/2!s 8:3/4!s 8:2/4!s'] },
    piano: { instrument: 'piano', tempo: 100, mesures: [['4:60 4:64 4:67 4:72', '2:48 2:43'], ['8:76 8:74 8:72 8:71 2:72+76+79', '1:36+48']] },
    deux_voix: { instrument: 'guitare', tempo: 90, mesures: [['4:0/3 4:0/5 4:0/7 4:0/8', '2:4/0 2:5/3'], ['2:0/7 2:0/3', '1:5/0']] },
    ternaire: { instrument: 'guitare', tempo: 120, ternaire: true, mesures: ['8:2/2 8:2/5 8:1/3 8:1/5 8:0/3 8:0/5 4:0/3', '4:1/5 8:1/3 8:2/5 2:2/2'] },
    effets: { instrument: 'guitare', tempo: 80, mesures: ['8:2/5h 8:2/7 8:2/7p 8:2/5 4:2/5s 4:2/9', '4:1/8b 4:1/5 8:3/0x 8:3/0x 4:0/5!a', '4:5/0!m 4:5/3!m 4:4/2!s 4:4/3!s', '2:3/5 2:3/7~', '1:3/7'] },
    manche: { instrument: 'guitare', tempo: 72, mesures: ['4:2/7v 4:1/8bv 2:0/5v', '4:0/12o 4:3/7o+2/7o 8:0/12kp 8:0/5 4:4/5o', '2:4/0+3/2+2/2+1/1+0/0!g 2:5/3+4/2+3/0+2/0+1/0+0/3!G', '8:4/0!l 8:3/2!l 8:2/2!l 8:1/1!l 8:0/0!l 8:1/1!l 4:0/3!l', '4:4/3!l 4:2/0!l 4:0/8s 4:0/10v'] },
    reprises: { instrument: 'guitare', tempo: 140, mesures: ['4:0/0 4:0/1 4:0/3 4:0/5', '1:1/1', '1:1/3', '1:2/0'], champs: { 0: { repriseDebut: true }, 1: { volta: [1], repriseFin: true }, 2: { volta: [2] } }, parcours: [0, 1, 0, 2, 3] },
    signatures: { instrument: 'guitare', tempo: 120, mesures: ['4:0/0 4:0/2 4:0/3', '8:1/0 8:1/1 8:1/3 8:0/0 8:0/1 8:0/3', '8:2/0 8:2/2 8:1/0 8:1/1 8:1/3 8:0/0 8:0/1', '4:0/5 4:0/3 4:0/1 4:0/0 4:1/3'], champs: { 0: { signature: { battements: 3, unite: 4 } }, 1: { signature: { battements: 6, unite: 8 } }, 2: { signature: { battements: 7, unite: 8 } }, 3: { signature: { battements: 5, unite: 4 } } } },
    // TOUTES LES FAMILLES DE MESURE, une par morceau : simples, composées, irrégulières (découpage d'usage ou choisi).
    ...Object.fromEntries([
        ['valse_3_4', 140, [3, 4], ['4:5/3 4:3/0+2/0 4:3/0+2/0', '4.:1/1 8:1/3 4:0/0', '8:2/0 8:2/2 8:1/0 8:1/1 8:1/3 8:0/0', '2.:1/1']],
        ['marche_2_4', 100, [2, 4], ['8.:2/2 16:2/2 4:1/3', '8:0/0 16:0/2 16:0/3 4:0/5', '16:1/0 16:1/1 16:1/3 16:1/1 8:r 8:2/2', '2:2/0']],
        ['cinq_quatre', 130, [5, 4], ['4.:4/0 8:3/2 4.:2/2 8:2/3 4:1/1', '8:1/3 8:1/1 4:2/2 2.:2/0', '2.:3/2 2:4/3']],
        ['sept_quatre', 120, [7, 4], ['4:5/0 8:5/3 8:4/0 4:4/2 4:4/2 4:4/0 4:5/3 4:5/0', '2.:3/2 1:4/2']],
        ['alla_breve', 120, [2, 2], ['2:3/2 4:2/2 4:1/1', '4.:1/3 8:1/1 2:2/2', '1:3/0']],
        ['trois_deux', 120, [3, 2], ['2:2/2 2:1/1 2:0/0', '2.:0/3 4:0/1 2:0/0', '4:1/3 4:1/1 1:2/2']],
        ['gigue_6_8', 120, [6, 8], ['8:2/0 8:2/2 8:2/4 8:1/0 8:1/3 8:0/0', '4:0/2 8:0/3 4:0/5 8:0/3', '4.:0/2 8:r 16:1/3 16:1/1 8:1/0', '2.:2/0']],
        ['glissade_9_8', 130, [9, 8], ['8:0/2 8:0/3 8:0/5 4:0/7 8:0/5 4.:0/3', '4.:0/2 4.:1/3 8:1/0 8:2/2 8:2/0', '2.:2/2 4.:r']],
        ['blues_12_8', 120, [12, 8], ['4:5/0 8:5/0 4:4/2 8:4/2 4:4/4 8:4/4 4:4/2 8:4/2', '4.:0/0 8:r 8:0/3 8:0/5 4.:0/3 4.:0/0', '2.:1/3 2.:1/0']],
        ['menuet_3_8', 110, [3, 8], ['8:1/1 8:1/3 8:0/0', '4:0/1 8:0/0', '16:1/3 16:1/1 16:1/0 16:1/1 8:1/3', '4.:1/1']],
        ['cinq_huit', 120, [5, 8, [2, 3]], ['8:2/0 8:2/2 8:1/0 8:1/1 8:1/3', '4:0/0 4.:0/3', '8:0/1 16:0/0 16:1/3 8:1/1 4:1/0']],
        ['sept_huit', 140, [7, 8], ['8:3/2 8:2/0 8:3/2 8:2/2 8:3/2 8:2/3 8:2/2', '4:1/1 4:1/3 4.:0/0', '4:0/3 8:0/1 8:0/0 8:r 4:1/3']],
        ['sept_huit_322', 140, [7, 8, [3, 2, 2]], ['8:3/2 8:2/0 8:2/2 8:3/2 8:2/2 8:3/2 8:2/3', '4.:1/1 4:1/3 4:0/0']],
        ['huit_huit', 140, [8, 8], ['8:3/2 8:2/0 8:2/2 8:3/2 8:2/0 8:2/2 8:1/1 8:1/3', '4.:0/0 4.:0/3 4:0/5']],
        ['onze_huit', 150, [11, 8], ['8:3/2 8:2/0 8:2/2 8:3/2 8:2/0 8:2/2 8:1/1 8:1/3 8:0/0 8:0/1 8:0/3', '4.:0/0 4.:0/3 4.:0/5 4:0/7']],
    ].map(([nom, tempo, [battements, unite, groupes], mesures]) => [nom, { instrument: 'guitare', tempo, mesures, champs: { 0: { signature: { battements, unite, ...(groupes ? { groupes } : {}) } } } }])),
    levee: { instrument: 'guitare', tempo: 120, mesures: ['4:1/0', '4:1/1 4:1/3 4:0/0 4:0/1', '1:0/3'], champs: { 0: { levee: 1 } } },
    extremes: { instrument: 'guitare', tempo: 100, armure: 5, mesures: ['4:0/24 4:5/0 4:0/19 4:5/1', '8:0/22 8:0/23 8:0/24 8:0/21 8:5/12 8:5/14 8:4/11 8:3/13', '16:0/12 16:0/13 16:0/14 16:0/15 16:1/12 16:1/13 16:1/14 16:1/15 16:2/12 16:2/13 16:2/14 16:2/15 16:3/12 16:3/13 16:3/14 16:3/15'] },
    piano_extremes: { instrument: 'piano', tempo: 100, armure: -4, mesures: [['4:96 4:61 4:63 4:84', '4:24 4:36 4:59 4:28'], ['8:66 8:68 8:70 8:73 8:75 8:78 8:80 8:82', '2:30+42 2:34+46']] },
};
// Un long morceau, tiré des motifs ci-dessus : ce qui ne se voit qu'après plusieurs systèmes (défilement, noms d'accords, sections, coût du redessin).
MORCEAUX.long = {
    instrument: 'guitare', tempo: 120, titre: 'Un titre volontairement très long pour voir où il passe à la ligne', artiste: 'Un nom d\'artiste assez long lui aussi',
    mesures: Array.from({ length: 48 }, (_, i) => [...MORCEAUX.melodie.mesures.slice(0, 3), ...MORCEAUX.rythmes.mesures, MORCEAUX.accords.mesures[1]][i % 8]),
    champs: { 0: { annotation: 'Couplet' }, 8: { annotation: 'Refrain' }, 24: { annotation: 'Pont' } },
    accordsNommes: Array.from({ length: 24 }, (_, i) => [2 * i, 0, ['Am7', 'F#m7b5', 'Cmaj7', 'G/B'][i % 4]]),
};

function mesuresDe(m) { return m.mesures.map((x) => (Array.isArray(x) ? x : [x]).map((voix) => voix.split(' ').map(lireEvenement))); }

/** Ce que l'oreille doit recevoir : [{ t (en noires), midis: [...], duree }], reprises dépliées, notes liées réunies. `midis` vide = coup étouffé. */
function attendu(nom) {
    const m = MORCEAUX[nom], cordes = CORDES[m.instrument], mesures = mesuresDe(m);
    // Un harmonique sonne au nœud de la corde, compté depuis la corde à vide.
    const NOEUDS = { 12: 12, 7: 19, 5: 24 };
    const hauteur = (n) => (cordes ? cordes[n.corde] + (n.harmonique ? NOEUDS[n.frette] : n.frette) : n.frette);
    const coups = [];
    let debut = 0;
    const tenues = new Map();       // « voix:corde » -> note liée en cours
    for (const iM of m.parcours || mesures.map((_, i) => i)) {
        let longueur = 0;
        mesures[iM].forEach((voix, iV) => {
            let t = 0;
            for (const e of voix) {
                // Ternaire : la croche du milieu d'un temps tombe aux deux tiers.
                const sonne = (x) => (m.ternaire && Math.abs((x % 1) - 0.5) < 1e-9 ? Math.floor(x) + 2 / 3 : x);
                const quand = debut + sonne(t), fin = debut + sonne(t + e.noires);
                const midis = [], tous = [];
                for (const n of e.notes) {
                    const cle = `${iV}:${n.corde}`, tenue = tenues.get(cle);
                    tenues.delete(cle);
                    if (tenue) tenue.duree += fin - quand; else if (n.ghost) tous.push(null); else { midis.push(hauteur(n)); tous.push(n); }
                    // Un glissé n'a qu'UNE attaque (décision de l'appli, comme à la guitare) : l'arrivée se vérifie à la hauteur, en S3.
                    if (n.lien === 'tie' || n.lien === 'slide') tenues.set(cle, tenue || { duree: 0 });
                }
                if (tous.length) coups.push({ t: quand, midis, duree: fin - quand, glisse: e.notes.some((n) => n.lien === 'slide'), bend: e.notes.some((n) => n.bend) });
                t += e.noires;
            }
            longueur = Math.max(longueur, t);
        });
        debut += longueur;
    }
    // Deux voix qui attaquent ensemble ne font qu'un coup à l'oreille.
    const reunis = [];
    for (const c of coups.sort((a, b) => a.t - b.t)) {
        const d = reunis[reunis.length - 1];
        if (d && Math.abs(d.t - c.t) < 1e-6) { d.midis.push(...c.midis); d.duree = Math.max(d.duree, c.duree); } else reunis.push({ ...c });
    }
    return { coups: reunis, duree: debut, spn: 60 / m.tempo };
}

/** Ouvre un morceau du corpus dans l'application (par le même chemin qu'un fichier ouvert : `editeur.remplacer`, qui normalise). */
async function ouvrirMorceau(page, nom) {
    const m = MORCEAUX[nom];
    await page.evaluate(async ({ m, mesures, nom }) => {
        const M = await import('/src/model/score.js');
        const p = M.creerPartition(m.instrument);
        Object.assign(p.meta, { titre: m.titre || nom, artiste: m.artiste || '', tempo: m.tempo, ternaire: !!m.ternaire });
        p.mesures = mesures.map((voix, i) => M.creerMesure({
            ...(i === 0 ? { signature: { battements: 4, unite: 4 }, armure: m.armure || 0, mode: 'majeur' } : {}), ...((m.champs || {})[i] || {}),
            voix: voix.map((evts) => ({ ...M.creerVoix(4), evenements: evts.map((e) => M.creerEvenement(
                { valeur: e.valeur, points: e.point ? 1 : 0, nolet: e.triolet ? { dans: 3, valent: 2 } : null },
                e.notes.map((n) => M.creerNote(n.corde, n.frette, { ...n })),
                { silence: !e.notes.length, palmMute: e.palmMute, accent: e.accent, staccato: e.staccato, ...(e.laisserSonner ? { laisserSonner: true } : {}), ...(e.arpege ? { arpege: e.arpege } : {}) })) })),
        }));
        for (const [iM, iE, accord] of m.accordsNommes || []) p.mesures[iM].voix[0].evenements[iE].accord = accord;
        window.app.editeur.remplacer(p);
    }, { m, mesures: mesuresDe(m), nom });
    await page.waitForTimeout(150);
}

/** Les morceaux « une famille de mesure chacun ». */
const PAR_SIGNATURE = Object.keys(MORCEAUX).filter((n) => { const s = MORCEAUX[n].champs?.[0]?.signature; return s && n !== 'signatures'; });

module.exports = { PAR_SIGNATURE, MORCEAUX, NOMS: Object.keys(MORCEAUX), CORDES, attendu, mesuresDe, ouvrirMorceau };
