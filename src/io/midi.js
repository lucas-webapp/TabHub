// Export et import MIDI (.mid) — le format d'échange que tout séquenceur, DAW ou logiciel de
// notation sait lire, alors que TabHub n'en avait jusqu'ici aucun.
//
// LE MODÈLE RAISONNE DÉJÀ EN HAUTEURS MIDI (voir model/theory.js, hauteurDeNote) : la partie
// difficile — faire correspondre corde/case à une hauteur réelle — est déjà résolue par le reste de
// l'application, pour l'audio et la transposition. Ce module n'a donc qu'à ÉCRIRE cette
// correspondance dans le format standard (l'export), ou à retrouver une position de manche pour une
// hauteur donnée (l'import) — la même règle de repli que transposerMorceau, voir
// meilleurePositionPour plus bas.
//
// FORMAT 0 (une seule piste) : TabHub ne connaît qu'un instrument par fichier — inutile d'écrire
// plusieurs pistes que rien, ici, ne distingue.

import { aplatir, hauteurDeNote, hauteurSonnante, retardArpege, resonance, noteLiee, nbCordes, positionDebutMesure, signatureEffective, sectionsDe, creerPartition, creerMesure, creerVoix, creerEvenement, creerNote, normaliser,
         grilleTernaire, sonneDepuisEcrit, ecritDepuisSonne, parcoursDeLecture, longueurMesure } from '../model/score.js';
import { grilleDesTemps, deduireSubdivisions, callerSurGrille, bordSuivant, figuresSurGrille,
         detecterSwing } from '../model/rythme.js';
import { noiresParMesure } from '../model/duration.js';
import { INSTRUMENTS, hauteurDeCase, accordageParDefaut } from '../model/instruments.js';
import { nomPour, enregistrerFichier, nettoyerSegment } from './fichiers.js';

/** Résolution du fichier écrit — indépendante du PPQ de Tone.Transport (voir audio/player.js),
 *  qui ne concerne que la LECTURE en mémoire. 480 est la valeur la plus répandue dans l'écosystème
 *  MIDI (DAW, séquenceurs) : un fichier TabHub s'y fond sans paraître d'origine exotique. */
const PPQ = 480;

// ---------------------------------------------------------------------------------------------
// Écriture bas niveau — quantité de longueur variable (VLQ), méta-évènements, entiers big-endian.
// ---------------------------------------------------------------------------------------------

/** Quantité de longueur variable — le codage des temps-delta et des longueurs de méta-évènement. */
function ecrireVLQ(valeur) {
    let v = Math.max(0, Math.round(valeur));
    const octets = [v & 0x7f];
    v >>= 7;
    while (v > 0) { octets.unshift((v & 0x7f) | 0x80); v >>= 7; }
    return octets;
}

function u32(v) { return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]; }
function u16(v) { return [(v >>> 8) & 0xff, v & 0xff]; }

/** Un bloc (« chunk ») MIDI : un type sur 4 caractères, puis sa longueur, puis son contenu. */
function chunk(type, octets) {
    return [...type].map(c => c.charCodeAt(0)).concat(u32(octets.length), octets);
}

// ---------------------------------------------------------------------------------------------
// EXPORT
// ---------------------------------------------------------------------------------------------

/**
 * Construit les octets d'un fichier .mid depuis la partition — pure, sans DOM, pour rester
 * éprouvable directement (voir tests/midi_test.js).
 *
 * LES LIAISONS DE PROLONGATION FUSIONNENT, comme à la lecture (voir audio/player.js#programmer) :
 * une note liée à la suivante devient une seule note MIDI plus longue, jamais deux notes qui se
 * chevaucheraient sur le même canal — un DAW qui rouvre le fichier verrait alors une fausse
 * répétition là où la partition dit explicitement qu'il n'y en a pas.
 *
 * LE CHANGEMENT DE SIGNATURE VOYAGE AUSSI, au bon instant (positionDebutMesure de la mesure qui le
 * porte) — un fichier MIDI qui resterait figé sur la toute première signature mentirait sur tout
 * changement de mesure ultérieur.
 *
 * `options.debut`/`options.fin` (index de mesure INCLUSIFS, par défaut tout le morceau) EXPORTENT
 * UN EXTRAIT plutôt que le morceau entier — l'export MIDI par SECTION (voir genererMidiSections),
 * chacune sur SA PROPRE timeline à 0 (comme HarmoHub) : tout ce qui est hors bornes est ignoré, et
 * tous les tics du fichier sont décalés d'autant que positionDebutMesure(partition, debut). Une
 * liaison qui franchirait `fin` est coupée NETTE plutôt que suivie au-delà — un fichier par section
 * ne doit jamais dépendre du contenu d'une autre, qu'il n'écrit pas. La signature EFFECTIVE au
 * DÉBUT de l'extrait est toujours posée en tic 0, MÊME héritée d'une mesure hors de l'extrait : sans
 * ça, un extrait commençant en 3/4 hérité s'ouvrirait sur un 4/4 par défaut, faux.
 *
 * LES REPRISES SONT DÉPLIÉES (défaut F2-1) : un fichier MIDI n'a aucun signe de reprise, il ne sait que dérouler. Écrit tel quel,
 * il enchaînait la 1re et la 2e fois. On suit donc `parcoursDeLecture`, le même ordre qu'à l'écoute ; un extrait ne déplie que
 * les reprises qui sont dans l'extrait.
 *
 * `options.marqueurs` (`[{ mesure, titre }]`) pose
 * un repère MIDI (type 0x06) à chaque section — utilisé par exporterMidi pour le fichier UNIQUE :
 * une section reste navigable dans un DAW même sans demander un fichier par section.
 */
