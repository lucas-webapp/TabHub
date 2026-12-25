// OUVRIR LES TABLATURES DES AUTRES — le tronc commun de MusicXML et de Guitar Pro.
//
// Chaque format a son lecteur (io/lire-musicxml.js, io/guitarpro.js, io/gpif.js), qui rend la même chose : un « morceau lu ». Ce fichier en
// fait une partition TabHub. Tout ce qui est difficile — les voix, les silences, les liaisons, ce que TabHub ne sait pas écrire — ne se
// résout donc qu'une fois.
//
// UN MORCEAU LU :
//   { titre, sousTitre, artiste, tempo (à la noire), uniteTempo, ternaire, pertes: { nom: combien },
//     mesures: [{ signature, armure, mode, repriseDebut, repriseFin, nbFois, volta, annotation, repere, barre, sautAvant, courte }],
//     pistes:  [{ nom, percussion, clavier, cordes: [midi, de l'aigu au grave] | null, capo, pertes, mesures: [ [voix, voix…] … ] }] }
//   une voix : des évènements { debut (en noires dans la mesure), duree: { valeur, points, nolet }, notes, … } ; ce qui n'est pas écrit est
//   un silence. Une note : { corde, frette, midi, tenue (prolonge la précédente), lien ('tie', 'legato', 'slide'…), … }.
//
// RIEN NE SE PERD EN SILENCE : ce que TabHub ne sait pas écrire est compté dans `pertes`, et dit à la fin.

import { dureeEnNoires, noiresParMesure } from '../model/duration.js';
import { creerPartition, creerMesure, creerNote, creerEvenement, creerVoix, figuresPour, noteLiee, normaliser, EFFETS_DE_NOTE, NOEUDS } from '../model/score.js';
import { INSTRUMENTS, accordageParDefaut, identifierAccordage } from '../model/instruments.js';
import { silencesAlignes } from '../model/rythme.js';
import { lireZip } from './zip.js';
import { lireGuitarPro } from './guitarpro.js';
import { lireGpif, extraireGpx } from './gpif.js';
import { lireMusicXML } from './lire-musicxml.js';

const EPS = 1e-6;

export const estFichierEtranger = (fichier) => /\.(musicxml|xml|mxl|gp[3-8x]?|gtp|gpif)$/i.test(fichier.name);

const ABIME = 'Ce fichier est abîmé ou incomplet : impossible de le lire. Le morceau en cours n\'a pas changé.';

/** Une erreur dont le texte s'adresse à l'utilisateur ; toute autre erreur de lecture veut dire « fichier abîmé ». */
export class ErreurImport extends Error {}

function texteDe(octets) {
    const [a, b] = octets;
    return new TextDecoder(a === 0xFF && b === 0xFE ? 'utf-16le' : a === 0xFE && b === 0xFF ? 'utf-16be' : 'utf-8').decode(octets);
}

function documentDe(texte) {
    const doc = new DOMParser().parseFromString(texte, 'application/xml');
    if (doc.querySelector('parsererror')) throw new ErreurImport(ABIME);
    return doc;
}

/** Le contenu décide du format, pas le nom : un `.gp` renommé en `.gp5` s'ouvre quand même. */
export async function lireMorceauEtranger(fichier) {
    if (fichier.size > 30 * 1024 * 1024) throw new ErreurImport('Fichier trop volumineux (plus de 30 Mo).');
    const octets = new Uint8Array(await fichier.arrayBuffer());
    let lu;
    try { lu = await lireOctets(octets); } catch (err) { throw err instanceof ErreurImport ? err : Object.assign(new ErreurImport(ABIME), { cause: err }); }
    if (!lu.titre?.trim()) lu.titre = fichier.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
    const jouables = lu.pistes.filter((p) => !p.percussion && nombreDeNotes(p));
    if (!jouables.length) throw new ErreurImport(lu.pistes.some((p) => p.percussion && nombreDeNotes(p)) ? 'Ce fichier ne contient que de la batterie, que TabHub ne sait pas écrire.' : 'Ce fichier ne contient aucune note : rien à importer.');
    lu.pistes = jouables;
    return lu;
}

