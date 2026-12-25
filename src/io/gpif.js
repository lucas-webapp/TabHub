// LIRE GUITAR PRO 6, 7 ET 8 (.gpx, .gp) — tous décrivent la musique dans le même XML, « GPIF » ; seul l'emballage change (un conteneur
// maison pour le 6, un zip ensuite, ouvert par io/importation.js).
//
// GPIF NE RÉPÈTE RIEN : une mesure désigne ses voix par leur numéro, une voix ses temps, un temps ses notes et son rythme. Il faut donc
// d'abord ranger chaque famille par numéro, puis remonter les renvois. Rend un « morceau lu » (voir io/importation.js).

import { compter, harmoniqueArtificielle } from './importation.js';
import { prolongerMaisons } from './guitarpro.js';
import { enfants, enfant, texte } from './xml.js';

// ─────────────────────────────── LE CONTENEUR DU 6 ───────────────────────────────

/** Le `score.gpif` d'un `.gpx` : « BCFZ » (compressé) enveloppe « BCFS », un petit disque en secteurs de 4 Ko. */
export function extraireGpx(octets) {
    const entete = String.fromCharCode(...octets.subarray(0, 4));
    const disque = entete === 'BCFZ' ? decompresser(octets.subarray(4)).subarray(4) : octets.subarray(4);
    const entier = (p) => new DataView(disque.buffer, disque.byteOffset, disque.byteLength).getInt32(p, true), SECTEUR = 4096;
    for (let p = SECTEUR; p + 148 < disque.length; p += SECTEUR) {
        if (entier(p) !== 2) continue;                                         // 2 : une fiche de fichier
        const nom = new TextDecoder().decode(disque.subarray(p + 4, p + 131)).replace(/\0.*$/s, ''), taille = entier(p + 140);
        if (!nom.endsWith('score.gpif')) continue;
        const contenu = new Uint8Array(taille);
        for (let i = 0, ecrit = 0; ecrit < taille; i++, ecrit += SECTEUR) {
            const s = entier(p + 148 + 4 * i);
            if (s <= 0) throw new Error('secteurs manquants');
            contenu.set(disque.subarray(s * SECTEUR, s * SECTEUR + Math.min(SECTEUR, taille - ecrit)), ecrit);
        }
        return contenu;
    }
    throw new Error('pas de partition dans le conteneur');
}

/** Bit à bit : `1` recopie un passage déjà écrit, `0` donne quelques octets tels quels. */
function decompresser(octets) {
    let p = 32;                                                                // en bits, après la taille annoncée
    const bit = () => { const o = octets[p >> 3]; if (o === undefined) throw new Error('conteneur coupé'); const b = (o >> (7 - (p & 7))) & 1; p++; return b; };
    const fort = (n) => { let x = 0; while (n--) x = x << 1 | bit(); return x; }, faible = (n) => { let x = 0; for (let i = 0; i < n; i++) x |= bit() << i; return x; };
    const taille = new DataView(octets.buffer, octets.byteOffset).getInt32(0, true);
    if (!(taille > 0 && taille < 100e6)) throw new Error('taille impossible');
    const sortie = new Uint8Array(taille);
    for (let n = 0; n < taille;) {
        if (bit()) {
            const mot = fort(4), recul = faible(mot), longueur = Math.min(recul, faible(mot));
            if (!recul || recul > n) throw new Error('renvoi impossible');
            for (let i = 0; i < longueur && n < taille; i++, n++) sortie[n] = sortie[n - recul];
        } else for (let k = faible(2); k > 0 && n < taille; k--) sortie[n++] = fort(8);
    }
    return sortie;
}

// ─────────────────────────────── LE XML ───────────────────────────────

const liste = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
/** Les propriétés d'un temps, d'une note ou d'une portée : `<Property name="Fret"><Fret>5</Fret></Property>`. */
const proprietes = (n) => new Map(enfants(enfant(n, 'Properties'), 'Property').map((p) => [p.getAttribute('name'), p]));
const valeurDe = (props, nom) => { const p = props.get(nom); return p ? p.children[0]?.textContent.trim() ?? '' : null; };