export function genererMidi(partition, options = {}) {
    const debut = options.debut ?? 0;
    const fin = options.fin ?? (partition.mesures.length - 1);

    const plat = aplatir(partition).filter(e => e.mesure >= debut && e.mesure <= fin);
    const parVoix = new Map();
    for (const entree of plat) {
        if (!parVoix.has(entree.voix)) parVoix.set(entree.voix, []);
        parVoix.get(entree.voix).push(entree);
    }
    // Construite à partir du seul EXTRAIT filtré ci-dessus : une note en fin d'extrait, liée dans la
    // partition complète à la mesure suivante, n'y trouve donc naturellement plus de suite (cette
    // mesure est hors de `plat`) — la clôture à la borne `fin` vient de là, sans test supplémentaire.
    const suivantMemeVoix = new Map();
    for (const liste of parVoix.values()) {
        for (let k = 0; k + 1 < liste.length; k++) suivantMemeVoix.set(liste[k], liste[k + 1]);
    }

    // LE TERNAIRE : une convention de lecture du morceau (voir model/score.js, `meta.ternaire`), pas
    // une propriété d'une mesure — mais l'unité de temps, elle, se prend MESURE PAR MESURE, et c'est
    // `grilleTernaire` qui s'en charge. La grille est celle de la partition ENTIÈRE, pas du seul
    // extrait exporté : ses positions sont les positions écrites globales, exactement celles que
    // porte `entree.debut` (voir aplatir), et le décalage de chaque passage ci-dessous ramène ensuite
    // l'extrait à zéro. La MÊME grille que la lecture audio (audio/player.js) : ce que l'utilisateur entend dans
    // TabHub et ce que joue son DAW doivent être le même rythme, au tic près.
    const grille = grilleTernaire(partition);

    // --- L'ORDRE JOUÉ : chaque passage d'une mesure, avec sa place sur la ligne du temps du fichier. `jusqua` : la fin de la suite
    // de mesures qui s'enchaînent comme à l'écrit. Une note tenue ne la dépasse pas : au retour d'une reprise, elle couvrirait la
    // même note rejouée au début, et le premier « note off » couperait la mauvaise des deux.
    const passages = [];
    let place = 0;
    let ordre = parcoursDeLecture({ mesures: partition.mesures.slice(debut, fin + 1) });
    // Un extrait qui commence DANS une maison de 2e fois n'a pas de premier passage : elle serait sautée. On le déroule tel quel.
    if (debut > 0 && new Set(ordre).size < fin - debut + 1) ordre = Array.from({ length: fin - debut + 1 }, (_, k) => k);
    for (const i of ordre) {
        const ecrit = positionDebutMesure(partition, debut + i), sonne = sonneDepuisEcrit(grille, ecrit);
        const longueur = Math.max(0, sonneDepuisEcrit(grille, ecrit + longueurMesure(partition, debut + i)) - sonne);
        passages.push({ mesure: debut + i, decalage: place - sonne, place, longueur, jusqua: Infinity });
        place += longueur;
    }
    for (let k = passages.length - 2; k >= 0; k--) {
        passages[k].jusqua = passages[k + 1].mesure === passages[k].mesure + 1 ? passages[k + 1].jusqua : passages[k + 1].place;
    }
    const passagesDe = new Map();
    for (const p of passages) passagesDe.set(p.mesure, [...(passagesDe.get(p.mesure) || []), p]);

    // --- Évènements de note, en tics ABSOLUS (triés puis convertis en delta plus bas) ------------
    const evenements = [];   // { tic, estDebut, canal: 0, hauteur, vitesse }
    const consommees = new Set(), auClavier = !nbCordes(partition);
    for (const entree of plat) {
        const evt = entree.ref;
        if (evt.silence || !evt.notes.length) continue;
        for (const note of evt.notes) {
            const cle = `${entree.mesure}:${entree.voix}:${entree.evenement}:${note.corde}:${note.frette}`;
            if (consommees.has(cle)) continue;
            const midi = hauteurSonnante(partition, note);
            if (midi == null) continue;   // hors manche : rien à écrire de faux

            let duree = entree.duree;
            let courante = note, suivante = suivantMemeVoix.get(entree), derniere = entree;
            while (courante.lien === 'tie' && suivante) {
                const noteSuivante = noteLiee(courante, suivante.ref.notes, auClavier);
                if (!noteSuivante) break;
                consommees.add(`${suivante.mesure}:${suivante.voix}:${suivante.evenement}:${noteSuivante.corde}:${noteSuivante.frette}`);
                duree += suivante.duree;
                courante = noteSuivante;
                derniere = suivante;
                suivante = suivantMemeVoix.get(suivante);
            }

            // Palm mute/staccato écourtent la note SONNANTE sans changer sa place — comme à la
            // lecture. La vitesse (« velocity ») restitue accent/note fantôme, les deux nuances que
            // la notation distingue explicitement ; le reste part sur une valeur moyenne neutre.
            let sonnante = duree + resonance(partition, derniere, note, suivantMemeVoix);
            if (evt.palmMute) sonnante = Math.min(sonnante, duree * 0.34);
            if (evt.staccato) sonnante = Math.min(sonnante, duree * 0.5);
            let vitesse = evt.accent ? 116 : 88;
            if (note.harmonique || note.tapping) vitesse = Math.round(vitesse * 0.8);
            if (note.ghost) vitesse = 32;
            const retard = retardArpege(partition, evt, note);

            // LECTURE TERNAIRE : le temps ÉCRIT n'est plus le temps SONNÉ (voir
            // model/duration.js#positionTernaire et model/score.js `meta.ternaire`). On transforme la
            // POSITION de début et celle de fin — jamais la durée seule : une croche ne vaut pas une
            // durée fixe en ternaire, elle vaut deux tiers de temps sur le temps et un tiers entre
            // deux. C'est sa place qui décide.
            //
            // ET C'EST BIEN ICI QUE ÇA SE FAIT, pas dans le modèle : le .json garde l'écriture droite,
            // c'est tout l'intérêt de la convention. Seule la sortie est ternarisée.
            const debutSonne = sonneDepuisEcrit(grille, entree.debut + retard);
            const finSonnee = sonneDepuisEcrit(grille, entree.debut + Math.max(sonnante, retard + 0.05));
            for (const { decalage, jusqua } of passagesDe.get(entree.mesure) || []) {
                const debutTic = Math.round((debutSonne + decalage) * PPQ);
                const finTic = Math.max(debutTic + 1, Math.round(Math.min(finSonnee + decalage, jusqua) * PPQ));
                evenements.push({ tic: debutTic, estDebut: true, hauteur: midi, vitesse });
                evenements.push({ tic: finTic, estDebut: false, hauteur: midi, vitesse: 0 });
            }
        }
    }

    // --- Changements de signature, au tic de la mesure qui les porte -----------------------------
    // La signature EFFECTIVE au tic 0 d'abord (voir la note ci-dessus), puis à chaque passage où elle CHANGE par rapport à ce qui
    // vient d'être joué : au retour d'une reprise, c'est la signature du début qu'il faut reposer, même si rien n'y est écrit.
    const signatures = [];
    for (const { mesure, place: ou } of passages) {
        const signature = signatureEffective(partition, mesure), avant = signatures[signatures.length - 1]?.signature;
        if (!avant || avant.battements !== signature.battements || avant.unite !== signature.unite) {
            signatures.push({ tic: Math.round(ou * PPQ), signature });
        }
    }

    // --- Assemblage : delta-tics, méta-évènements, note on/off -----------------------------------
    const brut = [];   // { tic, octets }
    brut.push({ tic: 0, octets: metaTexte(0x03, partition.meta.titre || 'Sans titre') });   // nom de piste
    brut.push({ tic: 0, octets: metaTempo(partition.meta.tempo || 120) });
    for (const s of signatures) brut.push({ tic: s.tic, octets: metaSignature(s.signature) });
    for (const mk of (options.marqueurs || [])) {
        for (const { place: ou } of passagesDe.get(mk.mesure) || []) brut.push({ tic: Math.round(ou * PPQ), octets: metaTexte(0x06, mk.titre) });
    }
    for (const e of evenements) {
        brut.push({ tic: e.tic, octets: [e.estDebut ? 0x90 : 0x80, e.hauteur & 0x7f, e.vitesse & 0x7f] });
    }
    // Tri STABLE par tic : à égalité, méta-évènements avant note off avant note on — un « off » qui
    // partagerait le tic d'un « on » de la MÊME hauteur (une note qui enchaîne pile sur elle-même)
    // doit se lire avant, sans quoi le on serait aussitôt éteint par le off qui le suit dans l'octet.
    const rang = (o) => (o.length === 3 ? (o[0] === 0x80 ? 1 : 2) : 0);
    brut.sort((a, b) => a.tic - b.tic || rang(a.octets) - rang(b.octets));

    const pistes = [];
    let dernierTic = 0;
    for (const { tic, octets } of brut) {
        pistes.push(...ecrireVLQ(tic - dernierTic), ...octets);
        dernierTic = tic;
    }
    pistes.push(0x00, 0xff, 0x2f, 0x00);   // fin de piste

    const entete = chunk('MThd', [...u16(0), ...u16(1), ...u16(PPQ)]);
    const piste = chunk('MTrk', pistes);
    return new Uint8Array([...entete, ...piste]);
}