async function lireOctets(octets) {
    const debut = String.fromCharCode(...octets.subarray(0, 40));
    if (debut.startsWith('PK')) {
        const zip = lireZip(octets);
        const gpif = zip.noms.find((n) => /score\.gpif$/i.test(n));
        if (gpif) return lireGpif(documentDe(texteDe(await zip.lire(gpif))));
        // `.mxl` : le sommaire dit quel fichier est la partition ; à défaut, le premier XML qui n'est pas le sommaire.
        const sommaire = zip.noms.find((n) => /META-INF\/container\.xml$/i.test(n));
        const nomme = sommaire && documentDe(texteDe(await zip.lire(sommaire))).querySelector('rootfile')?.getAttribute('full-path');
        const xml = zip.noms.includes(nomme) ? nomme : zip.noms.find((n) => /\.(musicxml|xml)$/i.test(n) && !/^META-INF/i.test(n));
        if (!xml) throw new ErreurImport('Ce fichier ne contient pas de partition reconnue.');
        return lireMusicXML(documentDe(texteDe(await zip.lire(xml))));
    }
    if (/^BCF[ZS]/.test(debut)) return lireGpif(documentDe(texteDe(extraireGpx(octets))));
    if (/^.FICHIER GUITA/s.test(debut)) return lireGuitarPro(octets);
    const texte = texteDe(octets);
    if (/^\s*</.test(texte.replace(/^\uFEFF/, ''))) {
        const doc = documentDe(texte), racine = doc.documentElement.localName;
        if (racine === 'GPIF') return lireGpif(doc);
        if (/^score-(partwise|timewise)$/.test(racine)) return lireMusicXML(doc);
        throw new ErreurImport('Ce fichier XML n\'est pas une partition MusicXML.');
    }
    throw new ErreurImport('Format non reconnu : TabHub ouvre ses morceaux (.json), Guitar Pro (.gp3 à .gp5, .gpx, .gp), MusicXML (.musicxml, .mxl) et MIDI.');
}

export const nombreDeNotes = (piste) => piste.mesures.reduce((t, voix) => t + voix.reduce((s, v) => s + v.reduce((u, e) => u + e.notes.length, 0), 0), 0);

/**
 * LES HARMONIQUES ARTIFICIELLES (posée, tapée, pincée) sonnent une octave au-dessus de la case. TabHub n'a qu'un signe, et lui donne ce même
 * son partout SAUF aux cases où la corde a un nœud naturel : là seulement, l'écrire changerait la note, et on préfère le dire.
 */
export function harmoniqueArtificielle(note, piste) {
    if ((NOEUDS[note.frette] ?? 12) === 12) note.harmonique = true; else compter(piste.pertes, 'harmonique artificielle');
}

export function compter(pertes, nom, combien = 1) { if (combien) pertes[nom] = (pertes[nom] || 0) + combien; }

// ─────────────────────────────── L'INSTRUMENT ───────────────────────────────

/** Avec des cordes, l'accordage dit tout. Sans, on prend le premier instrument qui joue TOUTES les notes. */
function instrumentPour(piste) {
    const n = piste.cordes?.length;
    if (n >= 3 && n <= 8) {
        const grave = piste.cordes[0] < 50;
        const instrument = !grave ? 'guitare' : n <= 4 ? 'basse4' : 'basse5';
        return { instrument, accordage: identifierAccordage(instrument, piste.cordes) || { id: 'personnalise', nom: 'Personnalisé', cordes: [...piste.cordes] }, capo: piste.capo || 0 };
    }
    let bas = Infinity, haut = -Infinity;
    for (const voix of piste.mesures) for (const v of voix) for (const e of v) for (const x of e.notes) { bas = Math.min(bas, x.midi); haut = Math.max(haut, x.midi); }
    for (const instrument of piste.clavier ? [] : ['guitare', 'basse4', 'basse5']) {
        const accordage = accordageParDefaut(instrument), c = accordage.cordes;
        if (bas >= c[c.length - 1] && haut <= c[0] + 20) return { instrument, accordage, capo: 0, placer: true };
    }
    return { instrument: 'piano', accordage: accordageParDefaut('piano'), capo: 0 };
}

/**
 * LES DOIGTS SUR LE MANCHE, quand le fichier ne dit que des hauteurs : une corde par note, la main bougeant le moins possible. `main` est la
 * case où elle se trouve ; `avant` les notes de l'évènement précédent, pour qu'une note tenue reste où elle est.
 */