const FIGURES = { Long: 0.25, DoubleWhole: 0.5, Whole: 1, Half: 2, Quarter: 4, Eighth: 8, '16th': 16, '32nd': 32, '64th': 64, '128th': 128, '256th': 256 };
const RENVOIS = { Segno: 'segno', SegnoSegno: 'segno', Coda: 'coda', DoubleCoda: 'coda', Fine: 'fine', DaCoda: 'alCoda', DaDoubleCoda: 'alCoda' };
/** La figure du tempo, en noires : croche, noire, noire pointée, blanche, blanche pointée. */
const UNITES = { 1: [0.5, 'croche'], 2: [1, null], 3: [1.5, 'noirePointee'], 4: [2, 'blanche'], 5: [3, null] };
const DO = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function lireGpif(doc) {
    const racine = doc.documentElement, score = enfant(racine, 'Score'), maitre = enfant(racine, 'MasterTrack');
    const famille = (nom, element) => new Map(enfants(enfant(racine, nom), element).map((n) => [n.getAttribute('id'), n]));
    const [barres, voix, temps, notes, rythmes] = [famille('Bars', 'Bar'), famille('Voices', 'Voice'), famille('Beats', 'Beat'), famille('Notes', 'Note'), famille('Rhythms', 'Rhythm')];
    const lu = { titre: texte(score, 'Title'), sousTitre: texte(score, 'SubTitle'), artiste: texte(score, 'Artist'), tempo: 120, ternaire: false, pertes: {}, mesures: [], pistes: [], nuanceOrdinaire: 'mf' };

    const tempos = enfants(enfant(maitre, 'Automations'), 'Automation').filter((a) => texte(a, 'Type') === 'Tempo');
    if (tempos.length) { const [bpm, unite] = liste(texte(tempos[0], 'Value')), [n, nom] = UNITES[unite] || UNITES[2]; lu.tempo = (parseFloat(bpm) || 120) * n; if (nom) lu.uniteTempo = nom; }
    compter(lu.pertes, 'changement de tempo', Math.max(0, tempos.length - 1));

    const barresParMesure = [];
    enfants(enfant(racine, 'MasterBars'), 'MasterBar').forEach((mb, i) => {
        const [battements, unite] = texte(mb, 'Time').split('/').map(Number), reprise = enfant(mb, 'Repeat'), section = enfant(mb, 'Section'), renvois = enfants(enfant(mb, 'Directions')).map((d) => d.textContent.trim());
        const m = {
            signature: { battements: battements || 4, unite: unite || 4 },
            armure: parseInt(texte(mb, 'Key', 'AccidentalCount'), 10) || 0, mode: /minor/i.test(texte(mb, 'Key', 'Mode')) ? 'mineur' : 'majeur',
            repriseDebut: reprise?.getAttribute('start') === 'true', courte: i === 0 && !!enfant(maitre, 'Anacrusis'),
        };
        if (reprise?.getAttribute('end') === 'true') { m.repriseFin = true; m.nbFois = Math.max(2, parseInt(reprise.getAttribute('count'), 10) || 2); }
        const passages = liste(texte(mb, 'AlternateEndings')).map(Number).filter((n) => n > 0); if (passages.length) m.volta = passages;
        if (section) { const [lettre, nom] = [texte(section, 'Letter'), texte(section, 'Text')]; m.annotation = [lettre, nom].filter(Boolean).join(' — ') || null; }
        if (enfant(mb, 'DoubleBar')) m.barre = 'double';
        for (const r of renvois) { const nom = RENVOIS[r] || (/^DaCapo/.test(r) ? 'daCapo' : /^DaSegno/.test(r) ? 'dalSegno' : null); if (nom && m.repere) compter(lu.pertes, 'renvoi'); else if (nom) m.repere = nom; }
        if (i === 0 && texte(mb, 'TripletFeel') === 'Triplet8th') lu.ternaire = true;
        lu.mesures.push(m); barresParMesure.push(liste(texte(mb, 'Bars')));
    });
    prolongerMaisons(lu.mesures);

    // Une mesure liste les barres de TOUTES les portées, à la file : chaque piste en prend autant qu'elle a de portées.
    let rang = 0;
    const pistes = enfants(enfant(racine, 'Tracks'), 'Track'), ordre = liste(texte(maitre, 'Tracks'));
    for (const t of ordre.length ? ordre.map((id) => pistes.find((p) => p.getAttribute('id') === id)).filter(Boolean) : pistes) {
        const surPiste = proprietes(t), props = enfants(enfant(t, 'Staves'), 'Staff').map(proprietes);
        // Le 6 n'a pas de `<Staves>` : l'accordage est sur la piste, et c'est le nom de l'instrument (« …-gs ») qui dit un clavier à deux portées.
        if (!props.length) props.push(surPiste, .../-gs$|GrandStaff$/.test(enfant(t, 'Instrument')?.getAttribute('ref') || '') ? [new Map()] : []);
        const genre = `${texte(t, 'InstrumentSet', 'Type')} ${enfant(t, 'Instrument')?.getAttribute('ref') || ''} ${enfant(t, 'GeneralMidi')?.getAttribute('table') || ''}`;
        const accords = new Map([surPiste, ...props].flatMap((p) => ['DiagramCollection', 'ChordCollection'].flatMap((n) => [...(p.get(n)?.querySelectorAll('Item') || [])])).map((x) => [x.getAttribute('id'), x.getAttribute('name') || '']));
        const cordes = liste(props[0].get('Tuning') && texte(props[0].get('Tuning'), 'Pitches')).map(Number).reverse();
        const piste = { nom: texte(t, 'Name'), percussion: /drum|drmkt|percussion/i.test(genre), clavier: props.length > 1 || /piano|keyboard|organ/i.test(genre), cordes: cordes.length && props.length === 1 ? cordes : null, capo: parseInt(valeurDe(props[0], 'CapoFret'), 10) || 0, pertes: {}, mesures: [] };
        const place = { rang, props: props.map((p, k) => ({ cordes: liste(p.get('Tuning') && texte(p.get('Tuning'), 'Pitches')).map(Number).reverse(), capo: parseInt(valeurDe(p, 'CapoFret'), 10) || 0, k })) };
        rang += props.length;
        let avecCase = false, sansCase = false;
        for (const barresIci of barresParMesure) {
            const voixIci = [], reste = [];
            for (const portee of place.props) {
                const lues = liste(texte(barres.get(barresIci[place.rang + portee.k]), 'Voices')).map((id) => (id === '-1' ? [] : lireVoix(id, portee, piste)));
                if (props.length === 1) voixIci.push(...lues);
                // DEUX PORTÉES : une main chacune, sa première voix à la place de la main ; les autres après, elles se fondront ou se compteront.
                else { voixIci[portee.k] = lues.shift() || []; reste.push(...lues.map((v) => Object.assign(v, { main: portee.k }))); }
            }
            piste.mesures.push([...voixIci, ...reste]);
        }
        // Une piste sans cases (piano, chant) n'a que des hauteurs, même si le fichier lui prête un accordage.
        if (sansCase && !avecCase) piste.cordes = null;
        lu.pistes.push(piste);

        function lireVoix(id, portee, piste) {
            const sortie = [];
            let debut = 0;
            for (const idTemps of liste(texte(voix.get(id), 'Beats'))) {
                const b = temps.get(idTemps); if (!b) continue;
                const idsNotes = liste(texte(b, 'Notes'));
                if (enfant(b, 'GraceNotes')) { compter(piste.pertes, 'petite note', Math.max(1, idsNotes.length)); continue; }
                const r = rythmes.get(enfant(b, 'Rhythm')?.getAttribute('ref')), n1 = enfant(r, 'PrimaryTuplet'), n2 = enfant(r, 'SecondaryTuplet');
                const fois = (n, a) => (n ? parseInt(n.getAttribute(a), 10) || 1 : 1), dans = fois(n1, 'num') * fois(n2, 'num'), valent = fois(n1, 'den') * fois(n2, 'den');
                const e = { debut, notes: [], duree: { valeur: FIGURES[texte(r, 'NoteValue')] || 4, points: parseInt(enfant(r, 'AugmentationDot')?.getAttribute('count'), 10) || 0, nolet: dans === valent ? null : { dans, valent } } };
                debut += (4 / e.duree.valeur) * (2 - 1 / 2 ** e.duree.points) * (valent / dans);
                const nuance = texte(b, 'Dynamic').toLowerCase(); if (/^(p{1,3}|mp|mf|f{1,3})$/.test(nuance) && idsNotes.length) e.nuance = nuance;
                const accord = accords.get(texte(b, 'Chord')); if (accord) e.accord = accord;
                const props = proprietes(b), sens = texte(b, 'Arpeggio') || valeurDe(props, 'Brush'); if (sens) e.arpege = sens === 'Up' ? 'bas' : 'haut';
                for (const idNote of idsNotes) { const n = notes.has(idNote) && lireNote(notes.get(idNote), e, portee, piste); if (n) e.notes.push(n); }
                sortie.push(e);
            }
            return sortie;
        }

        function lireNote(x, e, { cordes, capo }, piste) {
            const p = proprietes(x), n = {}, entier = (nom) => { const v = parseInt(valeurDe(p, nom), 10); return Number.isFinite(v) ? v : null; };
            const corde = entier('String'), frette = entier('Fret');
            if (corde !== null && frette !== null && cordes.length) {           // le fichier compte les cordes depuis la plus GRAVE
                n.corde = cordes.length - 1 - corde; n.frette = frette; n.midi = cordes[n.corde] + frette + capo; avecCase = true;
            } else {
                const h = p.get('ConcertPitch') && enfant(p.get('ConcertPitch'), 'Pitch'), midi = entier('Midi');
                if (midi !== null) n.midi = midi;
                else if (h) n.midi = 12 * (parseInt(texte(h, 'Octave'), 10) + 1) + DO[texte(h, 'Step')] + ({ '#': 1, x: 2, b: -1, bb: -2 }[texte(h, 'Accidental')] || 0);
                else if (entier('Octave') !== null) n.midi = 12 * entier('Octave') + (entier('Tone') || 0);
                else return null;                                               // une frappe de batterie
                sansCase = true;
            }
            if (enfant(x, 'Tie')?.getAttribute('destination') === 'true') n.tenue = true;
            if (p.has('Muted')) n.ghost = true;
            if (enfant(x, 'Vibrato')) n.vibrato = true;
            if (p.has('Tapped')) n.tapping = true;
            if (p.has('HopoOrigin')) n.lien = 'legato';
            if (entier('Slide') & 3) n.lien = 'slide';
            if (p.has('Bended')) { const haut = Math.max(...['BendOriginValue', 'BendMiddleValue', 'BendDestinationValue'].map((k) => parseFloat(valeurDe(p, k)) || 0)); if (haut > 0) n.bend = Math.round(haut / 25) / 2; }
            const harmonique = valeurDe(p, 'HarmonicType'); if (harmonique === 'Natural') n.harmonique = true; else if (harmonique && harmonique !== 'NoHarmonic') harmoniqueArtificielle(n, piste);
            if (p.has('PalmMuted')) e.palmMute = true;
            if (enfant(x, 'LetRing')) e.laisserSonner = true;
            const accent = parseInt(texte(x, 'Accent'), 10) || 0; if (accent & 1) e.staccato = true; if (accent & 12) e.accent = true;
            return n;
        }
    }
    return lu;
}