function metaTexte(type, texte) {
    const octets = [...String(texte).slice(0, 255)].map(c => c.charCodeAt(0) & 0x7f);
    return [0xff, type, ...ecrireVLQ(octets.length), ...octets];
}

function metaTempo(bpm) {
    const microsecondesParNoire = Math.round(60000000 / Math.max(1, bpm));
    return [0xff, 0x51, 0x03, (microsecondesParNoire >> 16) & 0xff, (microsecondesParNoire >> 8) & 0xff, microsecondesParNoire & 0xff];
}

/** Chiffrage rythmique -> méta-évènement standard (numérateur, log2(dénominateur), tics/clic, 32e/noire). */
function metaSignature(signature) {
    const denomLog2 = Math.round(Math.log2(signature.unite));
    return [0xff, 0x58, 0x04, signature.battements & 0xff, denomLog2 & 0xff, 24, 8];
}

/**
 * Repère de section faute de titre — « Partie N », comme HarmoHub (repli identique côté export
 * MIDI ET, déjà, côté export PDF) : un repère de navigation même sur une section jamais nommée,
 * plutôt que rien du tout.
 */
function titreSection(section, index) {
    return section.titre || `Partie ${index + 1}`;
}

/**
 * Exporte et déclenche le téléchargement — le pendant de enregistrerPartition (io/json.js).
 *
 * Un morceau qui a plusieurs SECTIONS (voir model/score.js#sectionsDe, d'après les annotations
 * « Couplet »/« Refrain »…) pose un repère MIDI à chacune, même en un seul fichier : on peut alors
 * naviguer par section dans un DAW sans pour autant avoir demandé un fichier PAR section (voir
 * exporterMidiParPartie, l'autre choix proposé par main.js quand il y en a plus d'une).
 */
export async function exporterMidi(partition, racine) {
    const sections = sectionsDe(partition);
    const marqueurs = sections.length > 1
        ? sections.map((s, i) => ({ mesure: s.debut, titre: titreSection(s, i) }))
        : undefined;
    const octets = genererMidi(partition, { marqueurs });
    const nom = nomPour(partition, 'midi', 'mid');   // voir io/fichiers.js, qui décide de la forme
    return enregistrerFichier(octets, { nom, dossier: 'midi', typeMime: 'audio/midi', racine });
}

/**
 * Un fichier MIDI PAR SECTION, chacune sur sa PROPRE timeline à 0 — comme HarmoHub (« Un fichier
 * par partie », voir main.js#exporterMidiFichier, qui propose ce choix seulement s'il y a plus
 * d'une section). Pure : construit les octets de chaque fichier sans déclencher le moindre
 * téléchargement, pour rester éprouvable directement (voir tests/midi_test.js) — c'est
 * exporterMidiParPartie, juste en dessous, qui s'en charge.
 */
export function genererMidiSections(partition) {
    const sections = sectionsDe(partition);
    // DEUX FICHIERS NE PORTENT JAMAIS LE MÊME NOM : deux « Couplet » dans un morceau, et le second écraserait le premier dans un
    // dossier choisi. Le suivant devient « Couplet 2 ». On compare ce qui restera dans le nom du fichier, en minuscules.
    const pris = new Set();
    const nomLibre = (titre) => {
        const court = nettoyerSegment(titre, 24);
        for (let n = 1; ; n++) {
            const essai = n === 1 ? court : `${court} ${n}`;
            if (!pris.has(essai.toLowerCase())) { pris.add(essai.toLowerCase()); return essai; }
        }
    };
    return sections.map((s, i) => {
        const titre = titreSection(s, i);
        return {
            titre,
            octets: genererMidi(partition, { debut: s.debut, fin: s.fin }),
            // LA SECTION REJOINT LE SEGMENT DU MORCEAU, pas celui du type : « TabHub - Titre -
            // Artiste - Couplet - MIDI - 2026-09-18 1432.mid ». C'est ce qui garde les fichiers d'une
            // même section groupés au tri par nom, et ce qui permet à io/fichiers.js de les rattacher
            // au bon morceau — son analyse prend TOUT ce qui précède le dernier segment comme nom
            // (voir morceauDepuisNomFichier), donc une section qui s'y glisserait comme type
            // casserait le regroupement.
            nom: nomPour(partition, 'midi', 'mid', nomLibre(titre)),
        };
    });
}