function placerSurManche(notes, cordes, main, avant) {
    const triees = [...notes].sort((a, b) => b.midi - a.midi).slice(0, cordes.length);
    let mieux = null;
    const essayer = (i, prises, choix, perdues) => {
        if (mieux && perdues > mieux.perdues) return;
        if (i === triees.length) {
            const cases = choix.filter((x) => x && x.frette > 0).map((x) => x.frette), bas = Math.min(...cases), haut = Math.max(...cases);
            let cout = cases.length ? Math.max(0, haut - bas - 3) * 6 + Math.abs(bas - main) * 0.6 + haut * 0.12 : 0;
            choix.forEach((x, k) => { if (x && triees[k].tenue && !avant.some((a) => a.corde === x.corde && a.frette === x.frette)) cout += 100; });
            if (!mieux || perdues < mieux.perdues || cout < mieux.cout) mieux = { cout, perdues, choix: [...choix] };
            return;
        }
        let pose = false;
        for (let c = 0; c < cordes.length; c++) {
            const frette = triees[i].midi - cordes[c];
            if (prises.has(c) || frette < 0 || frette > 22) continue;
            pose = true; prises.add(c); choix[i] = { corde: c, frette }; essayer(i + 1, prises, choix, perdues); prises.delete(c);
        }
        if (!pose) { choix[i] = null; essayer(i + 1, prises, choix, perdues + 1); }
    };
    essayer(0, new Set(), [], 0);
    return triees.flatMap((n, k) => (mieux.choix[k] ? [{ ...n, ...mieux.choix[k] }] : []));
}

// ─────────────────────────────── LES DURÉES ET LES VOIX ───────────────────────────────

/** En noires. Aucune mesure n'atteint ça : au-delà, le fichier est abîmé, et l'écrire en figures n'en finirait pas. */
const TROP_LONG = 512;
const noires = (e) => dureeEnNoires(e.duree);
const seNote = ({ valeur, points, nolet }) => [1, 2, 4, 8, 16, 32].includes(valeur) && (points || 0) <= 3 && (!nolet || (nolet.dans >= 2 && nolet.dans <= 16 && nolet.valent >= 1 && nolet.valent <= 16));

/** Le même évènement en plusieurs figures liées. */
export function enFigures(e, debut, duree) {
    if (!(debut + duree < TROP_LONG)) throw new Error(`durée ${duree}`);
    // Un nombre entier de rondes s'écrit en rondes, pas en « ronde pointée et blanche ».
    const rondes = Math.round(duree / 4), figures = rondes && Math.abs(duree - rondes * 4) < EPS ? Array.from({ length: rondes }, () => ({ valeur: 1, points: 0 })) : figuresPour(duree), sortie = [];
    let p = debut;
    figures.forEach((f, k) => {
        const copie = { ...e, debut: p, duree: { ...f, nolet: null }, notes: e.notes.map((n) => ({ ...n, ...(k ? { tenue: true } : {}), ...(k < figures.length - 1 ? { lien: null, bend: null } : {}) })) };
        if (k) { copie.accord = null; copie.arpege = null; copie.accent = false; copie.nuance = null; }
        sortie.push(copie); p += dureeEnNoires(f);
    });
    return sortie;
}

/**
 * CE QUE TABHUB N'A PAS EN FIGURE : la carrée (deux rondes liées) et la quadruple croche. Pour celles-ci, on avance jusqu'au point où le
 * passage retombe sur la triple croche, et on l'écrit à cette précision : les notes qui n'y ont plus de place sont comptées.
 */
function rendreEcrivable(evenements, pertes) {
    const sortie = [], G = 1 / 8;
    for (let i = 0; i < evenements.length; i++) {
        const e = evenements[i];
        if (seNote(e.duree)) { sortie.push(e); continue; }
        let j = i, longueur = 0;
        do { longueur += noires(evenements[j]); j++; } while (j < evenements.length && Math.abs(longueur / G - Math.round(longueur / G)) > EPS);
        const fin = Math.max(G, Math.round(longueur / G) * G);
        let depuis = 0;
        for (const x of evenements.slice(i, j)) {
            const a = Math.min(fin, Math.round(depuis / G) * G), b = Math.min(fin, Math.round((depuis + noires(x)) / G) * G);
            depuis += noires(x);
            if (b - a < EPS) compter(pertes, 'note trop brève', x.notes.filter((n) => !n.tenue).length); else sortie.push(...enFigures(x, e.debut + a, b - a));
        }
        i = j - 1;
    }
    return sortie;
}