/**
 * Déclenche le téléchargement d'un fichier PAR SECTION. Décalés d'un petit délai chacun (retour
 * navigateur, comme HarmoHub : plusieurs téléchargements déclenchés d'un coup peuvent être
 * bloqués/regroupés) — largement assez pour les laisser tous passer.
 */
export async function exporterMidiParPartie(partition, racine) {
    const fichiers = genererMidiSections(partition);
    // EN SÉRIE, ET NON EN PARALLÈLE. Le délai de 200 ms existait pour le TÉLÉCHARGEMENT (plusieurs
    // déclenchés d'un coup peuvent être bloqués ou regroupés par le navigateur) ; il n'a aucun sens
    // pour une écriture dans un dossier, où deux écritures concurrentes sur la même arborescence se
    // marchent dessus. `await` en série règle les deux cas d'un coup, et le repli garde son délai
    // puisque chaque téléchargement attend la fin du précédent.
    let dernier = null;
    for (const f of fichiers) {
        dernier = await enregistrerFichier(f.octets, { nom: f.nom, dossier: 'midi', typeMime: 'audio/midi', racine });
        if (!dernier.range) await new Promise(r => setTimeout(r, 200));
    }
    return { nombre: fichiers.length, resultat: dernier };
}

// ---------------------------------------------------------------------------------------------
// IMPORT
// ---------------------------------------------------------------------------------------------

function lireU32(v, i) { return ((v[i] << 24) | (v[i + 1] << 16) | (v[i + 2] << 8) | v[i + 3]) >>> 0; }
function lireU16(v, i) { return (v[i] << 8) | v[i + 1]; }

function lireVLQ(v, i) {
    let valeur = 0, o = i;
    for (;;) {
        const o1 = v[o++];
        valeur = (valeur << 7) | (o1 & 0x7f);
        if (!(o1 & 0x80)) break;
    }
    return [valeur, o];
}

/**
 * Lit les octets bruts d'un .mid en {division, tempo, signatures, notes} — pure, sans DOM (voir
 * tests/midi_test.js). TOUTES LES PISTES SONT FONDUES ENSEMBLE : TabHub ne connaît qu'un instrument
 * par fichier, un fichier multipiste s'y ramène donc à une seule ligne mélodique/harmonique, comme
 * si toutes ses voix avaient été jouées par le même instrument.
 */
export function analyserMidi(bytes) {
    const v = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const texte = (debut, n) => String.fromCharCode(...v.slice(debut, debut + n));
    if (v.length < 14 || texte(0, 4) !== 'MThd') {
        throw new Error('Fichier illisible : ce n\'est pas un fichier MIDI (en-tête « MThd » absente).');
    }
    const division = lireU16(v, 12);
    if (division & 0x8000) {
        throw new Error('Ce fichier MIDI code le temps en images par seconde (SMPTE) — TabHub ne sait lire que la division en tics par noire, de loin la plus répandue.');
    }
    const ntrks = lireU16(v, 10);

    // UN FICHIER COUPÉ (téléchargement interrompu, disque plein) se refuse, plutôt que d'importer un début en disant « Importé »
    // (défaut F4-2). Une longueur de piste trop grande ne suffit pas à le juger coupé : certains logiciels l'écrivent fausse. Ce
    // qui compte est d'avoir lu la marque de fin de chaque piste annoncée.
    const COUPE = 'Ce fichier MIDI est incomplet : il s\'arrête avant la fin. Essayez de le récupérer à nouveau. Votre morceau n\'a pas changé.';
    let i = 14, pistesLues = 0;
    const notesBrutes = [];
    const signatures = [];
    let microsecondesParNoire = 500000;   // 120 BPM par défaut, si le fichier n'en dit rien
    let nomPiste = null;   // premier nom de piste (méta 0x03) rencontré — devient le titre importé

    for (let piste = 0; piste < ntrks && i < v.length; piste++) {
        if (i + 8 > v.length) throw new Error(COUPE);
        if (texte(i, 4) !== 'MTrk') throw new Error('Fichier MIDI mal formé : un bloc de piste (« MTrk ») était attendu.');
        const longueur = lireU32(v, i + 4);
        const fin = Math.min(v.length, i + 8 + longueur);
        let finie = i + 8 + longueur <= v.length;
        let p = i + 8, tic = 0, statutCourant = null;
        let ticDernierEvenement = 0;   // pour refermer, à la fin de la piste, ce qui n'a pas de « off »
        // UNE FILE PAR HAUTEUR, et non un seul tic de départ. Une Map hauteur -> tic ne peut retenir
        // qu'UNE occurrence active : un second « note on » sur la même hauteur avant le « note off »
        // du premier ÉCRASAIT son départ, et la première note disparaissait sans un mot. Mesuré sur
        // un fichier de trois notes superposées à la même hauteur : une seule ressortait, et pas au
        // bon endroit. Le cas n'est pas exotique — c'est ce que produit tout séquenceur qui laisse
        // deux notes legato se chevaucher d'un cheveu, donc la plupart des exports de DAW.
        //
        // APPARIEMENT DANS L'ORDRE D'ARRIVÉE (le plus ancien « on » ouvert pour un « off ») : c'est
        // la convention MIDI usuelle, et sur deux notes qui se chevauchent elle rend deux notes de
        // même longueur décalées — la lecture naturelle — là où l'ordre inverse en imbriquerait une
        // courte dans une longue.
        const notesEnCours = new Map();   // hauteur -> file des tics de départ encore ouverts

        while (p < fin) {
            const [delta, apresDelta] = lireVLQ(v, p);
            p = apresDelta;
            tic += delta;

            let statut = v[p];
            if (statut < 0x80) statut = statutCourant;         // « running status » : pas d'octet ici
            else { p++; statutCourant = statut; }

            if (statut === 0xff) {                              // méta-évènement
                const type = v[p++];
                const [longueurMeta, apresMeta] = lireVLQ(v, p);
                if (type === 0x51 && longueurMeta === 3) microsecondesParNoire = (v[apresMeta] << 16) | (v[apresMeta + 1] << 8) | v[apresMeta + 2];
                else if (type === 0x58 && longueurMeta >= 2) signatures.push({ tic, battements: v[apresMeta], unite: 2 ** v[apresMeta + 1] });
                else if ((type === 0x03 || type === 0x01) && !nomPiste && longueurMeta > 0) nomPiste = texte(apresMeta, longueurMeta).trim();
                p = apresMeta + longueurMeta;
                if (type === 0x2f) { finie = true; break; }     // fin de piste : rien à lire après
            } else if (statut === 0xf0 || statut === 0xf7) {    // sysex : ignoré, mais sa longueur doit être franchie
                const [longueurSysex, apresSysex] = lireVLQ(v, p);
                p = apresSysex + longueurSysex;
            } else if (statut != null) {
                const type = statut & 0xf0;
                const d1 = v[p++];
                // Program change (0xC0) et aftertouch de canal (0xD0) n'ont qu'UN SEUL octet de donnée.
                const d2 = (type !== 0xc0 && type !== 0xd0) ? v[p++] : 0;
                if (type === 0x90 && d2 > 0) {
                    if (!notesEnCours.has(d1)) notesEnCours.set(d1, []);
                    notesEnCours.get(d1).push(tic);
                } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
                    const file = notesEnCours.get(d1);
                    if (file && file.length) {
                        // UN « off » ne ferme QU'UNE note, celle ouverte depuis le plus longtemps :
                        // les autres restent ouvertes et attendent le leur. L'ancien code vidait la
                        // case entière, ce qui perdait tout ce qui était encore en cours.
                        const debutTic = file.shift();
                        if (tic > debutTic) notesBrutes.push({ pitch: d1, debutTic, finTic: tic });
                        if (!file.length) notesEnCours.delete(d1);
                    }
                }
                ticDernierEvenement = tic;
            } else {
                break;   // aucun statut connu, rien de plus à lire proprement sur cette piste
            }
        }
        // NOTES RESTÉES OUVERTES en fin de piste : on les referme au dernier évènement lu plutôt que
        // de les jeter. Un fichier qui n'envoie qu'un « off » pour deux « on » de même hauteur est
        // mal formé, mais il existe, et la seconde note y est parfaitement audible dans le DAW qui
        // l'a produit — la perdre en silence serait le pire des deux comportements.
        for (const [pitch, file] of notesEnCours) {
            for (const debutTic of file) {
                if (ticDernierEvenement > debutTic) notesBrutes.push({ pitch, debutTic, finTic: ticDernierEvenement });
            }
        }
        if (!finie) throw new Error(COUPE);
        pistesLues++;
        i = fin;
    }
    if (pistesLues < ntrks) throw new Error(COUPE);

    return {
        division,
        tempo: Math.round(60000000 / Math.max(1, microsecondesParNoire)),
        titre: nomPiste,
        signatures: (signatures.length ? signatures : [{ tic: 0, battements: 4, unite: 4 }])
            .sort((a, b) => a.tic - b.tic)
            .map(s => ({ noires: s.tic / division, battements: s.battements, unite: s.unite })),
        notes: notesBrutes.map(n => ({ pitch: n.pitch, debutNoires: n.debutTic / division, finNoires: n.finTic / division })),
    };
}

// PLUS DE GRILLE PLATE DE DOUBLES-CROCHES ICI. L'import quantifiait tout sur 0,25 noire, la même
// grille du début à la fin du morceau : un triolet de croches (des TIERS de temps) y tombait sur 0,
// 1/4 et 3/4 — double, croche, double. Faux, et faux d'une manière qu'on ne corrige pas à la main
// sans tout réécrire. La grille est désormais construite TEMPS PAR TEMPS, chacun subdivisé en 2, 3
// ou 4 selon ce que ses attaques réclament : voir model/rythme.js, la MÊME grille et la MÊME
// conversion en figures que l'aide rythmique.

/**
 * Position de manche pour une hauteur MIDI donnée — la case la plus BASSE parmi les cordes qui
 * l'atteignent encore (celles déjà prises par le même accord sont écartées), MÊME repli que
 * transposerMorceau (edit/commands.js) face à une hauteur qui ne tombe sur aucune case en place :
 * ici, sans case de départ à ajuster, on cherche directement la meilleure. `null` si aucune corde
 * n'atteint cette hauteur dans le manche : la note est alors abandonnée plutôt que placée n'importe
 * où (voir importerMidi, qui compte ces abandons pour le message de fin d'import).
 *
 * `zone` (`{ debut, fin }`, cases INCLUSIVES) restreint la recherche à une PLAGE DE JEU choisie par
 * l'utilisateur (voir analyserZonesManche, main.js#choisirZoneManche) — une note qui tomberait sur
 * une case hors zone, même atteignable ailleurs sur le manche, est écartée comme si elle n'existait
 * pas : c'est tout le principe d'une cohérence de doigté (jouable d'une seule main, sans sauter
 * d'un bout à l'autre du manche à chaque note).
 */
function meilleurePositionPour(pitch, accordage, capo, casesMax, cordesUtilisees, zone = null) {
    let meilleure = null;
    for (let c = 0; c < accordage.cordes.length; c++) {
        if (cordesUtilisees.has(c)) continue;
        const f = pitch - accordage.cordes[c] - capo;
        if (f < 0 || f > casesMax) continue;
        if (zone && (f < zone.debut || f > zone.fin)) continue;
        if (!meilleure || f < meilleure.frette) meilleure = { corde: c, frette: f };
    }
    return meilleure;
}

/**
 * Largeur d'une zone de jeu, en cases — un empan de main confortable. Les zones proposées à
 * l'import (voir analyserZonesManche) couvrent le manche par tranches contiguës de cette largeur,
 * chacune touchant la suivante à sa case de bord (une note pile sur ce bord se joue depuis l'une ou
 * l'autre position) : « position ouverte » (sillet-case 5), « case 5-10 », etc.
 */
const LARGEUR_ZONE = 5;