/**
 * DEUX VOIX EN UNE, sans rien perdre du son : la note longue se découpe en figures liées à chaque attaque de l'autre voix. Sert quand un
 * fichier a plus de voix que TabHub. Rend `null` quand l'écriture en serait impossible (même corde prise deux fois, triolets contre croches).
 */
function fondre(a, b, avecCordes) {
    const pareil = (x, y) => (avecCordes ? x.corde === y.corde : x.midi === y.midi);
    const bornes = [...new Set([...a, ...b].flatMap((e) => [e.debut, e.debut + noires(e)]).map((p) => Math.round(p * 1e6) / 1e6))].sort((x, y) => x - y);
    const sortie = [];
    for (let i = 0; i < bornes.length - 1; i++) {
        const p = bornes[i], q = bornes[i + 1], ici = [a, b].map((v) => v.find((e) => e.debut <= p + EPS && e.debut + noires(e) >= q - EPS)).filter((e) => e?.notes.length);
        if (!ici.length) continue;
        const exact = ici.find((e) => Math.abs(e.debut - p) < EPS && Math.abs(noires(e) - (q - p)) < EPS);
        if (!exact && Math.abs(figuresPour(q - p).reduce((t, f) => t + dureeEnNoires(f), 0) - (q - p)) > EPS) return null;
        const notes = [];
        for (const e of ici) for (const n of e.notes) {
            if (notes.some((m) => pareil(m, n))) { if (avecCordes) return null; continue; }
            const suite = e.debut + noires(e) > q + EPS;
            notes.push({ ...n, tenue: n.tenue || e.debut < p - EPS, ...(suite ? { lien: null } : {}) });
        }
        const chef = ici.find((e) => Math.abs(e.debut - p) < EPS) || { ...ici[0], accord: null, arpege: null, accent: false, nuance: null };
        sortie.push(...(exact ? [{ ...chef, debut: p, duree: exact.duree, notes }] : enFigures({ ...chef, notes }, p, q - p)));
    }
    return sortie;
}

/** Deux voix au plus par mesure : les autres se fondent dans l'une d'elles (`main` : celle de leur main, au piano), ou sont comptées perdues. */
function deuxVoix(voix, avecCordes, pertes) {
    const vide = (v) => !v?.some((e) => e.notes.length);
    const deux = [voix[0] || [], voix[1] || []];
    for (const v of voix.slice(2)) {
        if (vide(v)) continue;
        const ordre = v.main === 0 ? [0, 1] : [1, 0];
        const libre = v.main == null ? (vide(deux[1]) ? 1 : -1) : (vide(deux[v.main]) ? v.main : -1);
        if (libre >= 0) { deux[libre] = v; continue; }
        const faite = ordre.some((k) => { const f = fondre(deux[k], v, avecCordes); if (f) deux[k] = f; return !!f; });
        if (!faite) compter(pertes, 'note d\'une troisième voix', v.reduce((t, e) => t + e.notes.length, 0));
    }
    return [deux[0], vide(deux[1]) ? null : deux[1]];
}

// ─────────────────────────────── LA PARTITION ───────────────────────────────

const PLURIELS = { 'note trop brève': 'notes trop brèves', 'note d\'une troisième voix': 'notes d\'une troisième voix', 'indication de texte': 'indications de texte', 'renvoi': 'renvois', 'petite note': 'petites notes', 'changement de tempo': 'changements de tempo', 'harmonique artificielle': 'harmoniques artificielles', 'note hors du manche': 'notes hors du manche' };

/** `lu` et le rang de la piste choisie → `{ partition, pertes: ['3 petites notes', …] }`. */
export function partitionDepuis(lu, iPiste = 0) {
    try { return construire(lu, iPiste); } catch (err) { throw Object.assign(new ErreurImport(ABIME), { cause: err }); }
}