/**
 * Zones de jeu candidates pour un import donné, chacune avec le nombre de notes du fichier qu'elle
 * atteint — de quoi proposer un choix RÉELLEMENT adapté au fichier (voir main.js#choisirZoneManche)
 * plutôt qu'une liste générique : une zone qui n'atteindrait AUCUNE note du morceau n'est pas
 * proposée. `tropGraves`/`tropAigues` comptent les notes hors de portée de l'instrument tout entier
 * (capodastre compris), quelle que soit la zone choisie — celles-là, aucun choix de position ne les
 * sauve, et l'appelant doit le dire AVANT de demander une zone (voir main.js).
 */
export function analyserZonesManche(analyse, instrumentId, accordage, capo = 0) {
    const fiche = INSTRUMENTS[instrumentId] ? instrumentId : 'guitare';
    const accord = accordage || accordageParDefaut(fiche);
    const casesMax = INSTRUMENTS[fiche].casesMax;
    const pitches = analyse.notes.map(n => n.pitch);
    // Le piano n'a pas de manche : aucune zone à choisir, et aucune hauteur MIDI ne lui échappe.
    if (!accord.cordes.length) return { totalNotes: pitches.length, tropGraves: 0, tropAigues: 0, zones: [] };
    const cordesOuvertes = accord.cordes.map(c => c + capo);
    const absMin = Math.min(...cordesOuvertes);
    const absMax = Math.max(...cordesOuvertes) + casesMax;

    const zones = [];
    for (let debut = 0; debut < casesMax; debut += LARGEUR_ZONE) {
        const fin = Math.min(casesMax, debut + LARGEUR_ZONE);
        const reachable = pitches.filter(p => cordesOuvertes.some(o => p - o >= debut && p - o <= fin)).length;
        if (reachable > 0) zones.push({ debut, fin, reachable });
    }

    return {
        totalNotes: pitches.length,
        tropGraves: pitches.filter(p => p < absMin).length,
        tropAigues: pitches.filter(p => p > absMax).length,
        zones,
    };
}

/**
 * LE MORCEAU A-T-IL L'AIR SWINGUÉ ? Une réponse à PROPOSER à l'utilisateur, pas à lui imposer — elle
 * ne sert qu'à pré-cocher la question posée à l'import (voir main.js#chargerFichierMidi).
 *
 * POURQUOI ON DEMANDE MALGRÉ LA DÉTECTION. Un fichier MIDI ne porte AUCUNE notion de swing : il
 * contient des positions, et deux lectures du même fichier sont également défendables. Des croches
 * aux deux tiers du temps, c'est soit un triolet écrit (noire de triolet + croche de triolet), soit
 * des croches droites jouées swing — la même musique, deux partitions. Seul le musicien sait
 * laquelle il veut lire, et c'est exactement ce que l'utilisateur proposait de nous dire.
 *
 * ET POURQUOI ON DÉTECTE QUAND MÊME : pré-cocher la bonne réponse épargne un clic à chaque import,
 * et se tromper ne coûte que ce clic — jamais une partition.
 *
 * @returns {{ternaire:boolean, swing:number, binaire:number, triolet:number}} `ternaire` est la
 *   proposition ; les trois compteurs disent sur quoi elle s'appuie (temps swingués, binaires, et
 *   vrais triolets à trois notes, qu'il ne faut surtout PAS dé-swinguer).
 */
export function detecterRythme(analyse) {
    if (!analyse?.notes?.length) return { ternaire: false, swing: 0, binaire: 0, triolet: 0 };
    const EPS = 1e-9;
    const signatureA = (x) => {
        let courante = analyse.signatures[0];
        for (const s of analyse.signatures) { if (s.noires <= x + EPS) courante = s; else break; }
        return courante;
    };
    const fin = analyse.notes.reduce((m, n) => Math.max(m, n.finNoires), 0);
    const mesures = [];
    for (let p = 0, garde = 0; garde < 4000; garde++) {
        const sig = signatureA(p);
        const capacite = noiresParMesure(sig);
        mesures.push({ debut: p, capacite, signature: sig });
        p += capacite;
        if (p > fin + EPS) break;
    }
    return detecterSwing(grilleDesTemps(mesures), analyse.notes.map(n => n.debutNoires));
}

/**
 * Construit une partition TabHub depuis le résultat d'analyserMidi — la traversée mesure par mesure
 * qui remplace le flot continu du fichier par des figures standard, réparties dans les mesures de
 * l'instrument visé.
 *
 * LA QUANTIFICATION SE FAIT TEMPS PAR TEMPS, sur une grille dont chaque temps porte SA subdivision
 * (2, 3 ou 4), déduite de ses attaques — jamais sur une grille plate de doubles-croches, qui ne sait
 * pas écrire un tiers de temps et transformait tout triolet en « double, croche, double ». Voir
 * model/rythme.js : c'est la MÊME grille et la MÊME conversion que l'aide rythmique, donc un rythme
 * importé s'écrit exactement comme un rythme posé à la main.
 *
 * `ternaire` : le morceau est déclaré swingué. Les positions du fichier sont alors ramenées à
 * l'écriture DROITE par la réciproque de la transformation de swing (voir model/duration.js), et
 * `meta.ternaire` dit de les rejouer longue-brève — l'inverse exact de l'export.
 *
 * UNE NOTE QUI DÉBORDE D'UNE MESURE SE POURSUIT, LIÉE, DANS LA SUIVANTE — jamais tronquée : c'est le
 * même mécanisme qui fait qu'une ronde tenue par-dessus une barre de mesure s'entend correctement à
 * la lecture (voir audio/player.js#programmer, qui fusionne déjà les liaisons), même si le tracé de
 * l'arc, lui, ne franchit pas la barre (limite connue, voir README).
 *
 * `zone` (`{ debut, fin }` ou `null`) contraint chaque note à une PLAGE DE CASES — voir
 * meilleurePositionPour/analyserZonesManche, main.js#choisirZoneManche : une cohérence de doigté
 * plutôt que la case la plus basse n'importe où sur le manche.
 */
export function construirePartitionDepuisMidi(analyse, instrumentId = 'guitare', accordage = null, capo = 0, zone = null, ternaire = false) {
    const fiche = INSTRUMENTS[instrumentId] ? instrumentId : 'guitare';
    const accord = accordage || accordageParDefaut(fiche);
    const casesMax = INSTRUMENTS[fiche].casesMax;
    const EPS = 1e-9;

    const signatureA = (positionNoires) => {
        let courante = analyse.signatures[0];
        for (const s of analyse.signatures) { if (s.noires <= positionNoires + EPS) courante = s; else break; }
        return courante;
    };

    // --- LES MESURES, PUIS LES TEMPS — avant de quantifier quoi que ce soit ----------------------
    // La grille de quantification a besoin de savoir OÙ sont les temps, et cela ne se déduit que des
    // signatures du fichier. On déroule donc les mesures d'abord, assez loin pour couvrir la dernière
    // note, PLUS UNE : une position peut s'arrondir vers le haut, et la grille doit exister là où
    // elle atterrit.
    const finBrute = analyse.notes.reduce((m, n) => Math.max(m, n.finNoires), 0);
    const mesuresGrille = [];
    for (let p = 0, garde = 0; garde < 4000; garde++) {
        const sig = signatureA(p);
        const capacite = noiresParMesure(sig);
        mesuresGrille.push({ debut: p, capacite, signature: sig });
        p += capacite;
        if (p > finBrute + EPS) { mesuresGrille.push({ debut: p, capacite: noiresParMesure(signatureA(p)), signature: signatureA(p) }); break; }
    }
    const temps = grilleDesTemps(mesuresGrille);

    // --- LECTURE TERNAIRE DÉCLARÉE : du temps SONNÉ au temps ÉCRIT ------------------------------
    // L'utilisateur a dit que le morceau est swingué (voir main.js#chargerFichierMidi, qui le lui
    // demande en pré-cochant ce que la détection propose). MIDI ne porte aucune notion de swing :
    // le fichier contient des croches jouées longue-brève, donc des positions aux DEUX TIERS du
    // temps. On les ramène ici à l'écriture DROITE, exactement par la réciproque qui sert déjà à la
    // tête de lecture (voir model/duration.js) — puis `meta.ternaire` dit comment les rejouer.
    //
    // C'EST L'INVERSE EXACT DE L'EXPORT, et c'est ce qui rend l'aller-retour de TabHub avec lui-même
    // sans perte : ce qu'on exporte swingué se réimporte en croches droites plus l'indication.
    const grilleSwing = ternaire ? temps.map(t => ({ debut: t.debut, fin: t.debut + t.duree, unite: Math.abs(t.duree - 1) < 1e-9 ? 1 : 0 })) : null;
    const versEcrit = (x) => (grilleSwing ? ecritDepuisSonne(grilleSwing, x) : x);
    const notesEcrites = analyse.notes.map(n => ({
        pitch: n.pitch, debut: versEcrit(n.debutNoires), fin: versEcrit(n.finNoires),
    }));

    // --- LA SUBDIVISION DE CHAQUE TEMPS, déduite de ses attaques --------------------------------
    // Là où l'aide rythmique fait cliquer l'utilisateur, l'import LIT : un temps dont les attaques
    // tombent sur des tiers reçoit une grille en trois, et son triolet s'écrit juste (voir
    // model/rythme.js#subdivisionPour, et la marge qui interdit d'inventer un triolet pour deux
    // doubles jouées un peu tard).
    deduireSubdivisions(temps, notesEcrites.map(n => n.debut));

    // AU PIANO, UNE VOIX PAR MAIN : le do central et au-dessus sur la clé de sol, le reste sur la clé de fa. Une seule voix
    // couperait la basse tenue à chaque note de la mélodie, et écrirait tout sur la même portée.
    const auPiano = !accord.cordes.length;
    let abandonnees = 0;
    const mesures = [];
    const mains = auPiano ? [notesEcrites.filter(n => n.pitch >= 60), notesEcrites.filter(n => n.pitch < 60)] : [notesEcrites];
    const voixDesMains = mains.map(notes => ecrireVoix(notes));
    const nMesures = Math.max(...voixDesMains.map(v => v.length));
    let debutMesure = 0, signaturePrecedente = null;
    for (let i = 0; i < nMesures; i++) {
        const sig = signatureA(debutMesure);
        // Une main qui se tait plus tôt que l'autre : silence. La main gauche absente du morceau ne crée pas de seconde voix.
        const voix = voixDesMains.filter((v, k) => k === 0 || v.length)
            .map(v => ({ evenements: v[i] || creerVoix(noiresParMesure(sig)).evenements }));
        const mesure = creerMesure({ voix });
        if (!signaturePrecedente || sig.battements !== signaturePrecedente.battements || sig.unite !== signaturePrecedente.unite) {
            mesure.signature = { battements: sig.battements, unite: sig.unite };
            signaturePrecedente = sig;
        }
        mesures.push(mesure);
        debutMesure += noiresParMesure(sig);
    }

    /** Les évènements d'UNE voix, mesure par mesure. */
    function ecrireVoix(notesEcrites) {
    const lignes = [];
    // --- Regroupement en « colonnes » (accords) : même départ quantifié = une seule attaque --------
    const parDebut = new Map();
    for (const n of notesEcrites) {
        const debut = callerSurGrille(temps, n.debut);
        // Une note plus brève qu'une cellule s'arrondirait à une durée nulle : on lui donne la
        // cellule qu'elle a entamée, plutôt qu'un évènement sans durée que rien ne saurait écrire.
        let fin = callerSurGrille(temps, n.fin);
        if (fin <= debut + EPS) fin = bordSuivant(temps, debut);
        if (!parDebut.has(debut)) parDebut.set(debut, { debut, fin, pitches: [] });
        const groupe = parDebut.get(debut);
        groupe.fin = Math.max(groupe.fin, fin);
        groupe.pitches.push(n.pitch);
    }
    const groupes = [...parDebut.values()].sort((a, b) => a.debut - b.debut);
    // Une voix, dans ce modèle, est une suite d'ATTAQUES — jamais deux notes indépendantes qui
    // se chevauchent sans partager leur départ (une vraie polyphonie à plusieurs voix demanderait
    // de SÉPARER les voix du fichier source, un problème autrement plus dur que cet import ne
    // cherche à résoudre). Un accord qui déborde encore sur le départ du suivant est donc raccourci
    // ici : mieux qu'une incohérence de curseur qui déciderait ensuite n'importe quoi.
    for (let k = 0; k < groupes.length - 1; k++) groupes[k].fin = Math.min(groupes[k].fin, groupes[k + 1].debut);

    let positionMesure = 0;
    let groupeIdx = 0;
    let continuation = null;   // { pitches, reste } : une attaque déjà commencée qui déborde encore

    // Tant qu'il reste un groupe à placer OU une continuation à écouler, une mesure de plus.
    while (groupeIdx < groupes.length || continuation) {
        const sig = signatureA(positionMesure);
        const capacite = noiresParMesure(sig);
        const finMesure = positionMesure + capacite;
        const evenements = [];
        let curseur = positionMesure;

        // LES FIGURES VIENNENT DE LA GRILLE DES TEMPS, et non d'une durée prise isolément : c'est la
        // seule façon d'écrire un tiers de temps, qui n'est la somme d'aucune figure binaire. Les
        // deux bornes sont ABSOLUES (voir model/rythme.js#figuresSurGrille), parce que c'est la
        // PLACE d'une note dans son temps qui décide de sa figure — pas sa seule longueur.
        const poserFigures = (debut, fin, notes, encoreApres) => {
            const figs = figuresSurGrille(temps, debut, fin);
            figs.forEach((f, k) => {
                const copies = notes.map(n => creerNote(n.corde, n.frette));
                if (k < figs.length - 1 || encoreApres) copies.forEach(n => { n.lien = 'tie'; });
                evenements.push(creerEvenement(f, copies, {}));
            });
        };
        const poserSilence = (debut, fin) => {
            // `silence: true` — un silence ne prend jamais de point et s'aligne plus strictement
            // qu'une note (voir score.js#figuresSilencePour vs #figuresNotePour).
            for (const f of figuresSurGrille(temps, debut, fin, true)) evenements.push(creerEvenement(f, [], { silence: true }));
        };

        if (continuation) {
            const dureeIci = Math.min(continuation.reste, capacite);
            poserFigures(curseur, curseur + dureeIci, continuation.notes, dureeIci < continuation.reste - EPS);
            curseur += dureeIci;
            continuation.reste -= dureeIci;
            if (continuation.reste <= EPS) continuation = null;
        }

        while (groupeIdx < groupes.length && groupes[groupeIdx].debut < finMesure - EPS) {
            const g = groupes[groupeIdx];
            if (g.debut > curseur + EPS) { poserSilence(curseur, g.debut); curseur = g.debut; }

            const cordesUtilisees = new Set();
            const notesAssignees = [];
            for (const pitch of g.pitches) {
                if (auPiano) {      // la « case » est la hauteur même, voir instruments.js#hauteurDeCase
                    if (!notesAssignees.some(n => n.frette === pitch - capo)) notesAssignees.push({ corde: 0, frette: pitch - capo });
                    continue;
                }
                const pos = meilleurePositionPour(pitch, accord, capo, casesMax, cordesUtilisees, zone);
                if (!pos) { abandonnees++; continue; }
                cordesUtilisees.add(pos.corde);
                notesAssignees.push(pos);
            }
            // Au moins UNE cellule de son propre temps : la borne de fin est déjà calée (voir plus
            // haut), ce garde-fou ne sert plus qu'aux durées qu'un fichier malformé rendrait nulles.
            const finGroupe = Math.max(g.fin, bordSuivant(temps, g.debut));
            const finIci = Math.min(finGroupe, finMesure);
            if (notesAssignees.length) poserFigures(g.debut, finIci, notesAssignees, finIci < finGroupe - EPS);
            else poserSilence(g.debut, finIci);   // toutes les hauteurs de cet accord étaient hors du manche
            curseur = finIci;
            if (finIci < finGroupe - EPS && notesAssignees.length) continuation = { notes: notesAssignees, reste: finGroupe - finIci };
            groupeIdx++;
        }

        if (curseur < finMesure - EPS) poserSilence(curseur, finMesure);

        lignes.push(evenements);
        positionMesure = finMesure;
    }
    return lignes;
    }

    const partition = creerPartition(fiche);
    partition.piste.accordage = accord;
    partition.piste.capo = capo;
    partition.meta.tempo = Math.max(20, Math.min(400, analyse.tempo || 120));
    // Le morceau est déclaré swingué : l'écriture est droite (on vient de la ramener là), c'est
    // l'indication qui dit de la jouer longue-brève. Voir model/score.js `meta.ternaire`.
    partition.meta.ternaire = !!ternaire;
    if (analyse.titre) partition.meta.titre = analyse.titre.slice(0, 200);
    partition.mesures = mesures.length ? mesures : partition.mesures;
    if (partition.mesures[0]) {
        if (!partition.mesures[0].signature) partition.mesures[0].signature = { battements: 4, unite: 4 };
        if (partition.mesures[0].armure === null) partition.mesures[0].armure = 0;
        partition.mesures[0].mode = 'majeur';
    }
    return { partition: normaliser(partition), abandonnees };
}