function construire(lu, iPiste) {
    for (const { signature: { battements, unite } } of lu.mesures) if (!(battements >= 1 && battements <= 64 && [1, 2, 4, 8, 16, 32].includes(unite))) throw new Error(`mesure à ${battements}/${unite}`);
    const piste = lu.pistes[iPiste], pertes = { ...lu.pertes, ...piste.pertes };
    const { instrument, accordage, capo, placer } = instrumentPour(piste);
    const cordes = accordage.cordes, auPiano = !cordes.length, casesMax = INSTRUMENTS[instrument].casesMax;

    // UNE SECONDE VOIX SEULE dans tout le morceau n'est pas une seconde voix.
    const premiereMuette = !piste.clavier && !piste.mesures.some((voix) => voix[0]?.some((e) => e.notes.length));
    const chaines = [[], []], dernieres = [new Map(), new Map()];
    let precedente = null, nuance = null, main = 0;
    const mesures = lu.mesures.map((m, iMesure) => {
        const mesure = creerMesure({ voix: [] });
        if (!precedente || precedente.signature.battements !== m.signature.battements || precedente.signature.unite !== m.signature.unite || String(precedente.signature.groupes) !== String(m.signature.groupes)) mesure.signature = { ...m.signature };
        if (!precedente || precedente.armure !== m.armure || precedente.mode !== m.mode) { mesure.armure = m.armure || 0; mesure.mode = m.mode === 'mineur' ? 'mineur' : 'majeur'; }
        precedente = m;
        for (const c of ['repriseDebut', 'repriseFin', 'nbFois', 'volta', 'annotation', 'repere', 'barre', 'sautAvant']) if (m[c]) mesure[c] = m[c];

        const brutes = (piste.mesures[iMesure] || []).map((v) => Object.assign(rendreEcrivable([...v].sort((a, b) => a.debut - b.debut), pertes), { main: v.main }));
        const voix = deuxVoix(premiereMuette ? brutes.slice(1) : brutes, !auPiano && !placer, pertes);
        if (!voix.every((v) => !v || v.every((e) => e.debut >= -EPS && e.debut + noires(e) < TROP_LONG))) throw new Error('évènement hors de la mesure');
        // DES SILENCES SEULS qui ne tombent pas juste (une « pause » dans un 3/4) ne valent pas mieux que les nôtres.
        if (voix[0].length && !voix[0].some((e) => e.notes.length || e.accord) && Math.abs(voix[0].reduce((t, e) => t + noires(e), 0) - noiresParMesure(m.signature)) > EPS && !m.courte) voix[0] = [];
        // Un silence APRÈS la fin de la mesure ne dit rien, et la ferait signaler comme trop longue.
        for (const v of voix) while (v?.length && !v.at(-1).notes.length && !v.at(-1).accord && v.at(-1).debut >= noiresParMesure(m.signature) - EPS) v.pop();
        const ecrite = Math.max(0, ...voix.filter(Boolean).map((v) => v.reduce((t, e) => Math.max(t, e.debut + noires(e)), 0)));
        // UNE LEVÉE : une mesure que le fichier dit courte, ou une première mesure qui n'est pas pleine.
        const pleine = noiresParMesure(m.signature);
        if (ecrite > EPS && ecrite < pleine - EPS && (m.courte || (iMesure === 0 && lu.mesures.length > 1))) mesure.levee = ecrite;
        const capacite = mesure.levee ?? pleine;

        voix.forEach((v, iVoix) => {
            if (!v) return;
            const evenements = [];
            let ici = 0;
            const taire = (jusque) => {
                if (jusque - ici < EPS) return;
                const silences = silencesAlignes(m.signature, evenements, ici, jusque - ici) || figuresPour(jusque - ici).map((f) => creerEvenement(f, [], { silence: true }));
                // Un reste d'une quadruple croche n'a pas de silence : la figure d'avant l'absorbe, sinon la mesure serait trop courte.
                const dernier = evenements.at(-1), reste = jusque - ici - silences.reduce((t, e) => t + noires(e), 0);
                if (dernier && reste > EPS) { const [f, ...autres] = figuresPour(noires(dernier) + reste); if (f && !autres.length && Math.abs(dureeEnNoires(f) - noires(dernier) - reste) < EPS) dernier.duree = { ...f, nolet: null }; }
                evenements.push(...silences);
                ici = jusque;
            };
            for (const e of v) {
                taire(e.debut);
                let notes = e.notes;
                const avant = chaines[iVoix].at(-1)?.evt.notes || [];
                if (placer) {
                    const placees = placerSurManche(notes, cordes, main, avant);
                    compter(pertes, 'note hors du manche', notes.length - placees.length);
                    notes = placees;
                    const tenues = notes.filter((n) => n.frette > 0).map((n) => n.frette);
                    if (tenues.length) main = Math.min(...tenues);
                }
                const evt = creerEvenement(e.duree, [], { silence: false });
                for (const n of notes) {
                    const corde = auPiano ? 0 : n.corde;
                    // Une note tenue de Guitar Pro ne répète pas toujours sa case : c'est la dernière jouée sur sa corde.
                    const frette = auPiano ? n.midi : (n.tenue && !placer ? dernieres[iVoix].get(corde) : null) ?? n.frette;
                    dernieres[iVoix].set(corde, frette);
                    if (!(corde >= 0 && corde < Math.max(1, cordes.length)) || !(frette >= 0) || (!auPiano && frette > casesMax)) { compter(pertes, 'note hors du manche'); continue; }
                    if (evt.notes.some((x) => (auPiano ? x.frette === frette : x.corde === corde))) continue;
                    const note = creerNote(corde, frette, { lien: n.lien || null, bend: n.bend ? { demiTons: n.bend } : null, ghost: !!n.ghost, ...Object.fromEntries(EFFETS_DE_NOTE.filter((x) => n[x]).map((x) => [x, true])) });
                    if (n.tenue) note.tenue = true;
                    evt.notes.push(note);
                }
                evt.silence = !evt.notes.length;
                if (!evt.silence) {
                    for (const c of ['palmMute', 'accent', 'staccato']) evt[c] = !!e[c];
                    if (e.laisserSonner) evt.laisserSonner = true;
                    if (e.arpege && evt.notes.length > 1) evt.arpege = e.arpege;
                }
                if (e.accord) evt.accord = e.accord.slice(0, 12);
                // Seulement quand elle CHANGE : Guitar Pro la répète sur chaque note, une partition la dit une fois.
                if (e.nuance && e.nuance !== nuance) { if (nuance || e.nuance !== lu.nuanceOrdinaire) evt.nuance = e.nuance; nuance = e.nuance; }
                evenements.push(evt);
                chaines[iVoix].push({ evt, iMesure });
                ici = e.debut + noires(e);
            }
            taire(capacite);
            mesure.voix[iVoix] = { evenements: evenements.length ? evenements : creerVoix(capacite).evenements };
        });
        if (!mesure.voix[0]) mesure.voix[0] = creerVoix(capacite);
        return mesure;
    });

    for (const chaine of chaines) lier(chaine, auPiano);

    const partition = creerPartition(instrument);
    Object.assign(partition.meta, { titre: lu.titre, sousTitre: lu.sousTitre || '', artiste: lu.artiste || '', tempo: Math.max(20, Math.min(400, lu.tempo || 120)), ternaire: !!lu.ternaire, ...(lu.uniteTempo ? { uniteTempo: lu.uniteTempo } : {}) });
    Object.assign(partition.piste, { accordage, capo });
    partition.mesures = mesures;
    return { partition: normaliser(partition), pertes: Object.entries(pertes).map(([nom, n]) => `${n} ${n > 1 ? PLURIELS[nom] || nom : nom}`) };
}

/**
 * LES LIAISONS, une fois toute la voix posée : le modèle les porte sur la note de DÉPART et les fait arriver sur la même corde à
 * l'évènement d'après. Celle qui n'arrive nulle part est retirée : elle se dessinerait dans le vide.
 */
function lier(chaine, auPiano) {
    chaine.forEach(({ evt, iMesure }, i) => {
        const suite = chaine[i + 1], suivantes = suite && suite.iMesure - iMesure <= 1 ? suite.evt.notes : [];
        for (const n of evt.notes) {
            const tenue = suivantes.find((x) => x.tenue && x.frette === n.frette && (auPiano || x.corde === n.corde));
            if (tenue) { n.lien = 'tie'; continue; }
            if (!n.lien) continue;
            const arrivee = noteLiee(n, suivantes, auPiano);
            if (!arrivee || (n.lien === 'tie') !== (arrivee.frette === n.frette)) n.lien = null;
            else if (['legato', 'hammer', 'pull'].includes(n.lien)) n.lien = arrivee.frette > n.frette ? 'hammer' : 'pull';
        }
    });
    for (const { evt } of chaine) for (const n of evt.notes) delete n.tenue;
}