/**
 * Lit et analyse un fichier .mid choisi par l'utilisateur, SANS encore le transformer en partition —
 * le premier des deux temps de l'import (voir lireFichierMidi ci-dessous pour les deux réunis), à
 * part pour qui doit regarder DEDANS avant de construire quoi que ce soit (voir
 * main.js#chargerFichierMidi, qui propose une zone de manche d'après les hauteurs trouvées ici).
 */
export async function analyserFichierMidi(fichier) {
    if (!fichier) throw new Error('Aucun fichier sélectionné.');
    if (fichier.size > 5 * 1024 * 1024) throw new Error('Fichier trop volumineux pour un fichier MIDI (plus de 5 Mo).');
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const analyse = analyserMidi(octets);
    // AUCUNE NOTE : le dire tout de suite. On proposait sinon de remplacer le morceau par rien.
    if (!analyse.notes.length) throw new Error('Ce fichier MIDI ne contient aucune note : rien à importer.');
    return analyse;
}

/**
 * Lit un fichier .mid choisi par l'utilisateur et renvoie {partition, abandonnees} — le nombre de
 * notes qu'aucune corde de l'instrument/accordage visé (dans la zone de manche donnée, voir
 * analyserZonesManche) n'atteignait, pour que l'appelant en informe l'utilisateur (voir main.js)
 * plutôt que de les faire disparaître en silence.
 */
export async function lireFichierMidi(fichier, instrumentId, accordage, capo, zone = null) {
    const analyse = await analyserFichierMidi(fichier);
    return construirePartitionDepuisMidi(analyse, instrumentId, accordage, capo, zone);
}
