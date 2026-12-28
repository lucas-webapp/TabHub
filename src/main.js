// TabHub — assemblage de l'application.
//
// Ce module est le SEUL à toucher au DOM et à connaître tous les autres. Chaque brique en dessous
// (modèle, moteur de gravure, éditeur, lecteur, entrées-sorties) ignore l'existence des autres et
// s'éprouve isolément ; c'est ici, et ici seulement, qu'elles sont câblées ensemble.
//
// LA BOUCLE DE L'APPLICATION tient en une phrase : l'éditeur prévient qu'il a changé, on remet en
// page ENTIÈREMENT, et on redessine ce qui est à l'écran. Jamais de mise à jour chirurgicale d'un
// nœud SVG : recalculer toute la mise en page rend structurellement impossible la classe de bugs la
// plus pénible de ce genre d'éditeur — un écran qui ne correspond plus au modèle.
//
// CE QUE ÇA COÛTE, MESURÉ. Sur une partition de 150 mesures (17 000 primitives), la mise en page
// complète prend 14 ms : elle n'est pas le problème et n'a pas à être ménagée. Confier les 17 000
// éléments au navigateur, en revanche, coûtait 243 ms — à chaque frappe. D'où les deux mesures
// ci-dessous, qui ne touchent ni au modèle ni à la mise en page :
//   • une BIBLIOTHÈQUE de glyphes (voir render/svg.js) : chaque dessin décrit une fois, référencé
//     ensuite — le SVG passe de 4,4 Mo à 1,8 Mo ;
//   • le DESSIN DES SEULS SYSTÈMES VISIBLES (voir bandeVisible) : le nombre de nœuds cesse de
//     dépendre de la longueur du morceau. Une partition de 150 mesures se redessine alors aussi vite
//     qu'une de dix, et c'est la seule des trois approches qui tienne quand le morceau s'allonge.

import './version.js';                                     // AVANT TOUT : une page d'une autre livraison se recharge au lieu de démarrer
import { stockageInterdit } from './io/stockage.js';      // EN PREMIER : voir l'en-tête de ce module
import { Editeur } from './edit/commands.js';
import { brancherClavier } from './edit/keyboard.js';
import { ACTIONS, toucheDe } from './edit/raccourcis.js';
import { FAMILLES_SIGNATURES, construireBarreOutils, rendreApercu, flecheOutilsSvg, ajusterFleches } from './ui/toolbar.js';
import { rendreOnglets, titreOnglet } from './ui/onglets.js';
import { creerMenu } from './ui/menu.js';
import { brancherOngletsReglages, brancherPreferences } from './ui/reglages.js';
import { creerPreferences, PREFERENCES } from './ui/preferences.js';
import { creerVeille, saitGarderAllume } from './ui/veille.js';
import { construirePave, construireDpadFlottant } from './ui/pave.js';
import { creerTelephone } from './ui/telephone.js';
import { demander, fermerDialogue } from './ui/dialogue.js';
import { saisirSurPlace, fermerPanneau } from './ui/panneau.js';
import { panneauTempo, panneauMetronome, panneauSignature, panneauTonalite, panneauNolet } from './ui/panneaux-musique.js';
import { creerBibliotheque, creerRangement } from './io/bibliotheque.js';
import { creerFenetreMorceaux } from './ui/morceaux.js';
import * as Rythme from './ui/rythme.js';
// La grille d'une mesure, déduite de ce qu'elle porte — la MÊME que celle sur laquelle l'éditeur
// écrit ses silences (voir model/rythme.js). Un clic se cale donc exactement là où une figure
// pourrait tomber, jamais entre deux.
import { icone } from './ui/icons.js';
import { mettreEnPage, pasDeLaPosition, CLEFS } from './engine/layout.js';
import { rendreSvg, PALETTE } from './render/svg.js';
import { Lecteur } from './audio/player.js';
import { mesurerLecture } from './audio/precision.js';
import { enregistrerPartition, estUnMorceau, lireFichierPartition, telecharger } from './io/json.js';
import { estFichierEtranger, lireMorceauEtranger, nombreDeNotes, partitionDepuis } from './io/importation.js';
import { lireVersions, archiver, reprendreSecours, supprimerVersion, viderVersions, daterVersion, MAX_VERSIONS } from './io/versions.js';
import { exporterPdf, preparerPdf, FORMATS, JEUX_MARGES, BORNES_PDF, PALETTE_PDF, CONTENU_PDF, TAILLES_CHIFFRES } from './io/pdf.js';
import { exporterMidi, exporterMidiParPartie, analyserFichierMidi, analyserZonesManche, construirePartitionDepuisMidi, detecterRythme } from './io/midi.js';
import { exporterMusicXML } from './io/musicxml.js';
import { preparerRangement, choisirDossier, oublierRacine, nomRacineAffiche, rangementDisponible,
         messageEnregistrement, cheminDossier, DOSSIERS, ecrireMorceau, etatFichierSurDisque,
         lireMorceauSurDisque, listerVersions, demanderStockageDurable, morceauxSurDisque,
         fichiersDuMorceau, supprimerFichiers, etatRangement } from './io/fichiers.js';
import { INSTRUMENTS, ACCORDAGES, libelleAccordage } from './model/instruments.js';
import { creerVoix, creerMesure, normaliser, aplatir, hauteurDeNote, nbCordes, positionDansMesure, positionDebutMesure, capaciteMesure, longueurMesure, sectionsDe, armureEffective, signatureEffective, creerPartition,
         numeroDeMesure, indexDeNumero, nbMesuresNumerotees } from './model/score.js';
import { nomDeHauteur, hauteurDepuisPas } from './model/theory.js';
import { VALEURS_FIGURES, uniteDeGroupement, departsDeGroupes, lireSignature, nomDeSignature, UNITES_TEMPO, uniteTempo, tempoAffiche, dureeEnNoires, nomDeFraction, nomDeFigure, noiresParMesure } from './model/duration.js';

/** Les figures dans l'ordre de VALEURS_FIGURES — pour dire à l'écran ce qu'un étirement vise. */
const NOMS_FIGURES = ['ronde', 'blanche', 'noire', 'croche', 'double-croche', 'triple-croche'];

// Bande de boucle de lecture, sous la TAB de chaque système — en S, partagées par le rendu
// (marquesBoucle) et le geste (mesureDansBandeBoucle) pour que les deux s'accordent toujours sur le
// même endroit à l'écran. Loge entièrement dans geo.margeBas (3.4 S, voir engine/layout.js) : elle
// n'a donc besoin d'AUCUNE réservation d'espace supplémentaire, à la différence de l'annotation de
// section, qui elle grandit la page — cette bande n'a jamais existé que sur l'écran (jamais posée
// dans la liste d'affichage partagée avec le PDF).
const HAUT_BANDE_BOUCLE = 0.5;
const BAS_BANDE_BOUCLE = 1.9;
// AU DOIGT (pointer: coarse), LA ZONE DE SAISIE DEVIENT BIEN PLUS HAUTE (retour utilisateur : « je
// ne peux pas placer la bande orange ou l'étirer comme je veux avec le doigt »). Une souris vise au
// pixel près ; la bande d'origine (1.4 S de haut, guère plus de 12 px à l'interligne par défaut)
// restait bien EN DESSOUS du minimum tactile déjà appliqué PARTOUT AILLEURS dans cette appli
// (.btn-outil/.btn-transport, 40-44 px, voir style.css @media pointer:coarse) — jamais relevé ici
// jusque-là. Seul le BAS grandit (le haut reste juste sous la TAB) : jusqu'à PRESQUE toute la marge
// déjà réservée pour cette bande (geo.margeBas, 3.4 S), jamais au-delà, sans quoi il faudrait
// réserver PLUS d'espace de page rien que pour le tactile — un changement bien plus large que ce
// simple correctif, qui ferait varier la PAGINATION selon l'appareil. Voir marquesBoucle : le TRAIT
// VISUEL, lui, garde la MÊME épaisseur qu'à la souris, centré dans cette zone de prise agrandie
// plutôt qu'étiré avec elle — ni plus large ni plus haut à l'œil, seulement bien plus facile à
// toucher tout autour.
const BAS_BANDE_BOUCLE_TACTILE = 3.3;
/**
 * CIBLE DE 44 px AU DOIGT, ET MESURÉE CETTE FOIS. Le correctif précédent (BAS_BANDE_BOUCLE_TACTILE)
 * visait déjà « le minimum tactile appliqué partout ailleurs » — mais sans le vérifier : mesuré
 * après coup, il donnait 26 px de haut, pas 44. D'où le retour « j'ai du mal à atteindre les
 * poignées », parfaitement fondé.
 *
 * DEUX RAISONS À CET ÉCART, et la seconde est la plus instructive :
 *   • le commentaire d'origine croyait `geo.margeBas` (3,4 S) infranchissable. Mesuré, le vrai
 *     plafond est le SYSTÈME SUIVANT, à 6,6 S — et ce creux est réellement vide : zéro primitive s'y
 *     dessine, vérifié même avec un nom d'accord ET une annotation de section sur le système suivant
 *     (tous deux se gravent dans la boîte de LEUR système, sous son `y`). Il y avait donc deux fois
 *     plus de place que ce qu'on s'autorisait ;
 *   • la hauteur était exprimée en S, donc en fraction de la taille de portée. Or UN DOIGT NE
 *     RÉTRÉCIT PAS QUAND ON DÉZOOME : la même constante donnait 44 px à S=9 et 29 px à S=6. Une
 *     cible tactile se mesure en pixels d'écran, pas en unités de gravure.
 * D'où une hauteur exprimée en PIXELS, convertie en S à l'usage, et bornée par le creux disponible.
 *
 * @param {number} S taille de portée, pour convertir les 44 px en unités de gravure.
 */
const CIBLE_TACTILE_PX = 44;
/** Part du creux entre deux systèmes qu'on s'autorise : jamais tout, pour qu'un doigt visant le
 *  système SUIVANT ne tombe pas dans la bande du précédent. */
const PART_DU_CREUX = 0.8;
function basBandeBoucle(S = 9, creuxEnS = Infinity) {
    if (!appareilTactile()) return BAS_BANDE_BOUCLE;
    const voulu = HAUT_BANDE_BOUCLE + CIBLE_TACTILE_PX / Math.max(1, S);
    const plafond = HAUT_BANDE_BOUCLE + Math.max(0, creuxEnS - HAUT_BANDE_BOUCLE) * PART_DU_CREUX;
    return Math.max(BAS_BANDE_BOUCLE_TACTILE, Math.min(voulu, plafond));
}

// MARGE D'AFFICHAGE — le trait plein de la boucle collait pile aux bords de mesure et de piste,
// sans le moindre ajour ni sur les côtés ni en haut/bas (retour utilisateur : « trop proche du
// bord »), voir marquesBoucle. Retranchée du TRAIT VISUEL (halo + poignées) seulement — jamais de
// la zone INVISIBLE de saisie (y/h/x1/x2 « bruts »), qui reste, elle, pile sur les bords de mesure :
// plus généreuse que ce qu'elle montre, jamais plus chiche (même principe que PRISE_POIGNEE_BOUCLE
// juste plus bas).
const MARGE_BOUCLE_LATERALE = 0.35;   // × S
const MARGE_BOUCLE_VERTICALE = 0.2;   // × S — À LA SOURIS ; voir basBandeBoucle pour le doigt, où le
                                       // trait visuel reste centré sur la même épaisseur qu'ici.
// POIGNÉES de la boucle (retour utilisateur, HarmoHub cité en modèle : « il faut ajouter des
// poignées ») — un repère à chaque VRAI bord de la zone, pour étirer un seul côté sans retracer
// toute la zone. Hauteur alignée sur la marge d'affichage ci-dessus (voir marquesBoucle) — donc
// TOUJOURS strictement DANS ce que `.bande-boucle` couvre déjà (touch-action: none, voir style.css),
// jamais au-delà : un doigt posé pile sur une poignée ne doit jamais retomber sur un élément voisin
// qui, lui, laisse le navigateur faire défiler la page — exactement le geste qu'on cherche à saisir
// ici. La zone de PRISE (voir poigneeBoucleAuPoint), elle, déborde largement le trait visuel, comme
// HarmoHub élargit pareillement la sienne (« souvent trop étroite au doigt ») — mais seulement en
// LARGEUR, jamais en hauteur, pour la même raison de touch-action. AU DOIGT, cette prise s'élargit
// encore (même raison que basBandeBoucle ci-dessus) : rien ne la contraint comme le fait geo.margeBas
// pour la hauteur, elle peut donc grandir bien plus largement.
const LARGEUR_POIGNEE_BOUCLE = 0.6;   // × S — largeur du repère visuel
const PRISE_POIGNEE_BOUCLE = 1.1;     // × S — demi-largeur de la zone de saisie, à la souris
const PRISE_POIGNEE_BOUCLE_TACTILE = 2.4;   // × S — au doigt
function prisePoigneeBoucle() { return (appareilTactile() ? PRISE_POIGNEE_BOUCLE_TACTILE : PRISE_POIGNEE_BOUCLE); }

const CLE_BROUILLON = 'tabhub.brouillon';
/** Le dernier brouillon qu'on n'a pas su lire, mis de côté tel quel (voir _mettreBrouillonDeCote). */
const CLE_BROUILLON_ABIME = 'tabhub.brouillon.illisible';

/**
 * L'IDENTITÉ D'UN MORCEAU DANS LE NUAGE : sa date de création, exactement comme pour le brouillon
 * (`_cleMorceau`) et le garde-fou du disque (`memeMorceau`). Trois endroits, une seule notion de « c'est
 * le même morceau » — en avoir une quatrième pour le nuage ferait des doublons là où les autres
 * reconnaissent un seul morceau. `normaliser` garantit qu'elle existe.
 */
const idNuage = (p) => p?.meta?.creeLe || null;

/**
 * L'EMPREINTE D'UN MORCEAU pour la synchro : son CONTENU, sans ce que `normaliser` réécrit à chaque
 * chargement sans que rien n'ait changé. Deux choses :
 *   • `meta.modifieLe` — sans l'exclure, recevoir un morceau du nuage le ferait paraître modifié, et il
 *     repartirait aussitôt : un écho sans fin entre deux appareils ;
 *   • les `id` des mesures, des évènements et des notes. MESURÉ : `normaliser` les REGÉNÈRE à chaque
 *     appel (`m9` devient `ml`, `eb` devient `en`), si bien que le même morceau, normalisé deux fois,
 *     donne deux JSON différents. Ce sont des identités d'objets en mémoire (les ancres de la boucle
 *     de lecture, par exemple), jamais du contenu. Sans cette exclusion, deux copies identiques
 *     passaient pour différentes — de fausses copies « conflit », une sauvegarde relue jamais reconnue
 *     comme déjà à jour.
 * Seulement SOUS `mesures` : `piste.accordage.id` (« standard », « dropD »…), lui, est du contenu.
 */
const empreintePourNuage = (p) => JSON.stringify([
    JSON.stringify({ ...p, mesures: undefined }, (cle, v) => (cle === 'modifieLe' ? undefined : v)),
    JSON.stringify(p.mesures, (cle, v) => (cle === 'id' ? undefined : v)),
]);
/**
 * L'EMPREINTE D'UN MORCEAU ENTRE DEUX FENÊTRES : le même contenu, quelle que soit la façon de l'écrire. Plus stricte que celle
 * du nuage : l'ordre des champs ne compte pas, et « absent », `false` et `null` se valent (retaper une note fantôme EFFACE le
 * champ, relire le morceau le remet à `false`). Sans cela, deux fenêtres se croiraient modifiées l'une par l'autre sans fin.
 */
function empreinteFenetres(p) {
    const net = (v) => (Array.isArray(v) ? v.map(net) : v && typeof v === 'object'
        ? Object.keys(v).sort().filter(c => c !== 'modifieLe' && v[c] != null && v[c] !== false).map(c => [c, net(v[c])]) : v);
    const { mesures, ...reste } = p || {};
    return JSON.stringify([net(reste), net(JSON.parse(JSON.stringify(mesures || [], (c, v) => (c === 'id' ? undefined : v))))]);
}
// LE REPÈRE DE FRAÎCHEUR : quand le travail a-t-il été mis à l'abri dans un FICHIER pour la dernière
// fois ? Distinct du brouillon, qui n'est qu'un état du navigateur (voir _ecrireBrouillon) : c'est
// justement la différence entre les deux qu'on rappelle.
const CLE_DERNIER_FICHIER = 'tabhub.dernierFichier';
const CLE_DERNIER_RAPPEL = 'tabhub.dernierRappelFraicheur';
// CINQ JOURS, et UN RAPPEL PAR JOUR AU PLUS. Au-delà de cinq jours sans fichier, la perte devient
// réelle ; en deçà, le rappel serait du bruit. Et le plafond quotidien existe parce qu'un rappel qui
// revient à chaque ouverture cesse d'être lu au bout de deux fois.
const JOURS_FRAICHEUR = 5;
// LA DERNIÈRE SÉANCE — posée quand la page passe en arrière-plan (voir le bas de ce fichier), lue au
// démarrage suivant. Elle sert à ne PAS avertir quelqu'un qui n'a pas travaillé depuis : cinq jours
// sans fichier alors qu'on n'a pas ouvert l'application n'est pas un risque, c'est des vacances.
const CLE_DERNIERE_SEANCE = 'tabhub.derniereSeance';
const CLE_MESURES_LIGNE = 'tabhub.mesuresParLigne';
const CLE_POSITION_OUTILS = 'tabhub.positionOutils';
const CLE_PAVE = 'tabhub.pave';
const CLE_TAB_SEULE = 'tabhub.tabSeule';
/** Diagrammes au-dessus des noms d'accords : 'premiere' (fois, par défaut), 'chaque' ou 'non'. */
const CLE_DIAGRAMMES = 'tabhub.diagrammes';
const MODES_DIAGRAMMES = ['premiere', 'chaque', 'non'];
/** Avance automatique du curseur après une case tapée (voir Editeur.saisirChiffre). Par DÉFAUT
 *  activée : écrire huit croches y coûte huit frappes au lieu de seize, et les notes isolées
 *  dominent largement le répertoire de tablature. Qui écrit surtout des accords l'éteint ici. */
const CLE_AVANCE_AUTO = 'tabhub.avanceAuto';
const CLE_METRONOME = 'tabhub.metronome';
const CLE_METRONOME_SUBDIVISION = 'tabhub.metronomeSubdivision';
const CLE_VOLUME_GENERAL = 'tabhub.volumeGeneral';
const CLE_VOLUME_METRONOME = 'tabhub.volumeMetronome';
const CLE_PDF = 'tabhub.pdf';   // les réglages de mise en page du PDF, voir ouvrirApercuPdf
const CLE_ZOOM = 'tabhub.zoom';   // interligne de la portée À L'ÉCRAN, voir changerZoom
const CLE_DECOMPTE = 'tabhub.decompte';   // une mesure de clics avant la lecture, voir Lecteur#_programmerDecompte
const CLE_VERSIONS_ACTIVES = 'tabhub.versionsActives';   // l'historique existe-t-il ? voir io/versions.js

// BORNES DU ZOOM À L'ÉCRAN, en pixels d'interligne — l'unité dont TOUTE la gravure découle (voir
// engine/layout.js#GEO_DEFAUT : changer `S` change l'échelle entière sans toucher à une autre valeur).
//
// POURQUOI UN PAS DE 1px ET NON UN POURCENTAGE. Le pas doit se VOIR sans faire sauter la mise en
// page : de 9 à 10, la partition grandit de 11 % — assez pour que le clic serve à quelque chose, pas
// au point de rejeter la moitié des mesures à la ligne suivante. Et un entier de pixels tombe juste
// sur la grille de l'écran, là où 9,4px rendrait les lignes de portée floues.
//
// LES DEUX BOUTS SONT MESURÉS, pas devinés. À 5px, les deux chiffres d'une case (« 12 ») se touchent
// dans la tablature ; à 16px, quatre mesures ne tiennent plus sur la largeur d'un ordinateur, ce que
// « mesures par ligne » fait déjà mieux. En dehors, la loupe se désactive plutôt que de continuer à
// cliquer sans rien changer.
/** Deux photos de boucle décrivent-elles la MÊME bande ? Comparaison champ par champ plutôt que
 *  par sérialisation : un jour où l'une des deux serait construite dans un autre ordre de clés, un
 *  `JSON.stringify` les déclarerait différentes sans qu'aucune borne ait bougé. */
function memesBornesBoucle(a, b) {
    if (!a || !b) return !a && !b;
    const x = a.boucle, y = b.boucle;
    return x.debut === y.debut && x.fin === y.fin
        && (x.debutDansMesure || 0) === (y.debutDansMesure || 0)
        && (x.finDansMesure ?? null) === (y.finDansMesure ?? null);
}

const ZOOM_MIN = 6;
const ZOOM_MAX = 15;
const ZOOM_DEFAUT = 9;

/**
 * Vrai si l'appareil désigne AU DOIGT plutôt qu'à la souris — la seule question qui compte pour
 * décider de l'interface tactile, bien avant la taille de l'écran : une tablette de 11 pouces n'est
 * pas « petite » mais se pilote au doigt, un portable de 13 pouces est l'inverse.
 *
 * `pointer: coarse` est l'interrogation NORMALISÉE de cette question (le pointeur principal est-il
 * grossier ?), et non un reniflage de la chaîne d'agent utilisateur — laquelle ment, change à chaque
 * version de navigateur, et ne dit rien d'un ordinateur à écran tactile.
 */
function appareilTactile() {
    return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

/**
 * ÉCRAN ÉTROIT — la même question qu'`appareilTactile`, mais posée à la LARGEUR, et volontairement
 * par la même media query que la feuille de style (`max-width: 720px`, voir style.css) : les deux
 * doivent basculer AU MÊME instant, sans quoi la partition se centrerait pendant que la barre
 * d'outils est encore en deux rangées, ou l'inverse. Une constante recopiée ici dériverait le jour
 * où l'une des deux changerait ; `matchMedia` interroge la CSS elle-même.
 */
function ecranEtroit() {
    return window.matchMedia?.('(max-width: 720px)').matches ?? false;
}

/** Les valeurs d'un morceau neuf (Réglages > Morceau). Absentes ou illisibles : celles d'origine. */
const CLE_NEUF = 'tabhub.nouveau';
function valeursDuNeuf() {
    let v = null; try { v = JSON.parse(localStorage.getItem(CLE_NEUF)); } catch (e) { /* celles d'origine */ }
    const nombre = (x, min, max, defaut) => (Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : defaut);
    return { instrument: INSTRUMENTS[v?.instrument] ? v.instrument : '', signature: nomDeSignature(lireSignature(v?.signature) || { battements: 4, unite: 4 }), tempo: nombre(v?.tempo, 20, 400, 120),
             mesures: nombre(v?.mesures, 1, 128, 4), artiste: String(v?.artiste ?? '').slice(0, 200) };
}
function partitionNeuve(instrumentOuvert = 'guitare') {
    const v = valeursDuNeuf(), p = creerPartition(v.instrument || instrumentOuvert), signature = lireSignature(v.signature);
    p.meta.tempo = v.tempo; p.meta.artiste = v.artiste;
    const capacite = signature.battements * (4 / signature.unite);
    p.mesures = Array.from({ length: v.mesures }, (_, i) => creerMesure({ voix: [creerVoix(capacite)], ...(i ? {} : { signature, armure: 0, mode: 'majeur' }) }));
    return p;
}

class TabHubApp {
    constructor() {
        this.editeur = new Editeur(partitionNeuve());
        this.lecteur = new Lecteur();
        // Voir Lecteur.brancherReveilAudio : sur téléphone, iOS suspend l'audio dès qu'on quitte
        // l'application. Sans ce rattrapage, TabHub redevient définitivement muet au retour.
        this.lecteur.brancherReveilAudio();
        this.page = null;
        // LE ZOOM DE LA PARTITION À L'ÉCRAN (retour utilisateur : « ajouter un zoom de la partition à
        // l'écran. À placer à l'endroit idéal avec des boutons loupes + et -, pas dans les
        // paramètres »). Un curseur de zoom avait existé ici, puis disparu comme REDONDANT avec le
        // nombre de mesures par ligne ; ce retour le rétablit, et la redondance n'était qu'à moitié
        // vraie. Les deux commandes ne font pas la même chose :
        //   • « mesures par ligne » serre la musique HORIZONTALEMENT — même hauteur de portée, mêmes
        //     chiffres, seulement plus de mesures côte à côte ;
        //   • la loupe change l'ÉCHELLE ENTIÈRE — donc la hauteur de chaque système, le nombre de
        //     lignes visibles d'un coup d'œil, et la taille des chiffres de tablature.
        // L'aperçu PDF l'a démontré sur le papier (2,1 → 1,6 mm d'interligne fait passer un morceau
        // de deux pages à une, là où aucun autre réglage n'y parvient) ; c'est le même levier ici.
        // DEUX BOUTONS ET NON UN CURSEUR, cette fois : un curseur demande de viser, deux loupes se
        // martèlent sans regarder — et c'est ce qu'on fait d'un zoom.
        this.interligne = this._zoomRelu();
        // Espacements, chiffres, numéros, aperçu, suivi, écran allumé : la table est dans ui/preferences.js.
        this.prefs = creerPreferences((nom) => this.surPreference(nom));
        this.veille = creerVeille();
        // 0 = « Auto » (glouton). Une préférence d'AFFICHAGE, pas de contenu musical : elle
        // reste locale au navigateur et ne voyage jamais dans le .json — rouvrir le même
        // morceau sur un autre poste doit retomber sur l'agencement automatique.
        this.mesuresParLigne = parseInt(localStorage.getItem(CLE_MESURES_LIGNE), 10) || 0;
        // Désactivé par défaut dans les deux cas (voir Lecteur, constructeur) : une préférence
        // explicite, portée par le lecteur lui-même puisque c'est lui qui programme les clics.
        this.lecteur.metronomeActif = localStorage.getItem(CLE_METRONOME) === '1';
        this.lecteur.metronomeSubdivision = localStorage.getItem(CLE_METRONOME_SUBDIVISION) === '1';
        // Le décompte se retient comme le métronome : c'est une commande qu'on actionne au moment de
        // jouer, mais qui n'a aucune raison d'être oubliée entre deux sessions de travail.
        this.lecteur.decompteActif = localStorage.getItem(CLE_DECOMPTE) === '1';
        // L'HISTORIQUE DES VERSIONS : ALLUMÉ par défaut, à la différence du métronome et du décompte.
        // Ce n'est pas un bruit qu'on subit mais un filet qui ne se remarque que le jour où il sert —
        // et l'utilisateur l'a demandé, donc rien à découvrir pour en bénéficier. Le `!== '0'` (et
        // non `=== '1'`) le dit : c'est l'EXTINCTION qui doit être explicite.
        this.versionsActives = localStorage.getItem(CLE_VERSIONS_ACTIVES) !== '0';
        this.positionOutils = localStorage.getItem(CLE_POSITION_OUTILS) === 'gauche' ? 'gauche' : 'haut';
        document.body.classList.toggle('outils-gauche', this.positionOutils === 'gauche');
        // Pavé tactile : présent au doigt, absent à la souris — SANS réglage à comprendre sur
        // ordinateur (retour utilisateur : « je ne comprends pas ces paramètres »), et un simple
        // interrupteur pour l'éteindre sur un appareil tactile qui n'en veut pas. L'ancienne valeur
        // « jamais » (trois branches : auto/toujours/jamais) se relit comme « éteint » ; toute autre
        // valeur, y compris absente, comme « allumé » — ce qu'était déjà « auto » dans l'immense
        // majorité des cas.
        this.paveActif = localStorage.getItem(CLE_PAVE) !== 'jamais' && localStorage.getItem(CLE_PAVE) !== '0';
        // TAB SEULE (retour utilisateur : « visualiser uniquement la portée de tablature, sans la
        // partition ») : une préférence d'AFFICHAGE comme les autres ci-dessus — locale au
        // navigateur, jamais dans le .json (voir engine/layout.js#mettreEnPage, option `avecPortee`).
        // Sans effet au piano (mettreEnPagePiano ne lit jamais cette option), et le réglage lui-même
        // reste masqué là (voir remplirReglages) plutôt que d'exposer un interrupteur qui ne ferait
        // jamais rien — même principe que le pavé tactile juste au-dessus.
        this.tabSeule = localStorage.getItem(CLE_TAB_SEULE) === '1';
        this.diagrammes = MODES_DIAGRAMMES.find((m) => m === localStorage.getItem(CLE_DIAGRAMMES)) || 'premiere';
        // `!== '0'` et non `=== '1'` : l'absence de réglage vaut ACTIVÉ, à la différence de
        // `tabSeule` juste au-dessus. Un nouvel arrivant doit profiter de l'avance sans avoir à la
        // trouver dans les réglages.
        this.editeur.avanceAuto = localStorage.getItem(CLE_AVANCE_AUTO) !== '0';
        // Volumes : appliqués au lecteur dès la construction (voir Lecteur, qui les rejoue lui-même
        // au premier `demarrer()`, avant même que Réglages n'ait été ouvert une seule fois).
        const volGeneral = parseInt(localStorage.getItem(CLE_VOLUME_GENERAL), 10);
        const volMetronome = parseInt(localStorage.getItem(CLE_VOLUME_METRONOME), 10);
        this.lecteur.definirVolumeGeneral(Number.isFinite(volGeneral) ? volGeneral : this.lecteur.volumeGeneral);
        this.lecteur.definirVolumeMetronome(Number.isFinite(volMetronome) ? volMetronome : this.lecteur.volumeMetronome);
        this._minuterieMessage = null;
        this._minuterieBrouillon = null;
        // Sélection multiple (glisser un rectangle sur la partition) : un ensemble de clés
        // "mesure:voix:evenement:corde" — le MÊME format que celui déjà utilisé par le lecteur audio
        // pour identifier une note sans ambiguïté (voir audio/player.js). État d'INTERFACE, jamais
        // touché par memoriser()/annuler() : sélectionner ne modifie pas la partition.
        this.selectionNotes = new Set();
        this._lasso = null;
        /**
         * LE TRAVAIL EN COURS A-T-IL ÉTÉ MIS À L'ABRI DANS UN FICHIER ? (voir peutEcraserLeMorceau).
         *
         * Vrai après un export .json, faux dès la modification suivante. Vrai AU DÉMARRAGE, et c'est
         * délibéré : la partition qu'on retrouve à l'ouverture vient du brouillon, on n'y a encore
         * rien fait, et demander « exporter d'abord ? » avant le premier geste avertirait d'un risque
         * qui n'existe pas. `peutAnnuler()` seul ne suffirait pas à le dire — l'historique est vide au
         * démarrage, mais il le redevient aussi après un Annuler jusqu'au bout.
         */
        this.travailExporte = true;

        this.el = {
            feuille: document.getElementById('feuille'),
            zone: document.getElementById('zone-partition'),
            barreOutils: document.getElementById('barre-outils'),
            barreOnglets: document.getElementById('barre-onglets'),
            message: document.getElementById('message'),
            panneauEnTete: document.getElementById('panneau-en-tete'),
            // Tempo et Métronome, DE RETOUR ICI avec les autres : ils avaient dû migrer plus bas dans
            // le constructeur le temps où ui/toolbar.js les fabriquait (ils n'existaient pas encore
            // dans le DOM à ce point-là). Ils vivent de nouveau en HTML statique, dans le bloc de
            // lecture (voir #bloc-lecture dans index.html) — donc plus d'assignation différée.
            tempo: document.getElementById('champ-tempo'),
            metronome: document.getElementById('btn-metronome'),
            decompte: document.getElementById('btn-decompte'),
            blocLecture: document.getElementById('bloc-lecture'),
            groupeMesuresLigne: document.getElementById('groupe-mesures-ligne'),
            // L'HÔTE DES CHIFFRES, distinct du groupe ci-dessus : celui-là est le contenant que le
            // popover déplace sur téléphone, celui-ci le seul élément que construireBoutonsMesuresLigne
            // a le droit de vider (les loupes sont ses voisines, pas ses filles — voir index.html).
            boutonsMesuresLigneHote: document.getElementById('groupe-mesures-ligne-boutons'),
            btnMesuresLigneBascule: document.getElementById('btn-mesures-ligne-bascule'),
            etatDossier: document.getElementById('etat-dossier'),
            btnDossierChoisir: document.getElementById('btn-dossier-choisir'),
            btnDossierOublier: document.getElementById('btn-dossier-oublier'),
            noteDossier: document.getElementById('note-dossier'),
            btnVitesse: document.getElementById('btn-vitesse'),
            btnZoomMoins: document.getElementById('btn-zoom-moins'),
            btnZoomPlus: document.getElementById('btn-zoom-plus'),
            position: document.getElementById('info-position'),
            selection: document.getElementById('info-selection'),
            entreeFichier: document.getElementById('entree-fichier'),
            menuContextuel: document.getElementById('menu-contextuel'),
            btnFichiers: document.getElementById('btn-fichiers'),
            popoverFichiers: document.getElementById('popover-fichiers'),
            pave: document.getElementById('pave-tactile'),
            dpadFlottant: document.getElementById('dpad-flottant'),
        };

        // LES ONGLETS — un morceau par onglet (voir ui/onglets.js pour le pourquoi).
        //
        // UN SEUL ÉDITEUR, ET C'EST TOUT L'ENJEU. `this.editeur` porte TOUJOURS l'onglet actif :
        // sa partition, son curseur, son historique. Les onglets INACTIFS gardent le leur ici, dans
        // `etat`. L'onglet actif, lui, a `etat: null` — la vérité est dans l'éditeur, et la garder à
        // deux endroits serait exactement le genre de duplication qui finit par diverger (le projet
        // s'en est déjà défait deux fois : tables d'effets, champs de titre). `_recolterOngletActif`
        // et `_installerOnglet` sont donc les DEUX SEULS endroits qui déplacent cet état.
        //
        // Un seul éditeur permet aussi de ne RIEN rebrancher en changeant d'onglet : la barre
        // d'outils, le clavier et le pavé tactile tiennent tous une référence à cet objet-là,
        // établie une fois pour toutes au démarrage.
        this.onglets = [{ etat: null }];
        this.ongletActif = 0;
        // TOUT MORCEAU QUE CETTE FENÊTRE A TENU, à un moment ou à un autre (voir
        // _fusionnerBrouillon) : c'est ce qui distingue « je ne l'ai pas » de « je l'ai fermé », et
        // donc ce qui empêche un onglet fermé de revenir à la première écriture suivante.
        this._connusIci = new Set();
        // CE QUE LE BROUILLON CONTENAIT LA DERNIÈRE FOIS QU'ON L'A LU OU ÉCRIT, morceau par morceau (clé → empreintes). Ce qui
        // n'y ressemble plus a été écrit par une AUTRE fenêtre : voir _accorderFenetres.
        this._vusAuBrouillon = new Map();
        window.addEventListener('storage', (e) => {
            if (e.key !== CLE_BROUILLON || !e.newValue) return;
            try { this._accorderFenetres(this._morceauxDuBrouillon(e.newValue)); } catch (err) { /* illisible : rien à reprendre */ }
        });
        // Le geste dont on montre l'effet à l'avance, ou null. Voir marquesApercu.
        this._apercuAction = null;
        // PLAGE DE MESURES SÉLECTIONNÉE — `{ ancre, fin }`, deux numéros de mesure, dans n'importe
        // quel ordre. À PART de `selectionNotes` (le lasso), et ce n'est pas un oubli : le lasso
        // choisit DES NOTES pour les effacer, celle-ci choisit DES MESURES pour les copier. Les
        // fondre en une seule aurait demandé de décider, à chaque geste, laquelle des deux natures
        // on visait — exactement le genre d'ambiguïté qui fait qu'un raccourci agit une fois sur deux
        // comme on l'attendait.
        this.selectionMesures = null;

        this.restaurerBrouillon();
        if (this.versionsActives) reprendreSecours();
        this.bibliotheque = creerBibliotheque();
        this.rangement = creerRangement();
        this._attente = new Map();        // morceaux FERMÉS dont la dernière version n'est pas encore au nuage (voir _preparerAttente)
        this._rangesIci = new Set();      // morceaux déjà rangés par cette fenêtre (voir _rangerPartition)
        // Le premier rangement attend la lecture des fiches : sans elles, chaque morceau paraîtrait nouveau et changerait de date.
        this._bibliothequePrete = this.bibliotheque.charger().then(async (ok) => { if (ok) { await this.rangerOuverts(); this._preparerAttente(); } return ok; });
        this.demarrerNuage();
        this.poserIcones();
        const crochetsUi = {
            rendreLeFocus: () => this.el.zone.focus(),
            signalerErreur: (texte) => this.message(texte),
            // COMMENT DEMANDER UNE VALEUR, fourni par l'interface à la table des actions (voir
            // edit/raccourcis.js, les deux actions « annotation de section » et « nom d'accord »).
            // Elles appelaient `window.prompt` elles-mêmes : la seule dépendance à l'interface dans
            // une table qui n'en a aucune autre, et une boîte native au milieu d'une application
            // dessinée. La table dit maintenant ce qu'elle veut savoir, l'interface décide comment
            // le demander — ici un panneau sous la note (voir ui/panneau.js#saisirSurPlace).
            demanderTexte: (options) => saisirSurPlace(this.ancreDeLaNote(), options),
            ouvrirSignature: (ancre) => panneauSignature(this, ancre),
            ouvrirTonalite: (ancre) => panneauTonalite(this, ancre),
            // OUVRIR L'AIDE RYTHMIQUE, du même esprit que `demanderTexte` juste au-dessus : la table
            // des actions dit ce qu'elle veut (« ouvre l'aide, à partir de cette mesure »),
            // l'interface décide comment. Voir edit/raccourcis.js, action `aideRythme`.
            ouvrirAideRythme: (mesure) => this.ouvrirAideRythme(mesure),
            // « CE BOUTON EST SOUS LA SOURIS » / « il ne l'est plus » — rien de plus. C'est
            // l'interface qui sait si ce geste-là mérite un aperçu sur la partition, et lequel : voir
            // marquesApercu. Un bouton qui devrait savoir dessiner des rectangles sur la portée
            // n'aurait plus rien d'un bouton.
            apercuAction: (id) => this.montrerApercu(id),
            // LE LASSO SERT AUSSI AUX BOUTONS. Seul le clavier recevait la sélection : encadrer quatre croches puis cliquer « double » changeait la note sous
            // le curseur, et rien d'autre (27/12). Les mêmes fonctions que le clavier, données une seule fois.
            aUneSelection: () => this.selectionNotes.size > 0,
            effacerSelection: () => this.effacerSelection(),
            notesSelectionnees: () => this.notesSelectionnees(),
            texteDeDuree,
        };
        this.rafraichirOutils = construireBarreOutils(this.el.barreOutils, this.editeur, crochetsUi);
        // Le pavé tactile partage EXACTEMENT les mêmes crochets que la barre d'outils : les deux
        // exécutent les mêmes actions et doivent donc signaler les mêmes refus et rendre le focus au
        // même endroit — jamais deux comportements à tenir juste en parallèle.
        this.rafraichirPave = construirePave(this.el.pave, this.editeur, crochetsUi);
        // La croix de déplacement flotte À PART (retour utilisateur), voir ui/pave.js — mais reste
        // pilotée par LE MÊME interrupteur qu'appliquerPave ci-dessous (body.avec-pave, voir
        // style.css) : les deux se montrent et se cachent TOUJOURS ensemble.
        construireDpadFlottant(this.el.dpadFlottant, this.editeur, crochetsUi);
        this.appliquerPave(this.paveActif);
        this.brancherInterface();
        // AU TÉLÉPHONE, d'autres outils prennent la place de la palette (voir ui/telephone.js) : les mêmes actions, les mêmes crochets.
        this.telephone = creerTelephone(this, crochetsUi);
        this.brancherApparence();
        this.brancherNouveauMorceau();
        this.brancherDepot();
        this.ongletsReglages = brancherOngletsReglages(document.getElementById('fenetre-reglages'));
        this.commandesPrefs = brancherPreferences(document.getElementById('fenetre-reglages'), this.prefs);
        document.getElementById('ligne-ecran-allume').hidden = !saitGarderAllume();
        // La barre d'onglets une première fois : `surChangementEditeur` la redessine ensuite à chaque
        // changement de document, mais rien n'en a encore déclenché à ce stade du démarrage.
        this.rafraichirOnglets();
        brancherClavier(this.editeur, {
            lectureAlternee: () => this.lectureAlternee(),
            lectureSeule: () => !!this.telephone?.enLecture(),
            arreter: () => this.arreter(),
            enregistrer: () => this.enregistrer(),
            exporterJson: () => this.exporterJson(),
            morceaux: () => this.ouvrirMorceaux(),
            exporterPdf: () => this.exporterPdf(),
            // COPIER / COLLER UN BLOC DE MESURES (voir copierPlage, _collerMesures). Le clavier passe
            // par les MÊMES relais que le menu contextuel : un seul endroit sait rendre compte de ce
            // qu'un collage écrase, et les deux chemins ne peuvent pas diverger.
            copierMesures: () => this.copierPlage(),
            boucleMesure: () => this.boucleSurMesureCourante(),
            allerAMesure: () => this.allerAUneMesure(),
            collerMesures: (options) => this._collerMesures(options || {})(),
            // Rend VRAI s'il y avait une plage à abandonner : c'est ce qui permet à Échap de servir
            // deux choses sans les confondre (voir edit/keyboard.js).
            abandonnerPlage: () => {
                if (!this.selectionMesures) return false;
                this.selectionMesures = null;
                this.dessiner();
                return true;
            },
            // `remplirAide` d'abord, comme le bouton : ouverte par « ? » avant tout clic, l'aide était vide.
            aide: () => { this.remplirAide(); this.ouvrirFenetre('fenetre-aide'); },
            fenetreOuverte: () => this.fenetreOuverte(),
            // PAR LE MÊME CHEMIN QUE LE CLIC À CÔTÉ, qui marche pour toutes les fenêtres, y compris celles qui attendent une
            // réponse (voir choisirDans) : une fenêtre qu'on cacherait sans répondre laisserait l'export suspendu.
            fermerFenetre: () => {
                document.activeElement?.blur?.();       // un champ en cours de saisie valide d'abord ce qu'il contient
                this.fenetreOuverte()?.dispatchEvent(new PointerEvent('pointerdown'));
            },
            // ONGLETS AU CLAVIER (voir edit/keyboard.js). `allerOnglet` ignore un numéro qui ne
            // correspond à rien : Alt+7 sur trois onglets ne doit RIEN faire, pas sauter au dernier —
            // une touche qui agit « au plus proche » se trompe en silence.
            allerOnglet: (i) => this.activerOnglet(i),
            // Le VOISIN, sans faire le tour : arrivé au bout, on y reste. Un cycle ferait sauter d'un
            // bord à l'autre de la barre, et l'on perdrait le fil de ce qu'on comparait.
            ongletVoisin: (pas) => this.activerOnglet(Math.max(0, Math.min(this.onglets.length - 1, this.ongletActif + pas))),
            focusPartition: () => this.el.zone.focus(),
            signalerErreur: (texte) => this.message(texte),
            aUneSelection: () => this.selectionNotes.size > 0,
            // CE QUE LE LASSO A ATTRAPÉ, en repères que l'éditeur sait lire (voir
            // Editeur.repeterSurSelection). L'éditeur ne connaît ni le DOM ni le lasso : il demande.
            notesSelectionnees: () => this.notesSelectionnees(),
            effacerSelection: () => this.effacerSelection(),
        });

        this.editeur.surChangement((raison) => this.surChangementEditeur(raison));
        // Le lecteur peut s'arrêter TOUT SEUL (fin du morceau atteinte, voir player.js#programmer,
        // le schedule de fermeture) sans passer par main.js#arreter/lectureAlternee — les seuls
        // endroits qui rafraîchissaient jusqu'ici l'icône du bouton. Sans ce rafraîchissement ICI,
        // à CHAQUE notification de position, le bouton restait sur « pause » (triangle barré) après
        // une lecture qui s'était terminée d'elle-même, comme si elle continuait encore.
        // UNE IMAGE DE LECTURE NE REDESSINE RIEN D'AUTRE QUE LA TÊTE (voir poserTeteDeLecture pour
        // ce que coûtait le redessin complet, et ce qu'il faisait au son). Le bouton du transport,
        // lui, ne dépend que de l'ÉTAT : le rafraîchir à chaque image reconstruisait son icône SVG
        // soixante fois par seconde pour un résultat identique.
        this.lecteur.surPosition((position, etat) => {
            if (etat !== this._etatLecteurAffiche) { this._etatLecteurAffiche = etat; this.rafraichirTransport(); }
            this.poserTeteDeLecture();
        });

        this.el.zone.focus();
        this.dessiner();
    }

    // ==========================================================================================
    // Rendu
    // ==========================================================================================

    dessiner() {
        // Le plancher de largeur existe pour qu'une fenêtre d'ordinateur momentanément rétrécie ne
        // produise pas une mise en page absurde. Il valait 560 px — plus que l'écran d'un téléphone
        // (390 px de large en général) : la partition s'y trouvait donc systématiquement mise en page
        // PLUS LARGE que l'écran, débordant des deux côtés. Un plancher bas suffit à écarter
        // l'absurde (une mesure par ligne y reste parfaitement lisible), et laisse la partition
        // s'adapter réellement à l'écran dès qu'il est plus étroit que ça.
        // AU TÉLÉPHONE, LA FEUILLE VA D'UN BORD À L'AUTRE : les 24 px de noir de chaque côté coûtaient une croche par ligne.
        const largeur = Math.max(280, this.el.zone.clientWidth - (this.telephone?.actif() ? 8 : 48));
        try {
            this.page = mettreEnPage(this.editeur.partition, {
                S: this.interligne,
                largeurPage: largeur,
                // Sur les plus petits écrans (320 px), la marge droite ordinaire faisait dépasser la feuille de 14 px.
                ...(largeur < 320 ? { margeDroite: 6 } : {}),
                yDepart: 6,
                mesuresParLigne: this.mesuresParLigne || null,
                // Sans effet au piano (mettreEnPagePiano ne lit jamais cette option, voir son propre
                // aiguillage en tête de mettreEnPage) : rien à conditionner ici sur l'instrument.
                avecPortee: !this.tabSeule, diagrammes: this.diagrammes,
                ecartSystemes: this.prefs.lire('ecartLignes'), ecartPorteeTab: this.prefs.lire('ecartTab'),
                tailleChiffreTab: TAILLES_CHIFFRES[this.prefs.lire('chiffres')], numeros: this.prefs.lire('numeros'),
                // CENTRER LE BLOC DE MUSIQUE dans la page (retour utilisateur : « la portée doit être
                // centrée horizontalement (attention, sur téléphone elle doit rester à gauche) »).
                // Voir engine/layout.js#decalageDeCentrage. Sur écran étroit, la musique est de toute
                // façon presque toujours PLUS LARGE que la page (le décalage vaudrait zéro) — mais le
                // « presque » compte : à faible zoom, un téléphone peut afficher une page plus large
                // que sa musique, et le centrage s'y déclencherait sans qu'on l'ait voulu.
                centrer: !ecranEtroit(),
                // En-tête modifiable au clic : un titre VIDE y laisse un fantôme « Titre » sur lequel
                // cliquer (voir poserEnTete), sans quoi l'effacer supprimerait le seul endroit d'où le
                // retaper. Écran seulement — le PDF n'a pas de champ à remplir.
                enTeteEditable: true,
            });
        } catch (err) {
            // Un écran noir SANS EXPLICATION est le pire des échecs — c'est exactement ce que
            // provoquait un brouillon d'un format antérieur avant la correction de
            // restaurerBrouillon(). Filet de sécurité générique : on le dit, on ne laisse pas
            // deviner.
            console.error('Erreur de mise en page :', err);
            this.message('Erreur d\'affichage — voir la console (F12) pour le détail.', 5000);
            return;
        }

        // LA TÊTE DE LECTURE N'EST PLUS DANS LES CALQUES — voir poserTeteDeLecture, qui la repose
        // juste après le rendu et la déplace ensuite SANS repasser par ici. C'est la seule marque
        // qui bouge soixante fois par seconde ; la remettre en page avec tout le reste coûtait
        // 42 % du fil principal (mesuré) et mettait les notes en retard.
        const calques = [...this.marquesARemplir(), ...this.marquesMesuresChoisies(),
                         ...this.marquesCurseur(), ...this.marquesSelection(), ...this.marquesBoucle(),
                         ...this.marquesApercu()];
        this.el.feuille.style.width = `${this.page.largeur}px`;
        this.el.feuille.style.height = `${this.page.hauteur}px`;
        this.el.feuille.innerHTML = rendreSvg(this.page, {
            calquesDessous: calques,
            systemesVisibles: this.systemesVisibles(),
        });
        this._bandeDessinee = this.bandeVisible();
        // L'APERÇU DE BOUCLE SURVIT AU REDESSIN, tant que le geste dure : voir poserApercuBoucle. Le
        // défilement automatique peut provoquer un `dessiner()` en plein geste, et l'aperçu est
        // justement ce qu'on est en train de regarder.
        if (this._gesteBoucle && this._apercuCourant) {
            this.poserApercuBoucle(this._apercuCourant.rects, this._apercuCourant.genre);
        }
        // LA TÊTE DE LECTURE SURVIT AU REDESSIN, pour la même raison que l'aperçu juste au-dessus :
        // `innerHTML` vient d'emporter le calque qui la portait.
        this.poserTeteDeLecture();

        this.rafraichirOutils();
        this.rafraichirPave();
        this.rafraichirInfos();
        this.telephone?.rafraichir();
    }

    /**
     * Bande de la feuille actuellement à l'écran, en coordonnées de la partition.
     *
     * La marge déborde d'un écran de chaque côté : on dessine donc toujours un peu plus que le
     * visible, pour qu'un défilement rapide ne découvre pas de blanc le temps du redessin suivant.
     */
    bandeVisible() {
        const zone = this.el.zone;
        const rz = zone.getBoundingClientRect();
        const rf = this.el.feuille.getBoundingClientRect();
        const haut = rz.top - rf.top;
        const marge = zone.clientHeight;
        return { haut: haut - marge, bas: haut + zone.clientHeight + marge };
    }

    /** Les systèmes qui coupent la bande visible — ceux-là seuls seront confiés au navigateur. */
    systemesVisibles() {
        if (!this.page) return null;
        const b = this.bandeVisible();
        return this.page.ancrages.systemes.filter(s => s.y + s.hauteur >= b.haut && s.y <= b.bas);
    }

    /**
     * Redessine au défilement, mais SEULEMENT si la bande a assez bougé pour approcher le bord de
     * ce qui est déjà dessiné. Redessiner à chaque évènement de défilement rendrait le gain nul.
     */
    surDefilement() {
        if (!this._bandeDessinee) return this.dessiner();
        const b = this.bandeVisible();
        const d = this._bandeDessinee;
        const marge = this.el.zone.clientHeight * 0.5;
        if (b.haut < d.haut + marge || b.bas > d.bas - marge) this.dessiner();
    }

    /** Ancrage de l'évènement sous le curseur, tel que la mise en page vient de le poser. */
    ancrageCurseur() {
        const c = this.editeur.curseur;
        return this.page?.ancrages.evenements.find(a => a.mesure === c.mesure && a.voix === c.voix && a.evenement === c.evenement) || null;
    }

    /**
     * SURBRILLANCE DES CASES À CHOISIR — les évènements qu'une insertion de rythme a laissés en
     * attente d'une hauteur (voir model/score.js, `Évènement#aRemplir`, et ui/rythme.js).
     *
     * UN CALQUE, PAS DE LA GRAVURE, et c'est le point : ces bandes sont une aide à l'ÉDITION, comme
     * le curseur, la sélection et la bande de boucle qui l'entourent dans `calques`. Les poser dans
     * engine/layout.js les aurait fait sortir sur le PDF — la couleur translucide n'y serait de toute
     * façon pas portable (c'est déjà la raison de l'option `avertirErreurs: false` à l'export), et
     * surtout une partition imprimée n'a aucune raison de montrer un chantier.
     *
     * TOUTE LA HAUTEUR DE LA TAB, et non une corde en particulier : l'évènement n'a pas encore de
     * note, donc aucune corde à désigner. La bande dit « ici, sur ce temps, choisis une case » —
     * c'est exactement l'information disponible, ni plus ni moins.
     */
    marquesARemplir() {
        if (!this.page) return [];
        const S = this.page.geo.S;
        const marques = [];
        for (const a of this.page.ancrages.evenements) {
            if (!a.ref?.aRemplir) continue;
            // Sans TAB (mode « TAB seule » inversé, ou piano), la bande couvre la portée : il n'y a
            // pas de tablature où poser la case, mais l'attente reste vraie et doit se voir.
            const y = a.yTab != null ? a.yTab - 0.3 * S : a.yPortee - 0.3 * S;
            const bas = a.yBas + 0.3 * S;
            marques.push({ t: 'rect', x: a.xDebut, y, w: a.xFin - a.xDebut, h: Math.max(2, bas - y), couleur: 'var(--a-remplir)' });
        }
        return marques;
    }

    /** Les deux bornes de la plage choisie, remises dans l'ordre, ou `null`. */
    plageChoisie() {
        if (!this.selectionMesures) return null;
        const { ancre, fin } = this.selectionMesures;
        const n = this.editeur.partition.mesures.length;
        const a = Math.max(0, Math.min(ancre, fin));
        const b = Math.min(n - 1, Math.max(ancre, fin));
        return a <= b ? { debut: a, fin: b } : null;
    }

    /**
     * LA PLAGE DE MESURES CHOISIE, teintée sur la partition.
     *
     * DESSOUS LE CURSEUR dans l'ordre des calques (voir dessiner) : on choisit une plage POUR y faire
     * quelque chose, et le curseur — qui dit où le collage tombera — doit rester lisible par-dessus.
     *
     * UNE MESURE = UN RECTANGLE, jamais un seul rectangle pour toute la plage : une plage franchit
     * les fins de ligne, et une bande continue s'étalerait alors sur la marge droite puis rentrerait
     * par la gauche en couvrant la clef. L'ancrage de mesure donne l'étendue horizontale exacte
     * (barre à barre) ; la hauteur se lit sur un évènement de cette mesure, seul porteur d'un `yBas`
     * générique aux deux mises en page (guitare/basse et piano).
     */
    marquesMesuresChoisies() {
        const plage = this.plageChoisie();
        if (!plage || !this.page) return [];
        const S = this.page.geo.S;
        const marques = [];
        for (let m = plage.debut; m <= plage.fin; m++) {
            const am = this.page.ancrages.mesures.find(z => z.index === m);
            const ae = this.page.ancrages.evenements.find(z => z.mesure === m);
            if (!am || !ae) continue;
            const y = ae.yPortee - 1.2 * S;
            marques.push({ t: 'rect', x: am.x, y, w: am.xFin - am.x, h: (ae.yBas + 1.2 * S) - y,
                           couleur: 'var(--mesures-choisies)' });
        }
        return marques;
    }

    /**
     * Le survol (ou le focus) d'un bouton d'action entre et sort par ici. On ne redessine QUE si
     * l'aperçu change vraiment : la souris traverse une barre d'outils entière pour aller ailleurs,
     * et chaque bouton frôlé au passage enverrait sinon son redessin de partition.
     */
    montrerApercu(id) {
        const voulu = id === 'absorberDette' ? id : null;
        if (voulu === this._apercuAction) return;
        this._apercuAction = voulu;
        this.dessiner();
    }

    /**
     * CE QU'UN GESTE VA EMPORTER, montré AVANT qu'on le déclenche — survol ou focus clavier du bouton.
     *
     * UN SEUL GESTE EN A BESOIN, et c'est le seul de toute l'application qui détruise quelque chose
     * sans qu'on l'ait nommé note par note : « Absorber » (Alt+A), qui reprend aux notes suivantes la
     * place que la note agrandie occupe désormais. Tous les autres gestes destructeurs disent déjà ce
     * qu'ils font par leur nom — « effacer la note », « supprimer la mesure ».
     *
     * POURQUOI PAS SUR TOUS LES BOUTONS DE DURÉE. On y a pensé : montrer en fantôme ce qu'un
     * allongement va décaler. Mais le décalage NE PERD RIEN (voir Editeur._essaierNouvelleDuree) — la
     * mesure s'endette, le chiffre le dit, un Ctrl+Z le défait. Il n'y a pas de surprise à prévenir,
     * seulement du mouvement à regarder. Un aperçu sur chaque bouton ferait clignoter la partition à
     * chaque passage de souris pour ne rien apprendre.
     *
     * LE SURVOL ET LE FOCUS, tous deux : au clavier on n'a pas de souris, et c'est précisément là que
     * l'aperçu compte — on presse Alt+A sans avoir la main sur le bouton.
     */
    marquesApercu() {
        if (this._apercuAction !== 'absorberDette' || !this.page) return [];
        const c = this.editeur.curseur;
        // LE PARCOURS EST CELUI DE LA COMMANDE, pas une copie : voir Editeur#matiereAbsorbee, que
        // `absorberDette` lit aussi. Et `null` veut dire « ce geste n'aboutirait pas » (rien à
        // absorber, ou pas assez de matière après le curseur) — dans ce cas on ne colore RIEN, plutôt
        // que de désigner des notes qu'un refus laisserait finalement en place.
        const prise = this.editeur.matiereAbsorbee(c.mesure, c.voix, c.evenement);
        if (!prise) return [];
        const S = this.page.geo.S;
        const marques = [];
        for (let k = prise.debut; k < prise.fin; k++) {
            const a = this.page.ancrages.evenements
                .find(z => z.mesure === c.mesure && z.voix === c.voix && z.evenement === k);
            if (!a) continue;   // hors de la bande dessinée (voir systemesVisibles) : rien à colorer
            const y = a.yPortee - 1.2 * S;
            marques.push({ t: 'rect', x: a.xDebut, y, w: a.xFin - a.xDebut, h: (a.yBas + 1.2 * S) - y,
                           couleur: 'var(--apercu-absorbe)' });
        }
        return marques;
    }

    /**
     * Marques du curseur d'édition : un bandeau vertical (« où dans le temps ») et un trait franc sur
     * la corde visée (« sur quelle corde »). Deux informations distinctes, donc deux marques : un seul
     * repère obligerait à deviner l'une des deux.
     */
    marquesCurseur() {
        const a = this.ancrageCurseur();
        if (!a) return [];
        const S = this.page.geo.S, ST = this.page.geo.ST;
        const y = a.yPortee - 1.2 * S;
        const bas = a.yBas + 1.2 * S;
        // LE BANDEAU SE RESSERRE SUR LE POINT VISÉ quand on a cliqué À L'INTÉRIEUR d'un silence
        // (voir Editeur, `curseur.decalage`). Sans cela, rien à l'écran ne distinguerait « je vise ce
        // silence » de « je vise son deuxième temps » : on écrirait à un endroit qu'on n'a pas vu
        // désigné, ce qui est la définition d'une surprise.
        const d = this.editeur.curseur.decalage || 0;
        const total = a.ref ? dureeEnNoires(a.ref.duree) : 0;
        let xDepart, xArrivee;
        if (d > 1e-9 && total > 0) {
            // VISÉE À L'INTÉRIEUR D'UN SILENCE : le bandeau part du point visé et court jusqu'au bout
            // du silence. Ici on ne cherche PAS à le centrer — il ne désigne pas une figure, il
            // désigne un INSTANT et ce qu'il reste après lui.
            xDepart = a.xDebut + (d / total) * (a.xFin - a.xDebut);
            xArrivee = a.xFin;
        } else {
            // LE BANDEAU EST CENTRÉ SUR LA TÊTE, pas sur la case (retour utilisateur : « elle n'est
            // pas toujours centrée avec la note »). Une tête de note ne se pose PAS au milieu de la
            // case qu'elle occupe : la gravure la place à 42 % de sa première colonne (voir
            // engine/layout.js, `xNote`), pour laisser à sa gauche la place d'une altération et à sa
            // droite celle de la hampe et des ligatures. Un bandeau tendu de `xDebut` à `xFin`
            // héritait donc d'un décalage de 8 % de la case — MESURÉ à S=10 : 1 px sur une
            // double-croche, 2 sur une croche, 4 sur une noire, 8 sur une blanche, 16 sur une ronde.
            // Invisible sur les figures brèves, franc sur les longues : exactement le « pas TOUJOURS
            // centrée » du retour.
            //
            // LA DEMI-LARGEUR EST LA PLUS PETITE DES DEUX, jamais la moitié de la case : c'est ce qui
            // garantit que le bandeau ne mord ni sur la case précédente ni au-delà de la barre de
            // mesure (la dernière figure d'une mesure s'étend jusqu'à la barre, voir `xFinMesureNotes`).
            // Le bandeau perd 16 % de sa largeur et garde tout le reste : il grandit toujours avec la
            // durée, il commence toujours au bord de la case, et il est désormais centré.
            const demi = Math.min(a.x - a.xDebut, a.xFin - a.x);
            // Filet : une géométrie dégénérée (tête hors de sa propre case) ne doit pas faire
            // DISPARAÎTRE le curseur — on retombe alors sur la case entière, l'ancien comportement.
            if (demi > 0.5) { xDepart = a.x - demi; xArrivee = a.x + demi; }
            else { xDepart = a.xDebut; xArrivee = a.xFin; }
        }
        const marques = [
            { t: 'rect', x: xDepart, y, w: xArrivee - xDepart, h: bas - y, couleur: 'var(--curseur-halo)' },
        ];
        // Le trait « sur quelle corde » n'a de sens que sur une TABLATURE — un piano (a.yTab absent,
        // voir engine/layout.js#poserMesurePiano) montre déjà SA note à sa hauteur réelle sur la
        // portée : le bandeau du dessus suffit à dire « ici, dans le temps », rien de plus à ajouter.
        if (a.yTab != null) {
            const yCorde = a.yTab + this.editeur.curseur.corde * ST;
            const demi = ST * 0.62, haut = yCorde - ST * 0.56, trait = Math.max(1.2, S * 0.14);
            // OÙ LA NOTE TOMBERA, pas sur le signe du silence : la pause d'une mesure vide est dessinée au milieu, la note s'écrit au début.
            let xCase = a.x;
            if (a.ref && (a.ref.silence || !a.ref.notes.length) && total > 0) {
                const figure = Math.min(dureeEnNoires(this.editeur.dureeVisee()), total - d);
                if (d > 1e-9 || figure < total - 1e-9) xCase = a.xDebut + ((d + 0.42 * figure) / total) * (a.xFin - a.xDebut);
            }
            // UN CADRE CENTRÉ SUR LA CORDE. Il n'y avait qu'un trait SOUS la case, à mi-chemin de la corde suivante : il se lisait comme posé sur elle, et on
            // écrivait une corde trop haut (27/12).
            marques.push(
                { t: 'rect', x: xCase - demi, y: haut, w: demi * 2, h: ST * 1.12, couleur: 'var(--curseur-halo)' },
                { t: 'rect', x: xCase - demi, y: haut, w: demi * 2, h: trait, couleur: 'var(--curseur)' },
                { t: 'rect', x: xCase - demi, y: haut + ST * 1.12 - trait, w: demi * 2, h: trait, couleur: 'var(--curseur)' },
                { t: 'rect', x: xCase - demi, y: haut, w: trait, h: ST * 1.12, couleur: 'var(--curseur)' },
                { t: 'rect', x: xCase + demi - trait, y: haut, w: trait, h: ST * 1.12, couleur: 'var(--curseur)' },
            );
        } else if (a.ref?.notes.length > 1) {
            // DANS UN ACCORD DE PIANO, la même marque dit QUELLE note Suppr effacera (voir Editeur.noteCourante). Une note seule n'en a pas besoin.
            const y = this.ordonneeDeNote(a, this.editeur.noteCourante());
            if (Number.isFinite(y)) marques.push(
                { t: 'rect', x: a.x - S, y: y - S * 0.65, w: S * 2, h: S * 1.3, couleur: 'var(--curseur-halo)' },
                { t: 'rect', x: a.x - S, y: y + S * 0.6, w: S * 2, h: Math.max(1.6, S * 0.22), couleur: 'var(--curseur)' },
            );
        }
        return marques;
    }

    /**
     * Trait de lecture : une ligne verticale discrète, PAS un bandeau surlignant la note — elle
     * parcourt TOUTE la hauteur du système (portée et tablature, qui partagent le même axe des x),
     * plutôt qu'un repère cantonné à l'évènement en cours. Sa position s'INTERPOLE à l'intérieur de
     * l'évènement en cours plutôt que de sauter de note en note : sur une ronde à 60 BPM, un trait
     * qui saute resterait figé quatre secondes puis bondirait — on ne saurait plus ce qui est en
     * train de sonner.
     *
     * LA TRAÎNÉE se pose derrière le trait, du côté d'où il VIENT — donc vers la GAUCHE, puisque la
     * musique n'avance que dans un sens — en deux bandes de plus en plus opaques à l'approche du
     * trait. Sans dégradé natif dans ce moteur de primitives, c'est l'approximation la plus simple
     * qui reste fidèle à l'idée : un fondu, pas un bloc plat.
     */
    marquesLecture() {
        if (this.lecteur.etat === 'arret' || !this.page) return [];
        const plat = aplatir(this.editeur.partition);
        const t = this.lecteur.position;
        // À plusieurs voix sonnant au même instant, on ancre le trait sur la voix 0 (la mélodie,
        // celle qu'on suit le plus naturellement à l'oreille) : `aplatir` liste toujours les
        // évènements d'une mesure voix par voix, dans l'ordre, donc le premier qui correspond au
        // temps courant est déjà celui de la voix la plus basse en index.
        const lieu = this.lieuDeLaPosition(t, plat, { surLesNotes: true });
        if (!lieu) return [];
        const { x, ancrage: a } = lieu;
        const S = this.page.geo.S;
        const haut = a.yPortee - 1.2 * S;
        const bas = a.yBas + 1.2 * S;
        this.faireDefilerVers(a, haut, bas);

        const largeurTrait = Math.max(1.2, S * 0.15);
        // AMBRE, jamais le vert du curseur d'édition : les deux repères coexistent à l'écran (on
        // peut éditer une mesure pendant que la lecture tourne plus loin) et doivent rester
        // reconnaissables au premier coup d'œil l'un de l'autre — voir la variable --lecture, restée
        // inutilisée ici jusqu'à ce correctif (le trait de lecture se dessinait avec les mêmes
        // teintes que le curseur, donc invisible EN TANT QUE tel : rien ne le distinguait).
        return [
            { t: 'rect', x: x - S * 1.6, y: haut, w: S * 1.0, h: bas - haut, couleur: 'rgba(255, 152, 0, 0.07)' },
            { t: 'rect', x: x - S * 0.6, y: haut, w: S * 0.6, h: bas - haut, couleur: 'rgba(255, 152, 0, 0.16)' },
            { t: 'rect', x: x - largeurTrait / 2, y: haut, w: largeurTrait, h: bas - haut, couleur: 'var(--lecture)' },
        ];
    }

    /**
     * POSE (ET DÉPLACE) LA TÊTE DE LECTURE SANS REMETTRE LA PAGE EN PAGE.
     *
     * LE DÉFAUT QUE ÇA CORRIGE, et c'est un défaut AUDIO (retour utilisateur : « le son ne tombe
     * jamais en rythme, il y a de petits décalages qui ne vont pas »). La tête de lecture avançait
     * en appelant `dessiner()` à chaque image — donc `mettreEnPage` + `rendreSvg` + un `innerHTML`
     * complet, soixante fois par seconde. MESURÉ sur une ligne de basse de 48 mesures : 15,5
     * redessins par seconde à 27 ms en moyenne et jusqu'à 79 ms, soit 42 % du fil principal occupé
     * à redessiner ce qui n'avait pas changé. Or c'est CE MÊME FIL qui programme les notes dans
     * l'horloge audio : chaque pause dépassant la marge d'anticipation (voir player.js#demarrer)
     * livre une note APRÈS l'instant où elle devait sonner, et le navigateur la joue alors
     * immédiatement — en retard, d'une quantité qui change à chaque fois. Mesuré avant ce
     * correctif : 7 % des notes livrées en retard, jusqu'à 12 ms, sur un morceau de douze mesures
     * — et la proportion monte avec la taille du morceau, ce qui explique « sur plein de morceaux ».
     *
     * CE QUE ÇA COÛTE MAINTENANT : trois rectangles dont on réécrit quatre attributs. La mise en
     * page ne bouge pas, le SVG n'est pas reconstruit, le fil principal reste libre pour l'horloge.
     *
     * POSÉE SOUS LA MUSIQUE, juste après `<defs>`, et pas ajoutée à la fin comme l'aperçu de boucle :
     * c'est exactement la place qu'elle occupait dans `calquesDessous`. Ajoutée à la fin, sa traînée
     * translucide passerait PAR-DESSUS les têtes de notes qu'elle est censée éclairer par en dessous.
     */
    poserTeteDeLecture() {
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return;
        const marques = this.marquesLecture();
        // LE CALQUE EST RÉSERVÉ PAR LE RENDU (voir render/svg.js#rendreSvg) : sous la musique,
        // au-dessus du fond, et dans l'enveloppe décalée. On ne fait que le remplir — l'insérer nous
        // -mêmes à la racine du SVG le plaçait SOUS le rectangle de fond, donc invisible.
        const g = svg.querySelector('#tete-lecture');
        if (!g) return;
        if (!marques.length) { while (g.firstChild) g.removeChild(g.firstChild); return; }
        // Les rectangles sont RÉUTILISÉS d'une image à l'autre — créer et jeter trois nœuds soixante
        // fois par seconde donnerait au ramasse-miettes exactement le genre de pause qu'on cherche
        // ici à éviter.
        while (g.childNodes.length > marques.length) g.removeChild(g.lastChild);
        while (g.childNodes.length < marques.length) {
            g.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'rect'));
        }
        marques.forEach((r, i) => {
            const el = g.childNodes[i];
            el.setAttribute('x', r.x);
            el.setAttribute('y', r.y);
            el.setAttribute('width', Math.max(0, r.w));
            el.setAttribute('height', r.h);
            el.setAttribute('fill', r.couleur);
        });
    }

    /**
     * OÙ TOMBE UN INSTANT SUR LA PAGE — la conversion « position en noires -> abscisse », et son
     * ancrage. Rendue PARTAGÉE (tête de lecture ET bornes de la bande de boucle) plutôt que
     * recopiée : une bande dont le bord ne tomberait pas exactement là où la tête de lecture passe
     * dirait deux vérités sur le même instant, et c'est le genre d'écart qu'on ne remarque qu'en
     * bouclant sur un passage pour découvrir qu'il ne commence pas où on l'avait dessiné.
     *
     * PAS UNE RÈGLE DE TROIS DANS LA MESURE, et c'est la raison d'être de cette fonction. On
     * pourrait croire l'abscisse proportionnelle au temps : c'est vrai tant que les durées sont
     * ÉGALES (mesuré : quatre noires tombent exactement tous les 45px d'une zone de notes de 180px),
     * et FAUX dès qu'elles sont mélangées — une blanche suivie de deux croches et d'une noire écarte
     * la gravure de l'espacement proportionnel jusqu'à 25px sur ces mêmes 180. On lit donc les
     * ÉVÈNEMENTS RÉELLEMENT GRAVÉS : on trouve la colonne qui contient l'instant, et on interpole
     * entre ses deux bords.
     *
     * @param {number} position  en noires depuis le début du morceau.
     * @param {Array} [plat]     `aplatir(partition)` déjà calculé, si l'appelant l'a sous la main.
     * @returns {{x: number, ancrage: object}|null}
     */
    lieuDeLaPosition(position, plat = null, { fermeture = false, surLesNotes = false } = {}) {
        if (!this.page) return null;
        const liste = plat || aplatir(this.editeur.partition);
        const EPS = 1e-9;
        const ancrageDe = (e) => this.page.ancrages.evenements.find(
            x => x.mesure === e.mesure && x.voix === e.voix && x.evenement === e.evenement);

        const systemeDe = (a) => this.page.ancrages.mesures.find(m => m.index === a.mesure)?.systeme ?? 0;
        // `fermeture` : L'INSTANT QUI FERME PLUTÔT QUE CELUI QUI OUVRE. Le même intervalle, mais
        // semi-ouvert de l'autre côté — la figure qu'un instant TERMINE, pas celle qu'il commence.
        //
        // POURQUOI CE SECOND MODE EXISTE. La tête de lecture demande légitimement « qui sonne à cet
        // instant » : à la position 8 d'un morceau en 4/4, c'est la 3e mesure qui commence. La FIN
        // d'une boucle bornée à la 2e mesure demande tout le contraire — l'endroit où cette mesure-là
        // s'achève. Sans cette distinction, la bande de boucle allait chercher le bord GAUCHE de la
        // mesure SUIVANTE : à peu près juste au milieu d'une ligne, catastrophique à son bout, où la
        // mesure suivante ouvre le système d'APRÈS. MESURÉ sur un téléphone (une mesure par système) :
        // x1 = x2 = 79,76 — la barre orange n'avait plus aucune largeur, et ses deux poignées
        // tombaient l'une sur l'autre. « Je la trouve plutôt instable », dit le retour utilisateur.
        const dans = fermeture
            ? liste.find(e => position > e.debut + EPS && position <= e.debut + e.duree + EPS)
            : liste.find(e => position >= e.debut - EPS && position < e.debut + e.duree - EPS);
        if (dans) {
            const a = ancrageDe(dans);
            if (!a) return null;
            const avance = dans.duree > 0 ? Math.max(0, Math.min(1, (position - dans.debut) / dans.duree)) : 0;
            let x1 = a.xDebut, x2 = a.xFin;
            // LA TÊTE DE LECTURE VA DE NOTE EN NOTE, pas de bord de case en bord de case (retour utilisateur : « problème d'alignement
            // avec le curseur »). La note est gravée vers le milieu de sa case : le trait en partait trop à gauche, et chaque note
            // s'entendait AVANT qu'il l'atteigne — jusqu'à 19 px, soit presque un quart de temps. La bande de boucle, elle, garde les
            // bords : elle entoure des notes, elle ne les vise pas.
            if (surLesNotes) {
                x1 = a.x;
                const fin = dans.debut + dans.duree, borne = this.lecteur.bornesBoucle?.(this.editeur.partition)?.fin ?? Infinity;
                const suite = fin < borne - EPS && liste.find(e => e.voix === dans.voix && Math.abs(e.debut - fin) < EPS);
                const b = suite && ancrageDe(suite);
                if (b && systemeDe(b) === systemeDe(a)) x2 = b.x;
            }
            return { x: x1 + (x2 - x1) * avance, ancrage: a, systeme: systemeDe(a) };
        }
        // AUCUNE COLONNE NE CONTIENT L'INSTANT : c'est le cas de la FIN d'une boucle, qui tombe
        // pile sur la barre de mesure — un instant qu'aucun évènement ne couvre, puisqu'il marque
        // la fin du dernier. On se rabat sur le bord DROIT de la dernière colonne qui le précède,
        // c'est-à-dire l'endroit exact où cette mesure se termine.
        let avant = null;
        for (const e of liste) {
            if (e.debut + e.duree <= position + EPS && (!avant || e.debut + e.duree > avant.debut + avant.duree)) avant = e;
        }
        if (!avant) return null;
        const a = ancrageDe(avant);
        return a ? { x: a.xFin, ancrage: a, systeme: systemeDe(a) } : null;
    }

    /**
     * L'INVERSE : quel instant du morceau se trouve sous cette abscisse, dans cette mesure. Même
     * lecture des colonnes gravées que `lieuDeLaPosition`, dans l'autre sens — c'est ce qui rend le
     * geste et le dessin réciproques, donc une bande qui se repose là où on l'a lâchée.
     *
     * @returns {number} position en noires depuis le début du morceau, bornée à la mesure visée.
     */
    positionDeLAbscisse(iMesure, x) {
        const partition = this.editeur.partition;
        const debutMesure = positionDebutMesure(partition, iMesure);
        const capacite = longueurMesure(partition, iMesure);
        if (!this.page) return debutMesure;
        // VOIX 0 SEULE, comme la tête de lecture : à plusieurs voix, les colonnes se superposent et
        // « l'instant sous ce pixel » n'aurait pas de réponse unique. La mélodie tranche.
        // Les durées viennent d'`aplatir`, jamais recalculées ici : une seconde façon de mesurer la
        // durée d'un évènement finirait par ne plus donner le même résultat que la première.
        const plat = aplatir(partition).filter(e => e.mesure === iMesure && e.voix === 0);
        const avec = plat.map(e => ({
            e,
            a: this.page.ancrages.evenements.find(z => z.mesure === iMesure && z.voix === e.voix && z.evenement === e.evenement),
        })).filter(z => z.a);
        if (!avec.length) return debutMesure;

        if (x <= avec[0].a.xDebut) return debutMesure;
        for (const { e, a } of avec) {
            if (x < a.xFin) {
                const part = a.xFin > a.xDebut ? Math.max(0, Math.min(1, (x - a.xDebut) / (a.xFin - a.xDebut))) : 0;
                return e.debut + part * e.duree;
            }
        }
        return debutMesure + capacite;
    }

    /** Amène le système du curseur dans la bande visible, s'il n'y est plus. */
    suivreLeCurseur() {
        const a = this.ancrageCurseur();
        if (!a || !this.page) return;
        const systeme = this.page.ancrages.systemes.find(s => s.yPortee === a.yPortee);
        if (!systeme) return;
        const zone = this.el.zone;
        const rf = this.el.feuille.getBoundingClientRect();
        const rz = zone.getBoundingClientRect();
        const hautEcran = rz.top - rf.top;
        const basEcran = hautEcran + zone.clientHeight;
        const marge = this.page.geo.S * (this.telephone?.actif() ? 1 : 3);
        const { S, ST = S } = this.page.geo, c = this.editeur.curseur;
        const yCase = (a.yTab != null ? a.yTab + c.corde * ST : (c.voix && systeme.yPorteeFa) || a.yPortee + 2 * S) - systeme.y;
        if (systeme.y < hautEcran + marge || systeme.y + systeme.hauteur > basEcran - marge) {
            // AU TÉLÉPHONE, la partition se partage l'écran avec un popover : le système se pose au milieu de ce qui reste, et s'il est plus haut
            // que la place, c'est son BAS qu'on montre — la tablature, où l'on écrit — sans jamais perdre la case du curseur.
            const reste = zone.clientHeight - systeme.hauteur;
            const decalage = !this.telephone?.actif() ? zone.clientHeight * 0.3 : reste < 16 ? Math.max(reste - 8, 2 * S - yCase) : Math.min(zone.clientHeight * 0.3, reste / 2);
            zone.scrollTop += systeme.y - hautEcran - decalage;
        }
        this.telephone?.degagerDesFleches(a.x, systeme.y + yCase);
    }

    /** Garde la zone en cours de lecture visible, sans la recentrer à chaque image (ça donnerait le mal de mer). */
    faireDefilerVers(ancrage, haut, bas) {
        if (!this.prefs.lire('suivreLecture')) return;
        const zone = this.el.zone;
        const hautEcran = zone.scrollTop;
        const basEcran = hautEcran + zone.clientHeight;
        const marge = 60;
        if (bas + marge > basEcran || haut - marge < hautEcran) {
            zone.scrollTo({ top: Math.max(0, haut - zone.clientHeight * 0.32), behavior: 'smooth' });
        }
    }

    // ==========================================================================================
    // Réactions aux changements
    // ==========================================================================================

    surChangementEditeur(raison) {
        // LA BANDE DE BOUCLE SUIT SES MESURES, pas leurs numéros (voir Lecteur.reancrerBoucle).
        // AVANT `dessiner`, et sur TOUTES les raisons : la bande est dessinée à partir des numéros,
        // et une insertion, une suppression, un collage ou une annulation vient peut-être de les
        // décaler. Un seul appel ici couvre tout ce qui touche au tableau des mesures, aujourd'hui
        // comme demain — c'est la raison d'être de l'ancrage.
        //
        // ET C'EST LUI QUI RETIRE LA BOUCLE D'UN MORCEAU QU'ON QUITTE. Il y avait ici, avant
        // l'ancrage, un `retirerBoucle()` sur la raison 'document' : un morceau neuf ne doit pas
        // hériter de la boucle du précédent. Cette règle est devenue à la fois REDONDANTE et FAUSSE.
        //   - Redondante : un morceau neuf a des mesures neuves, donc des `id` que les ancres ne
        //     retrouvent pas — `reancrerBoucle` s'en défait de lui-même.
        //   - Fausse : un CHANGEMENT D'ONGLET émet la même raison 'document', et la boucle de
        //     l'onglet qu'on rouvre borne des mesures qui existent bel et bien. La règle l'effaçait
        //     (mesuré : la bande ne revenait pas avec son onglet), alors que les ancres suffisaient
        //     à décider. Une condition de moins, et la bonne réponse dans les deux cas.
        if (raison !== 'curseur' && raison !== 'lecture') this.lecteur.reancrerBoucle(this.editeur.partition);
        // LA SÉLECTION SUIT SES NOTES APRÈS UN LOT, pour la même raison que la bande de boucle suit
        // ses mesures : elle est repérée par des RANGS, et un geste appliqué à toute la sélection
        // vient peut-être de les décaler (voir Editeur.repeterSurSelection). Sans ce recollage, la
        // surbrillance restait sur les notes voisines et le geste suivant frappait à côté — l'erreur
        // la plus déroutante qui soit, puisqu'on a sous les yeux ce qu'on croit avoir choisi.
        //
        // ON LA GARDE PLUTÔT QUE DE L'EFFACER : on enchaîne les gestes sur un même passage (les
        // mettre en croches, PUIS les pointer), et redessiner le lasso entre chaque annulerait tout
        // ce que ce lot fait gagner.
        if (this.editeur.derniereSelection) {
            this.selectionNotes = new Set(this.editeur.derniereSelection
                .map(r => `${r.mesure}:${r.voix}:${r.evenement}:${r.corde}${r.frette == null ? '' : ':' + r.frette}`));
            this.editeur.derniereSelection = null;
        } else if (raison === 'document') this.selectionNotes.clear();      // un autre morceau : les notes choisies dans le précédent n'y désignent plus rien
        // LA DETTE S'ANNONCE ICI, ET NULLE PART AILLEURS.
        //
        // Un allongement ne se refuse plus : il décale, et la mesure devient trop longue (voir
        // Editeur._essaierNouvelleDuree). Ce n'est pas un échec — il n'y a rien à corriger de force —
        // mais ça ne doit pas passer inaperçu pour autant : une mesure qui déborde sans qu'on le
        // sache est exactement ce qui rendait l'ancienne version déroutante.
        //
        // UN SEUL POINT D'ANNONCE, parce que la commande peut venir de six chemins différents (le
        // clavier, la palette, le menu contextuel, l'étirement à la souris, le pavé tactile, un
        // bouton de la barre) et que chacun relaie déjà `derniereErreur` de son côté. `prevenir()`,
        // lui, passe par ici quoi qu'il arrive : un seul endroit à tenir juste plutôt que six.
        //
        // LE MESSAGE NOMME LES DEUX RÈGLEMENTS, et cette fois les deux boutons sont VRAIMENT à
        // l'écran au moment où on le lit — ils n'apparaissent QUE sur une mesure qui déborde (voir
        // edit/raccourcis.js). L'ancien message renvoyait vers un « Alt+R » que le refus lui-même
        // rendait inapplicable : la mesure restait valide, donc le bouton restait caché.
        this.annoncerConsequences();
        // L'INTITULÉ D'UN ONGLET EST LE TITRE DU MORCEAU : il change donc quand le document change
        // (ouverture, nouvel onglet) et quand on retitre (raison 'meta'). Redessiner la barre est
        // une poignée de boutons — moins cher qu'un mécanisme de mise à jour fine, et sans la classe
        // de bogues où l'affichage et l'état cessent de dire la même chose.
        if (raison === 'document' || raison === 'meta' || raison === 'annulation' || raison === 'retablissement') this.rafraichirOnglets();      // annuler un changement de titre aussi
        // UN APERÇU NE SURVIT PAS À UNE MODIFICATION : il décrit ce qu'un geste ferait à l'état qu'on
        // a sous les yeux, et cet état vient de changer. Sans quoi : le bouton « Absorber » ne
        // s'affiche que sur une mesure qui déborde (voir edit/raccourcis.js) ; l'absorption le fait
        // donc DISPARAÎTRE sous le pointeur, et un bouton qu'on masque ne promet pas de `pointerleave`.
        // L'aperçu resterait armé, invisible faute de dette — puis se rallumerait tout seul, sans
        // survol, à la première mesure qui déborde ensuite.
        this._apercuAction = null;
        this.dessiner();
        // Le curseur reste à l'écran. Nécessaire depuis que seuls les systèmes visibles sont
        // dessinés : un curseur poussé hors de la bande dessinée s'afficherait sur du vide, sans
        // portée derrière lui. C'est aussi ce qu'on attend en écrivant — la page suit la saisie.
        if (raison !== 'lecture') this.suivreLeCurseur();
        this.rafraichirBoutonsHistorique();
        if (raison === 'document' || raison === 'instrument') this.remplirReglages();
        if (raison === 'document') this.rafraichirDossierRangement();
        // Le titre s'affiche désormais SUR la partition (voir engine/layout.js#poserEnTete), que
        // `dessiner()` vient de redessiner juste au-dessus : il n'y a plus de champ à resynchroniser
        // dans la barre du haut. Le panneau d'édition, lui, se remplit à son ouverture.
        if ((raison === 'document' || raison === 'meta') && !this.el.panneauEnTete.hidden) this.remplirEditeurEnTete();
        if (raison === 'document' || raison === 'tempo') {
            this.rafraichirTempo();
            this.lecteur.definirTempo(this.editeur.partition.meta.tempo);
            // L'infobulle de la vitesse cite le tempo écrit (« 50 % — le morceau reste écrit à
            // 120 bpm ») : elle doit donc se refaire quand ce tempo change. La VITESSE, elle, ne
            // bouge pas d'un document à l'autre — on travaille souvent le même passage dans deux
            // versions du morceau, et la remettre à 100 % à chaque ouverture serait à refaire.
            this.rafraichirBoutonVitesse();
        }
        // CE QU'ON ENTEND SUIT CE QU'ON ÉCRIT (retour utilisateur : « lorsque je modifie une mesure,
        // la lecture audio n'est pas toujours à jour et garde les informations précédentes. Elle doit
        // s'adapter en temps réel aux modifications, même lorsque la lecture en boucle n'est pas
        // arrêtée »). La partition n'était traduite en évènements d'horloge qu'au DÉMARRAGE de la
        // lecture : tout ce qu'on écrivait ensuite n'existait pas pour l'audio, et en boucle on
        // entendait indéfiniment l'état d'avant la correction.
        //
        // Sur TOUTES les raisons qui touchent la musique, l'annulation et le rétablissement compris
        // — c'est là que le décalage s'entend le plus (on annule parce qu'on n'aimait pas ce qu'on a
        // entendu). Deux exclusions : 'curseur', qui ne change rien à ce qui sonne, et 'lecture',
        // émise par le lecteur lui-même, qui se reprogrammerait en boucle.
        if (raison !== 'curseur' && raison !== 'lecture') {
            this.lecteur.reprogrammerSiEnCours(this.editeur.partition);
        }
        // Retour sonore à la saisie : entendre la note qu'on vient de poser évite l'essentiel des
        // erreurs de corde, invisibles à l'œil sur une tablature — et c'est indispensable quand on
        // écrit une mélodie qu'on a dans la tête, où l'oreille est le seul juge. Jamais pendant la
        // lecture, où il doublerait ce qu'on entend déjà.
        //
        // ON LIT CE QUE LA COMMANDE A DIT AVOIR ÉCRIT (`derniereNoteSaisie`), au lieu de relire
        // `noteCourante()` : depuis l'avance automatique, le curseur a déjà quitté la case au moment
        // de l'annonce, et cette relecture rendait `null` — plus rien ne sonnait à la saisie (mesuré :
        // un aperçu avance éteinte, zéro avance allumée).
        // ON NE LE CONSOMME QUE SUR 'saisie', et pas une ligne plus haut : `saisirChiffre` émet un
        // `prevenir('edition')` INTERMÉDIAIRE (le redimensionnement à la durée courante, voir
        // _essaierNouvelleDuree) AVANT son `prevenir('saisie')` final. Vider le canal à chaque raison
        // le vidait donc sur ce passage-là, et la note n'était plus là quand venait le tour de la
        // faire sonner — mesuré : zéro aperçu, avance automatique allumée OU éteinte.
        const ecrite = raison === 'saisie' ? this.editeur.derniereNoteSaisie : null;
        if (ecrite) this.editeur.derniereNoteSaisie = null;
        if (ecrite && this.lecteur.etat !== 'lecture' && this.prefs.lire('apercuSaisie')) {
            const midi = hauteurDeNote(this.editeur.partition, ecrite);
            if (midi != null) {
                this.lecteur.regarderInstrument(this.editeur.partition);
                this.lecteur.apercu(midi, 0.7, { etouffee: !!ecrite.ghost });
            }
        }
        this.planifierBrouillon();
        // TOUTE MODIFICATION DU DOCUMENT REND L'EXPORT PÉRIMÉ (voir travailExporte et
        // peutEcraserLeMorceau). Pas 'curseur' ni 'lecture', qui ne changent rien au contenu : sans
        // cette exclusion, un simple déplacement de curseur ferait réapparaître l'avertissement sur
        // un morceau qu'on vient d'exporter, et un avertissement qui se déclenche pour rien s'apprend
        // à cliquer sans lire.
        if (raison !== 'curseur' && raison !== 'lecture') {
            this.travailExporte = false;
            // LE NUAGE SUIT, sur les mêmes raisons que l'export périmé : un déplacement de curseur ou une
            // image de lecture ne changent pas le morceau, et réveiller la synchro pour ça ferait
            // clignoter la pastille à chaque flèche.
            this.nuage?.changement();
            // LE GARDE-FOU « tu travailles sans être connecté » (voir Nuage#travail et demanderSansConnexion).
            // 'document' est exclu : ouvrir un fichier ou changer d'onglet n'est pas travailler — c'est la
            // première vraie modification qui pose la question, pas le simple fait d'ouvrir l'appli.
            if (raison !== 'document') this.nuage?.travail();
        }
    }

    rafraichirBoutonsHistorique() {
        document.getElementById('btn-annuler').disabled = !this.editeur.peutAnnuler();
        document.getElementById('btn-retablir').disabled = !this.editeur.peutRetablir();
    }

    /**
     * État visuel des deux boutons du métronome — repris de HarmoHub, jusqu'à l'icône du second qui
     * CHANGE avec son état (noire seule = clic sur le temps seulement, deux croches reliées = clic de
     * subdivision en plus) plutôt que de rester fixe : l'œil voit directement ce qui va se jouer,
     * sans avoir à se souvenir d'un état invisible derrière un bouton toujours identique.
     */
    rafraichirMetronome() {
        const actif = this.lecteur.metronomeActif;
        this.el.metronome.classList.toggle('actif', actif);
        this.el.metronome.setAttribute('aria-pressed', String(actif));
        // Le décompte, dans la même fonction : les deux commandes partagent le son du métronome, et
        // un seul rafraîchissement évite qu'un état s'affiche alors que l'autre ne l'est pas encore.
        const dec = this.lecteur.decompteActif;
        this.el.decompte?.classList.toggle('actif', dec);
        this.el.decompte?.setAttribute('aria-pressed', String(dec));
        document.getElementById('btn-metronome-options').classList.toggle('actif', dec);
        this.telephone?.rafraichir();
    }

    /**
     * Le nombre de mesures par ligne, EN BOUTONS plutôt qu'en menu déroulant — mis en avant à la
     * demande (retour utilisateur : « c'est un bouton utile », après avoir signalé qu'on ne voit
     * qu'une seule mesure à l'horizontale sur téléphone : c'est justement ce réglage, resté sur
     * « Auto », qui décidait de n'en montrer qu'une seule à l'écran). Un menu déroulant cache ses
     * valeurs tant qu'on ne l'ouvre pas ; un rang de boutons les montre toutes d'un coup d'œil, et se
     * choisit d'un seul geste — la même logique que la palette d'outils au-dessus.
     *
     * Construit UNE FOIS (comme la barre d'outils, voir ui/toolbar.js) ; seule la classe « actif »
     * bouge ensuite, voir rafraichirInfos ci-dessous, appelé à chaque redessin.
     */
    /** L'interligne retenu du navigateur, BORNÉ à la relecture : une valeur héritée d'une version
     *  antérieure (ou tapée à la main dans localStorage) ne doit pas pouvoir rendre la partition
     *  illisible ou invisible. Même principe qu'à l'ouverture d'un .json — tout champ relu est borné.
     *  @returns {number} px d'interligne, dans [ZOOM_MIN, ZOOM_MAX] */
    _zoomRelu() {
        const brut = parseInt(localStorage.getItem(CLE_ZOOM), 10);
        if (!Number.isFinite(brut)) return ZOOM_DEFAUT;
        return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, brut));
    }

    /**
     * Un cran de loupe. `delta` vaut +1 ou −1 : c'est la commande, pas une valeur à viser.
     *
     * RIEN NE SE PASSE AUX BUTOIRS, et le bouton le dit avant d'être cliqué (voir rafraichirZoom, qui
     * le désactive) : un bouton qui reste vif mais n'agit plus se lit comme une panne.
     */
    changerZoom(delta) {
        const avant = this.interligne;
        this.interligne = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, avant + delta));
        if (this.interligne === avant) return;
        localStorage.setItem(CLE_ZOOM, String(this.interligne));
        this.rafraichirZoom();
        this.dessiner();
    }

    /**
     * LA BANDE FANTÔME AU SURVOL — pour qu'on sache que la boucle existe AVANT de l'avoir découverte.
     *
     * LE DÉFAUT (retour utilisateur) : « avant que je la définisse, les utilisateurs ne sauront pas
     * forcément qu'il est possible de placer une barre de lecture ». C'était exact : la piste de
     * saisie est INVISIBLE tant qu'aucune boucle n'existe (voir marquesBoucle — une couleur d'alpha
     * nul, là seulement pour recevoir le geste). Rien, absolument rien, ne disait qu'on pouvait
     * cliquer sous la tablature. Une fonction qu'on ne peut trouver qu'en glissant par hasard au bon
     * endroit n'existe pas vraiment.
     *
     * LE FANTÔME EST UNE MESURE ENTIÈRE, parce que c'est ce que le CLIC pose (voir
     * demarrerGesteBoucle, le cas du tap immobile) : ce qu'on montre est exactement ce qu'on obtient.
     * Lui donner une autre taille que le résultat du clic serait une promesse fausse.
     *
     * À LA SOURIS SEULEMENT, et ce n'est pas un oubli : un doigt n'a pas de survol. Sur téléphone
     * l'évènement n'arriverait qu'AVEC le contact, c'est-à-dire au moment où le geste commence — le
     * fantôme clignoterait une fraction de seconde sous le doigt pour ne rien apprendre à personne.
     * La découvrabilité au doigt est un autre problème, qui ne se résout pas par un survol.
     *
     * SEULEMENT QUAND IL N'Y A PAS ENCORE DE BOUCLE. Une fois la bande posée, c'est ELLE
     * l'affordance : elle se voit, elle a des poignées. Continuer à proposer un fantôme par-dessus
     * brouillerait la lecture, et surtout entrerait en conflit avec le tap qui RETIRE la boucle en
     * place (le seul moyen tactile d'en annuler une) — on montrerait « clique pour poser » là où
     * cliquer retire.
     */
    brancherSurvolBoucle() {
        const zone = this.el.zone;
        if (!zone) return;
        let derniereMesure = null;
        const effacer = () => {
            if (derniereMesure === null) return;
            derniereMesure = null;
            this.poserApercuBoucle([]);
        };
        // LA SURBRILLANCE DES POIGNÉES, et le curseur qui va avec.
        //
        // LE DÉFAUT (retour utilisateur) : « j'ai du mal à atteindre les poignées […] en plus du
        // curseur qui change, il faut mettre en surbrillance les 2 petites poignées à l'intérieur de
        // la barre orange, lorsque je les survole. » Et le curseur MENTAIT déjà : `.bande-boucle`
        // portait `cursor: ew-resize` sur TOUTE la bande, y compris là où glisser REDÉFINIT la boucle
        // au lieu d'en étirer un bord. Il annonçait donc partout un geste qui n'existait qu'aux deux
        // extrémités — ce qui explique en partie qu'on cherche les poignées sans les trouver : rien
        // ne changeait quand on arrivait dessus.
        let derniereSurbrillance = null;
        const surbriller = (bord) => {
            if (bord === derniereSurbrillance) return;
            derniereSurbrillance = bord;
            const svg = this.el.feuille.querySelector('svg');
            if (!svg) return;
            for (const el of svg.querySelectorAll('.poignee-boucle')) {
                const sienne = bord && el.classList.contains(`poignee-${bord}`);
                el.classList.toggle('poignee-survolee', !!sienne);
            }
            // LE CURSEUR NE PROMET QUE CE QUI EXISTE : `ew-resize` sur une poignée (on va étirer ce
            // bord), la main ailleurs sur la bande (on va poser, retirer ou redéfinir).
            this.el.feuille.classList.toggle('sur-poignee-boucle', !!bord);
        };
        this._surbrillerPoignee = surbriller;

        zone.addEventListener('pointermove', (e) => {
            if (e.pointerType !== 'mouse' || this._gesteBoucle) { surbriller(null); return effacer(); }
            // UNE BOUCLE EN PLACE : plus de fantôme (voir la docblock), mais les poignées s'allument.
            if (this.lecteur.boucleLecture) {
                effacer();
                surbriller(this.poigneeBoucleAuPoint(e.clientX, e.clientY));
                return;
            }
            surbriller(null);
            const iMesure = this.mesureDansBandeBoucle(e.clientX, e.clientY);
            if (iMesure == null) return effacer();
            if (iMesure === derniereMesure) return;
            derniereMesure = iMesure;
            const a = this.page?.ancrages.mesures.find(m => m.index === iMesure);
            if (!a) return effacer();
            this.poserApercuBoucle(this.rectsBoucle(a.systeme, a.x, a.systeme, a.xFin), 'fantome');
        });
        zone.addEventListener('pointerleave', () => { surbriller(null); effacer(); });
        // Le fantôme s'efface DÈS que le geste commence : à partir de là c'est l'aperçu qui parle,
        // et deux bandes translucides superposées ne diraient plus rien de clair.
        zone.addEventListener('pointerdown', effacer);
    }

    /**
     * PINCER OU MOLETTE-CTRL SUR LA PARTITION : on agrandit LA PARTITION, pas la page.
     *
     * LE DÉFAUT (retour utilisateur : « lorsque je zoome avec les doigts ou sur mon ordinateur, peux-tu
     * modifier le zoom de la partition uniquement ? Actuellement toute la page zoome et dézoome »).
     * Rien n'interceptait le geste : le navigateur appliquait donc son propre zoom, qui grossit TOUT —
     * barres d'outils, boutons, transport — et fait déborder l'interface pendant qu'on cherchait
     * seulement à mieux voir les notes. Or l'application a déjà son zoom À ELLE (l'interligne de la
     * portée, voir changerZoom), qui remet la musique en page proprement au lieu de l'étirer.
     *
     * LES DEUX GESTES ARRIVENT PAR LE MÊME ÉVÈNEMENT, ce qui n'est pas évident : un pincement sur
     * pavé tactile est rendu par le navigateur comme un `wheel` avec `ctrlKey` — exactement comme
     * Ctrl+molette à la souris. Un seul écouteur couvre donc le portable et l'ordinateur de bureau.
     * Le pincement à DEUX DOIGTS sur écran tactile, lui, n'émet pas de `wheel` : il faut suivre les
     * deux pointeurs, plus bas.
     *
     * UNIQUEMENT SUR LA ZONE DE PARTITION, et c'est la limite qui rend la chose acceptable : le zoom
     * du navigateur reste entier partout ailleurs (barres, fenêtres, réglages). On ne confisque le
     * geste que là où l'application a une meilleure réponse à donner.
     */
    brancherZoomGeste() {
        const zone = this.el.zone;
        if (!zone) return;

        // --- Pavé tactile et Ctrl+molette ---------------------------------------------------------
        // `passive: false` est OBLIGATOIRE pour que `preventDefault` porte : sans lui, le navigateur
        // considère l'écouteur comme un simple observateur et applique son zoom quand même.
        //
        // UN SEUIL CUMULÉ plutôt qu'un cran par évènement : un pincement de pavé tactile émet des
        // dizaines de `wheel` de quelques unités chacun, et un cran par évènement traverserait toute
        // l'échelle de zoom en un geste. On accumule et on ne franchit un cran qu'au seuil.
        let accumule = 0;
        const SEUIL_MOLETTE = 42;
        zone.addEventListener('wheel', (e) => {
            if (!e.ctrlKey) return;   // molette ordinaire : c'est du défilement, on n'y touche pas
            e.preventDefault();
            accumule += e.deltaY;
            while (Math.abs(accumule) >= SEUIL_MOLETTE) {
                // deltaY NÉGATIF = pincement qui s'ouvre / molette vers le haut = AGRANDIR.
                this.changerZoom(accumule < 0 ? 1 : -1);
                accumule -= Math.sign(accumule) * SEUIL_MOLETTE;
            }
        }, { passive: false });

        // --- Pincement à deux doigts --------------------------------------------------------------
        // On suit les pointeurs nous-mêmes : `gesturestart`/`gesturechange` n'existent que chez
        // Safari, et deux chemins pour un même geste finiraient par ne plus se comporter pareil.
        //
        // TANT QU'IL N'Y A QU'UN DOIGT, ON NE TOUCHE À RIEN : un seul doigt fait défiler la partition
        // (voir .zone-partition, `touch-action: pan-x pan-y`) et pose le curseur. Le zoom ne commence
        // qu'au SECOND doigt — et c'est seulement à ce moment-là qu'on reprend la main sur le geste.
        const doigts = new Map();
        let ecartDepart = 0;
        let interligneDepart = 0;
        const ecart = () => {
            const [a, b] = [...doigts.values()];
            return Math.hypot(a.x - b.x, a.y - b.y);
        };
        zone.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'touch') return;
            doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (doigts.size === 2) { ecartDepart = ecart(); interligneDepart = this.interligne; }
        });
        zone.addEventListener('pointermove', (e) => {
            if (!doigts.has(e.pointerId)) return;
            doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (doigts.size !== 2 || !ecartDepart) return;
            e.preventDefault();
            // L'INTERLIGNE SUIT LE RAPPORT DES ÉCARTS, à partir de celui du DÉBUT du geste : écarter
            // les doigts de moitié agrandit de moitié. Calculer par rapport au cran précédent ferait
            // dériver le zoom au fil d'un long pincement, et refermer les doigts ne rendrait pas la
            // taille de départ.
            const vise = Math.round(interligneDepart * (ecart() / ecartDepart));
            const delta = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, vise)) - this.interligne;
            if (delta) this.changerZoom(delta);
        }, { passive: false });
        const lacher = (e) => {
            doigts.delete(e.pointerId);
            if (doigts.size < 2) ecartDepart = 0;
        };
        zone.addEventListener('pointerup', lacher);
        zone.addEventListener('pointercancel', lacher);
    }

    /** Le cran de loupe où l'on est, et combien il y en a (voir ui/telephone.js, « Affichage »). */
    cranDeZoom() { return [this.interligne - ZOOM_MIN + 1, ZOOM_MAX - ZOOM_MIN + 1]; }

    /** Désactive la loupe arrivée au bout de sa course, et dit dans l'infobulle où l'on en est —
     *  sans occuper la place d'un affichage chiffré, que la barre du bas n'a pas à donner. */
    rafraichirZoom() {
        const crans = ZOOM_MAX - ZOOM_MIN;
        const cran = this.interligne - ZOOM_MIN;
        for (const [bouton, borne, libelle] of [
            [this.el.btnZoomMoins, ZOOM_MIN, 'Réduire la partition'],
            [this.el.btnZoomPlus, ZOOM_MAX, 'Agrandir la partition'],
        ]) {
            if (!bouton) continue;
            bouton.disabled = this.interligne === borne;
            bouton.title = `${libelle} (${cran + 1} / ${crans + 1})`;
            bouton.setAttribute('aria-label', bouton.title);
        }
    }

    construireBoutonsMesuresLigne() {
        const hote = this.el.boutonsMesuresLigneHote;
        hote.innerHTML = '';
        const valeurs = [0, 2, 3, 4, 6, 8];   // 0 = Auto, comme l'ancien <select>
        this.boutonsMesuresLigne = valeurs.map((valeur) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-mesures-ligne';
            b.textContent = valeur === 0 ? 'Auto' : String(valeur);
            b.title = valeur === 0
                ? 'Mesures par ligne : automatique (autant que la largeur le permet)'
                : `${valeur} mesures par ligne, quelle que soit la largeur de l'écran (défiler pour voir la suite)`;
            b.setAttribute('aria-label', b.title);
            b.addEventListener('click', () => {
                this.mesuresParLigne = valeur;
                localStorage.setItem(CLE_MESURES_LIGNE, String(this.mesuresParLigne));
                this.rafraichirBoutonsMesuresLigne();
                // Un choix fait referme le popover derrière lui (téléphone) — sans effet sur grand
                // écran, où le groupe n'est jamais ouvert (voir basculerGroupeMesuresLigne). Même
                // geste que le popover Effets après avoir choisi un effet.
                this.fermerGroupeMesuresLigne();
                this.dessiner();
                this.el.zone.focus();
            });
            hote.appendChild(b);
            return { valeur, el: b };
        });
        this.rafraichirBoutonsMesuresLigne();
    }

    rafraichirBoutonsMesuresLigne() {
        for (const { valeur, el } of this.boutonsMesuresLigne) el.classList.toggle('actif', valeur === this.mesuresParLigne);
        // Le bouton replié (téléphone, voir basculerGroupeMesuresLigne) montre lui-même la valeur
        // active — jamais un simple libellé figé « Mesures » — pour que l'état reste lisible sans
        // ouvrir le popover, exactement ce que .actif fait déjà pour le bouton « Effets ».
        const bascule = this.el.btnMesuresLigneBascule;
        if (!bascule) return;
        bascule.textContent = this.mesuresParLigne === 0 ? 'Auto' : String(this.mesuresParLigne);
        bascule.title = this.mesuresParLigne === 0
            ? 'Mesures par ligne : automatique — touchez pour changer'
            : `Mesures par ligne : ${this.mesuresParLigne} — touchez pour changer`;
        bascule.setAttribute('aria-label', bascule.title);
    }

    /**
     * L'état du dossier de rangement, dans les Réglages.
     *
     * TROIS ÉTATS, ET LE TROISIÈME EST LE PLUS IMPORTANT : un dossier configuré, aucun dossier, ou
     * un navigateur QUI N'EN VEUT PAS. Ce dernier cas n'est pas marginal — File System Access
     * n'existe ni sur Safari (Mac et iPhone), ni sur Firefox, ni sur Chrome Android. La ligne reste
     * alors visible et DIT pourquoi, au lieu de disparaître : une commande absente sans explication
     * se cherche longtemps, et le nommage (voir io/fichiers.js) continue de faire son travail.
     */
    rafraichirDossierRangement() {
        const e = this.el;
        if (!e.etatDossier) return;
        const possible = rangementDisponible();
        const nom = possible ? nomRacineAffiche() : '';
        e.etatDossier.textContent = !possible ? 'Indisponible' : (nom || 'Téléchargements');
        e.btnDossierChoisir.disabled = !possible;
        e.btnDossierChoisir.textContent = nom ? 'Changer…' : 'Choisir…';
        e.btnDossierOublier.hidden = !nom;
        e.noteDossier.textContent = !possible
            ? 'Ce navigateur ne permet pas à un site d\'écrire dans un dossier choisi — c\'est le cas de '
              + 'Safari, Firefox, iPhone et Android. Les exports vont dans Téléchargements, où leur nom '
              + 'suffit à les regrouper et à les trier.'
            : (nom
                ? `Les exports se rangent par type : ${Object.keys(DOSSIERS).map(cheminDossier).join(', ')}.`
                : 'Choisissez un dossier et les exports s\'y rangeront par type, au lieu d\'atterrir en vrac '
                  + 'dans Téléchargements.');
    }

    /**
     * LE RAPPEL DE FRAÎCHEUR — « ton travail n'est nulle part ailleurs que dans ce navigateur ».
     *
     * POURQUOI IL EXISTE. Le brouillon protège d'un rechargement accidentel, pas d'un navigateur qui
     * vide son stockage, d'un mode privé, ou d'un téléphone qu'on change. Et rien ne le dit : tout
     * marche, jusqu'au jour où plus rien n'est là. Ce rappel est le seul endroit de l'application qui
     * pose la question à la place de l'utilisateur.
     *
     * LE REPÈRE EST POSÉ SUR `visibilitychange` ET NON SUR `beforeunload` : ce dernier n'arrive PAS
     * sur iOS, où l'on ne « ferme » pas un onglet mais où l'on passe à autre chose. Un repère qui ne
     * serait posé qu'à la fermeture ne le serait jamais là où il compte le plus.
     */
    verifierFraicheur() {
        let dernier = 0, rappel = 0;
        try {
            dernier = Number(localStorage.getItem(CLE_DERNIER_FICHIER) || 0);
            rappel = Number(localStorage.getItem(CLE_DERNIER_RAPPEL) || 0);
        } catch (e) { return false; }
        const jour = 86400000;
        const maintenant = Date.now();
        // JAMAIS DE FICHIER : on pose le repère au lieu d'alerter tout de suite. Quelqu'un qui vient
        // d'ouvrir l'application n'a rien à mettre à l'abri, et l'accueillir par un avertissement
        // serait le meilleur moyen de le lui faire ignorer pour toujours.
        if (!dernier) { try { localStorage.setItem(CLE_DERNIER_FICHIER, String(maintenant)); } catch (e) {} return false; }
        if (maintenant - dernier < JOURS_FRAICHEUR * jour) return false;
        if (maintenant - rappel < jour) return false;
        // ON N'AVERTIT PAS QUELQU'UN QUI N'A PAS TRAVAILLÉ. Le repère de séance (posé à chaque mise
        // en arrière-plan) dit quand l'application a servi pour la dernière fois : s'il est plus
        // ANCIEN que le dernier fichier, rien n'a été écrit depuis l'export, et il n'y a rien à
        // sauver. Cinq jours sans fichier après des vacances ne sont pas un risque.
        let seance = 0;
        try { seance = Number(localStorage.getItem(CLE_DERNIERE_SEANCE) || 0); } catch (e) {}
        if (seance && seance <= dernier) return false;
        try { localStorage.setItem(CLE_DERNIER_RAPPEL, String(maintenant)); } catch (e) {}
        const jours = Math.floor((maintenant - dernier) / jour);
        this.message(`Aucun fichier exporté depuis ${jours} jours — ce travail n'existe que dans ce navigateur. `
                   + `Fichiers > Exporter en .json le met à l'abri.`, 9000);
        return true;
    }

    /** Le repère de fraîcheur, posé à chaque fois qu'un FICHIER est réellement écrit. */
    marquerFichierEcrit() {
        try { localStorage.setItem(CLE_DERNIER_FICHIER, String(Date.now())); } catch (e) {}
    }

    rafraichirBoutonVitesse() {
        const pourcent = Math.round((this.lecteur?.vitesse ?? 1) * 100);
        this.el.tempo.classList.toggle('ralenti', pourcent !== 100);     // au téléphone, le bouton « 50 % » n'est pas là pour le dire
        const b = this.el.btnVitesse;
        if (!b) return;
        b.textContent = `${pourcent} %`;
        // `.ralenti` PLUTÔT QUE `.actif` : ce bouton n'a pas d'état « choisi » — il a un état
        // « anormal ». 100 % est le cas de tout le monde et doit se taire ; tout le reste doit se
        // voir (voir style.css, .btn-vitesse.ralenti).
        b.classList.toggle('ralenti', pourcent !== 100);
        b.title = pourcent === 100
            ? 'Vitesse de travail : tempo écrit — touchez pour ralentir'
            : `Vitesse de travail : ${pourcent} % du tempo écrit (le morceau reste écrit à ${tempoAffiche(this.editeur.partition.meta)}) — touchez pour changer`;
        b.setAttribute('aria-label', b.title);
    }

    /**
     * ALLER À UNE MESURE — clic sur le repère de position, ou Ctrl+G.
     *
     * LE DÉFAUT QU'IL COMBLE. `allerAMesure` existait dans le modèle depuis toujours, mais n'était
     * joignable par AUCUN geste : le clavier a « mesure précédente / suivante » et « début / fin du
     * morceau », rien entre les deux. Sur un morceau de cent mesures, atteindre la 47e se faisait en
     * faisant défiler à la souris — ou en pressant Ctrl+→ quarante-six fois.
     *
     * LE NUMÉRO DE PAGE EST LA PORTE. On clique sur « Mesure 12 / 64 » : c'est le seul endroit qui
     * dit toujours où l'on est, donc le premier où l'on cherche à aller ailleurs. Ctrl+G fait la
     * même chose au clavier — le « go to » de toutes les applications qui en ont un.
     *
     * HORS BORNES, ON NE REFUSE PAS : `allerAMesure` borne déjà (voir Editeur), et taper 200 sur un
     * morceau de 64 mesures veut dire « la fin ». Un refus n'apprendrait rien qu'on ne voie déjà.
     */
    async allerAUneMesure() {
        // LE NUMÉRO DEMANDÉ EST CELUI QUI EST GRAVÉ, pas le rang dans le tableau : avec une levée,
        // les deux diffèrent d'un cran pour tout le morceau. On passe donc par `indexDeNumero`, qui
        // relit le même comptage que le moteur de gravure (voir model/score.js).
        const total = nbMesuresNumerotees(this.editeur.partition);
        const ici = numeroDeMesure(this.editeur.partition, this.editeur.curseur.mesure);
        const reponse = await saisirSurPlace(document.getElementById('info-position'), {
            nombre: { min: 1, max: total },
            titre: 'Aller à une mesure',
            texte: `Le morceau en compte ${total}.`,
            etiquette: 'Numéro de mesure',
            valeur: String(ici ?? 1),
            libelleOk: 'Y aller',
        });
        if (reponse === null) { this.el.zone.focus(); return; }
        const n = parseInt(String(reponse).trim(), 10);
        if (!Number.isFinite(n)) { this.message('Il faut un numéro de mesure.'); this.el.zone.focus(); return; }
        // HORS BORNES VEUT DIRE « LA FIN », PAS « REFUSÉ » — la règle d'`allerAMesure`, qu'on garde
        // ici : 200 sur un morceau de 64 est une façon de dire « emmène-moi au bout ». On borne donc
        // le NUMÉRO avant de chercher sa place, plutôt que de rendre la main sans rien faire.
        const borne = Math.max(1, Math.min(n, total));
        this.editeur.allerAMesure(indexDeNumero(this.editeur.partition, borne) ?? 0);
        this.el.zone.focus();
    }

    /**
     * COMBIEN DE FOIS la section bornée par cette reprise se joue.
     *
     * `nbFois` existait sur la mesure depuis le premier jour et RIEN ne l'écrivait ni ne le lisait —
     * de la donnée morte. Maintenant que le parcours de lecture le lit (voir
     * model/score.js#parcoursDeLecture), il lui fallait une porte.
     */
    async demanderNbFois() {
        const actuel = this.editeur.mesureCourante().nbFois || 2;
        const reponse = await saisirSurPlace(this.ancreDeLaNote(), {
            nombre: { min: 2, max: 99 },
            titre: 'Nombre de reprises',
            texte: 'Combien de fois cette section se joue-t-elle EN TOUT ? (2 = une fois, puis une reprise)',
            etiquette: 'Fois',
            valeur: String(actuel),
            libelleOk: 'Appliquer',
        });
        if (reponse === null) { this.el.zone.focus(); return; }
        const n = parseInt(String(reponse).trim(), 10);
        if (!Number.isFinite(n)) { this.message('Il faut un nombre.'); this.el.zone.focus(); return; }
        const pose = this.editeur.definirNbFois(n);
        if (this.editeur.derniereErreur) { this.message(this.editeur.derniereErreur); this.editeur.derniereErreur = null; }
        else this.message(`Cette section se jouera ${pose} fois`);
        this.el.zone.focus();
    }

    /**
     * AJOUTER PLUSIEURS MESURES D'UN COUP, après celle du curseur.
     *
     * Alt+M en ajoute UNE : préparer un morceau de soixante-quatre mesures demandait soixante appuis.
     * La saisie fait désormais grandir le morceau toute seule (voir Editeur._avancerApresSaisie), ce
     * qui couvre l'écriture au fil de la pensée — mais pas le geste de celui qui SAIT que son morceau
     * fait 64 mesures et veut les voir tout de suite, pour s'y repérer et y sauter.
     */
    async ajouterDesMesures() {
        const reponse = await saisirSurPlace(this.ancreDeLaNote(), {
            nombre: { min: 1, max: 512 },
            titre: 'Ajouter des mesures',
            texte: `Elles seront ajoutées après la mesure ${this.editeur.curseur.mesure + 1}.`,
            etiquette: 'Combien',
            valeur: '4',
            libelleOk: 'Ajouter',
        });
        if (reponse === null) { this.el.zone.focus(); return; }
        const n = parseInt(String(reponse).trim(), 10);
        if (!Number.isFinite(n) || n < 1) { this.message('Il faut un nombre de mesures.'); this.el.zone.focus(); return; }
        const posees = this.editeur.ajouterMesure(true, n);
        this.message(`${posees} mesure${posees > 1 ? 's' : ''} ajoutée${posees > 1 ? 's' : ''}`);
        this.el.zone.focus();
    }

    /**
     * OÙ LE CURSEUR SE TROUVE DANS LA MESURE, dit comme un musicien le compte : « temps 2½ ».
     *
     * LE DÉFAUT QU'IL COMBLE, dans les mots de l'utilisateur : « la saisie consistera majoritairement
     * des modifications des longueurs de notes et silences, SANS TOUJOURS SAVOIR SUR QUEL TEMPS JE
     * SUIS. » La barre du bas disait la mesure, la corde, la hauteur, la dette — jamais le temps. La
     * réglette numérotée existe, mais seulement dans la fenêtre d'aide rythmique : sur la partition,
     * rien ne numérote les temps.
     *
     * LE TEMPS SUIT LA SIGNATURE, pas la noire : en 6/8 un temps vaut une noire pointée (voir
     * uniteDeGroupement), et compter en noires y donnerait « temps 1, 1½, 2, 2½ » là où le musicien
     * compte « 1, 2 ». C'est la même unité que celle des ligatures et de la grille d'écriture — une
     * seule idée de « temps » dans toute l'application.
     *
     * LE DÉCALAGE EST COMPRIS : viser le deuxième tiers d'un silence (voir Editeur, `curseur.decalage`)
     * change le temps qu'on désigne, et c'est précisément dans ce cas qu'on a besoin qu'on le dise.
     *
     * AU-DELÀ DE LA CAPACITÉ, on continue de compter : une mesure endettée a un « temps 5 » en 4/4,
     * et le taire au moment même où la mesure déborde serait taire l'information la plus utile.
     */
    tempsDuCurseur() {
        const c = this.editeur.curseur;
        const mesure = this.editeur.partition.mesures[c.mesure];
        if (!mesure) return '';
        const voix = Math.min(c.voix, mesure.voix.length - 1);
        const pos = positionDansMesure(mesure, c.evenement, voix) + (c.decalage || 0);
        const unite = uniteDeGroupement(signatureEffective(this.editeur.partition, c.mesure)) || 1;
        // DANS UNE LEVÉE, ON COMPTE PAR LA FIN. Une levée d'une noire en 4/4 est le QUATRIÈME temps
        // de la mesure qu'elle amorce — c'est ce qu'annonce le batteur, c'est ce qu'écrit l'édition
        // imprimée qu'on recopie, et c'est ce qu'il faut lire ici pour que les deux s'accordent.
        // Compter « temps 1 » dans une levée obligerait à refaire le calcul de tête à chaque fois.
        const mesureRef = this.editeur.partition.mesures[c.mesure];
        const avance = mesureRef?.levee > 0
            ? noiresParMesure(signatureEffective(this.editeur.partition, c.mesure)) - mesureRef.levee : 0;
        const index = Math.floor((pos + avance) / unite + 1e-9);
        // La fraction est celle DU TEMPS, pas de la noire : un huitième de noire pointée fait un
        // tiers de temps, et c'est « ⅓ » qu'il faut lire en 6/8, pas « ⅛ ».
        const frac = nomDeFraction((pos + avance - index * unite) / unite);
        return `temps ${index + 1}${frac}`;
    }

    rafraichirInfos() {
        const c = this.editeur.curseur;
        // LE MÊME NUMÉRO QUE CELUI GRAVÉ AU-DESSUS DE LA MESURE, levée comprise — c'est-à-dire
        // AUCUN numéro quand on est dans la levée, et le mot à la place. Deux comptages qui se
        // contrediraient à l'écran (« Mesure 1 » ici, « 1 » gravé sur la mesure d'à côté) valent
        // moins que pas de numéro du tout.
        const total = nbMesuresNumerotees(this.editeur.partition);
        const numero = numeroDeMesure(this.editeur.partition, c.mesure);
        this.el.position.innerHTML = (numero == null
            ? '<strong>Levée</strong>'
            : `Mesure <strong>${numero}</strong> / <strong>${total}</strong>`)
            + ` · <strong>${this.tempsDuCurseur()}</strong>`;

        // CE QUE DIT ENCORE LA BARRE DU BAS : la hauteur réellement sonnée par la note sous le
        // curseur, et l'état de la mesure. C'est le seul endroit où la note se lit en clair — la
        // tablature dit « case 7 », pas « si ».
        //
        // PLUS « CORDE N » (retour utilisateur : « supprimer l'indication qui me dit sur quelle corde
        // je suis positionné »). Le curseur la montre déjà, d'un soulignement franc sur la corde
        // visée — la relire en mots dans un coin de l'écran n'apprenait rien que l'œil n'ait sous les
        // yeux, et occupait une place que l'étiquette « Affichage » sert mieux. Le repère chiffré
        // reste sur le PAVÉ TACTILE (voir ui/pave.js, .etat-pave), où il a une autre raison d'être :
        // au doigt, les flèches haut/bas agiraient sinon à l'aveugle.
        const note = this.editeur.noteCourante();
        // La voix ne s'affiche QUE quand la mesure en a deux — sur la mesure du commun des cas
        // (une seule voix), le mentionner serait du bruit sans rien apprendre à personne.
        const bouts = [];
        if (this.editeur.nbVoixMesure() > 1) bouts.push(`Voix ${c.voix + 1} (${c.voix === 0 ? 'mélodie' : 'accompagnement'})`);
        // LA FIGURE SOUS LE CURSEUR, nommée — pas celle que la palette propose d'écrire. Les deux
        // diffèrent constamment quand on corrige un rythme (c'est même à ça qu'on corrige : la
        // palette dit ce qu'on veut, la barre du bas ce qu'il y a), et c'est l'autre moitié de la
        // question « où suis-je » quand on passe son temps à changer des longueurs.
        const figure = nomDeFigure(this.editeur.evenementCourant()?.duree);
        if (figure) bouts.push(figure);
        if (note) {
            const midi = hauteurDeNote(this.editeur.partition, note);
            if (midi != null) bouts.push(this.editeur.auClavier() ? nomDeHauteur(midi) : `case ${note.frette} · ${nomDeHauteur(midi)}`);
        }
        const ecart = this.editeur.ecartMesure();
        if (Math.abs(ecart) > 1e-9) {
            bouts.push(ecart < 0 ? `mesure incomplète (${arrondi(-ecart)} ♩ manquante(s))` : `mesure trop pleine (+${arrondi(ecart)} ♩)`);
        }
        this.el.selection.textContent = bouts.join(' · ');
    }

    // ==========================================================================================
    // Transport
    // ==========================================================================================

    async lectureAlternee() {
        try {
            if (this.lecteur.etat === 'lecture') { this.lecteur.pause(); }
            else if (this.lecteur.etat === 'pause') { await this.lecteur.jouer(this.editeur.partition); }
            else {
                // Lancer DEPUIS LE CURSEUR plutôt que du début : quand on retouche la mesure 14, on
                // veut réentendre la mesure 14, pas les treize précédentes à chaque essai — SAUF si
                // une boucle est active et que le curseur est resté en dehors : la lecture partirait
                // sinon d'un endroit que la boucle ne traverse peut-être jamais (voir
                // positionDeDepartLecture).
                await this.lecteur.jouer(this.editeur.partition, this.positionDeDepartLecture());
            }
        } catch (err) {
            this.message(err.message || 'Impossible de démarrer l\'audio');
        }
        this.rafraichirTransport();
        this.dessiner();
    }

    /** La mesure du curseur est-elle dans la boucle posée ? */
    _mesureEnBoucle() { const b = this.lecteur.boucleLecture, m = this.editeur.curseur.mesure; return !!b && m >= b.debut && m <= b.fin; }

    /** Lire depuis la note sous le curseur, et non du début. Hors de la boucle posée, celle-ci s'efface : elle ramènerait la musique ailleurs. */
    async lireDepuisLeCurseur() {
        const p = this.editeur.partition, ici = this.positionDuCurseurEnNoires() + (this.editeur.curseur.decalage || 0), b = this.lecteur.bornesBoucle(p);
        if (b && (ici < b.debut - 1e-9 || ici >= b.fin - 1e-9)) { const finEtape = this.etapeBoucle(); this.lecteur.retirerBoucle(p); finEtape(); }
        this.lecteur.arreter();
        try { await this.lecteur.jouer(p, ici); } catch (err) { this.message(err.message || 'Impossible de démarrer l\'audio'); }
        this.rafraichirTransport();
        this.dessiner();
    }

    arreter() {
        this.lecteur.arreter();
        this.rafraichirTransport();
        this.dessiner();
    }

    /**
     * Position du curseur en noires depuis le début du morceau — pour lancer la lecture depuis là.
     * Le temps GLOBAL avance mesure par mesure d'après la CAPACITÉ déclarée (comme `aplatir`), pas
     * d'après la voix particulière où se trouve le curseur : sinon reprendre la lecture depuis la
     * voix 2 d'une mesure encore incomplète décalerait tout ce qui suit.
     */
    positionDuCurseurEnNoires() {
        const c = this.editeur.curseur;
        return positionDebutMesure(this.editeur.partition, c.mesure)
            + positionDansMesure(this.editeur.partition.mesures[c.mesure], c.evenement, c.voix);
    }

    /**
     * D'où repartir quand on relance depuis l'arrêt : TOUJOURS le tout début du morceau — SAUF si
     * une boucle de lecture est active, auquel cas on repart directement du début de LA BOUCLE, où
     * que soit le curseur (retour utilisateur : « la lecture devrait se lancer toujours depuis le
     * début, sauf si j'ai mis en place une barre orange »).
     *
     * Une version antérieure repartait du CURSEUR par défaut (pour réentendre la mesure qu'on venait
     * de retoucher sans tout réécouter depuis le début à chaque essai), le début de la boucle ne
     * servant que de filet quand le curseur restait en dehors d'elle. L'usage réel s'est révélé
     * l'inverse : la lecture COMPLÈTE est ce qu'on attend par défaut, la boucle étant déjà l'outil
     * dédié à « rejouer UN passage précis » — le curseur n'a donc plus à jouer ce rôle en double,
     * de façon moins prévisible (sa position dépendait de la dernière case éditée ou cliquée).
     */
    positionDeDepartLecture() {
        // `bornesBoucle` et non le début de la mesure d'ancrage : une boucle peut commencer EN COURS
        // de mesure depuis qu'elle se cale au temps (voir player.js#bornesBoucle). Repartir du début
        // de la mesure ferait entendre, au tout premier tour, un fragment que la boucle exclut —
        // puis plus jamais, ce qui est la pire façon de se tromper : inaudible à la relecture.
        const bornes = this.lecteur.bornesBoucle?.(this.editeur.partition);
        if (bornes) return bornes.debut;
        return 0;
    }

    rafraichirTransport() {
        this.telephone?.rafraichir();
        const btn = document.getElementById('btn-jouer');
        const enLecture = this.lecteur.etat === 'lecture';
        btn.innerHTML = icone(enLecture ? 'pause' : 'lecture');
        btn.title = enLecture ? 'Pause (Espace)' : 'Lecture (Espace)';
        btn.setAttribute('aria-label', btn.title);
        this.rafraichirFlechesTransport?.();
        this.rafraichirVeille();
    }

    /**
     * Flèches de défilement de la barre de transport — même remède que la barre d'outils (voir
     * ui/toolbar.js#flecheOutilsSvg, exporté pour ça) : `overflow-x: auto` (voir .transport dans
     * style.css) rendait déjà Métronome ATTEIGNABLE sur un téléphone étroit, mais rien ne le
     * montrait — mesuré : 180px de débordement à 390px, les DEUX boutons Métronome entièrement
     * hors champ, sans la moindre flèche pour le suggérer (contrairement à la barre d'outils, qui
     * avait déjà reçu ce traitement). Posées UNE FOIS ici plutôt que reconstruites à chaque
     * rafraîchissement — .transport ne gagne ni ne perd de boutons en cours de route, à la
     * différence de la barre d'outils (groupe Effets qui s'ouvre/referme).
     */
    brancherFlechesTransport() {
        const hote = document.querySelector('.transport');
        const PAS_DEFILEMENT = 160;
        const fleche = (sens) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `fleche-outils fleche-outils-${sens}`;
            b.innerHTML = flecheOutilsSvg(sens);
            b.title = sens === 'gauche' ? 'Défiler la barre de transport vers la gauche' : 'Défiler la barre de transport vers la droite';
            b.setAttribute('aria-label', b.title);
            b.addEventListener('click', () => hote.scrollBy({ left: sens === 'gauche' ? -PAS_DEFILEMENT : PAS_DEFILEMENT, behavior: 'smooth' }));
            return b;
        };
        const flecheGauche = fleche('gauche');
        const flecheDroite = fleche('droite');
        hote.insertBefore(flecheGauche, hote.firstChild);
        hote.appendChild(flecheDroite);
        // Même règle que la barre d'outils, au même endroit qu'elle (voir toolbar.js#ajusterFleches) :
        // les flèches étant en flux, mesurer le débordement sans les déduire revient à se mesurer
        // soi-même — et laisse une flèche allumée sur rien après un élargissement de la fenêtre.
        const rafraichirFleches = () => ajusterFleches(hote, flecheGauche, flecheDroite);
        rafraichirFleches();
        hote.addEventListener('scroll', rafraichirFleches, { passive: true });
        return rafraichirFleches;
    }

    // ==========================================================================================
    // Fichiers
    // ==========================================================================================

    /**
     * Enregistrer, au sens de HarmoHub : une persistance LOCALE explicite (le brouillon dans le
     * navigateur), distincte d'Exporter (un fichier .json portable, voir `exporterJson`). Le
     * brouillon s'écrit déjà tout seul, en continu (voir `planifierBrouillon`) — cette version
     * explicite n'écrit rien de plus, elle écrit MAINTENANT, sans attendre le débit habituel, et le
     * confirme par un message : le geste de HarmoHub, transposé à une appli sans serveur.
     */
    async enregistrer() {
        this._oublierMinuterie();
        const err = this._ecrireBrouillon();
        // AVANT le message, et seulement si le brouillon a réussi : annoncer « Enregistré » alors que
        // rien n'a pu s'écrire serait le pire des deux mondes. Une version qui échoue, elle, reste
        // muette — c'est un confort (voir io/versions.js), le brouillon est la vraie sauvegarde.
        if (!err) this._archiverVersion();
        if (err) { this.message('Échec de l\'enregistrement local : ' + err.message); return; }
        // ET LE NUAGE, sans attendre les 1,5 s de l'envoi différé : qui appuie sur Enregistrer attend
        // que ce soit parti. La pastille dit ensuite où ça en est.
        this.nuage?.rapprocher();
        // ENREGISTRER ÉCRIT AUSSI LE FICHIER, quand un dossier est configuré — sans JAMAIS bloquer
        // l'enregistrement local, qui vient d'avoir lieu et reste la vraie sauvegarde. C'est le geste
        // que HarmoHub a étendu de la même façon : sans cela, « Enregistrer » et « le fichier sur le
        // disque » divergent en silence, et l'on croit avoir sauvegardé ce qui n'est que dans le
        // navigateur.
        const resultat = await this.ecrireMorceauSurDisque({ silencieuxSiPasDeDossier: true });
        if (resultat && resultat.range) { this.marquerFichierEcrit(); this.message(messageEnregistrement(resultat, 'Enregistré')); return; }
        // « ENREGISTRÉ » NE SE DIT QUE QUAND C'EST VRAI, et cette ligne disait le contraire : elle
        // annonçait « Enregistré » sur TOUS les chemins où rien n'avait pu s'écrire dans le dossier
        // (retour utilisateur : « rien ne s'exporte dans le dossier alors que j'ai le message
        // enregistré. Je trouve cela très bancal »). Il avait raison, et c'est le pire défaut
        // possible : un message rassurant fait fermer l'onglet en confiance.
        //
        // LE BROUILLON, LUI, A BIEN ÉTÉ ÉCRIT — on vient de le faire, et c'est la vraie sauvegarde.
        // Le message doit donc dire les deux choses à la fois : ce qui est sauvé, et ce qui ne l'est
        // pas. Chaque raison a sa phrase, parce que chacune appelle un geste différent.
        const raison = resultat?.raison;
        if (raison === 'permission') {
            this.message('Enregistré dans le navigateur — mais PAS dans votre dossier : le navigateur a '
                + 'retiré l\'autorisation d\'y écrire. Réglages > Fichiers pour la rendre.', 7000);
        } else if (raison === 'annule') {
            this.message('Enregistré dans le navigateur — le fichier du dossier n\'a pas été touché.', 5000);
        } else if (raison === 'aucunDossier' || raison === 'indisponible') {
            this.message('Enregistré dans le navigateur (aucun dossier de rangement configuré).', 4500);
        } else {
            this.message('Enregistré');
        }
    }

    /**
     * Écrit le morceau dans le dossier choisi, garde-fou compris.
     *
     * LE GARDE-FOU N'EST PAS UNE FORMALITÉ : il LIT le fichier en place avant d'écrire. S'il est plus
     * récent que ce qui est ouvert ici (deux onglets, deux machines, une version oubliée) ou s'il
     * appartient à un autre morceau du même nom, rien n'est écrit et la question est posée.
     *
     * QUATRE ISSUES ET NON TROIS. « Recharger depuis le disque » compte autant que les autres : sans
     * elle, il faudrait annuler puis rouvrir le fichier à la main — soit exactement le temps qu'on
     * cherche à faire gagner.
     */
    async ecrireMorceauSurDisque({ silencieuxSiPasDeDossier = false, forcer = false } = {}) {
        // ON REDEMANDE TOUJOURS L'AUTORISATION, `demander: true` quoi qu'il arrive.
        //
        // C'ÉTAIT LA CAUSE du fichier qui cessait de s'écrire. Cette méthode n'est appelée que depuis
        // « Enregistrer », donc depuis un CLIC — le seul moment où un navigateur accepte de reposer
        // la question. L'ancien `demander: !silencieuxSiPasDeDossier` la lui interdisait justement là,
        // en confondant deux choses que le nom du drapeau confondait déjà : « ne réclame pas de
        // dossier s'il n'y en a pas » (une question d'AFFICHAGE, qui reste) et « n'ose pas redemander
        // l'autorisation d'écrire dans celui qui est configuré » (une question d'ACCÈS, qui n'a
        // jamais eu de raison d'être). Chrome ne garde cette autorisation qu'un temps : le premier
        // enregistrement passait, les suivants tombaient dans le silence.
        const { racine, raison } = await etatRangement({ demander: true });
        if (!racine) {
            if (!silencieuxSiPasDeDossier) {
                this.message(raison === 'permission'
                    ? 'Le navigateur a retiré l\'autorisation d\'écrire dans votre dossier : voir Réglages > Fichiers'
                    : 'Aucun dossier de rangement : voir Réglages > Fichiers');
            }
            return { range: false, raison };
        }
        const resultat = await ecrireMorceau(this.editeur.partition, { racine, forcer });
        if (!resultat.conflit) return resultat;
        const choix = await this.demanderConflitFichier(resultat.etat, racine);
        if (choix === 'ecraser') return this.ecrireMorceauSurDisque({ silencieuxSiPasDeDossier, forcer: true });
        if (choix === 'recharger') {
            // PAR `remplacer` (donc par `normaliser`), jamais par une assignation : un fichier relu
            // du disque est une entrée non fiable, exactement comme un .json ouvert à la main.
            const brut = await lireMorceauSurDisque(racine, resultat.etat.nomFichier);
            this.editeur.remplacer(brut);
            this.dessiner();
            this.message('Rechargé depuis le disque');
            return { range: false, raison: 'recharge' };
        }
        if (choix === 'deuxCopies') {
            // GARDER LES DEUX : le nôtre part sous son nom HORODATÉ, à côté du fichier canonique, qui
            // n'est pas touché. Rien n'est perdu, et les deux se distinguent à l'œil dans le dossier.
            const r = await enregistrerPartition(this.editeur.partition, racine);
            this.message(messageEnregistrement(r, 'Gardé à part'));
            return r;
        }
        // ANNULÉ : rien n'a été écrit, et c'est le but — mais l'appelant doit pouvoir le DIRE.
        // Rendre `null` le laissait annoncer « Enregistré » sur un fichier qu'on venait justement de
        // décider de ne pas toucher.
        return { range: false, raison: 'annule' };
    }

    /**
     * FICHIERS DU DISQUE — il lit le DOSSIER, pas ce que l'application connaît.
     *
     * C'est toute sa raison d'être : TabHub n'a pas de bibliothèque, seulement des onglets et un
     * brouillon. Un morceau exporté il y a trois mois n'existe plus nulle part dans l'application,
     * mais son fichier est toujours là. Ce panneau permet de le REPRENDRE ou de l'EFFACER sans avoir
     * à le faire exister ici d'abord.
     */
    async ouvrirFichiersDuDisque() {
        const hote = document.getElementById('liste-disque');
        const note = document.getElementById('note-disque');
        this.ouvrirFenetre('fenetre-disque');
        hote.innerHTML = '';
        note.textContent = 'Lecture du dossier…';
        const racine = await preparerRangement({ demander: true });
        if (!racine) {
            note.textContent = rangementDisponible()
                ? 'Aucun dossier de rangement n\'est configuré : voir Réglages > Fichiers.'
                : 'Ce navigateur ne permet pas de lire un dossier choisi (Safari, Firefox, iPhone, Android).';
            return;
        }
        const morceaux = await morceauxSurDisque(racine);
        const tous = morceaux.map(m => m.nom);
        note.textContent = `${racine.name} — ${morceaux.length} morceau${morceaux.length > 1 ? 'x' : ''} `
                         + `(${morceaux.reduce((n, m) => n + m.fichiers.length, 0)} fichiers, archives comprises).`;
        for (const m of morceaux) {
            const bloc = document.createElement('div');
            bloc.className = 'disque-morceau';
            const tete = document.createElement('div');
            tete.className = 'disque-tete';
            const nom = document.createElement('span');
            nom.className = 'disque-nom';
            nom.textContent = m.nom;
            const compte = document.createElement('span');
            compte.className = 'disque-compte';
            const archives = m.fichiers.filter(f => f.archive).length;
            compte.textContent = `${m.fichiers.length - archives} fichier${m.fichiers.length - archives > 1 ? 's' : ''}`
                               + (archives ? ` + ${archives} archive${archives > 1 ? 's' : ''}` : '');
            const ouvrir = document.createElement('button');
            ouvrir.type = 'button'; ouvrir.className = 'btn-neutre'; ouvrir.textContent = 'Ouvrir';
            // OUVRIR N'EST PROPOSÉ QUE S'IL Y A UN .json : un morceau dont il ne reste qu'un PDF ne se
            // rouvre pas — le PDF est une image. Proposer le bouton quand même serait promettre ce
            // qu'on ne peut pas tenir.
            ouvrir.disabled = !m.aUnJson;
            ouvrir.title = m.aUnJson ? 'Ouvrir ce morceau dans un nouvel onglet'
                                     : 'Aucun .json pour ce morceau — un PDF ou un MIDI ne se rouvre pas dans TabHub';
            ouvrir.addEventListener('click', () => this.reprendreDuDisque(racine, m));
            const effacer = document.createElement('button');
            effacer.type = 'button'; effacer.className = 'btn-neutre'; effacer.textContent = 'Supprimer…';
            effacer.addEventListener('click', () => this.supprimerDuDisque(racine, m, tous));
            tete.append(nom, compte, ouvrir, effacer);
            const liste = document.createElement('div');
            liste.className = 'disque-fichiers';
            for (const f of m.fichiers.slice().sort((a, b) => b.quand - a.quand)) {
                const l = document.createElement('div');
                l.textContent = `${f.dossier}/${f.nom}`;
                liste.appendChild(l);
            }
            bloc.append(tete, liste);
            hote.appendChild(bloc);
        }
    }

    /** Rouvrir un morceau lu sur le disque — dans un NOUVEL onglet, pour ne rien remplacer. */
    async reprendreDuDisque(racine, morceau) {
        const json = morceau.fichiers.find(f => f.cle === 'morceaux' && !f.archive);
        if (!json) return;
        try {
            const brut = await lireMorceauSurDisque(racine, json.nom);
            this.nouvelOnglet();
            this.editeur.remplacer(brut);
            this.dessiner();
            this.fermerFenetres();
            this.message(`Repris du disque : ${this.editeur.partition.meta.titre}`);
        } catch (err) {
            this.message('Impossible de lire ce fichier : ' + err.message);
        }
    }

    /**
     * Supprimer les fichiers d'un morceau — après avoir MONTRÉ la liste exacte.
     *
     * LE PIÈGE DU PRÉFIXE n'est pas théorique : les fichiers d'« Étude » et ceux d'« Étude - live »
     * commencent par la même chaîne, et sans précaution supprimer le premier emporterait le second.
     * La règle l'évite (voir io/fichiers.js#estFichierDuMorceau) — mais la sûreté ne vient PAS d'elle.
     * Elle vient de ce que la liste est sous les yeux avant qu'on demande quoi que ce soit.
     */
    async supprimerDuDisque(racine, morceau, tousLesNoms) {
        const liste = await fichiersDuMorceau(racine, morceau.nom, tousLesNoms);
        if (!liste.length) { this.message('Plus aucun fichier pour ce morceau'); return; }
        const apercu = liste.slice(0, 12).map(f => `${f.dossier}/${f.nom}`).join('\n');
        const reste = liste.length - Math.min(12, liste.length);
        const choix = await demander({
            titre: `Supprimer ${liste.length} fichier${liste.length > 1 ? 's' : ''} ?`,
            texte: `Ces fichiers vont être effacés du disque, définitivement :\n\n${apercu}`
                 + (reste ? `\n… et ${reste} de plus.` : '')
                 + `\n\nLe morceau ouvert dans TabHub, lui, n'est pas touché.`,
            boutons: [
                { cle: 'annuler', libelle: 'Annuler' },
                { cle: 'oui', libelle: 'Supprimer', style: 'danger' },
            ],
        });
        if (choix !== 'oui') return;
        const retires = await supprimerFichiers(racine, liste);
        this.message(`${retires.length} fichier${retires.length > 1 ? 's' : ''} supprimé${retires.length > 1 ? 's' : ''}`);
        this.ouvrirFichiersDuDisque();
    }

    /**
     * Est-ce LE MÊME MORCEAU ? Deux réponses, dans cet ordre, et l'ordre compte.
     *
     * 1. LA DATE DE CRÉATION. C'est l'identité la plus sûre : elle naît avec le document, survit aux
     *    renommages, et deux morceaux distincts ne la partagent jamais.
     * 2. LE TITRE, à défaut. C'est l'identité de REPLI, et elle répare un vrai défaut : un fichier
     *    reçu d'ailleurs, ou reconstruit, n'a pas la même date de création — l'appli ne voyait donc
     *    aucun conflit et empilait un morceau de plus sous le même titre. C'est la racine du
     *    « beaucoup de fois le même titre, seules les dates changent » relevé côté HarmoHub.
     *    La casse et les espaces ne comptent pas ; « Étude (2) » reste DISTINCT, parce que c'est un
     *    nom qu'on a choisi.
     */
    memeMorceau(ici, venu) {
        const a = ici?.meta || {}, b = venu?.meta || {};
        if (a.creeLe && b.creeLe && a.creeLe === b.creeLe) return 'creation';
        const net = (x) => String(x || '').trim().replace(/\s+/g, ' ').toLowerCase();
        if (net(a.titre) && net(a.titre) === net(b.titre)) return 'titre';
        return null;
    }

    /** Montre les deux versions côte à côte, puis demande laquelle garder. */
    demanderVersionAOuvrir(ici, venu, raison) {
        const quand = (x) => { const d = new Date(x); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR'); };
        const compte = (p) => p.mesures.length;
        const plusRecent = (Date.parse(venu.meta.modifieLe || '') || 0) > (Date.parse(ici.meta.modifieLe || '') || 0);
        return demander({
            titre: raison === 'creation' ? 'Ce morceau est déjà ouvert' : 'Un morceau porte déjà ce titre',
            // CE QUI LES DISTINGUE, ET RIEN D'AUTRE : la date de dernière modification et le nombre
            // de mesures. Demander « écraser ? » sans montrer laquelle est la plus récente oblige à
            // deviner, et l'on devine mal — c'est ainsi qu'on écrase le bon fichier.
            texte: `Ici : modifié le ${quand(ici.meta.modifieLe)}, ${compte(ici)} mesures.\n`
                 + `Fichier : modifié le ${quand(venu.meta.modifieLe)}, ${compte(venu)} mesures.\n`
                 + (plusRecent ? 'Le fichier est le plus récent des deux.' : 'La version ouverte ici est la plus récente des deux.'),
            boutons: [
                { cle: 'ignorer', libelle: 'Ne rien changer' },
                { cle: 'deuxCopies', libelle: 'Garder les deux (nouvel onglet)' },
                { cle: 'ecraser', libelle: 'Remplacer par le fichier', style: plusRecent ? 'plein' : 'danger' },
            ],
        });
    }

    /** La fenêtre comparative. Elle MONTRE ce qui distingue les deux versions avant de demander. */
    async demanderConflitFichier(etat, racine) {
        const quand = (x) => { const d = new Date(x); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR'); };
        const versions = await listerVersions(racine, 'morceaux', etat.nomFichier);
        const ici = this.editeur.partition.meta;
        const texte = etat.etat === 'autre'
            ? `Le fichier « ${etat.nomFichier} » existe déjà et contient un AUTRE morceau : `
              + `« ${etat.disque.titre || 'sans titre'} », créé le ${quand(etat.disque.creeLe)}. `
              + `Celui-ci a été créé le ${quand(ici.creeLe)}.`
            : `Le fichier sur le disque est PLUS RÉCENT que la version ouverte ici : `
              + `disque ${quand(etat.quand)}, ici ${quand(ici.modifieLe)}. `
              + `Il a peut-être été enregistré depuis un autre onglet ou une autre machine.`
              + (versions.length ? ` (${versions.length} version${versions.length > 1 ? 's' : ''} archivée${versions.length > 1 ? 's' : ''})` : '');
        return demander({
            titre: 'Ce fichier existe déjà',
            texte,
            boutons: [
                { cle: 'annuler', libelle: 'Annuler' },
                { cle: 'recharger', libelle: 'Recharger depuis le disque' },
                { cle: 'deuxCopies', libelle: 'Garder les deux' },
                { cle: 'ecraser', libelle: 'Écraser', style: 'danger' },
            ],
        });
    }

    // ==========================================================================================
    // Aide rythmique (voir ui/rythme.js)
    // ==========================================================================================

    /**
     * Ouvre l'aide rythmique, réglée pour insérer À PARTIR de `mesureDepart`.
     *
     * L'ENDROIT EST DÉJÀ CHOISI quand on arrive ici : la fenêtre s'ouvre depuis le menu contextuel,
     * donc d'un clic droit ou d'un appui long sur la mesure visée (retour utilisateur : « je dois
     * pouvoir choisir où l'insérer [...] le placer à la souris ou au doigt »). Rien à régler dans la
     * fenêtre pour cela — elle rappelle seulement où elle va écrire.
     *
     * LA SIGNATURE VIENT DU MORCEAU, jamais de la fenêtre : un rythme dessiné dans une autre mesure
     * que celle qui l'accueillera ne voudrait rien dire.
     */
    ouvrirAideRythme(mesureDepart = this.editeur.curseur.mesure) {
        const partition = this.editeur.partition;
        this._rythme = {
            depart: Math.max(0, Math.min(partition.mesures.length - 1, mesureDepart)),
            signature: { ...signatureEffective(partition, mesureDepart) },
            nMesures: 1,
            boucle: false,
        };
        // LA DIVISION DE DÉPART EST CELLE DE LA SIGNATURE, jamais 4 en dur (voir
        // model/rythme.js#subdivisionsPour) : en 6/8, un temps en quatre ne s'écrit pas.
        this._rythme.sub = Rythme.subdivisionsPour(this._rythme.signature)[0];
        this.chargerRythmeDepuisPartition();
        this.construireCommandesRythme();
        this.rebatirGrilleRythme();
        this.ouvrirFenetre('fenetre-rythme');
    }

    /**
     * REMPLIT LA GRILLE AVEC LE RYTHME DÉJÀ ÉCRIT dans les mesures visées, et retient son empreinte.
     *
     * L'aide s'ouvrait toujours vierge : elle savait créer un rythme, jamais en corriger un. Elle
     * part maintenant de ce qui existe — et la division se déduit de ce qu'elle lit (voir
     * model/rythme.js#etatDepuisPartition), donc un passage en triolets rouvre en ternaire.
     *
     * L'EMPREINTE sert à répondre à une question que l'interface se pose ensuite : « l'utilisateur
     * a-t-il touché à la grille ? ». Tant qu'il n'y a pas touché, viser une autre mesure recharge
     * ce qu'il y a là-bas — c'est ce qu'on attend quand on se promène. Dès qu'il a dessiné, on garde
     * son travail : le lui reprendre parce qu'il a bougé d'une mesure serait exactement le défaut
     * qu'on vient de corriger ailleurs.
     */
    chargerRythmeDepuisPartition() {
        if (!this._rythme) return;
        const r = this._rythme;
        r.etat = Rythme.etatDepuisPartition(this.editeur.partition, r.depart, r.nMesures, r.signature);
        r.sub = r.etat.temps[0]?.sub ?? Rythme.subdivisionsPour(r.signature)[0];
        r.empreinte = JSON.stringify(Rythme.courses(r.etat));
    }

    /** La grille est-elle encore celle qu'on a chargée, sans une retouche ? */
    rythmeIntact() {
        return !!this._rythme && JSON.stringify(Rythme.courses(this._rythme.etat)) === this._rythme.empreinte;
    }

    /** Les trois commandes de la ligne du haut, reconstruites ensemble : elles se contraignent l'une
     *  l'autre (la longueur borne le départ, et réciproquement), donc les tenir à jour séparément
     *  finirait par en laisser une en arrière. */
    construireCommandesRythme() {
        this.construireDepartRythme();
        this.construireBoutonsNbMesuresRythme();
        this.construireSubdivisionRythme();
        this.construireMotifsRythme();
    }

    /**
     * LES MOTIFS TOUT PRÊTS — un clic pose un rythme entier sur la grille.
     *
     * Ils dépendent de la mesure ET de la division affichée : `x---` vaut une noire en 4/4 et une
     * noire pointée en 6/8, donc la liste et ses libellés se refont à chaque changement de l'une ou
     * de l'autre (voir model/rythme.js#motifsPour).
     *
     * ILS REMPLACENT, ils ne complètent pas : un motif est un point de départ. Mélanger le motif à
     * ce qui traînait donnerait un rythme que personne n'a choisi, et « Tout effacer » puis un autre
     * motif sont à un clic — le geste est donc sans regret.
     */
    construireMotifsRythme() {
        const hote = document.getElementById('rythme-motifs');
        if (!hote || !this._rythme) return;
        hote.innerHTML = '';
        for (const motif of Rythme.motifsPour(this._rythme.signature, this._rythme.sub)) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-mesures-ligne';
            b.textContent = motif.texte;
            b.title = `Poser « ${motif.texte} » sur tous les temps de la grille`;
            b.dataset.motif = motif.cases;
            b.addEventListener('click', () => {
                Rythme.appliquerMotif(this._rythme.etat, motif.cases);
                this.rebatirGrilleRythme();
            });
            hote.appendChild(b);
        }
    }

    /**
     * LA MESURE DE DÉPART, en pas-à-pas.
     *
     * POURQUOI ELLE SE CHOISIT ICI. L'endroit venait du geste qui ouvrait la fenêtre — un clic droit
     * sur la mesure visée — et ne se changeait plus ensuite. Retour utilisateur : « je dois pouvoir
     * choisir la ou les mesures dans lesquelles ces rythmes interviennent, AVANT de placer les notes
     * dedans ». Le clic droit reste le raccourci qui pré-remplit ; la fenêtre laisse corriger.
     *
     * UN PAS-À-PAS ET NON UNE RANGÉE DE BOUTONS, contrairement à la longueur : un morceau peut avoir
     * cent mesures, et cent boutons ne tiennent pas dans une fenêtre.
     */
    construireDepartRythme() {
        const hote = document.getElementById('rythme-depart');
        if (!hote || !this._rythme) return;
        const total = this.editeur.partition.mesures.length;
        // LE DÉPART EST BORNÉ PAR LA LONGUEUR : un rythme de trois mesures ne peut pas commencer à
        // l'avant-dernière, il n'y aurait pas de place pour l'accueillir.
        const max = Math.max(0, total - this._rythme.nMesures);
        this._rythme.depart = Math.max(0, Math.min(max, this._rythme.depart));
        hote.innerHTML = '';
        const pas = (sens, libelle, titre) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-mesures-ligne';
            b.textContent = libelle;
            b.title = titre;
            b.setAttribute('aria-label', titre);
            b.disabled = sens < 0 ? this._rythme.depart <= 0 : this._rythme.depart >= max;
            b.addEventListener('click', () => {
                const intact = this.rythmeIntact();
                this._rythme.depart = Math.max(0, Math.min(max, this._rythme.depart + sens));
                // TANT QU'ON N'A RIEN DESSINÉ, viser une autre mesure montre CE QU'ELLE CONTIENT :
                // se promener dans le morceau avec l'aide ouverte devient alors une façon de le
                // lire. Dès qu'on a dessiné, c'est le dessin qui suit — on ne reprend pas son
                // travail à quelqu'un qui a bougé d'une mesure.
                if (intact) {
                    this.chargerRythmeDepuisPartition();
                    this._rythme.signature = { ...signatureEffective(this.editeur.partition, this._rythme.depart) };
                    this.construireCommandesRythme();
                    this.rebatirGrilleRythme();
                    return;
                }
                // LA SIGNATURE SUIT LA MESURE VISÉE : un rythme dessiné en 4/4 puis déposé dans une
                // mesure en 3/4 ne voudrait rien dire. Elle change donc la grille.
                const sig = signatureEffective(this.editeur.partition, this._rythme.depart);
                if (sig.battements !== this._rythme.signature.battements
                    || sig.unite !== this._rythme.signature.unite) {
                    this._rythme.signature = { ...sig };
                    // LA DIVISION EST RAMENÉE DANS CE QUE LA NOUVELLE SIGNATURE OFFRE : passer d'un
                    // 4/4 à un 6/8 en gardant « 4 » laisserait le réglage hors de sa propre liste,
                    // donc aucun bouton actif et une grille qui ne correspond à rien.
                    const offertes = Rythme.subdivisionsPour(sig);
                    if (!offertes.includes(this._rythme.sub)) this._rythme.sub = offertes[0];
                    // Ce qui rentre dans la nouvelle mesure est gardé ; ce qui dépasse tombe, faute
                    // de place (un rythme de 4/4 déposé dans du 3/4 perd son dernier temps).
                    this._rythme.etat = Rythme.regrillerEtat(this._rythme.etat,
                        { signature: this._rythme.signature, sub: this._rythme.sub });
                    this.construireCommandesRythme();
                    this.rebatirGrilleRythme();
                    return;
                }
                this.construireDepartRythme();
                this.rafraichirApercuRythme();
            });
            return b;
        };
        const valeur = document.createElement('span');
        valeur.className = 'valeur-pas';
        valeur.setAttribute('aria-live', 'polite');
        valeur.textContent = String(this._rythme.depart + 1);
        hote.append(pas(-1, '◀', 'Mesure précédente'), valeur, pas(1, '▶', 'Mesure suivante'));
    }

    /** Les boutons « 1 2 3 4 » du nombre de mesures. Quatre au plus, comme demandé : au-delà, la
     *  grille ne tient plus à l'écran et l'aide cesse d'aider. */
    construireBoutonsNbMesuresRythme() {
        const hote = document.getElementById('rythme-nb-mesures');
        if (!hote || !this._rythme) return;
        const total = this.editeur.partition.mesures.length;
        hote.innerHTML = '';
        for (let n = 1; n <= 4; n++) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-mesures-ligne' + (n === this._rythme.nMesures ? ' actif' : '');
            b.textContent = String(n);
            b.title = `${n} mesure${n > 1 ? 's' : ''} de rythme`;
            b.setAttribute('aria-label', b.title);
            // Une longueur qui ne tient pas dans ce qui reste du morceau est ÉTEINTE plutôt que
            // silencieusement ramenée : on voit pourquoi on ne peut pas la choisir.
            b.disabled = n > total;
            b.addEventListener('click', () => {
                if (n === this._rythme.nMesures) return;
                // LE RYTHME DÉJÀ POSÉ EST GARDÉ (voir model/rythme.js#regrillerEtat). Une version
                // antérieure repartait d'une grille neuve : vouloir AJOUTER une deuxième mesure
                // faisait perdre la première, sans avertissement et sans annulation possible.
                const intact = this.rythmeIntact();
                this._rythme.nMesures = n;
                this._rythme.depart = Math.max(0, Math.min(total - n, this._rythme.depart));
                // Même règle que pour le pas-à-pas : intact, on montre ce que contiennent les
                // mesures nouvellement visées ; retouché, on garde le dessin.
                if (intact) this.chargerRythmeDepuisPartition();
                else this._rythme.etat = Rythme.regrillerEtat(this._rythme.etat,
                    { nMesures: n, sub: this._rythme.sub });
                this.construireCommandesRythme();
                this.rebatirGrilleRythme();
            });
            hote.appendChild(b);
        }
    }

    /**
     * BINAIRE OU TERNAIRE, pour toute la grille.
     *
     * DEUX BOUTONS, PAS TROIS, et c'est le fond de l'affaire. Le réglage était par temps, à faire
     * défiler en cliquant un « 4 » posé au-dessus de chaque temps — illisible (retour utilisateur :
     * « je n'ai pas besoin du "4" noté juste au-dessus des barres », et « j'ai l'impression que cet
     * outil est incohérent »). Il proposait 4, 3 et 2 ; or une grille en 2 produit une écriture
     * RIGOUREUSEMENT identique à une grille en 4 — ce n'était pas un choix musical.
     *
     * LES DEUX CHOIX VIENNENT DE LA SIGNATURE, pas d'une constante : en 6/8 ce sont « Croches » et
     * « Doubles », parce que le temps y est une noire pointée et qu'un binaire/ternaire n'y voudrait
     * rien dire. Voir model/rythme.js#subdivisionsPour, qui raconte ce que l'ancienne constante
     * écrivait de faux dans ces mesures-là.
     */
    construireSubdivisionRythme() {
        const hote = document.getElementById('rythme-subdivision');
        if (!hote || !this._rythme) return;
        hote.innerHTML = '';
        for (const sub of Rythme.subdivisionsPour(this._rythme.signature)) {
            const actif = sub === this._rythme.sub;
            const libelle = Rythme.libelleDivision(this._rythme.signature, sub);
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-mesures-ligne' + (actif ? ' actif' : '');
            b.textContent = libelle.texte;
            b.title = libelle.titre;
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(actif));
            b.dataset.sub = String(sub);
            b.addEventListener('click', () => {
                if (sub === this._rythme.sub) return;
                this._rythme.sub = sub;
                // LE RYTHME EST REQUANTIFIÉ, pas jeté : les notes se recalent sur la case la plus
                // proche de la nouvelle grille. On ne peut pas garder une double-croche en passant
                // au ternaire, mais on peut ne perdre aucune note — et un aller-retour
                // binaire → ternaire → binaire retombe sur ses pieds quand les positions existent
                // des deux côtés (vérifié au banc).
                this._rythme.etat = Rythme.regrillerEtat(this._rythme.etat, { sub });
                this.construireSubdivisionRythme();
                // Les motifs dépendent de la division : ils se refont avec elle.
                this.construireMotifsRythme();
                this.rebatirGrilleRythme();
            });
            hote.appendChild(b);
        }
    }

    /** Rebâtit la grille et l'aperçu — après tout changement de STRUCTURE (nombre de mesures,
     *  subdivision, signature). Un simple changement de contenu passe par `rafraichirApercuRythme`,
     *  qui ne touche pas au DOM des cases. */
    rebatirGrilleRythme() {
        if (!this._rythme) return;
        this._rythme.grille = Rythme.construireGrille(
            document.getElementById('grille-rythme'), this._rythme.etat,
            { surChangement: () => this.rafraichirApercuRythme() });
        this.rafraichirApercuRythme();
    }

    /** Redessine l'écriture proposée, rappelle où l'insertion ira, et — si la boucle tourne —
     *  reprogramme le son sans l'interrompre. */
    rafraichirApercuRythme() {
        if (!this._rythme) return;
        const hote = document.getElementById('apercu-rythme');
        const largeur = Math.max(320, (hote?.clientWidth || 640) - 12);
        // LA PARTITION ENTIÈRE et non son seul instrument : l'aperçu y prend l'accordage, le capo et
        // la TONIQUE du morceau (voir model/rythme.js#partitionApercu et #caseDeLaTonique).
        this._rythme.page = Rythme.dessinerApercu(
            hote, this._rythme.etat, this.editeur.partition,
            this.editeur.partition.meta.ternaire, largeur);
        const cible = document.getElementById('rythme-cible');
        if (cible) {
            const d = this._rythme.depart + 1;
            const f = this._rythme.depart + this._rythme.nMesures;
            cible.textContent = d === f ? `remplacera la mesure ${d}` : `remplacera les mesures ${d} à ${f}`;
        }
        const vide = Rythme.estVide(this._rythme.etat);
        const inserer = document.getElementById('btn-rythme-inserer');
        // Un rythme vide n'a rien à insérer : le bouton le dit avant d'être cliqué, plutôt que de
        // poser quatre mesures de silence à qui a cliqué sans le vouloir.
        if (inserer) inserer.disabled = vide;
        // ET RIEN À JOUER NON PLUS — le bouton restait actif et faisait tourner une mesure de
        // silence, ce qui se lit comme une panne d'audio. Sauf s'il tourne déjà : le griser pendant
        // qu'on efface la dernière note enlèverait le bouton « Arrêter » sous le doigt.
        const boucler = document.getElementById('btn-rythme-boucle');
        if (boucler) boucler.disabled = vide && !this._rythme.boucle;
        this.reprogrammerBoucleRythme();
    }

    // ------------------------------------------------------------------------------------------
    // LA BOUCLE DU SÉQUENCEUR — « une lecture en boucle qui suit exactement les modifications
    // en direct » (retour utilisateur).
    //
    // TOUT EST DÉJÀ LÀ, et c'est pourquoi ce bloc est court : le lecteur sait reprogrammer un
    // transport EN COURS sans le couper (`reprogrammerSiEnCours`, écrit pour que tirer le curseur de
    // tempo ou déplacer une note pendant la lecture ne fasse pas de trou), et il sait boucler sur un
    // intervalle de mesures (`definirBoucle`). La partition d'aperçu EST une partition : le lecteur
    // en prend une, sans rien de spécial.
    // ------------------------------------------------------------------------------------------

    /** La partition jetable que la boucle fait sonner — la MÊME que celle de l'aperçu, donc ce qu'on
     *  entend est exactement ce qu'on lit. */
    partitionRythme() {
        return Rythme.partitionApercu(
            this._rythme.etat, this.editeur.partition, this.editeur.partition.meta.ternaire);
    }

    /** Démarre ou arrête la boucle. */
    async basculerBoucleRythme() {
        if (!this._rythme) return;
        if (this._rythme.boucle) { this.arreterBoucleRythme(); return; }
        try {
            // L'AUDIO EST PRÉPARÉ AVANT QU'ON TOUCHE AU TRANSPORT, et cet ordre n'est pas
            // cosmétique : c'est ce qui rend le premier clic sonore.
            //
            // LE DÉFAUT, mesuré, et il est ANTÉRIEUR à cette fenêtre — l'ancien bouton « Écouter »
            // faisait `arreter()` puis `jouer()` et était donc muet au premier clic de la session.
            // `jouer()` commence par `await demarrer()`, la mise en place audio, qui ne se fait
            // qu'UNE fois. Quand cette mise en place a lieu APRÈS un arrêt du transport, le
            // `Transport.start()` qui la suit ne prend pas : les tics restent à zéro et
            // `Transport.state` reste « stopped », sans qu'aucun `stop()` ni `pause()` de plus
            // n'ait lieu (vérifié en piégeant les deux, ainsi que `Lecteur.arreter`). Les quatre
            // combinaisons mesurées le disent sans ambiguïté : `arreter()` + `Transport.start()`
            // brut fonctionne, `Transport.stop()` + `jouer()` échoue, et `demarrer()` + `arreter()`
            // + `jouer()` fonctionne. C'est donc bien la mise en place, pas l'arrêt, qui perd le
            // départ — d'où cette ligne, et non une attente arbitraire.
            await this.lecteur.demarrer();
            const p = this.partitionRythme();
            this.lecteur.arreter();
            // La boucle que l'utilisateur avait posée sur SA partition : mise de côté, rendue à la sortie.
            this._rythme.boucleAvant = this.lecteur.instantaneBoucle();
            this.lecteur.retirerBoucle();
            this._rythme.boucle = true;
            this.majBoutonBoucleRythme();
            // LA TÊTE DE LECTURE SUIT LE TRANSPORT, pas une horloge à nous : `surPosition` est
            // notifié par le lecteur lui-même, donc la colonne allumée ne peut pas dériver de ce
            // qu'on entend. Le désabonnement est gardé pour la fermeture de la fenêtre.
            this._rythme.detacherTete = this.lecteur.surPosition((position, etat) => {
                if (!this._rythme) return;
                this._rythme.grille?.poserTete(etat === 'lecture' ? position : null);
            });
            await this.lecteur.jouer(p, 0);
            this.lecteur.definirBoucle(p, 0, Math.max(0, p.mesures.length - 1));
        } catch (err) {
            this.arreterBoucleRythme();
            this.message(err.message || 'Impossible de démarrer l\'audio');
        }
    }

    /** Arrête la boucle et éteint la tête de lecture. */
    arreterBoucleRythme() {
        if (!this._rythme) return;
        const tournait = this._rythme.boucle;
        this._rythme.boucle = false;
        this._rythme.detacherTete?.();
        this._rythme.detacherTete = null;
        this.lecteur.arreter();
        // LA BOUCLE DU SÉQUENCEUR N'EST PAS CELLE DE LA PARTITION : on la retire en partant, sinon
        // la prochaine lecture du morceau tournerait en rond sur ses deux premières mesures.
        if (tournait) this.lecteur.restaurerBoucle(this.editeur.partition, this._rythme.boucleAvant);
        this._rythme.grille?.poserTete(null);
        this.majBoutonBoucleRythme();
    }

    /** Le bouton dit ce qu'il fera au prochain clic, et son état est lisible par un lecteur d'écran. */
    majBoutonBoucleRythme() {
        const b = document.getElementById('btn-rythme-boucle');
        if (!b || !this._rythme) return;
        b.textContent = this._rythme.boucle ? 'Arrêter' : 'Boucler';
        b.classList.toggle('actif', this._rythme.boucle);
        b.setAttribute('aria-pressed', String(this._rythme.boucle));
    }

    /** Pousse le rythme courant dans le transport EN COURS — appelé après chaque modification.
     *  C'est cette ligne qui fait que la boucle « suit les modifications en direct ». */
    reprogrammerBoucleRythme() {
        if (!this._rythme?.boucle) return;
        const p = this.partitionRythme();
        this.lecteur.definirBoucle(p, 0, Math.max(0, p.mesures.length - 1));
        this.lecteur.reprogrammerSiEnCours(p);
    }

    /**
     * Insère le rythme dessiné dans la partition.
     *
     * LES HAUTEURS DÉJÀ ÉCRITES SURVIVENT, et c'est ce qui rend enfin l'aide utilisable pour ce à
     * quoi elle sert le plus : CORRIGER le rythme d'un passage déjà écrit. Elle détruisait toutes
     * les hauteurs des mesures visées — elle le disait honnêtement, mais on refaisait la mesure
     * entière pour avoir déplacé une croche. Elles se replacent maintenant dans l'ordre sur le
     * rythme neuf (voir Editeur.remplacerMesuresPar), et la seconde voix n'est plus touchée du tout.
     *
     * IL RESTE UNE QUESTION À POSER, mais une seule : celle des notes qui n'auraient PLUS DE CASE où
     * aller, quand le rythme posé compte moins de figures que la mesure ne portait de notes. Sur un
     * passage vierge, ou sur un rythme au moins aussi fourni, elle ne serait qu'un clic de plus.
     */
    async insererRythme() {
        if (!this._rythme || Rythme.estVide(this._rythme.etat)) return;
        const parMesure = Rythme.evenementsParMesure(this._rythme.etat, { aRemplir: true, avecNotes: false });
        // LES HAUTEURS SE REPLACENT SUR LE RYTHME NEUF (voir Editeur.remplacerMesuresPar), donc la
        // question n'a plus à porter sur elles. Elle ne se pose QUE pour ce qui n'aurait plus de case
        // où aller : un rythme de trois figures posé sur une mesure qui en portait cinq laisse deux
        // notes sans place.
        //
        // C'EST LE MÊME CALCUL QUE LA COMMANDE, MESURE PAR MESURE : compter les notes et les cases
        // sur l'ensemble du passage dirait « il y a la place » là où la deuxième mesure déborde et la
        // première a du mou. Une question juste en moyenne est une question fausse.
        const mesures = this.editeur.partition.mesures;
        let sansPlace = 0;
        parMesure.forEach((evenements, k) => {
            const m = mesures[this._rythme.depart + k];
            if (!m) return;
            const notes = m.voix[0].evenements.filter(e => !e.silence && e.notes.length).length;
            sansPlace += Math.max(0, notes - evenements.length);
        });
        if (sansPlace > 0) {
            const d = this._rythme.depart + 1;
            const f = this._rythme.depart + this._rythme.nMesures;
            const ou = d === f ? `la mesure ${d}` : `les mesures ${d} à ${f}`;
            const choix = await demander({
                titre: 'Ce rythme a moins de cases que de notes',
                texte: `Les hauteurs déjà écrites dans ${ou} se replaceront dans l'ordre sur le `
                     + `nouveau rythme, mais ${sansPlace} note${sansPlace > 1 ? 's n\'auront' : ' n\'aura'} `
                     + `plus de case où aller. Annuler (Ctrl+Z) ${sansPlace > 1 ? 'les' : 'la'} ramènera.`,
                boutons: [
                    { cle: 'annuler', libelle: 'Annuler' },
                    { cle: 'remplacer', libelle: 'Poser quand même', style: 'danger' },
                ],
            });
            if (choix !== 'remplacer') return;
            if (!this._rythme) return;   // la fenêtre a pu se fermer pendant la question
        }
        const ok = this.editeur.remplacerMesuresPar(this._rythme.depart, parMesure,
                                                    this._rythme.signature, { garderHauteurs: true });
        if (!ok) {
            this.message(this.editeur.derniereErreur || 'Insertion impossible');
            this.editeur.derniereErreur = null;
            return;
        }
        this.lecteur.arreter();
        this.fermerFenetres();
        const n = parMesure.length;
        this.message(`Rythme inséré sur ${n} mesure${n > 1 ? 's' : ''} — choisissez les cases en surbrillance`, 5000);
    }

    /**
     * Ouvre la fenêtre des versions, liste remplie à l'ouverture — pas maintenue en direct : elle ne
     * change qu'au moment où on la regarde, et une liste reconstruite à l'ouverture ne peut pas
     * afficher un état périmé.
     */
    ouvrirVersions() {
        this.remplirListeVersions();
        this.ouvrirFenetre('fenetre-versions');
    }

    /**
     * La liste des versions. UNE LIGNE = un état, avec sa date en clair, son titre et sa taille ; et
     * DEUX gestes seulement — revenir dessus, ou la jeter.
     *
     * LA DATE EN LANGAGE ORDINAIRE (« hier à 14:05 », voir io/versions.js#daterVersion) : c'est le
     * seul repère utile pour choisir une version, et un horodatage ISO obligerait à calculer.
     *
     * LA LISTE VIDE A SON PROPRE TEXTE plutôt qu'un cadre blanc : une fenêtre qui ne dit rien laisse
     * croire à une panne, alors que « aucune version pour l'instant » est un état normal — c'est
     * même l'état de départ.
     */
    remplirListeVersions() {
        const hote = document.getElementById('liste-versions');
        if (!hote) return;
        hote.innerHTML = '';
        if (!this.versionsActives) {
            hote.innerHTML = '<p class="liste-vide">L\'historique des versions est éteint. '
                + 'Réglages &gt; Fichiers permet de le rallumer.</p>';
            return;
        }
        const versions = lireVersions();
        if (versions.length === 0) {
            hote.innerHTML = '<p class="liste-vide">Aucune version pour l\'instant. '
                + 'La première sera posée au prochain enregistrement.</p>';
            return;
        }
        versions.forEach((v, i) => {
            const ligne = document.createElement('div');
            ligne.className = 'ligne-version';
            ligne.setAttribute('role', 'listitem');
            ligne.dataset.version = v.id;

            const texte = document.createElement('div');
            texte.className = 'version-texte';
            const quand = document.createElement('span');
            quand.className = 'version-date';
            // « (actuelle) » sur la plus récente : sans ce repère, la première ligne se confond avec
            // le morceau ouvert, et on restaure ce qu'on a déjà sous les yeux.
            quand.textContent = daterVersion(v.date) + (i === 0 ? ' — la plus récente' : '');
            const quoi = document.createElement('span');
            quoi.className = 'version-detail';
            const titre = v.titre || 'Sans titre';
            quoi.textContent = `${titre}${v.artiste ? ' — ' + v.artiste : ''} · ${v.mesures} mesure${v.mesures > 1 ? 's' : ''}`
                + ` · ${v.notes} note${v.notes > 1 ? 's' : ''}`;
            texte.append(quand, quoi);

            const revenir = document.createElement('button');
            revenir.type = 'button';
            revenir.className = 'btn-neutre';
            revenir.textContent = 'Revenir à cet état';
            revenir.addEventListener('click', () => this.restaurerVersion(v.id));

            const jeter = document.createElement('button');
            jeter.type = 'button';
            jeter.className = 'btn-icone';
            jeter.title = 'Supprimer cette version';
            jeter.setAttribute('aria-label', jeter.title);
            jeter.innerHTML = icone('poubelle');
            jeter.addEventListener('click', () => this.supprimerUneVersion(v.id));

            ligne.append(texte, revenir, jeter);
            hote.appendChild(ligne);
        });
    }

    /**
     * Revient à une version. C'EST UN REMPLACEMENT COMME UN AUTRE : le garde-fou s'applique donc (le
     * morceau ouvert peut ne pas être exporté), et l'état qu'on quitte est lui-même archivé — sans
     * quoi « revenir en arrière » serait un aller simple, et se tromper de ligne coûterait le travail
     * en cours. Pas de question d'écrasement ici : ce n'est pas un import (voir
     * _archiverAvantRemplacement).
     *
     * LE PASSAGE PAR `remplacer` (donc par `normaliser`) et non une assignation : une version écrite
     * par une release antérieure peut manquer un champ ajouté depuis. C'est la même règle qu'à
     * l'ouverture d'un .json ou d'un brouillon.
     */
    async restaurerVersion(id) {
        const v = lireVersions().find(x => x.id === id);
        if (!v) { this.message('Cette version n\'existe plus'); this.remplirListeVersions(); return; }
        if (!(await this.peutEcraserLeMorceau('Revenir à une version précédente'))) return;
        this.arreter();
        this.editeur.remplacer(v.partition);
        this.fermerFenetres();
        this.message(`Revenu à la version de ${daterVersion(v.date)}`);
    }

    /** Jette une version, après confirmation : c'est le seul geste irréversible de cette fenêtre. */
    async supprimerUneVersion(id) {
        const v = lireVersions().find(x => x.id === id);
        if (!v) { this.remplirListeVersions(); return; }
        const choix = await demander({
            titre: 'Supprimer cette version',
            texte: `La version de ${daterVersion(v.date)}${v.titre ? ` (« ${v.titre} »)` : ''} sera `
                 + 'définitivement effacée de ce navigateur. Le morceau ouvert n\'est pas touché.',
            boutons: [
                { cle: 'annuler', libelle: 'Annuler' },
                { cle: 'supprimer', libelle: 'Supprimer', style: 'danger' },
            ],
        });
        if (choix !== 'supprimer') return;
        supprimerVersion(id);
        this.rafraichirEtatVersions();
        this.remplirListeVersions();
    }

    /**
     * Allume ou éteint l'historique. ÉTEINDRE EFFACE VRAIMENT (voir io/versions.js) — d'où la
     * confirmation, obligatoire dès qu'il y a quelque chose à perdre : c'est le seul réglage du
     * panneau qui détruit des données.
     * @returns {Promise<boolean>} l'état retenu à la sortie, pour que l'appelant recale l'interrupteur.
     */
    async basculerVersions(vers) {
        if (!vers && lireVersions().length > 0) {
            const n = lireVersions().length;
            const choix = await demander({
                titre: 'Éteindre l\'historique des versions',
                texte: `${n} version${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''} `
                     + `${n > 1 ? 'seront' : 'sera'} effacée${n > 1 ? 's' : ''} de ce navigateur, et `
                     + 'TabHub cessera d\'en garder. Le morceau ouvert n\'est pas touché.',
                boutons: [
                    { cle: 'annuler', libelle: 'Annuler' },
                    { cle: 'eteindre', libelle: 'Éteindre et effacer', style: 'danger' },
                ],
            });
            if (choix !== 'eteindre') return true;
            viderVersions();
        }
        this.versionsActives = !!vers;
        localStorage.setItem(CLE_VERSIONS_ACTIVES, this.versionsActives ? '1' : '0');
        this.rafraichirEtatVersions();
        return this.versionsActives;
    }

    /** L'entrée du menu Fichiers et la ligne d'état des Réglages, recalées ensemble : deux endroits
     *  qui parlent du même historique ne doivent jamais en dire deux choses différentes. */
    rafraichirEtatVersions() {
        const entree = this.el.popoverFichiers?.querySelector('[data-action="versions"]');
        if (entree) entree.hidden = !this.versionsActives;
        const etat = document.getElementById('etat-versions');
        if (!etat) return;
        if (!this.versionsActives) { etat.textContent = 'éteint'; return; }
        const n = lireVersions().length;
        etat.textContent = n === 0 ? 'aucune version' : `${n} / ${MAX_VERSIONS}`;
    }

    /**
     * MET LE MORCEAU EN COURS DE CÔTÉ — l'unique porte d'entrée de l'historique.
     *
     * DEUX MOMENTS L'APPELLENT, et ce sont les deux seuls qui méritent une version :
     *   • un ENREGISTREMENT explicite (Ctrl+S / le bouton vert) — l'utilisateur dit « cet état
     *     compte » ;
     *   • juste avant un REMPLACEMENT (Nouveau, Ouvrir, import MIDI en remplacement, ou la
     *     restauration d'une autre version) — l'état qui va disparaître est justement celui qu'on
     *     regretterait.
     * PAS À CHAQUE FRAPPE : c'est le rôle du brouillon, qui s'écrit tout seul en continu (voir
     * _ecrireBrouillon). Dix versions pour dix frappes ne diraient rien de l'histoire du morceau.
     *
     * `archiver` refuse de lui-même une version identique à la plus récente : trois Ctrl+S d'affilée
     * sans rien changer entre deux ne font pas trois versions.
     *
     * @param {{ecraserDerniere?: boolean}} options voir io/versions.js#archiver.
     */
    _archiverVersion(options = {}) {
        if (!this.versionsActives) return false;
        const range = archiver(this.editeur.partition, options);
        if (range) this.rafraichirEtatVersions();
        return range;
    }

    /**
     * L'ÉCRITURE DU BROUILLON, EN UN SEUL ENDROIT — appelée par `enregistrer` (maintenant, à la
     * demande) comme par `planifierBrouillon` (en différé, tout seul). Les deux l'écrivaient chacune
     * de son côté ; depuis que Réglages > Fichiers en affiche l'heure, elles doivent aussi la NOTER
     * chacune, et deux copies d'un même geste finissent toujours par n'en noter qu'une.
     * @returns {Error|null} l'erreur, s'il y en a une — `enregistrer` la dit, `planifierBrouillon`
     *   l'avale : un brouillon différé qui échoue n'a pas à interrompre la frappe pour l'annoncer.
     */
    /**
     * La clé d'identité d'un morceau DANS LE BROUILLON — sa date de création, comme pour le
     * garde-fou du disque (voir memeMorceau). Le repli sur le titre existe pour un brouillon écrit
     * par une version antérieure, qui pouvait ne pas porter `creeLe`.
     */
    _cleMorceau(p) {
        return p?.meta?.creeLe || `titre:${p?.meta?.titre || ''}`;
    }

    /**
     * LE BROUILLON EST PARTAGÉ PAR TOUTES LES FENÊTRES DE L'APPLICATION, et c'est ce qui le rendait
     * dangereux : `localStorage` est commun à l'origine entière. Deux fenêtres ouvertes, chacune
     * écrivant « ses » onglets par-dessus les autres, et la dernière à écrire gagnait — au
     * rechargement suivant, le travail de l'autre fenêtre avait disparu sans un mot. C'est une perte
     * silencieuse, exactement ce que le brouillon existe pour empêcher.
     *
     * LA RÈGLE : on FUSIONNE au lieu d'écraser. Avant d'écrire, on relit ce qui est là et on garde
     * les morceaux qu'on n'a pas — ils appartiennent à une autre fenêtre, encore ouverte.
     *
     * ET ON NE RESSUSCITE PAS CE QU'ON A FERMÉ. `_connusIci` retient tout morceau que CETTE fenêtre a
     * tenu à un moment ou à un autre : s'il n'est plus dans nos onglets, c'est qu'on l'a fermé ou
     * remplacé, délibérément. Sans cette mémoire, fermer un onglet le verrait revenir à la première
     * écriture suivante — et une seule règle couvre les deux gestes (fermer, remplacer) sans rien
     * avoir à noter à chaque appel.
     */
    /** Les morceaux d'un brouillon brut, ancien format (une partition nue) compris. Lève si ce n'est pas du JSON. */
    _morceauxDuBrouillon(brut) {
        const lu = brut ? JSON.parse(brut) : null;
        return Array.isArray(lu?.onglets) ? lu.onglets : (lu?.mesures ? [lu] : []);
    }

    /**
     * LE MÊME MORCEAU OUVERT DANS DEUX FENÊTRES. La fusion (voir _fusionnerBrouillon) protège deux morceaux DIFFÉRENTS ; sur le
     * même, la dernière fenêtre à écrire effaçait le travail de l'autre sans un mot. Deux cas, et aucun n'écrase :
     *   • on n'a RIEN changé ici depuis la dernière lecture : on prend la version de l'autre fenêtre ;
     *   • on a changé quelque chose des deux côtés : la nôtre devient un morceau À PART (nouvelle identité, titre qui le dit),
     *     et celle de l'autre fenêtre reste ce qu'elle est.
     * Appelé dès qu'une autre fenêtre écrit (évènement `storage`), ce qui rend le second cas rare, et avant chacune de nos
     * écritures (`ecriture`), seul moment où l'on doit trancher.
     */
    _accorderFenetres(stockes, { ecriture = false } = {}) {
        const cles = new Map();     // clé → index de NOS onglets
        this.partitionsParOnglet().forEach((p, i) => { if (p) { const c = this._cleMorceau(p); cles.set(c, [...(cles.get(c) || []), i]); } });
        for (const [cle, index] of cles) {
            const venus = stockes.filter(p => this._cleMorceau(p) === cle);
            if (!venus.length) continue;
            const vues = this._vusAuBrouillon.get(cle) || new Set();
            const notres = index.map(i => empreinteFenetres(this.partitionsParOnglet()[i]));
            const venu = venus.find(p => { const e = empreinteFenetres(p); return !vues.has(e) && !notres.includes(e); });
            if (!venu) continue;
            if (index.length === 1 && vues.has(notres[0])) {
                const partition = normaliser(venu);
                this._vusAuBrouillon.set(cle, new Set([empreinteFenetres(venu), empreinteFenetres(partition)]));
                this._remplacerDansOnglet(index[0], partition, 'Morceau mis à jour : tu viens de le modifier dans une autre fenêtre');
            } else if (ecriture) {
                index.forEach((i, k) => this._detacherOnglet(i, k));
                // Il n'est plus à nous : la fusion doit le GARDER comme le morceau d'une autre fenêtre.
                this._connusIci.delete(cle);
                this._vusAuBrouillon.delete(cle);
            }
        }
    }

    /** Fait du morceau de l'onglet `i` un morceau à part, historique d'annulation compris (sinon Ctrl+Z lui rendrait son ancienne identité). */
    _detacherOnglet(i, rang = 0) {
        const actif = i === this.ongletActif, porteur = actif ? this.editeur : this.onglets[i].etat;
        const heure = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        const creeLe = new Date(Date.now() + rang).toISOString();
        const titre = `${(porteur.partition.meta.titre || 'Sans titre').slice(0, 160)} (deuxième fenêtre, ${heure})`;
        for (const p of [porteur.partition, ...[...(porteur.passe || []), ...(porteur.futur || [])].map(e => e.etat)]) {
            if (p?.meta) Object.assign(p.meta, { creeLe, titre });
        }
        if (actif) this.editeur.prevenir('document'); else this.rafraichirOnglets();
        this.message(`Ce morceau a aussi été modifié dans une autre fenêtre. Les deux versions sont gardées : celle-ci s'appelle maintenant « ${titre} »`, 9000);
    }

    _fusionnerBrouillon(miens) {
        for (const p of miens) this._connusIci.add(this._cleMorceau(p));
        let etrangers = [];
        try {
            const stockes = this._morceauxDuBrouillon(localStorage.getItem(CLE_BROUILLON));
            const cles = new Set(miens.map(p => this._cleMorceau(p)));
            etrangers = stockes.filter(p => {
                const c = this._cleMorceau(p);
                return !cles.has(c) && !this._connusIci.has(c);
            });
        } catch (e) { /* brouillon illisible : on écrit le nôtre, c'est déjà mieux que rien */ }
        // LES NÔTRES D'ABORD : `actif` est un index, et il doit continuer de désigner l'onglet qu'on
        // regarde. Les morceaux des autres fenêtres viennent après, sans changer notre numérotation.
        return { onglets: [...miens, ...etrangers], etrangers: etrangers.length };
    }

    _noterVu(p, cle = this._cleMorceau(p)) {
        if (!this._vusAuBrouillon.has(cle)) this._vusAuBrouillon.set(cle, new Set());
        this._vusAuBrouillon.get(cle).add(empreinteFenetres(p));
    }

    /** Le morceau de chaque onglet, dans l'ordre : lu dans l'éditeur pour l'onglet actif, dans son état rangé pour les autres. */
    partitionsParOnglet() {
        return this.onglets.map((o, i) => (i === this.ongletActif ? this.editeur.partition : o.etat?.partition));
    }

    _ecrireBrouillon() {
        try {
            // Le stockage de secours accepte tout et ne garde rien : annoncer « Enregistré » serait faux.
            if (stockageInterdit) throw new Error('ce navigateur interdit l\'enregistrement');
            // TOUS LES ONGLETS DANS LE BROUILLON, pas seulement celui qu'on regarde : rouvrir
            // l'application avec un seul des trois morceaux sur lesquels on travaillait serait une
            // perte silencieuse, et c'est exactement ce que le brouillon existe pour éviter.
            // L'onglet ACTIF est lu dans l'éditeur (la vérité y est), les autres dans leur état
            // rangé — la même règle que titresOnglets.
            //
            // L'historique d'annulation n'y va PAS, comme il n'y allait pas avant : un Ctrl+Z qui
            // traverserait un rechargement de navigateur n'a jamais été promis, et les piles pèsent
            // une copie complète de la partition chacune.
            let stockes = [];
            try { stockes = this._morceauxDuBrouillon(localStorage.getItem(CLE_BROUILLON)); } catch (e) { /* illisible : voir _fusionnerBrouillon */ }
            this._accorderFenetres(stockes, { ecriture: true });
            const miens = this.partitionsParOnglet().filter(Boolean);
            const { onglets } = this._fusionnerBrouillon(miens);
            localStorage.setItem(CLE_BROUILLON, JSON.stringify({
                v: 2,
                actif: this.ongletActif,
                onglets,
            }));
            this._vusAuBrouillon.clear();
            for (const p of miens) this._noterVu(p);
            this._brouillonEnEchec = false;
            this._brouillonEcritLe = new Date();
            this.rafraichirEtatBrouillon();
            return null;
        } catch (err) {
            // Quota plein ou stockage refusé : le brouillon est un confort, pas une garantie. L'état
            // affiché le dit alors franchement, plutôt que de laisser une heure périmée faire croire
            // à une sauvegarde qui n'a pas eu lieu.
            this._brouillonEnEchec = true;
            this.rafraichirEtatBrouillon();
            return err;
        }
    }

    /**
     * La ligne « Enregistrement automatique » de Réglages > Fichiers (voir index.html).
     *
     * UNE INDICATION, PAS UNE COMMANDE. Le brouillon n'a jamais eu d'interrupteur, et c'était juste :
     * un réglage qui ne sert qu'à empêcher l'appli de sauvegarder pour vous coûte plus d'attention
     * qu'il n'en fait gagner. Mais l'absence de réglage laissait la question sans réponse — « mon
     * travail est-il gardé quelque part ? » — et un panneau de réglages est l'endroit où on va la
     * poser. L'heure y répond sans rien demander.
     */
    rafraichirEtatBrouillon() {
        const el = document.getElementById('etat-brouillon');
        if (!el) return;
        if (this._brouillonEnEchec || stockageInterdit) { el.textContent = 'indisponible'; el.classList.add('valeur-etat-alerte'); return; }
        el.classList.remove('valeur-etat-alerte');
        if (!this._brouillonEcritLe) { el.textContent = 'activé'; return; }
        // L'heure, pas un « il y a 3 minutes » : un compte relatif se périme dès qu'on le lit, et il
        // faudrait une minuterie pour le tenir à jour pendant que le panneau reste ouvert.
        el.textContent = 'activé — ' + this._brouillonEcritLe.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }

    /** Exporter : un fichier .json portable, téléchargé — l'ancien sens d'« Enregistrer ». */
    async exporterJson() {
        try {
            const resultat = await enregistrerPartition(this.editeur.partition);
            // LE SEUL EXPORT QUI COMPTE COMME UNE MISE À L'ABRI, et il faut être précis là-dessus :
            // le .json est le modèle tel quel, donc le seul fichier que TabHub sait ROUVRIR. Un PDF
            // et un .mid sont des sorties — le premier ne se réimporte pas du tout, le second perd
            // les doigtés, les effets et la tablature. Les compter ici donnerait une fausse
            // assurance : « c'est exporté » alors que le travail n'est pas récupérable.
            this.travailExporte = true;
            this.marquerFichierEcrit();
            // LA DESTINATION EST ANNONCÉE PAR UN SEUL ENDROIT (voir io/fichiers.js#messageEnregistrement) :
            // « → Téléchargements » écrit en dur dans chaque route deviendrait faux dès qu'un dossier
            // est configuré, et une destination annoncée à tort est exactement ce qui fait perdre un
            // fichier.
            this.message(messageEnregistrement(resultat, 'Exporté'));
        } catch (err) {
            this.message('Échec de l\'export : ' + err.message);
        }
    }

    /** « Importer… » : morceaux .json, sauvegarde complète, MIDI, MusicXML ou Guitar Pro — un seul sélecteur, voir importer(). */
    ouvrir() { this.el.entreeFichier.click(); }

    ouvrirExport() {
        document.getElementById('exporter-titre').textContent = `« ${this.editeur.partition.meta.titre || 'Sans titre'} »`;
        this.ouvrirFenetre('fenetre-exporter');
    }

    /**
     * UN SEUL FICHIER s'ouvre, comme toujours. PLUSIEURS (ou une sauvegarde complète) se RANGENT dans « Mes morceaux » sans s'ouvrir :
     * trente onglets ne servent à personne. Le MIDI pose des questions fichier par fichier (zone du manche, rythme) : il s'importe seul.
     */
    async importer(fichiers) {
        const estMidi = (f) => /\.midi?$/i.test(f.name) || /midi/i.test(f.type);
        if (fichiers.length === 1 && estMidi(fichiers[0])) return this.chargerFichierMidi(fichiers[0]);
        const lus = [], refuses = [], dossiers = {};
        for (const f of fichiers) {
            if (estMidi(f)) { refuses.push(f.name); continue; }
            let brut = null;
            if (!estFichierEtranger(f)) try { brut = JSON.parse(await f.text()); } catch { /* illisible : dit plus bas, ou par chargerFichier */ }
            // Ni JSON ni MIDI : MusicXML ou Guitar Pro, quel que soit le nom. En nombre, on ne demande pas trente fois quel instrument : le premier.
            if (brut === null && !/\.json$/i.test(f.name)) {
                if (fichiers.length === 1) return this.chargerFichierEtranger(f);
                try { lus.push(partitionDepuis(await lireMorceauEtranger(f)).partition); } catch (err) { refuses.push(f.name); }
                continue;
            }
            if (brut?.format === 'tabhub-sauvegarde' && Array.isArray(brut.morceaux)) { lus.push(...brut.morceaux.filter(estUnMorceau).map((m) => normaliser(m))); Object.assign(dossiers, brut.dossiers); }
            else if (fichiers.length === 1) return this.chargerFichier(f);
            else if (estUnMorceau(brut)) lus.push(normaliser(brut));
            else refuses.push(f.name);
        }
        await this.integrerSauvegarde(lus, refuses, dossiers);
    }

    /** MUSICXML ET GUITAR PRO : on lit, on demande l'instrument s'il y en a plusieurs, puis le chemin ordinaire (garde-fous compris). */
    async chargerFichierEtranger(fichier) {
        try {
            const lu = await lireMorceauEtranger(fichier);
            const rang = lu.pistes.length > 1 ? await this.choisirPiste(lu) : 0;
            if (rang == null) return;   // annulé
            const { partition, pertes } = partitionDepuis(lu, +rang);
            // Deux instruments du même fichier portent le même titre : le sous-titre les distingue.
            if (lu.pistes.length > 1 && !partition.meta.sousTitre) partition.meta.sousTitre = lu.pistes[rang].nom.slice(0, 200);
            await this.chargerFichier(fichier, partition, pertes);
        } catch (err) {
            this.message(err.message || 'Impossible d\'ouvrir ce fichier', 6000);
        }
    }

    /** Rend le rang de l'instrument choisi, ou `null`. */
    choisirPiste(lu) {
        document.getElementById('piste-fichier').textContent = `« ${lu.titre} » en contient ${lu.pistes.length}. TabHub en écrit un par morceau : réimporte le fichier pour les autres.`;
        document.getElementById('liste-pistes').replaceChildren(...lu.pistes.map((p, i) => {
            const b = document.createElement('button'), nom = document.createElement('strong'), detail = document.createElement('span'), n = nombreDeNotes(p);
            b.type = 'button'; b.className = 'choix-format'; b.dataset.choix = String(i);
            nom.textContent = p.nom || `Piste ${i + 1}`;
            detail.textContent = [p.cordes ? `${p.cordes.length} cordes` : p.clavier ? 'Clavier' : 'Notes sans tablature', `${n} note${n > 1 ? 's' : ''}`].join(' · ');
            b.append(nom, detail);
            return b;
        }));
        return this.choisirDans('fenetre-piste');
    }

    /** `lue` : une partition déjà lue (venue d'un autre format), avec ce qui n'a pas pu l'être. */
    async chargerFichier(fichier, lue = null, pertes = []) {
        try {
            const partition = lue || await lireFichierPartition(fichier), sans = pertes.length ? ` · non repris : ${pertes.join(', ')}` : '', duree = sans ? 9000 : undefined;
            // OUVRIR LE MÊME MORCEAU N'EST PAS OUVRIR UN AUTRE MORCEAU, et jusqu'ici les deux
            // passaient par la même porte. Réouvrir « Étude » alors qu'« Étude » est déjà ouvert
            // n'est presque jamais une demande d'écrasement : c'est qu'on ne sait plus laquelle des
            // deux versions est la bonne. La question à poser est donc « laquelle ? », pas « êtes-vous
            // sûr ? ».
            const meme = this.memeMorceau(this.editeur.partition, partition);
            if (meme) {
                const choix = await this.demanderVersionAOuvrir(this.editeur.partition, partition, meme);
                if (choix === 'ignorer' || choix == null) { this.message('Ouverture annulée'); return; }
                if (choix === 'deuxCopies') {
                    // GARDER LES DEUX : TabHub a les ONGLETS, et c'est ce qu'ils servent à faire. Là
                    // où HarmoHub doit poser une copie dans sa bibliothèque — « Titre (import du
                    // 14/09/2025) », au milieu des autres, et deux imports plus tard on ne sait plus
                    // lequel est le bon —, ici les deux versions s'ouvrent côte à côte et se
                    // comparent à l'œil. Rien n'est renommé, rien n'est enterré.
                    this.nouvelOnglet();
                    this.editeur.remplacer(partition);
                    this.dessiner();
                    this.message(`Ouvert dans un nouvel onglet : ${partition.meta.titre}${sans}`, duree);
                    return;
                }
                // « ecraser » : on continue par le chemin normal, garde-fou compris.
            }
            // MÊME GARDE-FOU QUE « NOUVEAU », et pour la même raison : ouvrir un fichier REMPLACE le
            // morceau en cours et écrase le brouillon du navigateur. Ce geste-là n'avertissait de
            // rien du tout, alors que « Nouveau » posait au moins un confirm() — deux gestes aussi
            // destructeurs l'un que l'autre, deux traitements différents. Voir peutEcraserLeMorceau.
            // APRÈS la lecture du fichier : inutile de poser la question si le fichier est illisible.
            if (!(await this.peutEcraserLeMorceau('Ouvrir un fichier', { demanderVersion: true }))) return;
            this.arreter();
            this.editeur.remplacer(partition);
            this.message(`Importé : ${partition.meta.titre}${sans}`, duree);
        } catch (err) {
            this.message(err.message || 'Impossible d\'ouvrir ce fichier', 6000);
        }
    }

    /**
     * « Exporter PDF » N'EXPORTE PLUS DIRECTEMENT : il ouvre l'aperçu (retour utilisateur : « me
     * montrer la mise en page avant d'enregistrer le PDF »). L'enregistrement se fait depuis la
     * fenêtre, au bouton « Enregistrer le PDF » — voir ouvrirApercuPdf et enregistrerPdf.
     * Le raccourci Ctrl+P passe par ici aussi : un aperçu que le clavier contournerait serait un
     * aperçu qu'on oublie d'avoir.
     */
    exporterPdf() { this.ouvrirApercuPdf(); }

    /** Les réglages de mise en page en vigueur, complétés par les valeurs d'origine. */
    _optionsPdf() {
        const o = {
            format: 'a4', marges: 'normales', mesuresParLigne: 0,
            interligne: BORNES_PDF.interligne.defaut,
            ecartSystemes: BORNES_PDF.ecartSystemes.defaut,
            echelleEnTete: BORNES_PDF.echelleEnTete.defaut,
            ...CONTENU_PDF, ...(this._pdf || {}),
        };
        // « COMME À L'ÉCRAN » EST LE CHOIX D'ORIGINE : le PDF suit la TAB seule et les diagrammes de l'écran, comme il l'a toujours fait. Mais on
        // écrit souvent en tablature seule pour donner ensuite la portée à un autre musicien : la feuille peut donc décider pour elle.
        return {
            ...o, contenuChoisi: o.contenu, diagrammesChoisis: o.diagrammes,
            avecPortee: o.contenu === 'ecran' ? !this.tabSeule : o.contenu !== 'tab', avecTab: o.contenu !== 'portee',
            diagrammes: o.diagrammes === 'ecran' ? this.diagrammes : o.diagrammes,
        };
    }

    /**
     * L'APERÇU AVANT EXPORT. Voir #fenetre-pdf dans index.html, qui porte le pourquoi.
     *
     * Les réglages sont RELUS du stockage à chaque ouverture plutôt que gardés en mémoire vive :
     * une fenêtre de mise en page dont les choix s'oublient au rechargement ferait refaire six
     * réglages à chaque session, pour un morceau qui n'a pas changé de longueur entre-temps.
     */
    ouvrirApercuPdf() {
        try { this._pdf = JSON.parse(localStorage.getItem(CLE_PDF)) || {}; }
        catch (err) { this._pdf = {}; }
        this._pdfPage = 0;

        const sel = (id) => document.getElementById(id);
        const o = this._optionsPdf();

        sel('pdf-format').innerHTML = Object.entries(FORMATS)
            .map(([id, f]) => `<option value="${id}"${id === o.format ? ' selected' : ''}>${f.nom}</option>`).join('');
        sel('pdf-marges').innerHTML = Object.entries(JEUX_MARGES)
            .map(([id, m]) => `<option value="${id}"${id === o.marges ? ' selected' : ''}>${m.nom}</option>`).join('');
        // « Auto » vaut 0 et non `null` dans la liste : la valeur d'un <option> est toujours une
        // chaîne, et `parseInt('') `donnerait NaN. preparerPdf retraduit 0 en `null` (mode glouton).
        sel('pdf-mesures-ligne').innerHTML = ['<option value="0">Auto</option>']
            .concat([1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option value="${n}">${n}</option>`)).join('');
        sel('pdf-mesures-ligne').value = String(o.mesuresParLigne || 0);

        for (const [id, cle] of [['pdf-interligne', 'interligne'], ['pdf-ecart', 'ecartSystemes'], ['pdf-titres', 'echelleEnTete']]) {
            const b = BORNES_PDF[cle], r = sel(id);
            r.min = b.min; r.max = b.max; r.step = b.pas; r.value = o[cle];
        }

        // CE QUI FIGURE. Une valeur inconnue (d'une autre version) retombe sur celle d'origine au lieu de laisser un menu vide.
        const listes = { 'pdf-chiffres': 'chiffres', 'pdf-contenu': 'contenu', 'pdf-diagrammes': 'diagrammes', 'pdf-numeros': 'numeros', 'pdf-orientation': 'orientation' };
        const bascules = { 'pdf-avec-titres': 'titres', 'pdf-avec-tempo': 'tempo', 'pdf-numeros-pages': 'numerosPages', 'pdf-partie-page': 'partieParPage' };
        const choisis = { ...o, contenu: o.contenuChoisi, diagrammes: o.diagrammesChoisis };
        for (const [id, cle] of Object.entries(listes)) { sel(id).value = choisis[cle]; if (!sel(id).value) sel(id).value = CONTENU_PDF[cle]; }
        for (const [id, cle] of Object.entries(bascules)) sel(id).setAttribute('aria-checked', String(!!choisis[cle]));
        const piste = this.editeur.partition.piste, clavier = piste.instrument === 'piano', parties = sectionsDe(this.editeur.partition).length;
        for (const id of ['ligne-pdf-contenu', 'ligne-pdf-chiffres']) sel(id).hidden = clavier;
        sel('ligne-pdf-diagrammes').hidden = piste.accordage.cordes.length !== 6;
        sel('pdf-partie-page').disabled = parties < 2;
        sel('pdf-aide-parties').textContent = parties < 2 ? 'Nomme d\'abord les parties : bouton « Annotation de section » (T) de la barre d\'outils.' : `${parties} parties dans ce morceau.`;

        const lire = () => {
            this._pdf = {
                ...Object.fromEntries(Object.entries(listes).map(([id, cle]) => [cle, sel(id).value])),
                ...Object.fromEntries(Object.entries(bascules).map(([id, cle]) => [cle, sel(id).getAttribute('aria-checked') === 'true'])),
                format: sel('pdf-format').value,
                marges: sel('pdf-marges').value,
                mesuresParLigne: parseInt(sel('pdf-mesures-ligne').value, 10) || 0,
                interligne: parseFloat(sel('pdf-interligne').value),
                ecartSystemes: parseFloat(sel('pdf-ecart').value),
                echelleEnTete: parseFloat(sel('pdf-titres').value),
            };
            localStorage.setItem(CLE_PDF, JSON.stringify(this._pdf));
            this.dessinerApercuPdf();
        };
        for (const id of ['pdf-format', 'pdf-marges', 'pdf-mesures-ligne', ...Object.keys(listes)]) sel(id).onchange = lire;
        for (const id of Object.keys(bascules)) sel(id).onclick = () => { sel(id).setAttribute('aria-checked', String(sel(id).getAttribute('aria-checked') !== 'true')); lire(); };
        // `input` et non `change` sur les curseurs : l'aperçu suit le doigt, c'est tout l'intérêt
        // d'un curseur ici — on cherche la valeur qui fait tomber une page, on ne la connaît pas
        // d'avance. Le redessin est un rendu SVG d'UNE page, pas du morceau entier.
        for (const id of ['pdf-interligne', 'pdf-ecart', 'pdf-titres']) sel(id).oninput = lire;

        sel('pdf-reinit').onclick = () => {
            localStorage.removeItem(CLE_PDF);
            this.ouvrirApercuPdf();   // se rouvre sur les valeurs d'origine, fenêtre déjà affichée
        };
        sel('pdf-page-prec').onclick = () => { this._pdfPage--; this.dessinerApercuPdf(); };
        sel('pdf-page-suiv').onclick = () => { this._pdfPage++; this.dessinerApercuPdf(); };
        sel('pdf-enregistrer').onclick = () => this.enregistrerPdf();

        this.dessinerApercuPdf();
        this.ouvrirFenetre('fenetre-pdf');
    }

    /**
     * Dessine LA page courante de l'aperçu, et met à jour le bilan.
     *
     * Le `page` passé au rendu est celui de preparerPdf, mais avec les dimensions de la FEUILLE et
     * non celles du contenu : la liste d'affichage vit dans un repère sans bord de page (elle
     * s'étend sur toute la hauteur du morceau), et c'est la pagination qui découpe. Le décalage
     * remonte la tranche voulue en haut de la feuille — exactement le calcul de construirePdf, à la
     * même ligne près.
     */
    dessinerApercuPdf() {
        const cible = document.getElementById('pdf-feuille');
        if (!cible) return;
        const o = this._optionsPdf();
        let prep;
        try {
            prep = preparerPdf(this.editeur.partition, o);
        } catch (err) {
            console.error(err);
            cible.innerHTML = '';
            document.getElementById('pdf-bilan').textContent = 'Aperçu indisponible';
            return;
        }
        const { page, feuilles, format, marges, hauteurEnTete } = prep;
        const n = Math.max(1, feuilles.length);
        this._pdfPage = Math.min(Math.max(0, this._pdfPage), n - 1);
        const feuille = feuilles[this._pdfPage];

        if (feuille) {
            cible.style.aspectRatio = `${format.largeur} / ${format.hauteur}`;     // une feuille couchée ne se dessine pas dans un cadre debout
            cible.innerHTML = rendreSvg({ ...page, largeur: format.largeur, hauteur: format.hauteur }, {
                systemesVisibles: feuille.systemes,
                decalage: { dx: marges.gauche, dy: marges.haut + (this._pdfPage === 0 ? hauteurEnTete : 0) - feuille.y0 },
                // La palette du PDF, pas celle de l'écran : papier blanc, encre noire. C'est un
                // aperçu d'IMPRESSION — le papier crème de l'écran y mentirait sur le résultat.
                palette: PALETTE_PDF,
            });
            // LE NUMÉRO DE PAGE AUSSI (mêmes place et taille que io/pdf.js#construirePdf) : son interrupteur ne changeait rien sous les yeux.
            if (n > 1 && o.numerosPages !== false) cible.querySelector('svg').insertAdjacentHTML('beforeend',
                `<text class="pdf-folio" x="${format.largeur / 2}" y="${format.hauteur - 8}" text-anchor="middle" font-family="Times New Roman, serif" font-size="3" fill="#827c72">${this._pdfPage + 1} / ${n}</text>`);
        } else {
            cible.innerHTML = '';
        }
        document.getElementById('pdf-compteur').textContent = `Page ${this._pdfPage + 1} / ${n}`;
        document.getElementById('pdf-page-prec').disabled = this._pdfPage === 0;
        document.getElementById('pdf-page-suiv').disabled = this._pdfPage >= n - 1;
        document.getElementById('pdf-valeur-interligne').textContent = o.interligne.toFixed(2) + ' mm';
        document.getElementById('pdf-valeur-ecart').textContent = o.ecartSystemes.toFixed(1);
        document.getElementById('pdf-valeur-titres').textContent = Math.round(o.echelleEnTete * 100) + ' %';
        const mesures = this.editeur.partition.mesures.length;
        document.getElementById('pdf-bilan').textContent =
            `${n} page${n > 1 ? 's' : ''} · ${mesures} mesure${mesures > 1 ? 's' : ''} · ${page.ancrages.systemes.length} portée${page.ancrages.systemes.length > 1 ? 's' : ''}`;
    }

    /** Enregistre le PDF avec les réglages de l'aperçu, puis referme la fenêtre. */
    async enregistrerPdf() {
        try {
            // LA PERMISSION SE DEMANDE ICI, AVANT LE RENDU, et l'ordre n'est pas indifférent : la
            // gravure d'un PDF passe plusieurs secondes dans jsPDF et Bravura, après quoi le
            // navigateur juge le geste expiré et n'affiche plus aucune demande. On retomberait alors
            // en silence dans Téléchargements alors qu'un dossier est configuré. C'est le deuxième
            // des trois pièges relevés par HarmoHub en posant cette couche.
            const racine = await preparerRangement({ demander: true });
            this.message('Génération du PDF…', 20000);
            const { nomFichier, nbPages, resultat } = await exporterPdf(this.editeur.partition, this._optionsPdf(), racine);
            this.fermerFenetres();
            this.message(`${messageEnregistrement(resultat, 'PDF')} (${nbPages} page${nbPages > 1 ? 's' : ''})`);
        } catch (err) {
            console.error(err);
            this.message('Échec de l\'export PDF : ' + err.message);
        }
    }

    /**
     * Affiche une fenêtre de CHOIX (voile+fenetre déjà dans index.html, boutons `[data-choix]`) et
     * résout à la valeur du bouton cliqué, ou `null` si fermée autrement (croix, clic sur le fond) —
     * un seul mécanisme pour les deux choix MIDI (export : un seul fichier/par partie ; import :
     * nouveau morceau/à la suite) plutôt que de le dupliquer. La fermeture GÉNÉRIQUE (voir
     * brancherInterface, fermerFenetres) reste câblée à côté et referme bien la fenêtre dans tous les
     * cas — mais elle ne sait rien de cette promesse, d'où les écouteurs posés ici en plus, qui la
     * résolvent à `null` par les mêmes deux portes (croix, fond).
     */
    choisirDans(idFenetre) {
        const fenetre = document.getElementById(idFenetre);
        fenetre.hidden = false;
        this._focusDansLaFenetre(fenetre);
        return new Promise((resolve) => {
            let repondu = false;
            const finir = (valeur) => {
                if (repondu) return;
                repondu = true;
                fenetre.hidden = true;
                this.el.zone.focus();
                resolve(valeur);
            };
            for (const b of fenetre.querySelectorAll('[data-choix]')) b.onclick = () => finir(b.dataset.choix);
            for (const b of fenetre.querySelectorAll('[data-fermer]')) b.addEventListener('click', () => finir(null), { once: true });
            fenetre.addEventListener('pointerdown', function surFond(e) {
                if (e.target !== fenetre) return;
                fenetre.removeEventListener('pointerdown', surFond);
                finir(null);
            });
        });
    }

    /**
     * DEMANDE LE RYTHME DU FICHIER À IMPORTER, et le mode d'import du même geste.
     *
     * UNE SEULE FENÊTRE POUR LES DEUX QUESTIONS (« remplace ou à la suite ? » et « binaire ou
     * ternaire ? ») : ce sont deux décisions sur le MÊME import, et les empiler en deux étapes
     * ferait un assistant là où il n'y a qu'un fichier à ouvrir. Le rythme se règle dans le corps de
     * la fenêtre, le mode reste au pied — c'est lui qui la referme.
     *
     * POURQUOI DEMANDER PLUTÔT QUE DEVINER. Un .mid ne porte AUCUNE notion de swing, seulement des
     * positions : des croches aux deux tiers du temps se lisent aussi bien en triolets écrits qu'en
     * croches droites jouées swing. Deux partitions pour la même musique, et seul le musicien sait
     * laquelle il veut lire — c'est ce que l'utilisateur proposait de nous dire. La détection
     * (io/midi.js#detecterRythme) ne fait que PRÉ-COCHER, et dit sur quoi elle s'appuie.
     *
     * @returns {Promise<boolean|null>} `true` si ternaire, `false` si binaire, `null` si annulé.
     *   Le mode d'import ('nouveau' | 'suite') est déposé dans `this._choixImportMidi`.
     */
    async demanderRythmeImport(analyse) {
        const detection = detecterRythme(analyse);
        let ternaire = detection.ternaire;
        const boutons = [...document.querySelectorAll('#segments-rythme-import [data-rythme]')];
        const note = document.getElementById('note-rythme-import');
        const peindre = () => {
            for (const b of boutons) {
                const choisi = (b.dataset.rythme === 'ternaire') === ternaire;
                b.classList.toggle('actif', choisi);
                b.setAttribute('aria-checked', String(choisi));
            }
        };
        // CE QUE LA DÉTECTION A VU, écrit en clair : c'est ce qui permet de la contredire en
        // connaissance de cause. Un « on a détecté du swing » sans chiffres ne se discute pas.
        note.textContent = detection.swing || detection.triolet
            ? (detection.ternaire
                ? `Swing détecté sur ${detection.swing} temps : les croches seront écrites droites, avec l'indication ternaire.`
                : `${detection.triolet ? `${detection.triolet} temps en triolets écrits. ` : ''}Le rythme du fichier sera écrit tel quel.`)
            : '';
        peindre();
        for (const b of boutons) {
            b.onclick = () => { ternaire = b.dataset.rythme === 'ternaire'; peindre(); };
        }
        const choix = await this.choisirDans('fenetre-choix-import-midi');
        this._choixImportMidi = choix;
        return choix == null ? null : ternaire;
    }

    /**
     * Popule puis affiche la fenêtre de choix de ZONE DE MANCHE à l'import MIDI (voir
     * io/midi.js#analyserZonesManche) : un bouton par zone PERTINENTE POUR CE FICHIER — jamais
     * une liste générique, une zone qu'aucune note du fichier n'atteint n'étant pas proposée —
     * plus l'échappatoire « Manche entier » toujours disponible en pied de fenêtre. Un
     * avertissement s'affiche en plus si des notes du fichier sont hors de portée de
     * l'instrument, quelle que soit la zone choisie (tropGraves/tropAigues) : rien à voir avec CE
     * choix, mais le bon moment pour le dire, avant que l'utilisateur ne décide d'une zone.
     * Renvoie, via choisirDans, `"{debut}-{fin}"`, `"tout"`, ou `null` si annulé.
     */
    choisirZoneManche(infosZones) {
        const conteneur = document.getElementById('liste-zones-manche');
        conteneur.innerHTML = '';
        for (const z of infosZones.zones) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn-neutre';
            b.dataset.choix = `${z.debut}-${z.fin}`;
            const debutTxt = z.debut === 0 ? 'Sillet' : `Case ${z.debut}`;
            b.textContent = `${debutTxt} → case ${z.fin} (${z.reachable}/${infosZones.totalNotes} note${infosZones.totalNotes > 1 ? 's' : ''})`;
            conteneur.appendChild(b);
        }
        const avertissement = document.getElementById('avertissement-zone-manche');
        const bits = [];
        if (infosZones.tropGraves) bits.push(`${infosZones.tropGraves} note${infosZones.tropGraves > 1 ? 's' : ''} trop grave${infosZones.tropGraves > 1 ? 's' : ''}`);
        if (infosZones.tropAigues) bits.push(`${infosZones.tropAigues} note${infosZones.tropAigues > 1 ? 's' : ''} trop aiguë${infosZones.tropAigues > 1 ? 's' : ''}`);
        const total = infosZones.tropGraves + infosZones.tropAigues;
        avertissement.hidden = bits.length === 0;
        avertissement.textContent = bits.length ? `⚠ ${bits.join(', ')} pour cet instrument : abandonnée${total > 1 ? 's' : ''} quelle que soit la zone choisie.` : '';
        return this.choisirDans('fenetre-zone-manche');
    }

    /**
     * Exporter en .mid — le format qu'un séquenceur, un DAW ou un logiciel de notation sait lire.
     * Un seul fichier directement s'il n'y a qu'une seule SECTION (voir model/score.js#sectionsDe) ;
     * sinon demande d'abord si on préfère un fichier PAR section (chacune sa propre timeline à 0),
     * comme HarmoHub — un standard .mid ne permettant pas de vraies coupures gérables indépendamment
     * DANS un seul fichier (seulement des repères, voir genererMidi), donc pas d'autre choix que
     * plusieurs fichiers pour qui doit gérer chaque partie séparément sans la redécouper à la main.
     */
    async exporterMidiFichier() {
        try {
            const sections = sectionsDe(this.editeur.partition);
            let parPartie = false;
            if (sections.length > 1) {
                const choix = await this.choisirDans('fenetre-choix-export-midi');
                if (choix == null) return;   // annulé
                parPartie = choix === 'partie';
            }
            // La racine est préparée UNE fois pour tout le lot : demander la permission à chaque
            // fichier d'une série ferait apparaître autant de demandes, et la deuxième arriverait de
            // toute façon hors geste.
            const racine = await preparerRangement({ demander: true });
            if (parPartie) {
                const { nombre, resultat } = await exporterMidiParPartie(this.editeur.partition, racine);
                this.message(messageEnregistrement(resultat, `${nombre} fichiers MIDI`));
            } else {
                const resultat = await exporterMidi(this.editeur.partition, racine);
                this.message(messageEnregistrement(resultat, 'Exporté'));
            }
        } catch (err) {
            console.error(err);
            this.message('Échec de l\'export MIDI : ' + err.message);
        }
    }

    /**
     * Exporter en MusicXML — la partition ÉCRITE, pour la rouvrir dans MuseScore, Finale, Sibelius,
     * Dorico ou Guitar Pro (voir io/musicxml.js, qui porte le détail de ce qui part et de ce qui ne
     * part pas). Pas de choix à faire ici, contrairement au MIDI : un fichier, le morceau entier.
     */
    async exporterMusicXMLFichier() {
        try {
            const resultat = await exporterMusicXML(this.editeur.partition);
            this.message(messageEnregistrement(resultat, 'Exporté'));
        } catch (err) {
            console.error(err);
            this.message('Échec de l\'export MusicXML : ' + err.message);
        }
    }

    /** Importer un .mid — dans l'instrument/accordage/capodastre ACTUELS : un fichier MIDI ne dit
     *  rien de la lutherie, ce sont les réglages déjà en place qui décident où poser les notes. */
    /**
     * Un fichier MIDI peut REMPLACER le morceau en cours (comme avant), ou s'y AJOUTER À LA SUITE,
     * comme une nouvelle partie annotée — sans toucher à ce qui existe déjà (retour utilisateur,
     * inspiré de HarmoHub qui, lui, décide seul selon que le morceau est vide ou non : ici, on
     * demande, dans les deux cas, lequel des deux est voulu).
     *
     * Sur guitare/basse (jamais piano, qui n'a pas de manche), une étape PRÉALABLE demande la ZONE
     * DE JEU voulue sur le manche — sillet-case 5, case 5-10, etc, voir
     * io/midi.js#analyserZonesManche/choisirZoneManche — pour une tablature jouable d'une seule
     * position plutôt que la case la plus basse n'importe où, qui peut faire sauter d'un bout à
     * l'autre du manche à chaque note. Sautée quand une seule zone (ou aucune) touche les notes du
     * fichier : rien à choisir dans ce cas, la contrainte ne changerait rien au résultat. Les notes
     * hors de portée de l'INSTRUMENT TOUT ENTIER (quelle que soit la zone) sont signalées à part.
     */
    async chargerFichierMidi(fichier) {
        try {
            const piste = this.editeur.partition.piste;
            const analyse = await analyserFichierMidi(fichier);

            let zone = null;
            let infosZones = null;
            if (piste.instrument !== 'piano') {
                infosZones = analyserZonesManche(analyse, piste.instrument, piste.accordage, piste.capo);
                if (infosZones.zones.length > 1) {
                    const choixZone = await this.choisirZoneManche(infosZones);
                    if (choixZone == null) return;   // annulé
                    if (choixZone !== 'tout') {
                        const [debut, fin] = choixZone.split('-').map(Number);
                        zone = { debut, fin };
                    }
                }
            }

            // LE RYTHME SE DEMANDE AVANT DE CONSTRUIRE, parce qu'il change tout ce qui suit : en
            // ternaire, les positions du fichier sont ramenées à l'écriture droite avant d'être
            // quantifiées (voir io/midi.js). La réponse est PRÉ-COCHÉE par détection — un .mid ne
            // porte aucune notion de swing, seul le musicien tranche, mais deviner juste la plupart
            // du temps épargne un clic à chaque import.
            const ternaire = await this.demanderRythmeImport(analyse);
            if (ternaire == null) return;   // annulé
            const { partition, abandonnees } = construirePartitionDepuisMidi(
                analyse, piste.instrument, piste.accordage, piste.capo, zone, ternaire);
            const choix = this._choixImportMidi;

            // Détail de CAUSE pour les notes abandonnées : hors de portée de l'instrument (aucune
            // zone n'y aurait rien changé) plutôt qu'exclues par la zone choisie — deux raisons très
            // différentes, la seconde attendue quand on restreint volontairement le manche.
            const detailHorsPortee = (() => {
                if (!infosZones) return '';
                const bits = [];
                if (infosZones.tropGraves) bits.push(`${infosZones.tropGraves} trop grave${infosZones.tropGraves > 1 ? 's' : ''}`);
                if (infosZones.tropAigues) bits.push(`${infosZones.tropAigues} trop aiguë${infosZones.tropAigues > 1 ? 's' : ''}`);
                return bits.length ? ` (${bits.join(', ')} pour l'instrument)` : '';
            })();

            // Seul le REMPLACEMENT écrase le morceau ; « à la suite » l'agrandit et ne perd rien,
            // donc rien à demander dans ce cas — un garde-fou qui se déclenche quand il n'y a rien à
            // perdre s'apprend à cliquer sans lire.
            if (choix !== 'suite' && !(await this.peutEcraserLeMorceau('Importer un fichier MIDI', { demanderVersion: true }))) return;
            this.arreter();
            if (choix === 'suite') {
                const tempoActuel = this.editeur.partition.meta.tempo;
                const titre = fichier.name.replace(/\.midi?$/i, '').trim().slice(0, 40) || 'Import';
                this.editeur.ajouterMesures(partition.mesures, titre);
                const parties = ['Ajouté à la suite du morceau'];
                if (abandonnees) parties.push(`${abandonnees} note${abandonnees > 1 ? 's' : ''} hors du manche abandonnée${abandonnees > 1 ? 's' : ''}${detailHorsPortee}`);
                // Le morceau en cours garde SON tempo (jamais celui, différent, d'un fichier qui vient
                // s'ajouter) — mais le dire vaut mieux qu'un silence qui laisserait deviner pourquoi la
                // nouvelle partie ne « sonne » pas à la vitesse attendue.
                if (Math.round(partition.meta.tempo) !== Math.round(tempoActuel)) {
                    parties.push(`fichier à ${Math.round(partition.meta.tempo)} BPM, morceau conservé à ${Math.round(tempoActuel)} BPM`);
                }
                this.message(parties.join(' · '), parties.length > 1 ? 6000 : undefined);
            } else {
                this.editeur.remplacer(partition);
                this.message(abandonnees
                    ? `Importé (${abandonnees} note${abandonnees > 1 ? 's' : ''} hors du manche abandonnée${abandonnees > 1 ? 's' : ''}${detailHorsPortee})`
                    : `Importé : ${partition.meta.titre}`, abandonnees ? 6000 : undefined);
            }
        } catch (err) {
            // Un fichier illisible est une entrée UTILISATEUR malvenue, pas un bug applicatif — comme
            // chargerFichier (.json) juste au-dessus, aucun console.error : le message suffit.
            this.message(err.message || 'Impossible d\'ouvrir ce fichier MIDI');
        }
    }

    /**
     * LE GARDE-FOU, EN UN SEUL ENDROIT — devant chaque geste qui ÉCRASE le morceau en cours.
     *
     * TROIS GESTES LE FONT, et aucun n'avertissait de la même façon : « Nouveau » posait un
     * `confirm()` natif, « Ouvrir » un .json et « Importer » un .mid en remplacement ne posaient rien
     * du tout. Retour utilisateur : « mise en place de pop-ups à la fermeture pour demander la
     * sauvegarde ou pour confirmer la fermeture ».
     *
     * CE QUI PEUT VRAIMENT SE PERDRE, et c'est ce qui décide du texte affiché. Le brouillon s'écrit
     * tout seul dans le navigateur (voir planifierBrouillon) : un rechargement accidentel ne coûte
     * rien, et c'est déjà le cas. Mais il n'y a qu'UN brouillon, écrasé par le morceau suivant — donc
     * le seul enregistrement qui SURVIVE à « Nouveau », à un changement de navigateur ou à un vidage
     * des données du site, c'est le fichier .json exporté. La question posée est donc « exporter
     * d'abord ? », pas « enregistrer ? » : l'enregistrement, lui, a déjà eu lieu.
     *
     * TROIS CHOIX, ce qu'aucun `confirm()` ne sait dire (deux boutons, libellés figés) — c'est
     * l'autre raison d'avoir un dialogue maison, au-delà de son aspect.
     *
     * @returns {Promise<boolean>} vrai si l'appelant peut continuer.
     */
    async peutEcraserLeMorceau(intitule, { demanderVersion = false } = {}) {
        // Rien à perdre : aucune modification depuis le dernier export (ou depuis l'ouverture).
        // ON ARCHIVE QUAND MÊME au passage : « rien à perdre » veut dire « le fichier existe »,
        // pas « ce morceau n'intéresse plus personne » — et retrouver un état dans la liste des
        // versions coûte moins qu'aller rechercher le .json dans un dossier de téléchargements.
        // RANGÉ DANS « MES MORCEAUX » : rien n'est perdu, donc rien à demander. La question ci-dessous ne reste que là où ce rangement est
        // impossible (navigation privée, stockage refusé) — un avertissement qui sort quand tout va bien s'apprend à cliquer sans lire.
        // `etapesDocument()` ET NON `peutAnnuler()` : depuis que la bande de boucle est annulable,
        // l'historique peut contenir des étapes qui n'ont touché à AUCUNE note (voir
        // Editeur.memoriserAnnexe). Poser une barre orange ne doit pas faire réclamer un
        // enregistrement — elle n'est même pas enregistrée dans le fichier.
        if (this.editeur.etapesDocument() === 0 || this.travailExporte || this.nuageAJour() || await this.rangerOuverts()) {
            return this._archiverAvantRemplacement(demanderVersion);
        }
        const choix = await demander({
            titre: intitule,
            // LE FORMAT EST DIT DANS LE TEXTE, pas dans le libellé du bouton : « Exporter en JSON
            // puis continuer » faisait passer les trois boutons à la ligne (mesuré), et le .json est
            // de toute façon le seul export qui ROUVRE le morceau — la phrase est le bon endroit
            // pour l'expliquer, le bouton celui pour agir.
            texte: 'La tablature en cours n\'a pas été exportée. Le brouillon du navigateur sera '
                 + 'remplacé par le nouveau morceau : sans un fichier .json, ce travail sera perdu.',
            boutons: [
                { cle: 'annuler', libelle: 'Annuler' },
                { cle: 'sans', libelle: 'Continuer sans exporter', style: 'danger' },
                { cle: 'exporter', libelle: 'Exporter puis continuer', style: 'plein' },
            ],
        });
        // `await` ET NON UN APPEL LÂCHÉ : « Exporter puis continuer » le dit dans son libellé, et
        // depuis que l'export peut ÉCRIRE DANS UN DOSSIER (donc demander une permission et attendre
        // le disque), le remplacement partait avant que le fichier n'existe. L'ordre était déjà
        // discutable avec un simple téléchargement ; il devient faux ici.
        if (choix === 'exporter') { await this.exporterJson(); return this._archiverAvantRemplacement(demanderVersion); }
        if (choix !== 'sans') return false;
        return this._archiverAvantRemplacement(demanderVersion);
    }

    /**
     * Range le morceau en cours dans l'historique juste avant qu'il soit remplacé, en posant au
     * besoin LA question de l'utilisateur : « au moment d'un import, me demander si je veux écraser
     * la version précédente. »
     *
     * POURQUOI LA QUESTION N'EST POSÉE QU'AUX IMPORTS (`demanderVersion`), et pas devant « Nouvelle
     * tablature » ni devant la restauration d'une version : c'est littéralement ce qui a été demandé,
     * et la friction doit rester proportionnée. Importer plusieurs fois de suite le même fichier
     * retouché ailleurs est le cas où la liste gonfle pour rien — c'est là que le choix sert.
     *
     * ET SEULEMENT S'IL Y A DÉJÀ QUELQUE CHOSE À ÉCRASER : sans version enregistrée, la question
     * n'aurait pas de réponse utile. Une question dont une seule réponse a du sens n'est pas une
     * question, c'est une étape de plus.
     *
     * @returns {Promise<boolean>} faux seulement si l'utilisateur annule ICI — l'appelant renonce
     *   alors au remplacement, comme s'il avait annulé le garde-fou précédent.
     */
    async _archiverAvantRemplacement(demanderVersion) {
        if (!this.versionsActives) return true;
        const versions = lireVersions();
        if (!demanderVersion || versions.length === 0) { this._archiverVersion(); return true; }
        const choix = await demander({
            titre: 'Historique des versions',
            texte: `Le morceau en cours va être mis de côté. La version la plus récente de `
                 + `l'historique date de ${daterVersion(versions[0].date)}`
                 + `${versions[0].titre ? ` (« ${versions[0].titre} »)` : ''}.`,
            boutons: [
                { cle: 'annuler', libelle: 'Annuler' },
                { cle: 'ecraser', libelle: 'Écraser la précédente' },
                { cle: 'garder', libelle: 'Garder les deux', style: 'plein' },
            ],
        });
        if (choix === 'annuler' || choix === null) return false;
        this._archiverVersion({ ecraserDerniere: choix === 'ecraser' });
        return true;
    }

    async nouveau() {
        if (!(await this.peutEcraserLeMorceau('Nouvelle tablature'))) return;
        this.arreter();
        this.editeur.remplacer(partitionNeuve(this.editeur.partition.piste.instrument));
        this.message('Nouvelle tablature');
    }

    // ==========================================================================================
    // Brouillon local
    // ==========================================================================================

    /**
     * Sauvegarde automatique dans le navigateur. Ce n'est PAS un système de fichiers : un seul
     * brouillon, écrasé à chaque changement, qui existe pour qu'un rechargement accidentel ne coûte
     * pas une heure de travail. L'enregistrement durable reste le .json, explicite et exportable.
     */
    planifierBrouillon() {
        clearTimeout(this._minuterieBrouillon);
        this._minuterieBrouillon = setTimeout(() => {
            this._minuterieBrouillon = null;
            const enEchecAvant = this._brouillonEnEchec;
            // UNE SEULE FOIS par panne : l'échec se répète à chaque frappe, et un message à chaque frappe empêcherait d'écrire.
            // Mais se taire laissait travailler une heure sur un morceau que plus rien n'enregistrait.
            this.rangerOuverts();
            if (this._ecrireBrouillon() && !enEchecAvant) this.message(stockageInterdit
                ? 'Ce navigateur interdit l\'enregistrement : rien ne sera gardé à la fermeture. Fichiers > Exporter pour garder ton travail.'
                : 'Le navigateur n\'a plus de place : ton travail n\'est PLUS enregistré tout seul. Fichiers > Exporter pour le garder.', 12000);
        }, 700);
    }

    _oublierMinuterie() { clearTimeout(this._minuterieBrouillon); this._minuterieBrouillon = null; }

    /**
     * ON S'EN VA : écrire maintenant ce qui attendait la minuterie, sinon la dernière frappe est perdue. SEULEMENT si elle
     * attendait — sans changement en attente, la page qui part ne doit rien écrire (voir la note en bas de ce fichier).
     */
    ecrireAvantDePartir() {
        if (this._minuterieBrouillon == null || !this._brouillonLu) return;
        this._oublierMinuterie();
        this._ecrireBrouillon();
        this.rangerOuverts();      // peut ne pas aboutir si la page se ferme : le brouillon, lui, est écrit, et le rangement se refait à l'ouverture
    }

    /** Un brouillon illisible est DÉPLACÉ, pas recopié : deux exemplaires ne tiendraient pas toujours dans le stockage. */
    _mettreBrouillonDeCote() {
        let brut = null;
        try {
            brut = localStorage.getItem(CLE_BROUILLON);
            if (!brut) return;
            localStorage.removeItem(CLE_BROUILLON);
            localStorage.setItem(CLE_BROUILLON_ABIME, brut);
        } catch (e) {
            try { if (brut) localStorage.setItem(CLE_BROUILLON, brut); } catch (e2) { /* plus rien à tenter */ }
            return;
        }
        this._messageDepart = 'Ton dernier travail n\'a pas pu être relu. Il est mis de côté : Réglages > Fichiers pour le télécharger.';
    }

    /** La ligne « Travail illisible mis de côté » n'existe que s'il y en a un. */
    rafraichirBrouillonAbime() {
        let present = false;
        try { present = !!localStorage.getItem(CLE_BROUILLON_ABIME); } catch (e) { /* stockage refusé */ }
        document.getElementById('ligne-brouillon-abime').hidden = !present;
    }

    restaurerBrouillon() {
        // LE BROUILLON EST LU AVANT D'ÊTRE RÉÉCRIT, et ce drapeau le garantit. Défaut trouvé par le
        // banc des onglets : l'écriture posée sur `visibilitychange` (voir le bas de ce fichier)
        // pouvait partir AVANT cette lecture — un rechargement fait passer la page par `hidden`, et
        // l'application écrivait alors son état par défaut PAR-DESSUS le brouillon qu'elle s'apprêtait
        // à relire. Un brouillon d'avant les onglets était détruit au premier rechargement, en
        // silence, et c'est exactement le travail que ce mécanisme existe pour sauver.
        this._brouillonLu = true;
        try {
            const brut = localStorage.getItem(CLE_BROUILLON);
            if (!brut) return;
            // Passe par `normaliser` (via `remplacer`), PAS une simple assignation : un brouillon
            // écrit par une version antérieure du format (l'ancien tableau plat `evenements`, par
            // exemple) planterait sinon `mettreEnPage` au premier accès à `mesure.voix`, en silence —
            // écran noir au démarrage, rien dans la console qui pointe vers la vraie cause.
            const lu = JSON.parse(brut);
            // DEUX FORMATS À LIRE. Un brouillon d'avant les onglets est une PARTITION nue (elle a des
            // `mesures`) ; depuis, c'est `{ v: 2, actif, onglets: [...] }`. On reconnaît l'ancien par
            // sa forme plutôt que par un numéro de version qu'il ne porte pas — et un utilisateur qui
            // met l'application à jour retrouve son travail au lieu d'un morceau vide.
            const partitions = Array.isArray(lu?.onglets) && lu.onglets.length ? lu.onglets : [lu];
            this.onglets = partitions.map(() => ({ etat: null }));
            this.ongletActif = Math.max(0, Math.min(partitions.length - 1, Number(lu?.actif) || 0));
            // Chaque onglet passe par `normaliser` (via `remplacer`), PAS une simple assignation :
            // voir la note ci-dessus — c'est ce qui protège de l'écran noir sur un format antérieur.
            partitions.forEach((p, i) => {
                if (i === this.ongletActif) return;
                this.editeur.remplacer(p);
                this.onglets[i].etat = {
                    partition: this.editeur.partition,
                    curseur: { mesure: 0, voix: 0, evenement: 0, corde: 0 },
                    passe: [], futur: [], boucle: null,
                };
            });
            this.editeur.remplacer(partitions[this.ongletActif]);
            // CE QU'ON VIENT DE RESTAURER EST « CONNU ICI » : sans quoi fermer un onglet restauré le
            // ferait revenir, la fusion le prenant pour le morceau d'une autre fenêtre.
            for (const p of partitions) this._connusIci.add(this._cleMorceau(p));
            // Deux empreintes : telle qu'écrite, et telle que relue (un vieux brouillon est réparé en passant).
            for (const p of partitions) this._noterVu(p);
            for (const p of this.partitionsParOnglet()) this._noterVu(p);
        } catch (err) {
            // Brouillon illisible : on repart d'une partition neuve, sans rien dire — mais l'état des
            // onglets doit redevenir cohérent, sans quoi la barre montrerait des onglets qui ne
            // portent rien.
            this.onglets = [{ etat: null }];
            this.ongletActif = 0;
            // …et le texte illisible est GARDÉ : la première frappe écrivait par-dessus, sans aucune chance de le récupérer.
            this._mettreBrouillonDeCote();
        }
    }

    // ==========================================================================================
    // Onglets — plusieurs morceaux ouverts à la fois (voir ui/onglets.js)
    // ==========================================================================================

    /**
     * Range l'état de l'éditeur dans l'onglet actif, avant de passer à un autre.
     *
     * TOUT CE QUI APPARTIENT AU DOCUMENT, et rien d'autre : la partition, le curseur, les deux piles
     * d'annulation, et la boucle de lecture (qui désigne des mesures de CE morceau — voir
     * Lecteur.reancrerBoucle). Restent délibérément COMMUNS à tous les onglets :
     *   - la DURÉE COURANTE de la palette : c'est un réglage de main, pas une propriété du morceau ;
     *     avoir à rechoisir « croche » en changeant d'onglet serait une friction sans raison.
     *   - le PRESSE-PAPIER de mesure : c'est précisément ce qui rend les onglets utiles pour
     *     « comparer des versions » — copier une mesure ici, la coller là. Le vider au changement
     *     d'onglet supprimerait le seul geste qui traverse les deux.
     */
    _recolterOngletActif() {
        const o = this.onglets[this.ongletActif];
        if (!o) return;
        o.etat = {
            partition: this.editeur.partition,
            curseur: { ...this.editeur.curseur },
            passe: this.editeur.passe.slice(),
            futur: this.editeur.futur.slice(),
            boucle: this.lecteur.instantaneBoucle(),
        };
    }

    /**
     * Installe l'onglet `i` dans l'éditeur, et le déclare actif. Son état stocké est REMIS À NULL :
     * la vérité repart dans l'éditeur, et il n'y a jamais deux copies vivantes du même document.
     *
     * `prevenir('document')` en fin de course fait tout le reste — redessin, réglages, boucle
     * ré-ancrée, brouillon — par le chemin que prend déjà l'ouverture d'un fichier. Rien de
     * particulier à un changement d'onglet, donc rien de plus à maintenir.
     */
    _installerOnglet(i) {
        const o = this.onglets[i];
        if (!o) return;
        this.ongletActif = i;
        if (o.etat) {
            this.editeur.partition = o.etat.partition;
            this.editeur.curseur = { ...o.etat.curseur };
            this.editeur.passe = o.etat.passe;
            this.editeur.futur = o.etat.futur;
            this.editeur._dernierChiffre = null;
            this.lecteur.restaurerBoucle(o.etat.partition, o.etat.boucle);
        }
        o.etat = null;
        this.editeur.corrigerCurseur();
        this.editeur.prevenir('document');
    }

    /** Les intitulés, dans l'ordre : celui de l'éditeur pour l'onglet actif, celui de l'état rangé
     *  pour les autres. Un seul endroit qui sait où chercher, pour les deux cas. */
    titresOnglets() {
        return this.onglets.map((o, i) => titreOnglet(i === this.ongletActif ? this.editeur.partition : o.etat?.partition));
    }

    rafraichirOnglets() {
        if (!this.el.barreOnglets) return;
        rendreOnglets(this.el.barreOnglets, { titres: this.titresOnglets(), actif: this.ongletActif }, {
            surActiver: (i) => this.activerOnglet(i),
            surFermer: (i) => this.fermerOnglet(i),
            surNouveau: () => this.nouvelOnglet(),
            surMenu: (i, point, renommer) => this.menuOnglet(i, point, renommer),
            // L'IDENTITÉ EST PRISE AU DÉBUT : pendant qu'on tape, le nuage peut fermer un onglet et décaler les numéros.
            renommeur: (i) => { const id = idNuage(this.partitionsParOnglet()[i]); return async (titre) => { if (titre) await this.renommerMorceau(id, titre); this.rafraichirOnglets(); this.el.zone.focus(); }; },
        });
    }

    /**
     * Change d'onglet. LA LECTURE S'ARRÊTE : le transport est programmé depuis le morceau qu'on
     * quitte (voir Lecteur.programmer), et le laisser courir ferait entendre l'ancien pendant qu'on
     * regarde le nouveau. Un arrêt franc vaut mieux qu'une reprogrammation muette à un endroit qui
     * n'a aucun sens dans l'autre morceau.
     */
    activerOnglet(i) {
        if (i === this.ongletActif || !this.onglets[i]) return;
        this.arreter();
        this._recolterOngletActif();
        this._installerOnglet(i);
    }

    /** Le tempo tel qu'on le lit : dans SA figure (« noire pointée = 60 »), alors que le morceau le garde à la noire. */
    rafraichirTempo() {
        const meta = this.editeur.partition.meta, u = uniteTempo(meta), b = document.getElementById('btn-unite-tempo');
        this.el.tempo.value = tempoAffiche(meta);
        this.el.tempo.min = Math.ceil(20 / u.noires); this.el.tempo.max = Math.floor(400 / u.noires);
        b.textContent = u === UNITES_TEMPO.noire ? 'Tempo' : `${u.nom} =`;
    }
    tempoSaisi() { const v = parseInt(this.el.tempo.value, 10); return Number.isFinite(v) ? v * uniteTempo(this.editeur.partition.meta).noires : NaN; }
    /**
     * OÙ OUVRIR UNE QUESTION QUI PORTE SUR LA NOTE : sous la case du curseur, si elle est à l'écran. Un bouton de la barre l'ouvrirait loin de
     * la mesure dont elle parle. Hors de vue : au milieu de la partition.
     */
    ancreDeLaNote() {
        const c = [...this.el.feuille.querySelectorAll('rect')].find((x) => /--curseur\)/.test(x.getAttribute('fill') || x.style.fill)), z = this.el.zone.getBoundingClientRect(), b = c?.getBoundingClientRect();
        if (b && b.left >= z.left && b.right <= z.right && b.top >= z.top && b.bottom <= z.bottom) return { x: b.left, y: b.bottom, getBoundingClientRect: () => b };
        return { x: z.left + z.width / 2 - 150, y: z.top + z.height / 3 };
    }
    choisirNolet() { panneauNolet(this, this.ancreDeLaNote()); }

    /** Réglages > Morceau, « Prochains morceaux » : lu à l'ouverture, écrit à chaque changement. */
    brancherNouveauMorceau() {
        const q = (n) => document.getElementById('neuf-' + n), champs = ['instrument', 'signature', 'tempo', 'mesures', 'artiste'];
        for (const [id, i] of Object.entries(INSTRUMENTS)) q('instrument').add(new Option(i.nom, id));
        for (const [nom, liste] of FAMILLES_SIGNATURES) { const g = document.createElement('optgroup'); g.label = nom; for (const t of liste) g.append(new Option(nomDeSignature(lireSignature(t)))); q('signature').append(g); }
        const montrer = () => { const v = valeursDuNeuf(); for (const n of champs) q(n).value = v[n]; };
        for (const n of champs) q(n).addEventListener('change', () => {
            try { localStorage.setItem(CLE_NEUF, JSON.stringify({ instrument: q('instrument').value, signature: q('signature').value, tempo: parseInt(q('tempo').value, 10), mesures: parseInt(q('mesures').value, 10), artiste: q('artiste').value.trim() })); }
            catch (e) { this.message('Ce navigateur ne retient pas les réglages'); }
            montrer();          // une valeur hors bornes revient corrigée sous les yeux
        });
        montrer();
    }

    /** DES FICHIERS LÂCHÉS SUR LA FENÊTRE s'importent, comme partout. Sans ça, le navigateur quittait TabHub pour afficher le .json. */
    brancherDepot() {
        const fichiers = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
        window.addEventListener('dragover', (e) => { if (!fichiers(e)) return; e.preventDefault(); document.body.classList.add('depot'); });
        window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('depot'); });
        window.addEventListener('drop', (e) => {
            if (!fichiers(e)) return;
            e.preventDefault(); document.body.classList.remove('depot');
            const l = [...e.dataTransfer.files];
            if (l.length) { this.fermerFenetres(); this.importer(l); }
        });
    }

    /** Un onglet de plus, sur un morceau neuf, et on s'y place — comme un « Nouveau » qui ne
     *  remplacerait rien. C'est pourquoi il ne passe PAS par le garde-fou d'écrasement : il n'écrase
     *  précisément rien (voir peutEcraserLeMorceau, qui protège le contraire). */
    nouvelOnglet() {
        this.ouvrirDansNouvelOnglet(partitionNeuve(this.editeur.partition.piste.instrument));
    }

    /** Un onglet de plus, sur CE morceau (nouvelOnglet y met un morceau neuf ; le nuage, un morceau reçu). */
    ouvrirDansNouvelOnglet(partition) {
        this.arreter();
        this._recolterOngletActif();
        this.onglets.push({ etat: null });
        this.editeur.remplacer(partition);
        this.ongletActif = this.onglets.length - 1;
        // `remplacer` a déjà prévenu, mais AVANT que `ongletActif` ne bouge : la barre montrerait
        // encore l'ancien onglet comme actif. On redessine donc une fois de plus, ici.
        this.lecteur.retirerBoucle();
        this.rafraichirOnglets();
        this.dessiner();
        this.planifierBrouillon();
    }

    /**
     * Ferme un onglet — avec le MÊME garde-fou que tout ce qui fait disparaître un morceau (voir
     * peutEcraserLeMorceau) : fermer, c'est écraser, simplement d'un autre geste.
     *
     * JAMAIS LE DERNIER : il y a toujours un morceau ouvert, comme il y a toujours au moins une
     * mesure (voir supprimerMesure). La croix ne s'affiche d'ailleurs pas dans ce cas.
     */
    /** LE CLIC DROIT SUR UN ONGLET : ce que tous les logiciels à onglets y mettent, et les gestes de « Mes morceaux » sur ce morceau-là. */
    menuOnglet(i, point, renommer) {
        const p = this.partitionsParOnglet()[i], id = p && idNuage(p), plusieurs = this.onglets.length > 1;
        if (!id) return;
        // PAR IDENTITÉ, jamais par numéro : le nuage peut fermer un onglet pendant que le menu est ouvert, et décaler les suivants.
        const ici = () => this.partitionsParOnglet().findIndex((x) => idNuage(x) === id), titre = this.titresOnglets()[i];
        this._menuOnglet ??= creerMenu(document.getElementById('menu-morceau'), (panneau, ancre) => this._positionnerPanneau(panneau, ancre));
        this._menuOnglet.ouvrir(point, [
            { texte: 'Renommer', faire: renommer },
            { texte: 'Dupliquer', faire: async () => { await this.rangerOuverts(); await this.dupliquerMorceau(id, { ouvrir: true }); } },
            { texte: 'Exporter en .json', faire: async () => { const x = await this._contenuMorceau(id); if (x) this.message(messageEnregistrement(await enregistrerPartition(x), 'Morceau')); } },
            null,
            ...(plusieurs ? [{ texte: 'Fermer', faire: () => this.fermerOnglet(ici()) }, { texte: 'Fermer les autres onglets', faire: () => this.fermerAutresOnglets(id) }] : []),
            { texte: 'Nouvel onglet', faire: () => this.nouvelOnglet() },
            null,
            { texte: 'Supprimer ce morceau', danger: true, faire: () => this.supprimerMorceaux([{ id, titre }]) },
        ], () => this.el.zone.focus());
    }

    async fermerAutresOnglets(id) {
        for (;;) {
            const k = this.partitionsParOnglet().findIndex((p) => idNuage(p) !== id), avant = this.onglets.length;
            if (k < 0 || avant <= 1) break;
            await this.fermerOnglet(k);
            if (this.onglets.length === avant) return;          // la question a été refusée : on s'arrête sur celui-là
        }
        this.activerOnglet(this.partitionsParOnglet().findIndex((p) => idNuage(p) === id));
    }

    async fermerOnglet(i) {
        if (this.onglets.length <= 1 || !this.onglets[i]) return;
        this.arreter();
        // ON S'Y PLACE D'ABORD, et ce n'est pas un détail de mise en œuvre.
        //
        // `peutEcraserLeMorceau` inspecte le morceau ACTIF (son historique d'annulation, voir
        // `peutAnnuler`) et c'est lui qu'il archive dans les versions. Appelé sur un onglet d'à côté,
        // il aurait donc posé sa question à propos du mauvais document, et archivé le mauvais aussi.
        // Basculer dessus rend le garde-fou juste par construction — et montre à l'utilisateur ce
        // qu'il est sur le point de perdre, ce qui est précisément ce qu'on attend d'un avertissement.
        //
        // Si le garde-fou refuse, on reste donc sur cet onglet-là : on regarde celui qu'on a voulu
        // fermer, ce qui est cohérent avec le geste qu'on vient d'interrompre.
        if (i !== this.ongletActif) this.activerOnglet(i);
        const titre = this.titresOnglets()[i];
        if (!(await this.peutEcraserLeMorceau(`Fermer l'onglet « ${titre} »`))) return;
        // Le voisin de GAUCHE, ou celui de droite s'il n'y en a pas à gauche — jamais un saut à
        // l'autre bout de la barre.
        this.onglets.splice(i, 1);
        this._installerOnglet(Math.max(0, i - 1));
        this.planifierBrouillon();
    }

    // ==========================================================================================
    // Mes morceaux — la bibliothèque (io/bibliotheque.js) et sa fenêtre (ui/morceaux.js)
    // ==========================================================================================

    _empreinteMorceau(p) { return globalThis.Nuage ? globalThis.Nuage.empreinteTexte(empreintePourNuage(p)) : empreintePourNuage(p); }

    /**
     * Range UN morceau dans la bibliothèque, s'il a changé. MÊME EMPREINTE QUE LE NUAGE : c'est ce qui dit, morceau fermé compris, si
     * la dernière version y est déjà (voir _preparerAttente).
     * @returns {Promise<boolean>} vrai s'il est en sécurité (rangé à l'instant, ou déjà rangé à l'identique).
     */
    async _rangerPartition(p) {
        const id = idNuage(p), avant = this.bibliotheque.fiche(id);
        if (!this.bibliotheque.disponible() || !id) return false;
        if (this.partitionVierge(p) && !avant) return true;           // une page blanche n'est pas un morceau : rien à garder, rien à perdre
        const h = this._empreinteMorceau(p);
        if (avant && avant.h === h && !avant.supprimeLe) { this._rangesIci.add(id); return true; }
        // UN AUTRE CONTENU, VENU D'AILLEURS (un vieux .json rouvert, par exemple) : celui de la bibliothèque passe dans les versions précédentes.
        if (avant && avant.h !== h && !this._rangesIci.has(id) && this.versionsActives) { const vieux = await this.bibliotheque.lire(id); if (vieux) archiver(vieux); }
        this._rangesIci.add(id);
        let notes = 0; for (const e of aplatir(p)) notes += e.ref.silence ? 0 : e.ref.notes.length;
        return this.bibliotheque.ranger({ id, titre: p.meta.titre || 'Sans titre', artiste: p.meta.artiste || '', instrument: p.piste.instrument,
            mesures: p.mesures.length, notes, maj: avant?.h === h ? avant.maj : Date.now(), h, supprimeLe: null }, p);
    }

    /** Range tous les morceaux ouverts. Vrai seulement si TOUS sont en sécurité. */
    async rangerOuverts() {
        if (!this.bibliotheque?.disponible()) return false;
        const faits = await Promise.all(this.partitionsOuvertes().map((p) => this._rangerPartition(p)));
        this.fenetreMorceaux?.rafraichir();
        return faits.every(Boolean);
    }

    /** Ce morceau rangé ici a-t-il une version que le nuage n'a pas ? */
    _pasEncoreAuNuage(fiche) { return this.nuage?.connu(fiche.id)?.h !== fiche.h; }

    /**
     * LES MORCEAUX FERMÉS AVANT D'AVOIR PU PARTIR (écrits hors ligne, renommés sans être ouverts…). Le moteur du nuage ne regarde que ce
     * qu'on lui liste, sans attendre : leur contenu est donc lu d'avance, ici, et seulement pour ceux-là.
     */
    async _preparerAttente() {
        if (!this.nuage?.etat().connecte || !this.bibliotheque.disponible()) return;
        const ouverts = new Set(this.partitionsOuvertes().map(idNuage));
        for (const f of this.bibliotheque.fiches()) {
            if (f.supprimeLe || ouverts.has(f.id) || !this._pasEncoreAuNuage(f)) { this._attente.delete(f.id); continue; }
            const p = await this.bibliotheque.lire(f.id);
            if (p) this._attente.set(f.id, p);
        }
        if (this._attente.size) this.nuage.changement();
    }

    _fermesEnAttente() {
        const ouverts = new Set(this.partitionsOuvertes().map(idNuage)), liste = [];
        for (const [id, p] of this._attente) {
            const f = this.bibliotheque.fiche(id);
            if (ouverts.has(id) || !f || f.supprimeLe || !this._pasEncoreAuNuage(f)) { this._attente.delete(id); continue; }
            liste.push({ id, titre: p.meta.titre || 'Sans titre', donnees: p });
        }
        return liste;
    }

    /** Tout ce que la fenêtre montre : ce que l'appareil a rangé, ce que le nuage contient, ce qui est ouvert. */
    morceauxConnus() {
        const parId = new Map();
        for (const f of this.bibliotheque.fiches()) parId.set(f.id, { ...f, local: true, supprime: !!f.supprimeLe, maj: f.supprimeLe || f.maj });
        for (const c of (this.nuage?.etat().connecte ? this.nuage.catalogue() : [])) {
            const ici = parId.get(c.id);
            if (!ici) { parId.set(c.id, { id: c.id, titre: c.titre || 'Sans titre', maj: c.maj, local: false, supprime: c.supprime }); continue; }
            if (this._pasEncoreAuNuage(this.bibliotheque.fiche(c.id))) continue;          // la version d'ici est la plus neuve
            if (c.maj !== this.nuage.connu(c.id).base) { ici.titre = c.titre || ici.titre; ici.maj = c.maj; }
            ici.supprime = ici.supprime || c.supprime;
        }
        for (const p of this.partitionsOuvertes()) {
            const id = idNuage(p), deja = parId.get(id);
            if (!deja && this.partitionVierge(p)) continue;
            parId.set(id, { ...(deja || { id, maj: Date.now() }), titre: p.meta.titre || 'Sans titre', artiste: p.meta.artiste, instrument: p.piste.instrument,
                mesures: p.mesures.length, local: true, supprime: false, ouvert: true });
        }
        return [...parId.values()].map((e) => ({ ...e, dossier: this.rangement.dossierDe(e.id) }));
    }

    async ouvrirMorceaux({ accueil = false } = {}) {
        this._accueilMorceaux = accueil;       // ouverte TOUTE SEULE sur un appareil vide : elle dit pourquoi (voir surCatalogueNuage)
        this.ouvrirFenetre('fenetre-morceaux');
        this.fenetreMorceaux.ouvrir();
        await this.bibliotheque.charger();        // une autre fenêtre de l'application a pu y ranger quelque chose
        await this.rangerOuverts();
        this.fenetreMorceaux.rafraichir();
    }

    /** Le contenu d'un morceau, le plus récent des deux : celui du nuage s'il a changé ailleurs, sinon celui de l'appareil. */
    async _contenuMorceau(id) {
        const ouvert = this.partitionsOuvertes().find((p) => idNuage(p) === id);
        if (ouvert) return ouvert;
        if (this._nuagePlusNeuf(id)) { try { const d = await this.nuage.lireDistant(id); if (d) return normaliser(d); } catch (e) { /* réseau : la copie d'ici fera l'affaire */ } }
        const ici = await this.bibliotheque.lire(id);
        return ici ? normaliser(ici) : null;
    }

    _nuagePlusNeuf(id) {
        if (!this.nuage?.etat().connecte) return false;
        const c = this.nuage.catalogue().find((x) => x.id === id), f = this.bibliotheque.fiche(id);
        if (!c || c.supprime) return false;
        return !f || (!this._pasEncoreAuNuage(f) && c.maj !== this.nuage.connu(id).base);
    }

    async ouvrirMorceau(id, { garderFenetre = false } = {}) {
        const k = this.partitionsParOnglet().findIndex((p) => idNuage(p) === id);
        if (k >= 0) { this.fermerFenetres(); this.activerOnglet(k); return; }
        // Une page blanche n'a pas à rester derrière : le morceau prend sa place.
        const blanche = this.partitionVierge(this.editeur.partition) && !this.bibliotheque.fiche(idNuage(this.editeur.partition)) ? idNuage(this.editeur.partition) : null;
        try {
            let fait = false;
            if (this._nuagePlusNeuf(id)) {
                try { this._attente.delete(id); await this.nuage.ouvrirDistant(id); fait = true; } catch (e) { if (!this.bibliotheque.fiche(id)) throw e; }
            }
            if (!fait) {
                const p = await this.bibliotheque.lire(id);
                if (!p) throw new Error('Ce morceau n\'est pas sur cet appareil : connecte-toi au nuage pour l\'ouvrir.');
                this._rangesIci.add(id);
                this.ouvrirDansNouvelOnglet(normaliser(p));
            }
        } catch (e) { this.message(e.message || 'Impossible d\'ouvrir ce morceau', 5000); return; }
        if (!garderFenetre) this.fermerFenetres();
        const b = blanche ? this.partitionsParOnglet().findIndex((p) => idNuage(p) === blanche) : -1;
        if (b >= 0 && this.onglets.length > 1) this._fermerSansDemander(b);
        this.planifierBrouillon();
    }

    async renommerMorceau(id, titre) {
        titre = titre.slice(0, 200);
        const k = this.partitionsParOnglet().findIndex((p) => idNuage(p) === id);
        if (k === this.ongletActif) { this.editeur.definirMeta('titre', titre); await this.rangerOuverts(); return; }
        if (k >= 0) { this.partitionsParOnglet()[k].meta.titre = titre; this.rafraichirOnglets(); this.planifierBrouillon(); await this.rangerOuverts(); this.nuage?.changement(); return; }
        const p = await this._contenuMorceau(id);
        if (!p) { this.message('Ce morceau n\'est pas joignable pour l\'instant'); return; }
        p.meta.titre = titre;
        this._rangesIci.add(id);
        if (!(await this._rangerPartition(p))) this.message('Impossible de renommer : l\'appareil refuse l\'enregistrement', 5000);
        this._preparerAttente();
    }

    async dupliquerMorceau(id, { ouvrir = false } = {}) {
        const p = await this._contenuMorceau(id);
        if (!p) { this.message('Ce morceau n\'est pas joignable pour l\'instant'); return; }
        const copie = JSON.parse(JSON.stringify(p));
        copie.meta.creeLe = new Date().toISOString();
        copie.meta.titre = `${copie.meta.titre || 'Sans titre'} (copie)`.slice(0, 200);
        if (!(await this._rangerPartition(copie))) { this.message('Impossible de dupliquer : l\'appareil refuse l\'enregistrement', 5000); return; }
        const d = this.rangement.dossierDe(id);
        if (d) this.rangement.deplacer([copie.meta.creeLe], d);
        this._preparerAttente();
        if (ouvrir) await this.ouvrirMorceau(copie.meta.creeLe);
        this.message(`« ${copie.meta.titre} » créé`);
    }

    async supprimerMorceaux(liste) {
        this.arreter();
        await this.rangerOuverts();       // la corbeille garde la toute dernière version, y compris d'un morceau ouvert
        const regarde = idNuage(this.editeur.partition), etaientOuverts = [];
        for (const e of liste) {
            // L'ONGLET D'ABORD : encore ouvert, l'enregistrement automatique le ressortirait aussitôt de la corbeille.
            const k = this.partitionsParOnglet().findIndex((p) => idNuage(p) === e.id);
            if (k >= 0) { etaientOuverts.push(e.id); this._fermerSansDemander(k); }
            this._attente.delete(e.id);
            await this.bibliotheque.noter(e.id, { supprimeLe: Date.now() });      // sans effet s'il n'est qu'au nuage : sa suppression s'y note
            if (this.nuage) { try { await this.nuage.supprimer(e.id, e.titre); } catch (err) { this.message(err.message || 'Le nuage n\'a pas répondu', 5000); } }
        }
        this.planifierBrouillon();
        this.fenetreMorceaux?.rafraichir();
        // ANNULER D'UN GESTE (accepté par l'utilisateur) : « Supprimés » existe, mais il faut savoir où chercher. Tout revient, onglets compris.
        this.message(liste.length > 1 ? `${liste.length} morceaux supprimés` : `« ${liste[0].titre} » supprimé`, 8000, { libelle: 'Annuler', faire: async () => {
            for (const e of liste) await this.restaurerMorceau(e);
            for (const id of etaientOuverts) await this.ouvrirMorceau(id, { garderFenetre: true });
            const k = this.partitionsParOnglet().findIndex((p) => idNuage(p) === regarde);
            if (k >= 0 && k !== this.ongletActif) this.activerOnglet(k);
            this.fenetreMorceaux?.rafraichir();
            if (liste.length > 1) this.message(`${liste.length} morceaux restaurés`);
        } });
    }

    async restaurerMorceau(e) {
        try {
            if (this.nuage?.etat().connecte && this.nuage.catalogue().some((c) => c.id === e.id && c.supprime)) await this.nuage.restaurer(e.id);
            else this.nuage?.oublierSuppression(e.id);
            await this.bibliotheque.noter(e.id, { supprimeLe: null });
            this._preparerAttente();
            this.message(`« ${e.titre} » restauré`);
        } catch (err) { this.message(err.message || 'Restauration impossible', 5000); }
    }

    brancherMorceaux() {
        const range = (fn) => (...a) => { const r = fn(...a); this.nuage?.changement(); return r; };      // le rangement part au nuage avec le reste
        this.fenetreMorceaux = creerFenetreMorceaux(document.getElementById('fenetre-morceaux'), {
            entrees: () => this.morceauxConnus(),
            dossiers: () => this.rangement.dossiers(),
            note: () => (this._accueilMorceaux ? 'Tes morceaux t\'attendent dans le nuage : ouvre celui que tu veux retrouver.' : this.bibliotheque.disponible() ? '' : 'Ce navigateur interdit l\'enregistrement sur l\'appareil : seuls les morceaux ouverts et ceux du nuage sont listés.'),
            positionner: (panneau, ancre) => this._positionnerPanneau(panneau, ancre),
            ouvrir: (e) => this.ouvrirMorceau(e.id),
            nouveau: () => { this.fermerFenetres(); if (!this.partitionVierge(this.editeur.partition)) this.nouvelOnglet(); },
            importer: () => { this.fermerFenetres(); this.ouvrir(); },
            renommer: (e, titre) => this.renommerMorceau(e.id, titre),
            dupliquer: (e) => this.dupliquerMorceau(e.id),
            exporter: async (e) => { const p = await this._contenuMorceau(e.id); if (p) this.message(messageEnregistrement(await enregistrerPartition(p), 'Morceau')); else this.message('Ce morceau n\'est pas joignable pour l\'instant'); },
            exporterPlusieurs: (ids) => this.exporterPlusieurs(ids),
            supprimer: (liste) => this.supprimerMorceaux(liste),
            restaurer: (e) => this.restaurerMorceau(e),
            deplacer: range((ids, d) => this.rangement.deplacer(ids, d)),
            creerDossier: range((n) => this.rangement.creer(n)),
            renommerDossier: range((a, n) => { if (!this.rangement.renommer(a, n) && n.trim() && n.trim() !== a) this.message('Ce nom ne convient pas'); }),
            retirerDossier: range((n) => this.rangement.retirer(n)),
        });
    }

    // ==========================================================================================
    // Le nuage (Firebase) — voir io/nuage.js pour le moteur, ici seulement ce qui est propre à TabHub
    // ==========================================================================================

    /** Les partitions ouvertes, dans l'ordre des onglets : celle de l'éditeur pour l'onglet actif, celle
     *  de l'état rangé pour les autres (même règle que titresOnglets). */
    partitionsOuvertes() {
        return this.partitionsParOnglet().filter(Boolean);
    }

    /** Aucune note, aucun titre donné : un onglet neuf. */
    partitionVierge(p) {
        const note = aplatir(p).some(e => !e.ref.silence && e.ref.notes.length);
        return !note && (!p.meta.titre || p.meta.titre === 'Sans titre');
    }

    /** L'index du nuage nomme-t-il déjà ce morceau (vivant ou supprimé) ? */
    nuageConnait(id) {
        return !!this.nuage?.catalogue().some(e => e.id === id);
    }

    /** Le morceau actif est-il, à l'instant, identique à sa copie du nuage ? */
    nuageAJour() {
        const id = idNuage(this.editeur.partition);
        return !!(this.nuage?.etat().connecte && id && this.nuage.estSynchro(id));
    }

    demarrerNuage() {
        if (!globalThis.Nuage) { this.nuage = null; this.rafraichirBoutonNuage(); return; }
        let copies = 0;
        this.nuage = globalThis.Nuage.creer({
            slug: globalThis.FIREBASE_APP_SLUG || 'tabhub',
            config: globalThis.FIREBASE_CONFIG,
            // TabHub N'A PAS DE BIBLIOTHÈQUE LOCALE : ses morceaux sont ses onglets ouverts. Le nuage, lui,
            // en contient autant qu'on en a écrit — on les LISTE (fenêtre Nuage) et on les ouvre à la
            // demande, plutôt que d'ouvrir cinquante onglets à la connexion.
            adaptateur: {
                miroirComplet: false,
                // Fermer un onglet n'est pas supprimer un morceau : seul le bouton « Supprimer » le fait.
                suppressionParDisparition: false,
                // UNE PAGE BLANCHE N'EST PAS UN MORCEAU. Chaque appareil, chaque onglet neuf crée un document vierge : l'envoyer
                // au nuage y laissait des « Sans titre » à chaque ouverture, et la liste des morceaux à retrouver s'en
                // remplissait. On n'envoie un morceau VIERGE que s'il est déjà dans le nuage (on l'a vidé : ça doit se savoir).
                lister: () => this.partitionsOuvertes().filter(p => idNuage(p) && !(this.partitionVierge(p) && !this.nuageConnait(idNuage(p))))
                    .map(p => ({ id: idNuage(p), titre: p.meta.titre || 'Sans titre', donnees: p })).concat(this._fermesEnAttente()),
                lire: (id) => this.partitionsOuvertes().find(p => idNuage(p) === id) ?? this._attente.get(id) ?? null,
                ecrire: (id, donnees) => this.recevoirDuNuage(id, donnees),
                metaLire: () => this.rangement.exporter(),
                metaAppliquer: (meta) => { if (this.rangement.recevoir(meta)) this.fenetreMorceaux?.rafraichir(); },
                retirer: (id) => this.retirerDuNuage(id),
                empreinte: empreintePourNuage,
                identifier: (p) => ({ id: idNuage(p), titre: p?.meta?.titre || 'Sans titre' }),
                nouvelleCopie: (donnees, suffixe) => {
                    const copie = JSON.parse(JSON.stringify(donnees));
                    // Une NOUVELLE identité : c'est un autre morceau désormais, qui ne doit plus être pris
                    // pour celui dont il vient.
                    copie.meta.creeLe = new Date(Date.now() + (++copies)).toISOString();
                    copie.meta.titre = `${copie.meta.titre || 'Sans titre'}${suffixe}`.slice(0, 200);
                    return { id: copie.meta.creeLe, titre: copie.meta.titre, donnees: copie };
                },
            },
            surEtat: (mode, message) => this.afficherEtatNuage(mode, message),
            surCompte: (utilisateur) => { this.afficherCompteNuage(utilisateur); if (utilisateur) this._preparerAttente(); },
            surCatalogue: () => this.surCatalogueNuage(),
            surRetrouves: (r) => this.apresRetrouves(r),
            // Le bouton de la barre du haut suit tout ce qui le concerne : qui est connecté, l'état, la fenêtre Google.
            surAffichage: () => this.rafraichirBoutonNuage(),
            confirmerSansConnexion: (outils) => this.demanderSansConnexion(outils),
        });
        this.nuage.demarrer();
        this.rafraichirBoutonNuage();   // l'état de départ : « inconnu », ou « Hors ligne » si le nuage n'existe pas ici
    }

    /**
     * LE BOUTON DU NUAGE dans la barre du haut. Ce qu'il montre est décidé par le moteur (Nuage.presentation,
     * vérifié sans navigateur) ; ici on ne fait que le poser dans le DOM, et le CSS dessine d'après
     * data-etat / data-avatar / data-point.
     */
    rafraichirBoutonNuage() {
        const b = document.getElementById('btn-nuage');
        if (!b) return;
        // Sans moteur (le script n'a pas chargé) : pas de bouton, plutôt qu'un bouton qui ne mène nulle part. Il est
        // CACHÉ dans le balisage (attribut `hidden`) : tant que rien ne le montre, il le reste.
        if (!this.nuage) return;
        const p = globalThis.Nuage.presentation(this.nuage.etat());
        b.hidden = false;
        b.dataset.etat = p.cle;
        b.dataset.avatar = p.avatar;
        b.dataset.point = p.point;
        b.title = p.titre;
        b.setAttribute('aria-label', p.titre);
        b.querySelector('.nuage-libelle').textContent = p.libelle;
        b.querySelector('.nuage-initiale').textContent = p.initiale;
    }

    /** Le clic sur le bouton : déconnecté, Google s'ouvre tout de suite ; connecté, c'est la fenêtre du compte. */
    cliquerBoutonNuage() {
        if (!this.nuage) return;
        const p = globalThis.Nuage.presentation(this.nuage.etat());
        if (p.action === 'connecter') this.connecterAuNuage();
        else this.ouvrirNuage();
    }

    /** Ouvre la fenêtre Google. À appeler DIRECTEMENT depuis un clic, sans rien attendre avant : un navigateur
     *  (Safari, iPhone surtout) refuse sinon d'ouvrir la fenêtre. Fermer la fenêtre Google n'est pas une erreur. */
    connecterAuNuage() {
        if (!this.nuage) { this.message('Le nuage est indisponible pour l\'instant.'); return Promise.resolve(); }
        return this.nuage.connecter().catch((err) => this.direErreurConnexion(err));
    }

    direErreurConnexion(err) {
        const dit = globalThis.Nuage.expliquerConnexion(err);
        if (dit) this.message(dit, 5000);
    }

    /**
     * LE GARDE-FOU (voir Nuage#travail) : la première modification faite sans être connecté. Le moteur décide
     * QUAND poser la question (une fois par séance, jamais si l'on est connecté ou si le nuage n'existe pas
     * ici) ; ici, seulement COMMENT.
     *
     * « Me connecter » appelle `connecter` dans son propre clic (`auClic`), pas après la promesse : sinon le
     * navigateur refuserait la fenêtre Google. `sansFocus` : la question surgit pendant qu'on écrit, et la
     * frappe suivante (Entrée, espace) ne doit pas l'activer avant d'avoir été lue. Échap, ou un clic à côté,
     * vaut « continuer sans me connecter » — voir le moteur.
     */
    demanderSansConnexion({ connecter }) {
        this._gardeNuageOuverte = true;
        return demander({
            titre: 'Tu n\'es pas connecté',
            texte: 'Sans connexion à ton compte Google, ce que tu écris reste sur cet appareil : rien n\'est enregistré dans le nuage, et tu ne le retrouveras pas sur tes autres appareils.',
            boutons: [
                { cle: 'continuer', libelle: 'Continuer sans me connecter' },
                { cle: 'connecter', libelle: 'Me connecter avec Google', style: 'plein', auClic: () => connecter().catch((err) => this.direErreurConnexion(err)) },
            ],
            sansFocus: true,
        }).finally(() => { this._gardeNuageOuverte = false; });
    }

    /** Un morceau arrive du nuage : il REMPLACE l'onglet qui le porte, ou s'ouvre dans un nouvel onglet. */
    recevoirDuNuage(id, donnees) {
        const partition = normaliser(donnees);
        const i = this.onglets.findIndex((o, k) => idNuage(k === this.ongletActif ? this.editeur.partition : o.etat?.partition) === id);
        // UN MORCEAU FERMÉ que la synchro met à jour se range ; il ne s'ouvre pas tout seul sous les yeux de l'utilisateur.
        if (i < 0 && this._attente.has(id)) { this._attente.set(id, partition); this._rangerPartition(partition); return; }
        if (i < 0) {
            this.ouvrirDansNouvelOnglet(partition);
            this.message(`« ${partition.meta.titre} » ouvert depuis le nuage`);
            return;
        }
        this._remplacerDansOnglet(i, partition, 'Morceau mis à jour depuis un autre appareil');
    }

    /** Pose une version plus récente du morceau dans l'onglet qui le porte (reçue du nuage, ou d'une autre fenêtre). */
    _remplacerDansOnglet(i, partition, annonce) {
        if (i === this.ongletActif) {
            // Le curseur reste où il était : `remplacer` le ramène au début, et se retrouver en mesure 1
            // parce qu'un autre appareil a enregistré serait une surprise de plus.
            if (this.lecteur.etat === 'lecture') this.arreter();
            const curseur = { ...this.editeur.curseur };
            this.editeur.remplacer(partition);
            this.editeur.curseur = { ...curseur, decalage: 0 };
            this.editeur.corrigerCurseur();
            this.editeur.prevenir('document');
            this.message(annonce);
        } else {
            const o = this.onglets[i];
            o.etat = { ...(o.etat || {}), partition, passe: [], futur: [] };
            this.rafraichirOnglets();
        }
    }

    /** Un morceau a été supprimé ailleurs : on ferme son onglet (une sauvegarde de secours a déjà été faite). */
    retirerDuNuage(id) {
        const i = this.onglets.findIndex((o, k) => idNuage(k === this.ongletActif ? this.editeur.partition : o.etat?.partition) === id);
        this._attente.delete(id);
        this.bibliotheque.noter(id, { supprimeLe: Date.now() }).then(() => this.fenetreMorceaux?.rafraichir());
        if (i < 0) return;
        this._fermerSansDemander(i);
        this.message('Un morceau supprimé depuis un autre appareil a été fermé');
        this.planifierBrouillon();
    }

    /** Retire l'onglet `i`, sans question : son morceau est déjà rangé ou supprimé. Le dernier onglet laisse place à une page blanche. */
    _fermerSansDemander(i) {
        if (this.onglets.length <= 1) {
            this.editeur.remplacer(partitionNeuve(this.editeur.partition.piste.instrument));
        } else if (i === this.ongletActif) {
            this.onglets.splice(i, 1);
            this._installerOnglet(Math.max(0, i - 1));
        } else {
            this.onglets.splice(i, 1);
            if (i < this.ongletActif) this.ongletActif--;
            this.rafraichirOnglets();
        }
    }

    afficherEtatNuage(mode, message) {
        // (La pastille d'état est sur le bouton de la barre du haut : voir rafraichirBoutonNuage.)
        const note = document.getElementById('nuage-note');
        if (note) {
            const etat = this.nuage?.etat();
            note.textContent = !etat?.disponible
                ? 'Le nuage est indisponible (hors ligne, ou bloqué par le navigateur). Tout continue de fonctionner en local.'
                : !etat.connecte
                ? 'Connecte-toi avec Google : tes morceaux s\'enregistrent alors tout seuls dans ton compte, et se retrouvent sur tes autres appareils.'
                : ({ synced: 'Tout est enregistré dans le nuage.', syncing: 'Enregistrement en cours…',
                     'hors-ligne': 'Hors ligne — les modifications partiront au retour du réseau.',
                     error: message || 'Erreur de synchronisation.' }[mode] || '');
            note.classList.toggle('valeur-etat-alerte', mode === 'error');
        }
    }

    afficherCompteNuage(utilisateur) {
        const nom = document.getElementById('nuage-nom');
        const entrer = document.getElementById('nuage-connexion');
        const sortir = document.getElementById('nuage-deconnexion');
        // Connecté pendant que la question du garde-fou est à l'écran (depuis un autre onglet) : elle n'a plus
        // d'objet. Refermée comme Échap ; le moteur n'en retient rien puisqu'on est connecté. AVANT le retour
        // anticipé ci-dessous : la question doit se refermer même si la fenêtre du compte est introuvable.
        if (utilisateur && this._gardeNuageOuverte) fermerDialogue();
        if (!nom || !entrer || !sortir) return;
        entrer.hidden = !!utilisateur || !this.nuage?.etat().disponible;
        sortir.hidden = !utilisateur;
        nom.hidden = !utilisateur;
        nom.textContent = utilisateur ? (utilisateur.displayName || utilisateur.email || 'Connecté') : '';
        this.afficherEtatNuage(utilisateur ? 'syncing' : null);
        this.rafraichirListeNuage();
    }

    /** LA LISTE DES MORCEAUX N'EST PLUS ICI : il n'y en a qu'une, « Mes morceaux » (appareil et nuage réunis). Cette fenêtre en dit le nombre et y mène. */
    rafraichirListeNuage() {
        const connecte = !!this.nuage?.etat().connecte, n = connecte ? this.nuage.catalogue().filter((x) => !x.supprime).length : 0;
        document.getElementById('nuage-nombre').textContent = !connecte ? '' : n ? `${n} morceau${n > 1 ? 'x' : ''} dans le nuage.` : 'Rien dans le nuage pour l\'instant.';
        this.fenetreMorceaux?.rafraichir();
    }

    /**
     * Le catalogue du nuage vient de changer. Au passage : SUR UN APPAREIL VIDE (navigateur neuf, données effacées, autre
     * machine), une page blanche ne dit pas que des morceaux attendent dans le nuage — retour utilisateur : « permets-moi de
     * retrouver mes morceaux quoi qu'il arrive ». La fenêtre s'ouvre donc d'elle-même sur leur liste, UNE FOIS par séance, et
     * seulement si rien n'est encore écrit : on n'interrompt jamais quelqu'un qui a déjà commencé à travailler.
     */
    surCatalogueNuage() {
        this.rafraichirListeNuage();
        if (this._listeNuageProposee || !this.nuage?.etat().connecte) return;
        // Des morceaux qui NE SONT PAS déjà ouverts ici : la page blanche de cet appareil est elle-même envoyée au nuage dès
        // la connexion, et ne doit pas faire croire qu'il y a quelque chose à retrouver.
        const ouverts = new Set(this.onglets.map((o, k) => idNuage(k === this.ongletActif ? this.editeur.partition : o.etat?.partition)));
        if (!this.nuage.catalogue().some(e => !e.supprime && !ouverts.has(e.id) && !this.bibliotheque.fiche(e.id))) return;   // pas encore arrivé, ou rien qui ne soit déjà ici
        if (this.fenetreOuverte()) return;       // jamais par-dessus une fenêtre que l'utilisateur regarde
        this._listeNuageProposee = true;
        if (this.onglets.length > 1 || !this.partitionVierge(this.editeur.partition)) return;
        this.ouvrirMorceaux({ accueil: true });
    }

    /** La recherche automatique vient de remettre des morceaux dans la liste. */
    apresRetrouves(r) {
        this.message(`${r.retrouves} morceau${r.retrouves > 1 ? 'x' : ''} retrouvé${r.retrouves > 1 ? 's' : ''} dans ton nuage`, 5000);
    }

    /** Le bouton « Retrouver mes morceaux » : relit le nuage et remet dans la liste ce qui y manque. */
    async retrouverLesMorceaux() {
        const bouton = document.getElementById('nuage-retrouver');
        if (!this.nuage?.etat().connecte) { this.message('Connecte-toi d\'abord au nuage.', 4000); return; }
        const texte = bouton.textContent;
        bouton.disabled = true; bouton.textContent = 'Recherche…';
        try {
            const r = await this.nuage.retrouver();
            this.message(r.retrouves ? `${r.retrouves} morceau${r.retrouves > 1 ? 'x' : ''} retrouvé${r.retrouves > 1 ? 's' : ''} : ${r.titres.slice(0, 3).map(t => '« ' + t + ' »').join(', ')}${r.titres.length > 3 ? '…' : ''}` : 'Rien de plus à retrouver : la liste est complète.', 5000);
        } catch (e) { this.message(e.message || 'La recherche a échoué.', 5000); }
        finally { bouton.disabled = false; bouton.textContent = texte; }
    }

    ouvrirNuage() {
        this.afficherCompteNuage(this.nuage?.etat().utilisateur || null);
        this.afficherEtatNuage(this.nuage?.etat().mode ?? null, this.nuage?.etat().message);
        if (!this.nuage) document.getElementById('nuage-note').textContent = 'Le nuage est indisponible (hors ligne, ou bloqué par le navigateur). Tout continue de fonctionner en local.';
        this.ouvrirFenetre('fenetre-nuage');
    }

    brancherNuage() {
        const surClic = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
        surClic('btn-nuage', () => this.cliquerBoutonNuage());
        surClic('nuage-connexion', () => this.connecterAuNuage());
        surClic('nuage-deconnexion', () => this.nuage?.deconnecter());
        surClic('nuage-retrouver', () => this.retrouverLesMorceaux());
        surClic('nuage-tout-exporter', () => this.exporterToutesLesTablatures());
        surClic('nuage-morceaux', () => { this.fermerFenetres(); this.ouvrirMorceaux(); });
        surClic('nuage-tout-importer', () => this.importerUneSauvegarde());
    }

    /**
     * LA SAUVEGARDE DE SECOURS : tous les morceaux dans UN fichier. Ce qui est ouvert ici fait foi (c'est
     * la version la plus fraîche), le reste vient du nuage si on est connecté. Le format est le .json
     * d'un morceau, en liste — pas un format de plus à maintenir.
     */
    async exporterToutesLesTablatures() {
        const parId = new Map();
        try {
            if (this.nuage?.etat().connecte) {
                for (const m of await this.nuage.toutLeNuage()) parId.set(m.id, m.donnees);
            }
        } catch (err) {
            this.message('Le nuage n\'a pas pu être lu (' + (err?.message || 'erreur') + ') : seuls les morceaux ouverts seront exportés.', 5000);
        }
        // CEUX DE L'APPAREIL, ouverts ou non : sans nuage, c'est là qu'est tout le travail. Une copie d'ici plus vieille que celle du nuage ne
        // la remplace pas.
        for (const f of this.bibliotheque.fiches()) {
            if (f.supprimeLe || (parId.has(f.id) && this._nuagePlusNeuf(f.id))) continue;
            const p = await this.bibliotheque.lire(f.id);
            if (p) parId.set(f.id, p);
        }
        for (const p of this.partitionsOuvertes()) if (idNuage(p) && (!this.partitionVierge(p) || parId.has(idNuage(p)))) parId.set(idNuage(p), p);
        const morceaux = [...parId.values()];
        this._telechargerSauvegarde(morceaux);
        this.message(`${morceaux.length} morceau${morceaux.length > 1 ? 'x' : ''} exporté${morceaux.length > 1 ? 's' : ''} dans un seul fichier`);
    }

    /**
     * Relit une sauvegarde de secours. RIEN N'EST ÉCRASÉ : un morceau déjà présent et identique est
     * ignoré ; déjà présent mais DIFFÉRENT, il arrive à côté, sous un autre titre ; absent, il est
     * posé. Connecté, les morceaux vont dans le nuage (ils ne remplissent pas la barre d'onglets —
     * une sauvegarde en compte des dizaines) ; sinon ils s'ouvrent, dans la limite de huit.
     */
    async importerUneSauvegarde() {
        const champ = document.createElement('input');
        champ.type = 'file'; champ.accept = '.json,application/json';
        champ.addEventListener('change', async () => {
            try {
                const brut = JSON.parse(await champ.files[0].text());
                if (brut?.format !== 'tabhub-sauvegarde' || !Array.isArray(brut.morceaux)) {
                    this.message('Ce fichier n\'est pas une sauvegarde complète TabHub. Pour un seul morceau : Fichiers > Importer.', 5000);
                    return;
                }
                await this.integrerSauvegarde(brut.morceaux.filter(estUnMorceau).map(m => normaliser(m)), [], brut.dossiers || {});
            } catch (err) {
                this.message('Sauvegarde illisible : ' + (err?.message || 'erreur'), 5000);
            }
        });
        champ.click();
    }

    /** Le fichier d'une sauvegarde. LES DOSSIERS EN FONT PARTIE : sans eux, tout revenait en vrac après un changement d'ordinateur. */
    _telechargerSauvegarde(morceaux, nom = 'sauvegarde') {
        const dossiers = Object.fromEntries(morceaux.map((p) => [idNuage(p), this.rangement.dossierDe(idNuage(p))]).filter(([id, d]) => id && d));
        telecharger(JSON.stringify({ format: 'tabhub-sauvegarde', version: 1, exporteLe: new Date().toISOString(), dossiers, morceaux }, null, 2), `tabhub-${nom}-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    }

    /** Une sélection, ou un dossier : un seul fichier, que « Importer… » relit comme une sauvegarde. */
    async exporterPlusieurs(ids) {
        await this.rangerOuverts();
        const lus = []; let absents = 0;
        for (const id of ids) { const p = await this._contenuMorceau(id); if (p) lus.push(p); else absents++; }
        if (!lus.length) { this.message('Rien à exporter'); return; }
        if (lus.length === 1) this.message(messageEnregistrement(await enregistrerPartition(lus[0]), 'Morceau'));
        else {
            this._telechargerSauvegarde(lus, 'selection');
            this.message(`${lus.length} morceaux exportés dans un seul fichier` + (absents ? ` — ${absents} pas joignable${absents > 1 ? 's' : ''} pour l'instant` : ''), absents ? 6000 : 2600);
        }
    }

    async integrerSauvegarde(partitions, refuses = [], dossiers = {}) {
        await this.rangerOuverts();
        const ici = this.bibliotheque.disponible();
        const enLigne = !!this.nuage?.etat().connecte;
        const ouverts = new Map(this.partitionsOuvertes().map(p => [idNuage(p), p]));
        let poses = 0, ignores = 0, copies = 0, nonOuverts = 0;
        for (const p of partitions) {
            const id = idNuage(p);
            const rangee = this.bibliotheque.fiche(id);
            const existant = ouverts.get(id) ?? (rangee && !rangee.supprimeLe ? await this.bibliotheque.lire(id) : null) ?? (enLigne ? await this.nuage.lireDistant(id).catch(() => null) : null);
            let cible = p;
            if (existant) {
                if (empreintePourNuage(normaliser(existant)) === empreintePourNuage(p)) { ignores++; continue; }
                cible = JSON.parse(JSON.stringify(p));
                cible.meta.creeLe = new Date(Date.now() + copies + 1).toISOString();
                cible.meta.titre = `${p.meta.titre || 'Sans titre'} (sauvegarde du ${new Date().toLocaleDateString('fr-FR')})`.slice(0, 200);
                copies++;
            }
            const dossier = Object.hasOwn(dossiers, id) && typeof dossiers[id] === 'string' ? dossiers[id] : '';
            if (dossier && !this.rangement.dossierDe(idNuage(cible))) { const n = this.rangement.creer(dossier); if (n) this.rangement.deplacer([idNuage(cible)], n); }
            if (ici && await this._rangerPartition(cible)) { this.nuage?.oublierSuppression(idNuage(cible)); poses++; if (enLigne) await this.nuage.deposer(idNuage(cible), cible.meta.titre, cible).catch(() => { /* rangé ici : il repartira avec _preparerAttente */ }); }
            else if (enLigne) { await this.nuage.deposer(idNuage(cible), cible.meta.titre, cible); poses++; }
            else if (this.onglets.length < 8) { this.ouvrirDansNouvelOnglet(cible); poses++; }
            else nonOuverts++;
        }
        const morceaux = (n) => `${n} morceau${n > 1 ? 'x' : ''}`;
        this.message([
            poses ? `${morceaux(poses)} ${ici ? 'importé' + (poses > 1 ? 's' : '') : enLigne ? 'remis dans le nuage' : 'ouvert' + (poses > 1 ? 's' : '')}` : '',
            ignores ? `${morceaux(ignores)} déjà à jour` : '',
            copies ? `${copies} gardé${copies > 1 ? 's' : ''} à côté (contenu différent)` : '',
            refuses.length ? `non importé${refuses.length > 1 ? 's' : ''} : ${refuses.slice(0, 3).join(', ')}${refuses.length > 3 ? '…' : ''}` : '',
            nonOuverts ? `${morceaux(nonOuverts)} non ouvert${nonOuverts > 1 ? 's' : ''} : connecte-toi au nuage pour les importer tous` : '',
        ].filter(Boolean).join(' · ') || 'Rien à importer', 6000);
        this.rafraichirListeNuage();
        this._preparerAttente();
        if (ici && poses && !this.fenetreOuverte()) this.ouvrirMorceaux();      // on voit tout de suite ce qui vient d'arriver
    }

    // ==========================================================================================
    // Interface
    // ==========================================================================================

    poserIcones() {
        // Nouveau/Ouvrir/Exporter (json)/PDF/Import-Export MIDI n'ont plus d'icône À EUX depuis leur
        // regroupement dans le popover Fichiers (voir #btn-fichiers, un simple libellé texte) —
        // retirés d'ici plutôt que laissés en entrées mortes.
        const paires = {
            'btn-morceaux': 'dossier', 'btn-annuler': 'annuler', 'btn-retablir': 'retablir', 'btn-enregistrer': 'enregistrer',
            'btn-reglages': 'reglages', 'btn-aide': 'aide', 'btn-stop': 'stop',
        };
        for (const [id, nom] of Object.entries(paires)) {
            const el = document.getElementById(id);
            if (el) el.innerHTML = icone(nom);
        }
        for (const b of document.querySelectorAll('[data-fermer]')) {
            if (b.classList.contains('btn-icone')) b.innerHTML = icone('fermer');
        }
        this.rafraichirTransport();
    }

    /**
     * APPARENCE — l'effet verre (voir verre.js pour les réglages, verre.css pour le dessin). Un interrupteur et la couleur du fond,
     * câblés UNE fois (ils se tiennent à jour tout seuls, via l'abonnement, même quand le changement vient d'un autre onglet de
     * l'appareil). Réglage propre à l'APPAREIL, comme sur TrainHub : pas d'envoi au nuage. Les pastilles de couleur restent
     * atteignables verre éteint (on peut choisir avant d'allumer) mais s'estompent : elles ne changent rien tant qu'il est éteint.
     */
    brancherApparence() {
        const rubrique = document.getElementById('rubrique-apparence');
        if (!rubrique) return;
        const V = window.Verre;
        // Sans verre.js (script non chargé) : pas de commande qui ne ferait rien.
        if (!V) { rubrique.hidden = true; return; }
        const bascule = document.getElementById('champ-verre');
        const ligneFonds = document.getElementById('ligne-fonds');
        const montrer = (actif) => {
            bascule.setAttribute('aria-checked', String(actif));
            ligneFonds.dataset.verre = actif ? 'on' : 'off';
        };
        montrer(V.actif());
        bascule.addEventListener('click', () => V.definirActif(!V.actif()));
        V.construireFonds(document.getElementById('champ-fonds'), 'Couleur du fond');
        V.surChangement((e) => montrer(e.actif));
    }

    brancherInterface() {
        const surClic = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
        // LE REPÈRE DE POSITION EST UNE PORTE (voir index.html, #info-position, et allerAUneMesure) :
        // cliquer sur « Mesure 12 / 64 » demande où aller.
        surClic('info-position', () => this.allerAUneMesure());
        surClic('btn-annuler', () => this.editeur.annuler());
        surClic('btn-retablir', () => this.editeur.retablir());
        surClic('btn-enregistrer', () => this.enregistrer());
        this.brancherNuage();
        surClic('btn-fichiers', () => this.basculerPopoverFichiers());
        // Popover Fichiers : un seul câblage par délégation plutôt que six `surClic` séparés — les
        // boutons sont fixes (voir index.html), leur `data-action` suffit à les distinguer.
        const actionsFichiers = {
            nouveau: () => this.nouveau(), enregistrer: () => this.enregistrer(), ouvrir: () => this.ouvrir(), exporter: () => this.ouvrirExport(), 'exporter-json': () => this.exporterJson(),
            pdf: () => this.exporterPdf(), 'midi-exporter': () => this.exporterMidiFichier(),
            'musicxml-exporter': () => this.exporterMusicXMLFichier(),
            'tout-exporter': () => this.exporterToutesLesTablatures(),
            versions: () => this.ouvrirVersions(),
            morceaux: () => this.ouvrirMorceaux(),
        };
        surClic('btn-morceaux', () => this.ouvrirMorceaux());
        this.brancherMorceaux();
        this.el.popoverFichiers.addEventListener('click', (e) => {
            const b = e.target.closest('[data-action]');
            if (!b) return;
            this.fermerPopoverFichiers();
            actionsFichiers[b.dataset.action]?.();
        });
        document.getElementById('fenetre-exporter').addEventListener('click', (e) => {
            const b = e.target.closest('[data-action]');
            if (!b) return;
            this.fermerFenetres();
            actionsFichiers[b.dataset.action]?.();
        });
        // Lire un dossier du disque n'existe que sur certains navigateurs d'ordinateur : ailleurs, pas de bouton qui ne mènerait à rien.
        document.getElementById('morceaux-disque').hidden = !('showDirectoryPicker' in window);
        surClic('morceaux-disque', () => { this.fermerFenetres(); this.ouvrirFichiersDuDisque(); });
        // L'aide rythmique : ses trois boutons de pied. La fenêtre s'ouvre, elle, depuis le menu
        // contextuel — c'est le geste qui choisit AUSSI l'endroit d'insertion (voir ouvrirAideRythme).
        surClic('btn-rythme-boucle', () => this.basculerBoucleRythme());
        surClic('btn-rythme-inserer', () => this.insererRythme());
        surClic('btn-rythme-effacer', () => {
            if (!this._rythme) return;
            this._rythme.etat = Rythme.etatInitial(this._rythme.nMesures, this._rythme.signature);
            this._rythme.grille = Rythme.construireGrille(
                document.getElementById('grille-rythme'), this._rythme.etat,
                { surChangement: () => this.rafraichirApercuRythme() });
            this.rafraichirApercuRythme();
        });
        surClic('btn-brouillon-abime', () => {
            const brut = localStorage.getItem(CLE_BROUILLON_ABIME);
            if (brut) telecharger(brut, `tabhub-travail-illisible-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
        });
        surClic('btn-reglages-pdf', () => { this.fermerFenetres(); this.ouvrirApercuPdf(); });
        surClic('btn-espacement-origine', () => {
            for (const nom of ['ecartLignes', 'ecartTab', 'chiffres']) this.prefs.ecrire(nom, PREFERENCES[nom].defaut);
            this.commandesPrefs.montrer();
        });
        surClic('btn-reglages', () => this.ouvrirReglages());
        surClic('btn-aide', () => { this.remplirAide(); this.ouvrirFenetre('fenetre-aide'); });
        surClic('btn-jouer', () => this.lectureAlternee());
        surClic('btn-stop', () => this.arreter());

        this.el.entreeFichier.addEventListener('change', (e) => {
            const fichiers = [...(e.target.files || [])];
            if (fichiers.length) this.importer(fichiers);
            e.target.value = '';   // réinitialisé pour que rouvrir LE MÊME fichier redéclenche l'évènement
        });

        // ÉDITION DE L'EN-TÊTE : un clic sur le titre, le sous-titre ou l'artiste gravés ouvre le
        // panneau des trois champs (voir ouvrirEditeurEnTete). Par DÉLÉGATION sur la feuille : le SVG
        // est réécrit en entier à chaque rendu (voir dessiner), aucun écouteur posé sur un <text>
        // précis ne survivrait à la frappe suivante.
        this.el.feuille.addEventListener('click', (e) => {
            const cible = e.target.closest?.('.en-tete-champ');
            if (!cible || this.telephone?.enLecture()) return;
            e.stopPropagation();
            const vise = cible.classList.contains('en-tete-sous-titre') ? 'sousTitre'
                : cible.classList.contains('en-tete-artiste') ? 'artiste' : 'titre';
            this.ouvrirEditeurEnTete(cible, vise);
        });
        for (const champ of this.el.panneauEnTete.querySelectorAll('[data-meta]')) {
            champ.addEventListener('input', () => this.editeur.definirMeta(champ.dataset.meta, champ.value));
            // Entrée referme : le geste attendu quand on a fini de nommer son morceau. Échap aussi —
            // rien à annuler, l'écriture est déjà faite au fil de la frappe (comme dans les Réglages),
            // c'est seulement une façon de refermer sans viser la partition à la souris.
            champ.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); this.fermerEditeurEnTete(); }
            });
        }
        this.el.tempo.addEventListener('change', () => { clearTimeout(this._tempoTape); this.editeur.definirTempo(this.tempoSaisi() || this.editeur.partition.meta.tempo); });
        surClic('btn-unite-tempo', (e) => panneauTempo(this, e.currentTarget));
        // AU TÉLÉPHONE, LE NOMBRE OUVRE LE PANNEAU : ni « Tempo » ni la vitesse n'ont de place dans la barre, et la figure n'y était pas réglable.
        this.el.tempo.addEventListener('click', () => { if (ecranEtroit()) panneauTempo(this, this.el.tempo); });
        const tempoAuDoigt = () => { this.el.tempo.readOnly = ecranEtroit(); };
        tempoAuDoigt(); window.addEventListener('resize', tempoAuDoigt);
        surClic('btn-metronome-options', (e) => panneauMetronome(this, e.currentTarget));
        // PENDANT LA LECTURE, les flèches du champ s'entendent aussitôt ; un nombre TAPÉ attend une demi-seconde. Chiffre après chiffre, « 140 »
        // passait par 1 puis 14, et la musique tombait à 20 à la noire en chemin.
        this.el.tempo.addEventListener('input', (e) => {
            clearTimeout(this._tempoTape);
            const poser = () => { const v = this.tempoSaisi(); if (v >= 20) this.lecteur.definirTempo(v); };
            if (e.inputType) this._tempoTape = setTimeout(poser, 500); else poser();
        });

        surClic('btn-mesures-ligne-bascule', () => this.basculerGroupeMesuresLigne());
        this.construireBoutonsMesuresLigne();
        // LE CHOIX DU DOSSIER EST APPELÉ DIRECTEMENT DEPUIS LE CLIC, sans rien attendre avant : tout
        // `await` placé en amont consomme le geste, et le navigateur rejette alors l'ouverture du
        // sélecteur. C'est le troisième piège relevé par HarmoHub.
        this.brancherPrecisionLecture();
        surClic('btn-dossier-choisir', async () => {
            const racine = await choisirDossier();
            this.rafraichirDossierRangement();
            if (racine) this.message(`Les exports iront dans « ${racine.name} »`);
        });
        surClic('btn-dossier-oublier', async () => {
            await oublierRacine();
            this.rafraichirDossierRangement();
            this.message('Les exports repartent dans le dossier Téléchargements');
        });
        surClic('btn-vitesse', (e) => panneauTempo(this, e.currentTarget));
        this.rafraichirBoutonVitesse();
        // Le zoom : deux crans, et un rafraîchissement d'entrée de jeu pour que la loupe déjà au
        // butoir (préférence retenue à ZOOM_MIN/ZOOM_MAX) arrive désactivée, sans attendre un clic.
        // Le popover reste OUVERT après un cran, à la différence d'un choix de mesures par ligne :
        // on zoome par essais successifs, et le refermer obligerait à le rouvrir à chaque cran.
        surClic('btn-zoom-moins', () => this.changerZoom(-1));
        surClic('btn-zoom-plus', () => this.changerZoom(+1));
        this.rafraichirZoom();
        this.rafraichirFlechesTransport = this.brancherFlechesTransport();

        // Métronome : ne touche à rien de la lecture EN COURS (voir Lecteur.jouer, qui ne
        // reprogramme le transport qu'au prochain départ depuis l'arrêt) — comme tout autre
        // réglage, il prend effet à la PROCHAINE lecture, jamais en la faisant bégayer en direct.
        surClic('btn-metronome', () => {
            this.lecteur.metronomeActif = !this.lecteur.metronomeActif;
            localStorage.setItem(CLE_METRONOME, this.lecteur.metronomeActif ? '1' : '0');
            this.rafraichirMetronome();
        });
        // Le décompte : PAS d'effet sur une lecture en cours, comme le métronome juste au-dessus — il
        // ne se joue qu'au départ, et rien ne se passerait à le basculer en plein morceau.
        this.lecteur.mesuresDecompte = localStorage.getItem('tabhub.mesuresDecompte') === '2' ? 2 : 1;
        surClic('btn-decompte', () => {
            this.lecteur.decompteActif = !this.lecteur.decompteActif;
            localStorage.setItem(CLE_DECOMPTE, this.lecteur.decompteActif ? '1' : '0');
            this.rafraichirMetronome();
        });
        this.rafraichirMetronome();
        // L'entrée « Versions précédentes… » n'existe dans le menu Fichiers que si l'historique est
        // allumé : posée ici, au câblage, plutôt qu'à chaque ouverture du popover — la préférence ne
        // change qu'à l'interrupteur des Réglages, qui rappelle cette même fonction.
        this.rafraichirEtatVersions();

        // Clic dans la partition : place le curseur. Glisser : dessine un rectangle de sélection
        // multiple. Voir demarrerGeste — les deux commencent pareil, ne se distinguent qu'au premier
        // mouvement franc.
        this.el.feuille.addEventListener('pointerdown', (e) => this.demarrerGeste(e));
        this.el.feuille.addEventListener('contextmenu', (e) => this.ouvrirMenuContextuel(e));
        document.addEventListener('pointerdown', () => { this._menuAttendUnGeste = false; }, true);
        // `detail` vaut 0 pour Entrée ou Espace sur une entrée : le clavier, lui, choisit toujours exprès.
        this.el.menuContextuel.addEventListener('click', (e) => {
            if (this._menuAttendUnGeste && e.detail > 0) { e.stopPropagation(); e.preventDefault(); }
        }, true);
        this.el.zone.addEventListener('pointerdown', () => this.el.zone.focus());
        this.brancherZoomGeste();
        this.brancherSurvolBoucle();
        this.brancherPriseBoucleTactile();
        this.brancherAnnexeHistorique();
        let attenteDefilement = false;
        this.el.zone.addEventListener('scroll', () => {
            if (attenteDefilement) return;
            attenteDefilement = true;
            requestAnimationFrame(() => { attenteDefilement = false; this.surDefilement(); });
        }, { passive: true });

        for (const b of document.querySelectorAll('[data-fermer]')) {
            b.addEventListener('click', () => this.fermerFenetres());
        }
        for (const v of document.querySelectorAll('.voile')) {
            v.addEventListener('pointerdown', (e) => { if (e.target === v) this.fermerFenetres(); });
        }

        /**
         * AVERTISSEMENT À LA FERMETURE RÉELLE DE L'ONGLET (retour utilisateur : « des pop-ups à la
         * fermeture pour demander la sauvegarde ou pour confirmer la fermeture »).
         *
         * CELLE-CI RESTE LA BOÎTE DU NAVIGATEUR, et ce n'est pas un oubli : aucun navigateur moderne
         * n'autorise ni message personnalisé ni bouton maison sur `beforeunload` — ils affichent tous
         * leur propre texte, précisément pour qu'une page ne puisse pas retenir quelqu'un par une
         * fenêtre trompeuse. Poser `returnValue` déclenche bien la demande de confirmation ; c'est
         * tout ce qu'une page peut faire, et HarmoHub note exactement la même limite. Les fenêtres
         * MAISON, elles, gardent les gestes internes, où l'on peut offrir de vrais choix (voir
         * peutEcraserLeMorceau, trois boutons nommés).
         *
         * ET SEULEMENT S'IL Y A QUELQUE CHOSE À PERDRE. Le brouillon se réécrit tout seul : recharger
         * la page rouvre le morceau tel quel. Ce qui ne survit pas, c'est un changement de navigateur
         * ou un vidage des données du site — donc la question ne se pose que si le travail n'a jamais
         * été exporté en fichier. Un avertissement systématique à chaque fermeture s'apprendrait à
         * cliquer sans lire, et ne protégerait plus rien le jour où il compte.
         */
        window.addEventListener('beforeunload', (e) => {
            // Même raison qu'à peutEcraserLeMorceau : une bande de boucle posée n'est pas du
            // travail à sauver, et ne doit donc pas retenir la fermeture de l'onglet.
            // TOUT EST DÉJÀ DANS LE NUAGE : rien à perdre, donc rien à demander. C'est la moitié du
            // bénéfice de la synchro — ne plus avoir à exporter « pour être tranquille ». Et si un
            // envoi est EN COURS ou en échec, on prévient même un travail exporté : la copie du nuage
            // n'est alors pas celle qu'on croit.
            if (this.nuage?.etat().connecte) {
                if (this.nuage.enAttente()) { e.preventDefault(); e.returnValue = ''; return; }
                if (this.nuage.toutEstSynchro()) return;
            }
            if (this.travailExporte || this.editeur.etapesDocument() === 0) return;
            e.preventDefault();
            e.returnValue = '';
        });

        // Une remise en page suit tout changement de largeur : le découpage en systèmes en dépend
        // directement, et une fenêtre réduite doit rendre des systèmes plus courts, pas une barre de
        // défilement horizontale.
        let minuterie = null, largeurVue = window.innerWidth;
        window.addEventListener('resize', () => {
            clearTimeout(minuterie);
            minuterie = setTimeout(() => {
                this.dessiner();
                // TÉLÉPHONE TOURNÉ : tout change de place, la note en cours revient sous les yeux. Seulement si la LARGEUR a changé : le clavier virtuel
                // aussi envoie « resize », et il ne doit pas défaire le défilement en cours.
                if (this.telephone?.actif() && window.innerWidth !== largeurVue && this.lecteur.etat !== 'lecture') this.suivreLeCurseur();
                largeurVue = window.innerWidth;
                // LES FLÈCHES DE LA BARRE DE TRANSPORT AUSSI (voir brancherFlechesTransport). Elles ne
                // se rafraîchissaient QUE sur un évènement `scroll` : élargir la fenêtre jusqu'à ce que
                // la barre ne déborde plus laissait donc allumée une flèche « défiler à droite » qui
                // n'avait plus rien à faire défiler — un bouton inerte qu'on peut cliquer sans effet.
                // Défaut PRÉEXISTANT, resté invisible parce qu'un défilement finissait toujours par
                // survenir et corriger l'affichage au passage ; découvert en réduisant à zéro la
                // largeur des flèches masquées (voir style.css), qui a supprimé ce défilement fortuit.
                this.rafraichirFlechesTransport?.();
            }, 120);
        });

        this.rafraichirTempo();
        this.rafraichirBoutonsHistorique();
    }

    /**
     * Positionne le curseur d'après un clic.
     *
     * On cherche l'évènement dont la PLAGE horizontale contient le clic, dans le système dont la
     * plage verticale le contient — et non la note la plus proche. Un clic dans le blanc entre deux
     * notes a alors un sens évident (« ici »), là où le plus proche voisin ferait sauter le curseur
     * d'un côté ou de l'autre selon un pixel.
     */
    /**
     * Traduit un point d'écran en {mesure, evenement, corde, voix} — la cible que désignerait un
     * clic à cet endroit, ou `null` hors de toute portée. Partagée par le clic gauche (place le
     * curseur, voir clicPartition) et le clic droit (ouvre le menu contextuel, voir
     * ouvrirMenuContextuel) : les deux gestes doivent désigner exactement la même chose au même
     * endroit, sans dupliquer ce calcul deux fois.
     */
    cibleDepuisClic(evenement) {
        if (!this.page) return null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return null;
        const boite = svg.getBoundingClientRect();
        const x = (evenement.clientX - boite.left) * (this.page.largeur / boite.width);
        const y = (evenement.clientY - boite.top) * (this.page.hauteur / boite.height);

        // Un clic DANS un système le désigne ; un clic au-dessus du premier ou sous le dernier ne
        // désigne rien et ne doit RIEN faire. Une première version rabattait ces clics sur le système
        // le plus proche : cliquer dans le blanc sous la partition — le geste le plus banal pour
        // simplement rendre le focus à la page — expédiait le curseur à la dernière mesure, sur la
        // corde la plus grave, sans que rien ne l'explique à l'écran.
        const systemes = this.page.ancrages.systemes;
        const marge = this.page.geo.S * 1.5;
        const systeme = systemes.find(s => y >= s.y - marge && y <= s.y + s.hauteur + marge);
        if (!systeme) return null;

        const candidats = this.page.ancrages.evenements.filter(a => a.yPortee === systeme.yPortee);
        if (!candidats.length) return null;
        // Deux voix peuvent toutes deux couvrir l'abscisse cliquée (elles commencent ensemble). On
        // préfère alors rester sur la voix DÉJÀ active plutôt que de deviner d'après la position — un
        // clic qui resterait sur la même voix qu'avant est le comportement le moins surprenant.
        const memeX = candidats.filter(a => x >= a.xDebut && x < a.xFin);
        const cible = (memeX.find(a => a.voix === this.editeur.curseur.voix) || memeX[0])
            || (x < candidats[0].xDebut ? candidats[0] : candidats[candidats.length - 1]);

        // La corde se déduit de la hauteur du clic dans la tablature ; un clic sur la portée solfège
        // garde la corde courante, puisqu'une portée n'en désigne aucune.
        let corde = this.editeur.curseur.corde;
        const ST = this.page.geo.ST;
        if (y > cible.yTab - ST) {
            corde = Math.round((y - cible.yTab) / ST);
            corde = Math.max(0, Math.min(nbCordes(this.editeur.partition) - 1, corde));
        }
        // TOUCHER DEUX FOIS LA NOTE DE L'AUTRE VOIX Y PASSE (défaut T2-2 : au téléphone, la voix 2 était inaccessible quand elle
        // commence avec la voix 1). Le premier toucher garde la voix active, pour écrire à cet endroit ; le second, au même
        // endroit et sans rien à soi sous le doigt, ne peut vouloir dire que « cette note-là ».
        const cur = this.editeur.curseur, voixDe = (a) => this.editeur.partition.mesures[a.mesure]?.voix[a.voix]?.evenements[a.evenement];
        const porte = (a) => voixDe(a)?.notes.some(n => n.corde === corde);
        const autre = memeX.find(a => a.voix !== cible.voix && porte(a));
        if (autre && !porte(cible) && cur.mesure === cible.mesure && cur.evenement === cible.evenement && cur.voix === cible.voix && cur.corde === corde) {
            return { mesure: autre.mesure, evenement: autre.evenement, corde, voix: autre.voix, decalage: 0 };
        }
        return { mesure: cible.mesure, evenement: cible.evenement, corde, voix: cible.voix,
                 decalage: this._decalageDansSilence(cible, x), brut: this._brutDansSilence(cible, x) };
    }

    /**
     * OÙ, À L'INTÉRIEUR D'UN SILENCE, LE CLIC EST TOMBÉ — en noires depuis le début de l'évènement,
     * calé sur la grille de la mesure. Zéro sur une note, ou quand le clic tombe dans la première
     * cellule (le cas ordinaire, qui ne change rien).
     *
     * POURQUOI C'EST NÉCESSAIRE. Les silences se fusionnent : effacer trois croches au milieu d'une
     * mesure laisse UN silence d'un temps et demi, et le curseur ne pouvait se poser que sur les
     * FRONTIÈRES d'évènements. Le temps qui tombe au milieu de ce silence devenait inatteignable —
     * retour utilisateur : « je ne peux plus ressaisir une note au même endroit car le silence a pris
     * sa place ». Ce décalage rend la place visable ; l'éditeur scinde le silence au moment où l'on
     * écrit (voir Editeur._scinderAuDecalage), jamais au clic.
     *
     * LA GRILLE EST CELLE DE LA MESURE, déduite de ce qu'elle porte déjà — la même que celle sur
     * laquelle l'éditeur écrit ses silences. Un temps portant un triolet se vise donc par tiers, un
     * temps portant des triples-croches par huitièmes : on ne peut désigner que des places où une
     * figure sait tomber.
     *
     * L'ABSCISSE EST INTERPOLÉE dans la largeur de l'évènement. C'est une approximation — un silence
     * long n'occupe pas une largeur proportionnelle à sa durée — mais elle est monotone et le calage
     * sur la grille en absorbe l'essentiel : cliquer dans la moitié droite d'un silence de deux temps
     * vise bien le second.
     */
    _decalageDansSilence(ancre, x) {
        const brut = this._brutDansSilence(ancre, x);
        return brut === null ? 0 : this.editeur.decalageVise(ancre.mesure, ancre.evenement, ancre.voix, brut);
    }

    /** Le point cliqué lui-même, en noires depuis le début du silence, avant tout calage : la figure choisie APRÈS le clic le recalera (`null` sur une note). */
    _brutDansSilence(ancre, x) {
        const ref = ancre.ref, largeur = ancre.xFin - ancre.xDebut;
        if (!ref || !(ref.silence || !ref.notes.length) || !(largeur > 0)) return null;
        // SUR LE DESSIN DU SILENCE, c'est ce silence qu'on vise, donc son début. Son signe est gravé à 42 % de sa place : cliquer dessus tombait
        // un quart de temps ou un temps trop loin, et la note s'écrivait après un bout de silence dont on ne voulait pas.
        // La pause d'une mesure vide est au milieu d'une grande place, loin de tout : on la manque de plus (27/12, une note écrite au temps 2½ au lieu du 1er).
        const seule = this.editeur.partition.mesures[ancre.mesure]?.voix[ancre.voix]?.evenements.length === 1;
        if (Math.abs(x - ancre.x) < Math.min((seule ? 1.3 : 0.8) * this.page.geo.S, 0.15 * largeur)) return 0;
        const total = dureeEnNoires(ref.duree);
        return Math.max(0, Math.min(total, ((x - ancre.xDebut) / largeur) * total));
    }

    /**
     * Pendant de cibleDepuisClic, pour le PIANO — pas de corde à retrouver, mais une HAUTEUR
     * (voir engine/layout.js#pasDeLaPosition, theory.js#hauteurDepuisPas). La portée touchée (sol ou
     * fa) dit la VOIX visée (main droite/gauche) : c'est elle, pas la mesure, qui distingue les deux
     * mains — la frontière naturelle étant à mi-chemin dans l'espace ENTRE les deux portées.
     *
     * Une mesure existe TOUJOURS pour les deux portées (voir poserMesurePiano, qui dessine un
     * silence de mesure entière en fa tant que rien n'y est écrit) : `evenement` retombe alors sur 0
     * — c'est ce qui permet d'écrire une PREMIÈRE note à la main gauche d'une mesure qui n'avait
     * encore que la mélodie, `clicPartition` ajoutant la voix manquante au moment de l'écrire.
     */
    cibleDepuisClicPiano(evenement) {
        if (!this.page) return null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return null;
        const boite = svg.getBoundingClientRect();
        const x = (evenement.clientX - boite.left) * (this.page.largeur / boite.width);
        const y = (evenement.clientY - boite.top) * (this.page.hauteur / boite.height);

        const systemes = this.page.ancrages.systemes;
        const S = this.page.geo.S;
        const marge = S * 1.5;
        const systeme = systemes.find(s => y >= s.y - marge && y <= s.y + s.hauteur + marge);
        if (!systeme) return null;

        const milieu = (systeme.yPortee + 4 * S + systeme.yPorteeFa) / 2;
        const voix = y < milieu ? 0 : 1;
        const clef = voix === 0 ? CLEFS.sol : CLEFS.fa;
        const yPorteeVisee = voix === 0 ? systeme.yPortee : systeme.yPorteeFa;

        const mesuresIci = this.page.ancrages.mesures.filter(a => a.systeme === systeme.index);
        if (!mesuresIci.length) return null;
        const mesureAncre = mesuresIci.find(a => x >= a.x && x < a.xFin)
            || (x < mesuresIci[0].x ? mesuresIci[0] : mesuresIci[mesuresIci.length - 1]);

        // L'évènement visé, parmi ceux DÉJÀ posés pour CETTE voix à CETTE mesure — même principe que
        // cibleDepuisClic (« ici », pas « le plus proche »). Aucun (voix pas encore ajoutée à gauche) :
        // 0, la voix neuve n'aura de toute façon qu'un seul évènement à sa naissance.
        const candidats = this.page.ancrages.evenements.filter(a => a.mesure === mesureAncre.index && a.voix === voix);
        const memeX = candidats.filter(a => x >= a.xDebut && x < a.xFin);
        const cibleEvt = memeX[0] || (candidats.length ? (x < candidats[0].xDebut ? candidats[0] : candidats[candidats.length - 1]) : null);

        const pas = pasDeLaPosition(y, yPorteeVisee, S, clef);
        const armure = armureEffective(this.editeur.partition, mesureAncre.index);
        const pitch = hauteurDepuisPas(pas, armure);

        return { mesure: mesureAncre.index, evenement: cibleEvt ? cibleEvt.evenement : 0, corde: 0, voix, pitch };
    }

    clicPartition(evenement) {
        // Un clic simple (sans glisser) abandonne la sélection multiple en cours — la convention
        // universelle : cliquer À CÔTÉ désélectionne. Le clic continue ensuite comme avant.
        if (this.selectionNotes.size) { this.selectionNotes.clear(); this.dessiner(); }
        const auPiano = this.editeur.partition.piste.instrument === 'piano';
        const cible = auPiano ? this.cibleDepuisClicPiano(evenement) : this.cibleDepuisClic(evenement);
        if (!cible) { this.el.zone.focus(); return; }
        // MAJ+CLIC CHOISIT UNE PLAGE DE MESURES, depuis là où le curseur se trouve jusqu'à la mesure
        // cliquée. C'est la convention de toutes les listes, de tous les tableurs et des deux
        // éditeurs de référence : on n'a rien à apprendre. L'ANCRE NE BOUGE PAS d'un Maj+clic au
        // suivant — c'est ce qui permet d'élargir puis de rétrécir sa plage sans la reprendre à zéro.
        if (evenement.shiftKey) {
            const ancre = this.selectionMesures ? this.selectionMesures.ancre : this.editeur.curseur.mesure;
            this.selectionMesures = { ancre, fin: cible.mesure };
            // Le curseur suit quand même : c'est lui qui dira où un collage tombe, et le laisser
            // derrière ferait d'un Ctrl+V un geste dont on ne saurait plus deviner la destination.
            this.editeur.placerCurseur(cible.mesure, cible.evenement, cible.corde, cible.voix, cible.decalage, cible.brut);
            this.dessiner();
            this.el.zone.focus();
            return;
        }
        // Un clic SIMPLE abandonne la plage, comme il abandonne le lasso, et pour la même raison.
        if (this.selectionMesures) this.selectionMesures = null;
        // Au piano, la voix visée peut ne pas encore exister (mesure jamais jouée à cette main) —
        // on l'ajoute ICI, avant de placer le curseur dessus, plutôt que de forcer l'utilisateur à
        // un geste séparé (« + Voix », retiré de la palette guitare/basse — voir edit/raccourcis.js)
        // pour un geste aussi ordinaire qu'écrire à la main gauche.
        const auTelephone = !!this.telephone?.actif();
        if (this.telephone?.enLecture()) cible.voix = Math.min(cible.voix, this.editeur.nbVoixMesure(cible.mesure) - 1);
        if (auPiano && cible.voix >= this.editeur.nbVoixMesure(cible.mesure)) {
            this.editeur.placerCurseur(cible.mesure, 0, 0, 0);
            this.editeur.ajouterVoix();
        }
        this.editeur.placerCurseur(cible.mesure, cible.evenement, cible.corde, cible.voix, cible.decalage, cible.brut);
        // AU TÉLÉPHONE, TOUCHER N'ÉCRIT JAMAIS : le doigt tombe à une ou deux notes près, et chaque toucher raté laissait une note fausse. Il choisit la
        // note la plus proche ; on écrit sur le clavier du bas (voir ui/telephone.js).
        if (auTelephone) this.telephone.apresToucher();
        if (auPiano && auTelephone) this._viserLaHauteur(cible.pitch);
        else if (auPiano) {
            this.editeur.saisirHauteur(cible.pitch);
            if (this.editeur.derniereErreur) { this.message(this.editeur.derniereErreur); this.editeur.derniereErreur = null; }
        }
        this.el.zone.focus();
    }

    // ==========================================================================================
    // Menu contextuel — clic droit sur une note
    // ==========================================================================================

    /**
     * Positionne un panneau flottant (menu contextuel, popover Fichiers…) près d'un point d'ancrage,
     * sans jamais déborder de la fenêtre — un panneau qui commencerait hors écran (clic près d'un
     * bord, bouton collé au bord droit) serait aussi inutilisable qu'absent. `ancre` est soit un
     * POINT `{x, y}` (le clic droit qui a ouvert le menu contextuel), soit un ÉLÉMENT (le bouton
     * Fichiers : le panneau se pose alors juste EN DESSOUS de lui, pas à son coin).
     */
    _positionnerPanneau(panneau, ancre) {
        const r = panneau.getBoundingClientRect();
        let point;
        if (ancre instanceof Element) {
            const ra = ancre.getBoundingClientRect();
            // Par défaut, le panneau se pose SOUS l'ancre — mais un bouton collé au bas de l'écran
            // (le bouton replié « Mesures par ligne », tout en bas de la barre de transport) ne
            // laisse parfois pas assez de place en dessous : le bornage plus bas repousserait alors
            // le panneau VERS LE HAUT tout en le laissant CHEVAUCHER l'ancre elle-même — illisible,
            // et impossible à retoucher pour refermer d'un second tap (trouvé en testant ce nouveau
            // bouton, jamais heurté par Fichiers, qui vit en haut de l'écran avec toute la place
            // voulue en dessous). Se poser AU-DESSUS dans ce cas — le repli standard de tout menu
            // proche d'un bord — règle les deux à la fois, sans rien changer pour une ancre qui a
            // sa place en dessous.
            const manqueEnDessous = ra.bottom + 4 + r.height > window.innerHeight - 8;
            const yAuDessus = ra.top - r.height - 4;
            point = { x: ra.left, y: (manqueEnDessous && yAuDessus >= 4) ? yAuDessus : ra.bottom + 4 };
        } else {
            point = ancre;
        }
        panneau.style.left = Math.max(4, Math.min(point.x, window.innerWidth - r.width - 8)) + 'px';
        panneau.style.top = Math.max(4, Math.min(point.y, window.innerHeight - r.height - 8)) + 'px';
    }

    /**
     * Ferme `panneau` au clic ailleurs ou à Échap ; renvoie le détacheur à appeler quand il se
     * referme par un autre chemin (choisir une action, par exemple) — le même mécanisme pour le menu
     * contextuel et le popover Fichiers. Les écouteurs se posent APRÈS ce tour d'évènement : le
     * geste qui vient d'ouvrir le panneau (clic droit, clic sur le bouton) ne doit pas aussitôt le
     * refermer. `exclure`, s'il est donné, ignore les clics sur cet élément (le bouton qui ouvre le
     * panneau lui-même) : sans quoi le rappuyer dessus le rouvrirait sitôt refermé au lieu de basculer.
     */
    _fermerAuClicAilleurs(panneau, fermer, exclure = null) {
        const surAilleurs = (e) => { if (!panneau.contains(e.target) && e.target !== exclure) fermer(); };
        const surEchap = (e) => { if (e.key === 'Escape') fermer(); };
        setTimeout(() => {
            document.addEventListener('pointerdown', surAilleurs);
            document.addEventListener('keydown', surEchap);
        }, 0);
        return () => {
            document.removeEventListener('pointerdown', surAilleurs);
            document.removeEventListener('keydown', surEchap);
        };
    }

    /** Au piano, la note de l'accord la plus proche de celle qu'on a touchée devient la note visée. */
    _viserLaHauteur(pitch) {
        const l = this.editeur.evenementCourant().notes.map((n) => n.frette).sort((a, b) => Math.abs(a - pitch) - Math.abs(b - pitch));
        if (l.length) { this.editeur.curseur.hauteur = l[0]; this.dessiner(); }
    }

    /** Met la mesure du curseur en boucle, ou retire la boucle qui la contient. Défait par « Annuler », comme au clic droit. */
    basculerBoucleIci() {
        const finEtape = this.etapeBoucle();
        if (this._mesureEnBoucle()) this.lecteur.retirerBoucle(this.editeur.partition); else this.poserBoucleSurMesure(this.editeur.curseur.mesure);
        finEtape(); this.dessiner();
    }

    /**
     * Clic droit sur une case : petit menu d'actions RAPIDES centrées dessus (supprimer, supprimer
     * et décaler, insérer à gauche/à droite, puis — ajouté sur retour utilisateur — ajouter une
     * mesure avant/après et supprimer la mesure), sans repasser par le clavier. Réutilise EXACTEMENT
     * le même ciblage que le clic gauche (cibleDepuisClic) — clic gauche et clic droit doivent
     * désigner la même case au même endroit.
     */
    ouvrirMenuContextuel(evenement) {
        evenement.preventDefault();   // jamais le menu natif du navigateur sur la partition
        if (this.selectionNotes.size) { this.selectionNotes.clear(); this.dessiner(); }
        const auPiano = this.editeur.partition.piste.instrument === 'piano';
        const cible = auPiano ? this.cibleDepuisClicPiano(evenement) : this.cibleDepuisClic(evenement);
        this.fermerMenuContextuel();
        if (!cible) return;
        this.editeur.placerCurseur(cible.mesure, cible.evenement, cible.corde, cible.voix, cible.decalage, cible.brut);
        // AU PIANO, le menu parle de la note touchée, ou de la plus proche : viser une tête au pixel près serait un exercice.
        if (auPiano) {
            this._viserLaHauteur(cible.pitch);
        }
        this.el.zone.focus();

        // Chaque action ferme le menu, exécute la commande, puis se comporte comme un raccourci
        // clavier normal : une erreur refusée (Editeur.derniereErreur) devient un message, sinon on
        // redessine — le même relais qu'utilisent déjà la barre d'outils et le clavier.
        const action = (executer) => () => {
            this.fermerMenuContextuel();
            executer();
            if (this.editeur.derniereErreur) { this.message(this.editeur.derniereErreur); this.editeur.derniereErreur = null; }
            else this.dessiner();
        };
        const items = [
            { texte: auPiano && this.editeur.evenementCourant().notes.length > 1 ? `Supprimer ${nomDeHauteur(this.editeur.noteCourante().frette)}` : 'Supprimer', faire: action(() => this.editeur.effacerNote()) },
            ...(auPiano && this.editeur.evenementCourant().notes.length > 1 ? [{ texte: 'Supprimer l\'accord entier', faire: action(() => this.editeur.effacerAccord()) }] : []),
            { texte: 'Supprimer et décaler la suite', faire: action(() => this.editeur.supprimerEvenement()) },
            { texte: 'Reprendre d\'ici (vider la suite de la mesure)', faire: action(() => this.editeur.viderSuite()) },
            // LA MAUVAISE CORDE, l'erreur la plus courante sur une tablature : la note se déplace, avec sa case, au lieu d'être effacée et réécrite.
            ...(!auPiano && this.editeur.noteCourante() ? [[-1, 'du dessus'], [1, 'du dessous']]
                .filter(([d]) => { const c = this.editeur.curseur.corde + d; return c >= 0 && c < nbCordes(this.editeur.partition) && !this.editeur.evenementCourant().notes.some((n) => n.corde === c); })
                .map(([d, ou]) => ({ texte: `Passer sur la corde ${ou}`, faire: action(() => this.editeur.changerDeCorde(d)) })) : []),
            null,
            { texte: 'Insérer une note à gauche', faire: action(() => this.editeur.insererAvant()) },
            { texte: 'Insérer une note à droite', faire: action(() => this.editeur.insererEvenement()) },
            null,
            // AJOUTÉ (retour utilisateur) : la mesure elle-même se gérait jusqu'ici SEULEMENT depuis
            // la palette (« + Mesure »/« − Mesure », groupe Mesure) — jamais depuis l'endroit même où
            // on vient de cliquer, alors que « ajouter une mesure ICI » est une pensée qui naît sur la
            // note qu'on regarde, pas dans une barre d'outils à part.
            { texte: 'Ajouter une mesure avant', faire: action(() => this.editeur.ajouterMesure(false)) },
            { texte: 'Ajouter une mesure après', faire: action(() => this.editeur.ajouterMesure(true)) },
            { texte: 'Ajouter des mesures…', faire: () => { this.fermerMenuContextuel(); this.ajouterDesMesures(); } },
            // SEULEMENT SUR UNE MESURE QUI PORTE UN `:‖` : ailleurs, le nombre ne commanderait rien,
            // et un réglage sans effet est pire qu'un réglage absent.
            ...(this.editeur.mesureCourante().repriseFin
                ? [{ texte: `Jouer cette reprise N fois… (actuellement ${this.editeur.mesureCourante().nbFois})`,
                     faire: () => { this.fermerMenuContextuel(); this.demanderNbFois(); } }]
                : []),
            { texte: 'Répéter cette mesure', faire: action(() => this.editeur.dupliquerMesure()) },
            { texte: 'Supprimer cette mesure', faire: action(() => this.editeur.supprimerMesure()) },
            null,
            // RETOUR À LA LIGNE (retour utilisateur : « permets-moi de faire un retour à la ligne
            // pour la portée, à l'aide d'un clic droit par exemple »). Ici et non dans la palette :
            // le même retour demandait aussi de GAGNER de la place dans la barre d'outils, et ce
            // geste se pense sur la mesure qu'on regarde. Le libellé dit l'état courant, pour que
            // l'entrée soit lisible sans avoir à deviner si le saut est déjà posé.
            { texte: this.editeur.mesureCourante().sautAvant
                ? 'Ne plus commencer une ligne ici'
                : 'Commencer une nouvelle ligne ici',
              faire: action(() => this.editeur.basculerSautDeLigne()) },
            null,
            // LA SECONDE VOIX SUR TOUT LE MORCEAU. L'interrupteur « 2 voix » de la palette agit sur
            // UNE mesure, ce qui est le bon grain quand une seule en a besoin — mais une pièce
            // écrite à deux voix l'est du début à la fin, et la demander trente-deux fois ferait
            // renoncer. D'où ce geste-ci, à part et explicite : on ne confond pas « ici » et
            // « partout » parce que ce sont deux entrées différentes, à deux endroits différents.
            // Le libellé dit l'état courant, comme celui du saut de ligne juste au-dessus.
            // PAR MESURE, ici aussi — et pas seulement dans la palette. Sur un écran étroit la
            // palette n'affiche pas l'interrupteur (il faisait déborder la rangée du haut : 469px
            // de contenu pour 390 de place), donc le menu est le SEUL chemin. Sur grand écran il
            // double le bouton, ce qui ne coûte rien et suit le geste qu'on est en train de faire.
            { texte: this.editeur.nbVoixMesure() > 1
                ? 'Une seule voix sur cette mesure'
                : 'Deux voix sur cette mesure',
              faire: action(() => this.editeur.basculerDeuxVoix()) },
            // LE SEUL BOUTON pour changer de voix au téléphone, où la palette n'a pas la place de le montrer.
            ...(this.editeur.nbVoixMesure() > 1
                ? [{ texte: `Écrire dans la voix ${(this.editeur.curseur.voix + 1) % this.editeur.nbVoixMesure() + 1}`, faire: action(() => this.editeur.basculerVoix()) }]
                : []),
            { texte: this.editeur.partition.mesures.every(m => m.voix.length > 1)
                ? 'Retirer la seconde voix partout'
                : 'Deux voix sur tout le morceau',
              faire: action(() => {
                  const toutes = this.editeur.partition.mesures.every(m => m.voix.length > 1);
                  const n = this.editeur.deuxVoixPartout(!toutes);
                  if (n) {
                      this.message(toutes
                          ? `Seconde voix retirée de ${n} mesure${n > 1 ? 's' : ''}`
                          : `Seconde voix ajoutée à ${n} mesure${n > 1 ? 's' : ''} — Tab, ou le menu de l'appui long, passe de l'une à l'autre`,
                          4000);
                  }
              }) },
            null,
            // COPIER/COLLER UNE MESURE ENTIÈRE (retour utilisateur : « permets-moi de copier/coller une
            // mesure complète avec clic droit, et de l'insérer là où je le souhaite »). Copier ne
            // modifie rien, donc pas de `action()` ici : ce relais redessine et lit derniereErreur,
            // deux choses sans objet pour un geste qui ne touche pas au document. Un message confirme
            // à la place — sans quoi le clic n'aurait AUCUN retour visible, et on ne saurait pas si la
            // copie a pris.
            // AIDE RYTHMIQUE (retour utilisateur : « je dois pouvoir choisir où l'insérer [...] le
            // placer à la souris ou au doigt »). ICI, et c'est tout l'intérêt : le menu contextuel
            // s'ouvre déjà d'un clic droit ou d'un appui long SUR la mesure visée — l'endroit
            // d'insertion est donc choisi par le geste même qui ouvre la fenêtre, sans rien à régler.
            { texte: 'Lire à partir d\'ici', faire: () => { this.fermerMenuContextuel(); this.lireDepuisLeCurseur(); } },
            { texte: this._mesureEnBoucle() ? 'Retirer la boucle' : 'Mettre cette mesure en boucle', faire: () => {
                this.fermerMenuContextuel();
                this.basculerBoucleIci();
            } },
            { texte: 'N-olet (quintolet, sextolet…)', faire: () => { this.fermerMenuContextuel(); this.choisirNolet(); } },
            { texte: 'Aide rythmique à partir d\'ici…', faire: () => {
                this.fermerMenuContextuel();
                this.ouvrirAideRythme(this.editeur.curseur.mesure);
            } },
            null,
            // LE LIBELLÉ DIT COMBIEN, parce que la plage choisie n'est pas toujours sous les yeux du
            // menu ouvert — « Copier les 4 mesures » se relit, « Copier » se devine.
            { texte: this.libelleCopie(), faire: () => {
                this.fermerMenuContextuel();
                this.copierPlage();
            } },
            // Les collages n'apparaissent que s'il y a quelque chose à coller : une entrée grise en
            // permanence apprendrait seulement qu'on ne peut pas s'en servir.
            ...(this.editeur.peutCollerMesures() ? [
                { texte: this.libelleCollage('remplacer'), faire: this._collerMesures({}) },
                { texte: this.libelleCollage('avant'), faire: this._collerMesures({ inserer: true, avant: true }) },
                { texte: this.libelleCollage('apres'), faire: this._collerMesures({ inserer: true }) },
            ] : []),
        ];

        const menu = this.el.menuContextuel, auTelephone = this.telephone?.actif();
        menu.innerHTML = '';
        if (!auTelephone && this.editeur.evenementCourant()?.notes.length) menu.append(this.rangeeEffets());
        for (const item of auTelephone ? this._menuDuTelephone(items) : items) {
            if (!item) { const hr = document.createElement('hr'); hr.className = 'separateur'; menu.appendChild(hr); continue; }
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = item.texte;
            b.addEventListener('click', item.faire);
            menu.appendChild(b);
        }
        menu.hidden = false;
        // LE DOIGT QUI A OUVERT LE MENU N'Y CHOISIT RIEN. Au téléphone, le menu est trop haut pour s'ouvrir à côté du doigt :
        // il est poussé DESSOUS, et le lever du doigt cliquait l'entrée qui s'y trouvait (« Ajouter une mesure avant »). On
        // attend donc un geste NEUF, un doigt posé après l'ouverture. Voir l'écouteur posé dans brancherInterface.
        this._menuAttendUnGeste = true;
        this._positionnerPanneau(menu, { x: evenement.clientX, y: evenement.clientY });
        this._detacherMenuContextuel = this._fermerAuClicAilleurs(menu, () => this.fermerMenuContextuel());
    }

    /**
     * L'APPUI LONG, EN COURT. Vingt entrées couvraient tout l'écran, « Supprimer cette mesure » sous le pouce. Il ne reste que ce qui parle de la NOTE
     * touchée ; le reste a son popover, nommé, à un toucher d'ici. En « Lire », rien de ce qui modifie.
     */
    _menuDuTelephone(items) {
        const garder = (debuts) => items.filter((x) => x && debuts.some((d) => x.texte.startsWith(d)));
        const vers = (texte, cle) => ({ texte, faire: () => { this.fermerMenuContextuel(); this.telephone.ouvrir(cle); } });
        const lecture = garder(['Lire à partir', 'Mettre cette mesure en boucle', 'Retirer la boucle']);
        if (this.telephone.enLecture()) return [...lecture, null, { texte: 'Écrire ici', faire: () => { this.fermerMenuContextuel(); this.telephone.ecrire(); } }];
        const note = this.editeur.evenementCourant()?.notes.length;
        const effacer = garder(['Supprimer']).filter((x) => x.texte !== 'Supprimer cette mesure').map((x) => (x.texte === 'Supprimer' ? { ...x, texte: 'Supprimer la note' } : x));
        return [...effacer, ...garder(['Passer sur la corde']), null, ...garder(['Insérer une note']), null,
            ...garder(['Écrire dans la voix']), ...lecture, null, ...(note ? [vers('Effets…', 'effets')] : []), vers('Cette mesure…', 'mesure')];
    }

    /**
     * LES EFFETS DE LA NOTE CLIQUÉE, en icônes en tête du menu, comme la mini-barre des traitements de texte. Le menu RESTE OUVERT : le bend se
     * règle par appuis successifs, et deux effets sur une note sont courants. Absents sur un silence, où ils ne feraient rien.
     */
    rangeeEffets() {
        const rang = document.createElement('div'); rang.className = 'rangee-effets'; rang.setAttribute('role', 'group'); rang.setAttribute('aria-label', 'Effets de la note');
        const boutons = ACTIONS.filter((a) => a.groupe === 'effet' && (typeof a.palette === 'function' ? a.palette(this.editeur) : a.palette !== false)).map((a) => {
            const b = document.createElement('button'), t = toucheDe(a); b.type = 'button'; b.className = 'btn-effet'; b.dataset.effet = a.id; b.innerHTML = rendreApercu(a);
            b.title = a.libelle + (t ? ` (${t})` : ''); b.setAttribute('aria-label', a.libelle);
            b.addEventListener('click', () => {
                a.faire(this.editeur);
                if (this.editeur.derniereErreur) { this.message(this.editeur.derniereErreur); this.editeur.derniereErreur = null; } else this.dessiner();
                montrer();
            });
            return [b, a];
        });
        const montrer = () => { for (const [b, a] of boutons) { const on = !!a.actif(this.editeur); b.classList.toggle('actif', on); b.setAttribute('aria-pressed', String(on)); } };
        rang.append(...boutons.map(([b]) => b)); montrer();
        return rang;
    }

    fermerMenuContextuel() {
        this.el.menuContextuel.hidden = true;
        this._detacherMenuContextuel?.();
        this._detacherMenuContextuel = null;
    }

    /**
     * Bouton « Fichiers » (barre du haut) : les actions de fichier — jusqu'ici six icônes séparées,
     * peu claires prises isolément (retour utilisateur : « on ne comprend pas assez ») — réunies
     * dans un seul panneau à libellés en toutes lettres. Même mécanique que le menu contextuel
     * juste au-dessus (_positionnerPanneau/_fermerAuClicAilleurs), posé sous le bouton plutôt qu'au
     * point de clic ; ses boutons sont peuplés UNE FOIS dans index.html, câblés dans
     * brancherInterface — leurs actions ne dépendent jamais de ce qui a été cliqué, rien à
     * reconstruire à chaque ouverture, à la différence du menu contextuel.
     */
    basculerPopoverFichiers() {
        if (!this.el.popoverFichiers.hidden) { this.fermerPopoverFichiers(); return; }
        const popover = this.el.popoverFichiers;
        popover.hidden = false;
        this.el.btnFichiers.setAttribute('aria-expanded', 'true');
        this._positionnerPanneau(popover, this.el.btnFichiers);
        // AU CLAVIER : on entre dans le menu en l'ouvrant, les flèches y circulent. Les touches s'arrêtent là — Tab et les flèches sont des
        // gestes d'écriture sur la partition. Échap se traite ICI aussi : confié à l'écouteur général, il laissait souvent le menu ouvert.
        const boutons = () => [...popover.querySelectorAll('button')].filter((b) => b.offsetParent);
        popover.onkeydown = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.fermerPopoverFichiers(); this.el.btnFichiers.focus(); return; }
            const pas = { ArrowDown: 1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key], l = boutons();
            if (!l.length) return;      // menu déjà refermé, dont un bouton caché gardait le focus : la touche est pour la partition
            if (pas) { e.preventDefault(); l[(l.indexOf(document.activeElement) + pas + l.length) % l.length].focus(); }
            e.stopPropagation();
        };
        boutons()[0]?.focus({ preventScroll: true });
        this._detacherPopoverFichiers = this._fermerAuClicAilleurs(popover, () => this.fermerPopoverFichiers(), this.el.btnFichiers);
    }

    /**
     * Ouvre le panneau des trois champs de l'en-tête, ancré sur la ligne touchée.
     *
     * Retour utilisateur : « on risque de se perdre pour savoir comment changer le titre. Permets-moi
     * de modifier titre / sous-titre / artiste au niveau du titre au-dessus de la portée directement,
     * pas dans la barre d'outils. » Le titre se modifie donc LÀ OÙ IL SE LIT.
     *
     * LES TROIS CHAMPS ENSEMBLE, pas seulement celui qu'on vient de toucher : un sous-titre ou un
     * artiste VIDE n'a rien de gravé sur quoi cliquer (le bloc de titre se resserre sur ce qui existe,
     * voir poserEnTete), et les atteindre demanderait sinon de deviner qu'ils existent. Le champ de la
     * ligne touchée reçoit le focus — cliquer le sous-titre ouvre bien sur le sous-titre.
     */
    ouvrirEditeurEnTete(ancre, champVise = 'titre') {
        const p = this.el.panneauEnTete;
        if (!p.hidden) { this.fermerEditeurEnTete(); return; }
        this.remplirEditeurEnTete();
        p.hidden = false;
        this._positionnerPanneau(p, ancre);
        // `ancre` n'est PAS passée en exception au clic-ailleurs (contrairement à un bouton-bascule) :
        // ce <text> disparaît au premier rendu suivant, remplacé par un autre — une exception sur un
        // nœud détaché ne protégerait plus rien, et le titre n'est de toute façon pas une bascule.
        this._detacherPanneauEnTete = this._fermerAuClicAilleurs(p, () => this.fermerEditeurEnTete());
        p.querySelector(`[data-meta="${champVise}"]`)?.focus();
    }

    /** Recharge les trois champs depuis le morceau — à l'ouverture, et si le document change sous eux. */
    remplirEditeurEnTete() {
        for (const champ of this.el.panneauEnTete.querySelectorAll('[data-meta]')) {
            const valeur = this.editeur.partition.meta[champ.dataset.meta] || '';
            // Jamais pendant qu'on y tape : réécrire la valeur d'un champ qui a le focus replacerait
            // le curseur de saisie à la fin à chaque lettre — la frappe deviendrait inutilisable.
            if (document.activeElement !== champ) champ.value = valeur;
        }
    }

    fermerEditeurEnTete() {
        this.el.panneauEnTete.hidden = true;
        this._detacherPanneauEnTete?.();
        this._detacherPanneauEnTete = null;
        this.el.zone.focus();
    }

    fermerPopoverFichiers() {
        this.el.popoverFichiers.hidden = true;
        this.el.btnFichiers.setAttribute('aria-expanded', 'false');
        this._detacherPopoverFichiers?.();
        this._detacherPopoverFichiers = null;
    }

    /**
     * « Mesures par ligne » (barre de transport) : sur téléphone, six boutons toujours visibles
     * pesaient trop dans une rangée déjà chargée — Lecture/Stop, Tempo, Métronome (retour
     * utilisateur : « la barre de transport est trop tassée »). Troisième popover à réutiliser
     * _positionnerPanneau/_fermerAuClicAilleurs (après le menu contextuel et Fichiers, juste plus
     * haut) : même mécanique déjà éprouvée deux fois, rien à réinventer.
     *
     * Visibilité par CLASSE CSS (`.ouvert`) plutôt que l'attribut `hidden` qu'utilise le popover
     * Fichiers : `hidden` s'appliquerait à TOUTES les tailles d'écran, alors que ce groupe doit
     * rester EN LIGNE, sans le moindre popover, dès qu'il y a la place (voir .groupe-mesures-ligne
     * dans style.css) — exactement le choix déjà fait pour le popover « Effets » de la barre
     * d'outils (voir ui/toolbar.js#basculerGroupeEffets), pour la même raison, mais gardé ICI
     * puisque c'est ce module-ci qui construit déjà ce groupe (construireBoutonsMesuresLigne),
     * comme Effets reste dans toolbar.js qui construit le sien.
     *
     * Le contenu du popover ouvert reste EXACTEMENT les six mêmes boutons qu'en ligne sur grand
     * écran : jamais un menu déroulant caché derrière ce bouton (voir le commentaire de conception
     * dans index.html) — seul leur CONTENEUR change de place et de présentation.
     */
    basculerGroupeMesuresLigne() {
        const g = this.el.groupeMesuresLigne;
        if (g.classList.contains('ouvert')) { this.fermerGroupeMesuresLigne(); return; }
        g.classList.add('ouvert');
        this.el.btnMesuresLigneBascule.setAttribute('aria-expanded', 'true');
        // Mesuré APRÈS l'ouverture (`.ouvert` pose `position: fixed` en CSS) : un élément encore
        // `display: none` n'a ni largeur ni hauteur à lire — même remarque que basculerGroupeEffets.
        this._positionnerPanneau(g, this.el.btnMesuresLigneBascule);
        this._detacherGroupeMesuresLigne = this._fermerAuClicAilleurs(g, () => this.fermerGroupeMesuresLigne(), this.el.btnMesuresLigneBascule);
    }

    fermerGroupeMesuresLigne() {
        this.el.groupeMesuresLigne.classList.remove('ouvert');
        this.el.btnMesuresLigneBascule?.setAttribute('aria-expanded', 'false');
        this._detacherGroupeMesuresLigne?.();
        this._detacherGroupeMesuresLigne = null;
    }

    // ==========================================================================================
    // Sélection multiple — glisser un rectangle sur la partition
    // ==========================================================================================

    /**
     * Point de départ commun au CLIC (place le curseur) et au GLISSER (sélection multiple) : les
     * deux commencent de la même façon, et ne se distinguent qu'au premier mouvement franc — sous un
     * seuil de quelques pixels, c'est un clic, sans quoi la main la plus stable ne cliquerait jamais
     * exactement au même pixel deux fois de suite. Au-delà, plus aucun doute : c'est un lasso.
     */
    demarrerGeste(e) {
        if (e.button !== 0) return;   // le lasso ne répond qu'au bouton principal

        // LA BANDE DE BOUCLE, SOUS LA TAB, AVANT TOUTE AUTRE LECTURE DU GESTE — souris ET doigt à la
        // fois (voir demarrerGesteBoucle) : un geste qui commence là ne doit jamais être confondu
        // avec un lasso, un étirement de durée, ou un défilement tactile de la partition. UNE
        // POIGNÉE (voir poigneeBoucleAuPoint) est testée EN PREMIER, avant la bande générique : sa
        // zone de prise déborde volontairement la sienne (voir sa docblock), et saisir précisément
        // un bord doit toujours l'emporter sur « redéfinir toute la zone depuis ce point ».
        const bordPoignee = this.poigneeBoucleAuPoint(e.clientX, e.clientY);
        if (bordPoignee) { this.demarrerGesteBoucleBord(e, bordPoignee); return; }
        const mesureAncre = this.mesureDansBandeBoucle(e.clientX, e.clientY);
        if (mesureAncre != null) { this.demarrerGesteBoucle(e, mesureAncre); return; }

        // AU DOIGT, GLISSER VEUT DIRE DÉFILER — jamais lassoter. Sur un téléphone, faire glisser la
        // partition est le SEUL moyen d'atteindre le reste du morceau ; armer le lasso sur ce geste
        // rendait la partition impossible à parcourir (et dessinait un rectangle de sélection à
        // chaque tentative). Le tap simple, lui, garde tout son sens : il place le curseur, comme un
        // clic. Le lasso reste donc un geste de SOURIS, disponible sur les appareils hybrides qui
        // rapportent les deux pointeurs. Voir aussi `touch-action: pan-x pan-y` dans style.css, qui
        // rend le défilement au navigateur sur ces mêmes appareils.
        if (e.pointerType === 'touch' || e.pointerType === 'pen') {
            this.demarrerGesteTactile(e);
            return;
        }

        const depart = { x: e.clientX, y: e.clientY };
        let mode = null;   // null tant qu'on ne sait pas : 'lasso' | 'duree'
        const SEUIL = 4;
        // ÉTIRER UNE NOTE, OU LASSOTER ? La DIRECTION du geste tranche, et elle seule. Étirer une
        // note pour la faire durer plus longtemps est un mouvement HORIZONTAL par nature — c'est
        // l'axe du temps sur une partition ; encadrer plusieurs notes est un mouvement quelconque,
        // presque toujours en diagonale. Un geste qui part franchement de côté, DEPUIS UNE NOTE,
        // est donc un étirement ; tout le reste reste le lasso d'avant. Aucun modificateur à
        // connaître, et les deux gestes ne se marchent pas dessus.
        // (Retour utilisateur : « la longueur de la note à tenir, on ne comprend pas trop comment
        // faire, je pense qu'il faut pouvoir étirer à la souris ».)
        const surNote = this.noteSousLePointeur(e);

        const surMouvement = (ev) => {
            const dx = ev.clientX - depart.x, dy = ev.clientY - depart.y;
            if (!mode) {
                if (Math.hypot(dx, dy) < SEUIL) return;
                if (surNote && Math.abs(dx) > Math.abs(dy)) { mode = 'duree'; this.demarrerEtirement(surNote); }
                else { mode = 'lasso'; this.demarrerLasso(depart); }
            }
            if (mode === 'duree') this.etendreEtirement(dx);
            else this.etendreLasso(ev);
        };
        const surRelache = (ev) => {
            window.removeEventListener('pointermove', surMouvement);
            window.removeEventListener('pointerup', surRelache);
            if (mode === 'duree') this.terminerEtirement();
            else if (mode === 'lasso') this.terminerLasso(ev);
            else this.clicPartition(e);   // pas de mouvement franc : un clic ordinaire
        };
        window.addEventListener('pointermove', surMouvement);
        window.addEventListener('pointerup', surRelache);
    }

    /**
     * L'évènement SONNANT sous le pointeur, ou `null` (silence, espace vide, hors partition). Sert à
     * décider si un glisser peut être un étirement de durée : on n'étire pas le vide.
     */
    noteSousLePointeur(e) {
        // Au piano, la cible ordinaire ne connaît que la main droite : étirer une basse allongeait la note d'au-dessus.
        const cible = this.editeur.auClavier() ? this.cibleDepuisClicPiano(e) : this.cibleDepuisClic(e);
        if (!cible) return null;
        const evenement = this.editeur.partition.mesures[cible.mesure]?.voix[cible.voix]?.evenements[cible.evenement];
        if (!evenement || evenement.silence || !evenement.notes.length) return null;
        // SUR LE CHIFFRE OU LA TÊTE, pas seulement à sa hauteur dans le temps. Encadrer un passage est un geste presque horizontal lui aussi : commencé
        // au-dessus d'une note, il l'étirait, et une croche devenait une ronde (27/12).
        const svg = this.el.feuille.querySelector('svg').getBoundingClientRect(), k = svg.width / this.page.largeur, ST = this.page.geo.ST ?? this.page.geo.S, S = this.page.geo.S;
        const a = this.page.ancrages.evenements.find((x) => x.mesure === cible.mesure && x.evenement === cible.evenement && x.voix === cible.voix);
        const x = (e.clientX - svg.left) / k, y = (e.clientY - svg.top) / k;
        // Au doigt, on vise large ; à la souris, la marge s'arrête au bord du chiffre : un lasso part juste à côté de la première note.
        const doigt = e.pointerType === 'touch', dx = Math.abs(x - a.x);
        const surChiffre = a.yTab != null && evenement.notes.some((n) => Math.abs(y - a.yTab - n.corde * ST) < (doigt ? 0.7 : 0.55) * ST && dx < (doigt ? 1.3 : String(n.frette).length > 1 && !n.ghost ? 0.85 : 0.6) * ST);
        const surTete = (a.tetes || []).some((t) => Math.abs(y - t.y) < S && dx < (doigt ? 1.6 : 0.9) * S);
        return surChiffre || surTete ? cible : null;
    }

    /**
     * ÉTIREMENT D'UNE DURÉE À LA SOURIS — le geste demandé pour régler « la longueur de la note à
     * tenir » sans passer par la palette.
     *
     * APPLIQUÉ AU RELÂCHEMENT, PAS EN CONTINU. Changer une durée peut faire déborder la mesure et
     * déclencher une répartition sur des mesures neuves (voir Editeur._essaierNouvelleDuree) : le
     * faire à chaque pixel remettrait la partition en page des dizaines de fois par geste, et
     * laisserait autant d'entrées d'annulation. On montre donc la figure VISÉE pendant le glisser, et
     * on ne touche au document qu'une fois, à la fin — un seul Ctrl+Z pour tout défaire.
     */
    demarrerEtirement(cible) {
        this.editeur.placerCurseur(cible.mesure, cible.evenement, cible.corde, cible.voix, cible.decalage, cible.brut);
        const valeur = this.editeur.evenementCourant().duree.valeur;
        this._etirement = { indexDepart: VALEURS_FIGURES.indexOf(valeur), valeurVisee: valeur };
    }

    etendreEtirement(dx) {
        if (!this._etirement) return;
        // Un cran par PAS_ETIREMENT pixels : assez large pour qu'un tremblement ne change rien, assez
        // court pour parcourir toute l'échelle des figures sans traverser l'écran.
        const PAS_ETIREMENT = 34;
        const crans = Math.round(dx / PAS_ETIREMENT);
        // Vers la DROITE = plus LONG. Les valeurs vont de la ronde (1) à la triple-croche (32) : plus
        // la valeur est grande, plus la figure est brève — l'index décroît donc quand on allonge.
        const i = Math.max(0, Math.min(VALEURS_FIGURES.length - 1, this._etirement.indexDepart - crans));
        const valeur = VALEURS_FIGURES[i];
        if (valeur === this._etirement.valeurVisee) return;
        this._etirement.valeurVisee = valeur;
        this.message(`Durée : ${NOMS_FIGURES[i]}`, 1200);
    }

    terminerEtirement() {
        const etirement = this._etirement;
        this._etirement = null;
        if (!etirement) return;
        if (etirement.valeurVisee === VALEURS_FIGURES[etirement.indexDepart]) return;   // rien n'a changé
        this.editeur.appliquerDuree(etirement.valeurVisee);
        if (this.editeur.derniereErreur) { this.message(this.editeur.derniereErreur); this.editeur.derniereErreur = null; }
    }

    /**
     * LE GESTE TACTILE SUR LA PARTITION, ses trois issues possibles :
     *   • TAP franc (doigt levé sans avoir bougé) → place le curseur, comme un clic ;
     *   • APPUI MAINTENU (550 ms sans bouger) → ouvre le menu contextuel, l'équivalent tactile du
     *     clic droit — sans lui, supprimer/insérer sont purement inatteignables au doigt, un
     *     téléphone n'ayant pas de second bouton ;
     *   • GLISSER → on ne fait RIEN, et c'est le but : le navigateur fait défiler la partition (voir
     *     `touch-action: pan-x pan-y` dans style.css), seul moyen d'atteindre le reste du morceau.
     *
     * Le tap est traité ICI plutôt que laissé au `click` de synthèse du navigateur : ce dernier
     * arrive après un délai variable, et surtout il arriverait AUSSI après un appui long, rouvrant
     * aussitôt le curseur sur la note dont on vient d'ouvrir le menu.
     *
     * Les réglages (550 ms, 10 px) sont ceux, éprouvés, de HarmoHub, plutôt que deux nouveaux nombres
     * inventés : même geste, même famille d'applications, même impression sous le doigt. La tolérance
     * compte autant que le délai — un doigt posé n'est jamais parfaitement immobile, sans elle l'appui
     * long ne se déclencherait presque jamais ; trop grande, elle volerait le défilement.
     */
    demarrerGesteTactile(e) {
        const DELAI = 550, TOLERANCE = 10;
        const depart = { x: e.clientX, y: e.clientY };
        let minuterie = null;
        let resolu = false;   // le menu s'est ouvert, ou le doigt a franchement glissé : plus de tap

        const detacher = () => {
            if (minuterie) { clearTimeout(minuterie); minuterie = null; }
            window.removeEventListener('pointermove', surMouvement);
            window.removeEventListener('pointerup', surRelache);
            window.removeEventListener('pointercancel', surAnnulation);
        };
        const surMouvement = (ev) => {
            if (resolu) return;
            // Un défilement franc annule l'appui long ET le tap : on voulait parcourir la partition,
            // pas y écrire.
            if (Math.hypot(ev.clientX - depart.x, ev.clientY - depart.y) > TOLERANCE) {
                resolu = true;
                detacher();
            }
        };
        const surRelache = () => {
            detacher();
            if (!resolu) this.clicPartition(e);   // doigt levé sans avoir bougé : un tap
        };
        const surAnnulation = () => { resolu = true; detacher(); };

        minuterie = setTimeout(() => {
            minuterie = null;
            resolu = true;
            detacher();
            this.ouvrirMenuContextuel(e);
        }, DELAI);

        window.addEventListener('pointermove', surMouvement, { passive: true });
        window.addEventListener('pointerup', surRelache);
        window.addEventListener('pointercancel', surAnnulation);
    }

    /** Crée l'overlay du rectangle : un simple <div>, pas une primitive de la liste d'affichage —
     * un geste d'interface transitoire n'a rien à faire dans ce que partagent l'écran et le PDF. */
    demarrerLasso(depart) {
        const el = document.createElement('div');
        el.className = 'lasso-selection';
        this.el.zone.appendChild(el);
        this._lasso = { el, depart };
        this.positionnerLasso(depart);
    }

    positionnerLasso(point) {
        const { el, depart } = this._lasso;
        const rz = this.el.zone.getBoundingClientRect();
        const x1 = Math.min(depart.x, point.x) - rz.left + this.el.zone.scrollLeft;
        const y1 = Math.min(depart.y, point.y) - rz.top + this.el.zone.scrollTop;
        el.style.left = `${x1}px`;
        el.style.top = `${y1}px`;
        el.style.width = `${Math.abs(point.x - depart.x)}px`;
        el.style.height = `${Math.abs(point.y - depart.y)}px`;
    }

    etendreLasso(ev) {
        if (this._lasso) this.positionnerLasso({ x: ev.clientX, y: ev.clientY });
    }

    /**
     * Relâche du lasso : le rectangle passe en coordonnées DE PAGE (la même conversion que
     * clicPartition, pour que sélection et clic désignent toujours le même endroit), et toute note
     * dont l'ancrage tombe dedans — sur la tablature, où se fait la saisie — entre dans la sélection.
     */
    terminerLasso(ev) {
        const { depart } = this._lasso;
        this._lasso.el.remove();
        this._lasso = null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg || !this.page) return;

        const boite = svg.getBoundingClientRect();
        const versPage = (clientX, clientY) => ({
            x: (clientX - boite.left) * (this.page.largeur / boite.width),
            y: (clientY - boite.top) * (this.page.hauteur / boite.height),
        });
        const a = versPage(depart.x, depart.y), b = versPage(ev.clientX, ev.clientY);
        const xMin = Math.min(a.x, b.x), xMax = Math.max(a.x, b.x);
        const yMin = Math.min(a.y, b.y), yMax = Math.max(a.y, b.y);

        const nouvelle = new Set();
        for (const evt of this.page.ancrages.evenements) {
            for (const note of evt.ref.notes) {
                const y = this.ordonneeDeNote(evt, note);
                if (evt.x >= xMin && evt.x <= xMax && y >= yMin && y <= yMax) {
                    nouvelle.add(this.cleDeNote(evt, note));
                }
            }
        }
        this.selectionNotes = nouvelle;
        this.el.zone.focus();
        this.dessiner();
    }

    /** Les notes prises au lasso, en repères que l'éditeur sait lire. */
    notesSelectionnees() {
        return [...this.selectionNotes].map((cle) => {
            const [mesure, voix, evenement, corde, frette] = cle.split(':').map(Number);
            return { mesure, voix, evenement, corde, frette };
        });
    }

    /** Le repère d'une note choisie. Au clavier toutes les notes ont la corde 0 : sa hauteur s'ajoute, sinon un accord n'aurait qu'un repère. */
    cleDeNote(evt, note) { return `${evt.mesure}:${evt.voix}:${evt.evenement}:${note.corde}${evt.yTab == null ? ':' + note.frette : ''}`; }

    /** Où la note se voit : sur sa corde, ou sur la portée quand il n'y a pas de tablature. */
    ordonneeDeNote(evt, note) { return evt.yTab == null ? evt.tetes?.find((t) => t.frette === note.frette)?.y : evt.yTab + note.corde * this.page.geo.ST; }

    /** Surlignage des notes sélectionnées, une case à la fois. */
    marquesSelection() {
        if (!this.selectionNotes.size || !this.page) return [];
        const ST = this.page.geo.ST ?? this.page.geo.S * 1.3;
        const marques = [];
        for (const evt of this.page.ancrages.evenements) {
            for (const note of evt.ref.notes) {
                if (!this.selectionNotes.has(this.cleDeNote(evt, note))) continue;
                const y = this.ordonneeDeNote(evt, note);
                marques.push({ t: 'rect', x: evt.x - ST * 0.62, y: y - ST * 0.56, w: ST * 1.24, h: ST * 1.12, couleur: 'var(--selection-halo)' });
            }
        }
        return marques;
    }

    /**
     * Bande de boucle de lecture : une piste fine sous la TAB de chaque système visible, où glisser
     * (souris ou doigt, voir demarrerGesteBoucle) une zone de mesures à rejouer en boucle — le même
     * principe que HarmoHub (loopRange), déplacé sous la grille plutôt que sur les numéros de
     * mesure : exactement l'espace qu'occupait la réglette avant son retrait, resté vide depuis.
     *
     * TOUJOURS UNE PISTE PAR SYSTÈME, même sans aucune boucle active, INVISIBLE (couleur alpha nul) :
     * c'est elle qui reçoit le geste de départ (voir mesureDansBandeBoucle) et qui porte
     * `touch-action: none` (voir style.css, .bande-boucle) — sans elle, un geste au doigt à cet
     * endroit ferait défiler la partition au lieu de dessiner une zone, exactement ce que ce module
     * évite déjà pour tout le reste de la partition (voir demarrerGesteTactile). La zone elle-même,
     * quand il y en a une, se dessine PAR-DESSUS cette piste (couleur bien visible cette fois) —
     * l'ordre ne change rien ici, la piste étant invisible.
     */
    marquesBoucle() {
        if (!this.page) return [];
        const S = this.page.geo.S;
        const systemes = this.systemesVisibles() || this.page.ancrages.systemes;
        const boucle = this.lecteur.boucleLecture;
        const marques = [];
        for (const sys of systemes) {
            const y = sys.yBas + HAUT_BANDE_BOUCLE * S;
            const h = (this.basBandeDuSysteme(sys) - HAUT_BANDE_BOUCLE) * S;   // zone de SAISIE — grandit au doigt
            marques.push({ t: 'rect', x: sys.xDebut, y, w: sys.xFin - sys.xDebut, h,
                couleur: 'rgba(255, 152, 0, 0)', classe: 'bande-boucle' });

            // PENDANT UN GESTE, LA BANDE POSÉE S'EFFACE et laisse l'aperçu seul (voir
            // poserApercuBoucle) : sans cela on verrait DEUX bandes, l'ancienne figée sous la
            // nouvelle qui suit le doigt — et on ne saurait plus laquelle on est en train de définir.
            if (!boucle || this._gesteBoucle) continue;
            // LES DEUX BORDS SE LISENT AU SEUL ENDROIT QUI SAIT LES CALCULER (bordsBoucleDuSysteme) —
            // le même que celui où la poignée s'ATTRAPE. Voir le docblock de cette méthode : les
            // avoir écrits deux fois est exactement ce qui avait rendu les poignées insaisissables.
            // `null` = ce système ne porte aucun morceau de la boucle : rien à dessiner ici.
            const bords = this.bordsBoucleDuSysteme(sys);
            if (!bords) continue;
            const { x1, x2 } = bords;
            // Marge d'affichage (voir MARGE_BOUCLE_LATERALE/VERTICALE) : x1/x2/y/h restent les
            // valeurs BRUTES (zone de saisie, celle ci-dessus) ; xAff*/yAff/hAff sont celles, en
            // retrait, qu'on montre réellement — halo ET poignées ci-dessous. L'ÉPAISSEUR visuelle
            // (hVisuel) reste TOUJOURS celle qu'aurait la bande à la SOURIS, CENTRÉE dans la zone de
            // saisie ci-dessus — laquelle, elle, grandit au doigt (voir basBandeBoucle) : l'œil ne
            // voit donc jamais cette différence, seule la PRISE tout autour s'élargit.
            const margeCote = MARGE_BOUCLE_LATERALE * S;
            const xAff1 = x1 + margeCote, xAff2 = x2 - margeCote;
            const hAff = Math.max(0, (BAS_BANDE_BOUCLE - HAUT_BANDE_BOUCLE - 2 * MARGE_BOUCLE_VERTICALE) * S);
            const yAff = y + (h - hAff) / 2;
            // `classe: 'bande-boucle'` ICI AUSSI (retour utilisateur : « je n'arrive pas à définir
            // la barre [...] mon téléphone veut faire bouger l'écran lorsque j'essaye de la placer
            // ou de l'étirer ») : ce halo et les deux poignées ci-dessous se dessinent PAR-DESSUS la
            // piste invisible (voir le docblock de la fonction) — au DOIGT, une fois une boucle déjà
            // posée, c'est donc EUX que le doigt touche en premier, jamais la piste dessous. Sans
            // leur propre `touch-action: none` (porté par cette classe, voir style.css), ce
            // sont des rectangles ORDINAIRES aux yeux du navigateur, qui reprend alors la main pour
            // faire défiler la page — exactement le défaut que la piste invisible seule ne suffisait
            // plus à éviter dès qu'une boucle existait déjà.
            marques.push({ t: 'rect', x: xAff1, y: yAff, w: Math.max(0, xAff2 - xAff1), h: hAff, couleur: 'var(--lecture-halo)', classe: 'bande-boucle' });

            // POIGNÉES (voir LARGEUR_POIGNEE_BOUCLE) — seulement sur le VRAI bord GLOBAL de la
            // boucle (`touche` inclut l'ancrage de boucle.debut/fin lui-même), jamais sur un simple
            // retour à la ligne d'une boucle qui court sur plusieurs systèmes : ce bord-LÀ n'a rien à
            // étirer, il n'existe que parce que la portée a tourné (même distinction que HarmoHub,
            // voir buildLoopRangeBars). Centrées sur le VRAI bord de mesure (x1/x2, pas xAff1/xAff2)
            // — le même x que poigneeBoucleAuPoint : la poignée se voit EXACTEMENT là où elle se
            // saisit, quitte à déborder un peu du halo désormais en retrait. Couleur PLEINE
            // (`--lecture`, celle du curseur de lecture) plutôt que le halo translucide du reste de
            // la bande : un repère franc, pas une nuance de plus dans le dégradé.
            // `classe: 'bande-boucle'` ICI AUSSI, même raison que le halo juste au-dessus : la
            // poignée est ce que le doigt vise PRÉCISÉMENT pour étirer (retour utilisateur), donc le
            // premier rectangle qu'il touche — sans son propre touch-action:none, c'est justement
            // LÀ que le navigateur reprenait la main pour faire défiler.
            // `poignee-boucle` EN PLUS de `bande-boucle` : la première sert à les RETROUVER pour la
            // surbrillance au survol (retour utilisateur : « en plus du curseur qui change, il faut
            // mettre en surbrillance les 2 petites poignées »), la seconde porte le touch-action.
            const largeurPx = LARGEUR_POIGNEE_BOUCLE * S;
            if (bords.aDebut) {
                marques.push({ t: 'rect', x: x1 - largeurPx / 2, y: yAff, w: largeurPx, h: hAff, couleur: 'var(--lecture)', classe: 'bande-boucle poignee-boucle poignee-debut' });
            }
            if (bords.aFin) {
                marques.push({ t: 'rect', x: x2 - largeurPx / 2, y: yAff, w: largeurPx, h: hAff, couleur: 'var(--lecture)', classe: 'bande-boucle poignee-boucle poignee-fin' });
            }
        }
        return marques;
    }

    /**
     * CALE UN INSTANT SUR LE TEMPS LE PLUS PROCHE — ce à quoi la bande de boucle se repose quand on
     * la lâche.
     *
     * LE TEMPS, NI LA MESURE NI LA CROCHE, et c'est une décision prise avec l'utilisateur (« penses-tu
     * que c'est une bonne idée de placer la barre à la croche près ? ») :
     *   • UNE BORNE DE BOUCLE S'ENTEND. Au rebouclage, le point de reprise est un évènement
     *     rythmique ; s'il tombe une croche à côté de la phrase, on entend un faux pas à chaque tour,
     *     alors que c'est justement la pulsation qu'on cherche à installer en bouclant. Sur les huit
     *     croches d'une mesure, une ou deux sont des frontières musicales — affiner ne multiplie donc
     *     pas les bonnes réponses, mais les mauvaises.
     *   • LE TEMPS EST TOUJOURS UNE POSITION MUSICALE, dans toutes les signatures. La demi-mesure ne
     *     l'est pas : en 3/4 elle tombe au milieu du temps 2, frontière de rien.
     *   • LA CIBLE TIENT SOUS LE DOIGT. Mesuré à l'écran : au zoom par défaut une mesure fait 204px,
     *     donc 51px le temps et 26px la croche — quand le repère tactile que le projet s'impose
     *     partout ailleurs est de 44px (voir --h-bouton). La croche demanderait de viser plus fin que
     *     le geste ne sait l'exprimer.
     * Et `uniteDeGroupement` est déjà la fonction qui décide de la ligature et des clics du métronome :
     * on réutilise la notion de temps du projet plutôt que d'en inventer une seconde.
     */
    callerAuTemps(position) {
        const partition = this.editeur.partition;
        const i = this.mesureDeLaPosition(position);
        const debut = positionDebutMesure(partition, i);
        const capacite = longueurMesure(partition, i);
        const temps = uniteDeGroupement(signatureEffective(partition, i)) || 1;
        // En 7/8, le temps qu'on entend est le PAQUET de croches : une boucle calée au milieu de l'un d'eux boiterait.
        const departs = departsDeGroupes(signatureEffective(partition, i));
        const cale = departs ? debut + [...departs, capacite].reduce((a, b) => (Math.abs(position - debut - b) < Math.abs(position - debut - a) ? b : a))
            : debut + Math.round((position - debut) / temps) * temps;
        // BORNÉ À LA MESURE : arrondir le dernier temps vers le haut donnerait une position au-delà
        // de la barre, c'est-à-dire déjà dans la mesure suivante — la bande y gagnerait un bout de
        // mesure que le doigt n'a jamais survolé.
        return Math.max(debut, Math.min(debut + capacite, cale));
    }

    /**
     * L'INSTANT SOUS UN POINT D'ÉCRAN, avec le système et l'abscisse qui vont avec — ce que le geste
     * de boucle suit pendant qu'on glisse.
     *
     * L'ABSCISSE RENDUE EST CELLE DU POINTEUR, pas celle de l'instant recalculé : la bande doit coller
     * au doigt, pas à la note la plus proche. `position`, lui, est l'instant que cette abscisse
     * désigne — c'est LUI qu'on calera au temps au relâchement.
     *
     * @param {number} [mesureImposee] mesure à utiliser plutôt que celle sous le point — pour le
     *   tout premier appel d'un geste, où l'appelant a déjà fait le tri (bande, poignée…).
     */
    instantSousLePoint(clientX, clientY, mesureImposee = null) {
        if (!this.page) return null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return null;
        const boite = svg.getBoundingClientRect();
        const x = (clientX - boite.left) * (this.page.largeur / boite.width);
        const y = (clientY - boite.top) * (this.page.hauteur / boite.height);
        // LE SYSTÈME LE PLUS PROCHE EN Y, jamais une bande stricte : une fois le geste engagé, un
        // tremblement vertical ne doit pas l'interrompre (même raison qu'à mesureLaPlusProche).
        let systeme = null, ecart = Infinity;
        for (const sys of this.page.ancrages.systemes) {
            const e = Math.abs(y - sys.yBas);
            if (e < ecart) { ecart = e; systeme = sys; }
        }
        if (!systeme) return null;
        const iMesure = mesureImposee ?? this._mesureDuSysteme(systeme, x);
        if (iMesure == null) return null;
        // L'ABSCISSE EST BORNÉE AU SYSTÈME : glisser au-delà du dernier bord ne doit pas dessiner une
        // bande qui déborde dans la marge.
        const xBorne = Math.max(systeme.xDebut, Math.min(systeme.xFin, x));
        return { systeme: systeme.index, x: xBorne, position: this.positionDeLAbscisse(iMesure, xBorne), mesure: iMesure };
    }

    /**
     * Pose la boucle entre deux INSTANTS déjà calés (voir callerAuTemps), en les traduisant dans le
     * modèle « mesure d'ancrage + décalage » du lecteur (voir player.js#bornesBoucle).
     *
     * UNE MESURE MINIMUM, jamais une boucle de longueur nulle : lâcher le doigt sans avoir vraiment
     * glissé donnerait sinon une boucle qui ne contient rien, sur laquelle le transport tournerait à
     * vide. Le cas se produit dès qu'on relâche entre deux temps très proches.
     */
    poserBoucleEntre(positionDebut, positionFin, { redessiner = true } = {}) {
        const partition = this.editeur.partition;
        if (positionFin - positionDebut < 1e-9) return this.poserBoucleSurMesure(this.mesureDeLaPosition(positionDebut));
        const iDebut = this.mesureDeLaPosition(positionDebut);
        // LA FIN S'ANCRE À LA MESURE QU'ELLE TERMINE, pas à celle qui suit : une fin tombant pile sur
        // une barre appartient à la mesure d'AVANT (c'est sa dernière frontière), sans quoi la boucle
        // s'ancrerait à une mesure qu'elle ne couvre pas — et se déplacerait avec elle à l'édition.
        let iFin = this.mesureDeLaPosition(positionFin);
        if (positionFin <= positionDebutMesure(partition, iFin) + 1e-9 && iFin > iDebut) iFin -= 1;
        this.lecteur.definirBoucle(partition, iDebut, iFin, {
            debutDansMesure: positionDebut - positionDebutMesure(partition, iDebut),
            finDansMesure: positionFin - positionDebutMesure(partition, iFin),
        });
        if (redessiner) this.dessiner();
    }

    /**
     * BRANCHE LA BANDE DE BOUCLE SUR L'HISTORIQUE D'ANNULATION (retour utilisateur : « le bouton
     * undo/redo doit aussi concerner la mise en place de la barre de lecture »).
     *
     * CE QUI A DÛ ÊTRE REVU. Une décision antérieure gardait délibérément la boucle HORS de
     * l'historique, et pour une raison qui tenait : l'ancrage par `id` avait justement été choisi
     * pour n'avoir PAS à la porter dans l'historique (« six endroits à ne jamais oublier, dont un
     * qu'on oublierait »). Cette raison-là reste valable et n'est pas défaite : l'historique ne
     * DÉCALE toujours rien, il restitue une photo, et les numéros continuent de se déduire des
     * ancres à chaque édition. Ce qui change, c'est qu'une photo voyage maintenant avec chaque
     * étape — sans que l'éditeur sache de quoi elle est faite (voir Editeur, l'annexe).
     *
     * DEUX EFFETS, dont le second est gratuit :
     *   • annuler la POSE d'une boucle la retire, et rétablir la remet ;
     *   • annuler une édition de NOTES remet aussi la boucle telle qu'elle était à ce moment — ce
     *     qui est la seule réponse cohérente, puisque l'état du document remonte avec elle.
     */
    brancherAnnexeHistorique() {
        this.editeur.lireAnnexe = () => this.lecteur.instantaneBoucle();
        this.editeur.ecrireAnnexe = (v) => this.lecteur.restaurerBoucle(this.editeur.partition, v);
    }

    /**
     * OUVRE UNE ÉTAPE D'ANNULATION POUR LA BANDE, et rend la fonction qui la CLÔT.
     *
     * UNE ÉTAPE PAR GESTE, jamais une par temps franchi. Pendant un glisser, la boucle est reposée
     * dans le lecteur à chaque changement de plage calée (pour que ça s'entende tout de suite, voir
     * demarrerGesteBoucle) : enregistrer une étape à chacun de ces moments remplirait la pile de
     * dizaines d'états intermédiaires, et défaire un seul geste demanderait autant de Ctrl+Z. On
     * photographie donc l'état AVANT, et on n'enregistre qu'une fois, à la fin.
     *
     * RIEN N'EST ENREGISTRÉ SI RIEN N'A CHANGÉ : un appui qui n'aboutit pas, un geste annulé sans
     * effet, ne doivent pas coûter un Ctrl+Z pour rien.
     */
    etapeBoucle() {
        const avant = this.lecteur.instantaneBoucle();
        return () => {
            const apres = this.lecteur.instantaneBoucle();
            if (memesBornesBoucle(avant, apres)) return;
            this.editeur.memoriserAnnexe(avant);
            this.rafraichirInfos();
        };
    }

    /** Cale deux instants bruts au temps le plus proche, puis pose la boucle entre eux — le chemin
     *  commun des deux gestes (définir, étirer), pour qu'ils ne calent jamais différemment. */
    poserBornesCalees(positionA, positionB, options = {}) {
        const a = this.callerAuTemps(positionA);
        const b = this.callerAuTemps(positionB);
        this.poserBoucleEntre(Math.min(a, b), Math.max(a, b), options);
    }

    /**
     * RÉENTENDRE LA MESURE QU'ON RETOUCHE, d'une seule touche (Alt+Espace).
     *
     * LE DÉFAUT QU'ELLE COMBLE. `Espace` repart TOUJOURS du début du morceau (ou de la boucle, voir
     * positionDeDepartLecture) — c'est ce qu'on avait demandé, et c'est juste pour écouter. Mais
     * quand on écrit une mélodie qu'on a dans la tête, on retouche la mesure 17 et on veut la
     * réentendre elle, vingt fois de suite. Le seul moyen était de poser une boucle à la SOURIS, sur
     * une bande étroite sous la portée : on quitte le clavier à chaque essai.
     *
     * ET ELLE BOUCLE PLUTÔT QUE DE JOUER UNE FOIS, parce que la boucle suit les modifications en
     * direct (voir Lecteur.reprogrammerSiEnCours) : on laisse tourner la mesure et on corrige
     * dedans, en entendant chaque correction au tour suivant. C'est le geste de travail lui-même,
     * pas un bouton « écouter ».
     *
     * UN SECOND APPUI ARRÊTE ET RETIRE LA BOUCLE : la même touche fait et défait, sans quoi il
     * faudrait en apprendre une deuxième pour revenir à la lecture normale.
     */
    async boucleSurMesureCourante() {
        const iMesure = this.editeur.curseur.mesure;
        const bornes = this.lecteur.boucleLecture;
        const dejaDessus = bornes && bornes.debut === iMesure && bornes.fin === iMesure;
        if (dejaDessus && this.lecteur.etat === 'lecture') {
            this.arreter();
            const finEtape = this.etapeBoucle();
            this.lecteur.retirerBoucle(this.editeur.partition);
            finEtape();
            this.dessiner();
            this.message(`Boucle retirée`);
            return;
        }
        const finEtape = this.etapeBoucle();
        this.poserBoucleSurMesure(iMesure);
        finEtape();
        try {
            await this.lecteur.jouer(this.editeur.partition, this.positionDeDepartLecture());
        } catch (err) {
            this.message(err.message || 'Impossible de démarrer l\'audio');
        }
        this.rafraichirTransport();
        this.dessiner();
        this.message(`Mesure ${iMesure + 1} en boucle — Alt+Espace pour arrêter`, 3200);
    }

    /** Pose la boucle sur UNE mesure entière — le clic simple, et le repli de poserBoucleEntre. */
    poserBoucleSurMesure(iMesure) {
        this.lecteur.definirBoucle(this.editeur.partition, iMesure, iMesure);
        this.dessiner();
    }

    /**
     * LE BAS DE LA BANDE DE SAISIE D'UN SYSTÈME — une seule fonction, lue par le DESSIN de la piste
     * invisible et par la DÉTECTION du geste, pour qu'ils ne puissent pas répondre différemment.
     *
     * Le creux jusqu'au système suivant est mesuré à chaque fois plutôt que supposé : il vaut 6,6 S
     * au zoom par défaut mais se resserre en bas de course, et c'est précisément là que la version
     * précédente rendait la cible inatteignable (mesuré : 30×32 px au zoom minimum).
     */
    basBandeDuSysteme(sys) {
        const S = this.page.geo.S;
        const liste = this.page.ancrages.systemes;
        const i = liste.findIndex(s => s.index === sys.index);
        const suivant = i >= 0 && i + 1 < liste.length ? liste[i + 1] : null;
        const creuxEnS = suivant ? (suivant.y - sys.yBas) / S : Infinity;
        return basBandeBoucle(S, creuxEnS);
    }

    /** La mesure qui contient cet instant — la DERNIÈRE quand l'instant tombe pile sur la barre de
     *  fin du morceau, qu'aucune mesure ne contient au sens strict. */
    mesureDeLaPosition(position) {
        const partition = this.editeur.partition;
        for (let k = 0; k < partition.mesures.length; k++) {
            if (position < positionDebutMesure(partition, k) + longueurMesure(partition, k) - 1e-9) return k;
        }
        return Math.max(0, partition.mesures.length - 1);
    }

    /**
     * LES RECTANGLES D'UNE BANDE allant d'un bout à l'autre, système par système — la géométrie
     * PARTAGÉE par la bande posée, l'aperçu tracé pendant le geste et le fantôme de survol.
     *
     * UNE SEULE GÉOMÉTRIE POUR TROIS ÉTATS, et c'est tout l'intérêt : l'aperçu qu'on voit en glissant
     * doit être la MÊME forme que la bande qui se posera au relâchement. Deux calculs finiraient par
     * ne plus tomber d'accord, et le geste montrerait alors une chose pour en poser une autre — le
     * défaut exact qu'on corrige ici, aggravé.
     *
     * @param {number} sysA index du système du premier bout, `xA` son abscisse ; idem `sysB`/`xB`.
     */
    rectsBoucle(sysA, xA, sysB, xB) {
        if (!this.page) return [];
        const S = this.page.geo.S;
        const [dSys, dX, fSys, fX] = sysA <= sysB ? [sysA, xA, sysB, xB] : [sysB, xB, sysA, xA];
        const rects = [];
        for (const sys of this.page.ancrages.systemes) {
            if (sys.index < dSys || sys.index > fSys) continue;
            // Sur le PREMIER système la bande part du bout ; sur le DERNIER elle s'y arrête ; entre
            // les deux elle court d'un bord à l'autre — une boucle qui enjambe un retour à la ligne
            // n'a pas de bout à y placer.
            let x1 = sys.index === dSys ? dX : sys.xDebut;
            let x2 = sys.index === fSys ? fX : sys.xFin;
            if (dSys === fSys) { x1 = Math.min(dX, fX); x2 = Math.max(dX, fX); }
            const y = sys.yBas + HAUT_BANDE_BOUCLE * S;
            const h = (this.basBandeDuSysteme(sys) - HAUT_BANDE_BOUCLE) * S;
            const hAff = Math.max(0, (BAS_BANDE_BOUCLE - HAUT_BANDE_BOUCLE - 2 * MARGE_BOUCLE_VERTICALE) * S);
            rects.push({ systeme: sys.index, x: Math.min(x1, x2), w: Math.abs(x2 - x1),
                y: y + (h - hAff) / 2, h: hAff, xBrut1: x1, xBrut2: x2 });
        }
        return rects;
    }

    /**
     * FAIT DÉFILER LA PARTITION QUAND LE DOIGT APPROCHE DU BORD, le temps d'un geste de boucle.
     *
     * LE DÉFAUT (retour utilisateur, téléphone) : « je n'arrive pas à l'étirer sur la droite :
     * lorsque mon doigt glisse sur la droite pendant que j'étire la barre, la partition doit se
     * décaler automatiquement et progressivement pour que je puisse englober plusieurs mesures ». La
     * boucle était donc bornée à ce qui tenait à l'écran — sur un téléphone, mesuré, UNE MESURE PAR
     * SYSTÈME : il était littéralement impossible d'en boucler deux.
     *
     * POURQUOI LE NAVIGATEUR NE LE FAIT PAS TOUT SEUL : parce qu'on le lui interdit, et à raison.
     * `_bloquerDefilementPendantGeste` refuse le défilement natif pendant tout le geste, sans quoi le
     * doigt ferait glisser la page au lieu de tracer la bande (c'est un retour utilisateur antérieur,
     * capture à l'appui). Ayant confisqué le défilement, c'est à nous de le rendre — mais gouverné
     * par le geste, pas par le doigt.
     *
     * ET LE DÉFILEMENT EST SURTOUT VERTICAL, ce qui n'est pas évident quand on lit « glisse sur la
     * droite ». Mesuré sur un écran de 390px : la partition NE déborde PAS horizontalement (elle est
     * mise en page à la largeur de l'écran) mais déborde en hauteur, 2023px pour 456 visibles, avec
     * une seule mesure par système. Englober plusieurs mesures, au doigt, veut donc dire DESCENDRE —
     * on glisse vers la droite, on arrive au bout de la ligne, et c'est la suite qui doit monter à
     * notre rencontre. Les deux axes sont traités, mais c'est le vertical qui débloque le cas réel.
     *
     * PROGRESSIVEMENT, comme demandé : la vitesse croît avec le dépassement, de zéro au bord de la
     * zone de confort jusqu'à VITESSE_MAX collé au bord. Une vitesse constante donnerait un départ
     * brutal et impossible à doser.
     *
     * @param {Function} rappel appelé après chaque pas de défilement, avec le dernier point du
     *   pointeur — c'est lui qui redessine l'aperçu. INDISPENSABLE : le doigt ne bouge pas pendant
     *   que la page défile, mais la MUSIQUE bouge sous lui, donc la bande doit s'allonger quand même.
     */
    defilementAuBord(rappel) {
        const zone = this.el.zone;
        const MARGE = 64;          // px depuis le bord où le défilement s'amorce
        // LENTEMENT, et c'est une demande explicite (« la partition doit défiler lentement pour que
        // je puisse continuer à étirer »). La première version montait à 24 px par image, soit
        // ~1270 px/s mesurés : sur un téléphone où une mesure fait 200 à 400 px, cela traversait
        // trois à six mesures par seconde — impossible à doser, on dépassait sa cible avant de
        // pouvoir lever le doigt. À 9 px par image on parcourt ~540 px/s, soit une à deux mesures
        // par seconde : on voit passer les barres de mesure et on s'arrête où l'on veut.
        const VITESSE_MAX = 9;
        let dernier = null, anim = null;
        const depassement = (p, min, max) => (p < min + MARGE ? p - (min + MARGE)
            : (p > max - MARGE ? p - (max - MARGE) : 0));
        // RAMPE AU CARRÉ plutôt que linéaire : sur la plus grande partie de la marge le défilement
        // reste très lent, et n'atteint sa pleine vitesse qu'au ras du bord. C'est ce qui rend le
        // réglage possible au doigt — avec une rampe linéaire, la moitié de la marge donnait déjà la
        // moitié de la vitesse maximale, trop rapide pour viser.
        const vitesse = (d) => {
            if (d === 0) return 0;
            const part = Math.min(1, Math.abs(d) / MARGE);
            return Math.sign(d) * Math.max(0.5, part * part * VITESSE_MAX);
        };
        const pas = () => {
            anim = null;
            if (!dernier) return;
            const r = zone.getBoundingClientRect();
            const vx = vitesse(depassement(dernier.x, r.left, r.right));
            const vy = vitesse(depassement(dernier.y, r.top, r.bottom));
            if (vx || vy) {
                const avantX = zone.scrollLeft, avantY = zone.scrollTop;
                zone.scrollLeft += vx;
                zone.scrollTop += vy;
                // RIEN N'A BOUGÉ -> RIEN À REDESSINER : arrivé en butée, on continue de tourner sans
                // travail inutile, plutôt que de recalculer la bande soixante fois par seconde pour
                // le même résultat.
                if (zone.scrollLeft !== avantX || zone.scrollTop !== avantY) rappel(dernier);
            }
            planifier();
        };
        const planifier = () => { if (anim === null && dernier) anim = requestAnimationFrame(pas); };
        return {
            suivre: (ev) => { dernier = { x: ev.clientX, y: ev.clientY }; planifier(); },
            arreter: () => {
                dernier = null;
                if (anim !== null) cancelAnimationFrame(anim);
                anim = null;
            },
        };
    }

    /**
     * TRACE L'APERÇU DE LA BANDE DIRECTEMENT DANS LE SVG VIVANT — sans repasser par `dessiner()`.
     *
     * POURQUOI PAS `dessiner()` (le défaut signalé : « je ne la vois pas apparaître sous mon doigt »).
     * L'ancienne version appelait bien `dessiner()` pendant le geste, mais seulement au FRANCHISSEMENT
     * D'UNE MESURE : la bande sautait donc de mesure en mesure au lieu de suivre le doigt, et entre
     * deux sauts rien ne bougeait. Suivre le pixel par `dessiner()` serait pire : c'est une remise en
     * page COMPLÈTE du morceau (mise en page, gravure, sérialisation SVG) à chaque évènement de
     * pointeur — du travail jeté soixante fois par seconde.
     *
     * ON ÉCRIT DONC QUELQUES `<rect>` À LA MAIN dans le SVG déjà en place. Les unités du SVG sont
     * celles des ancrages (voir render/svg.js : `viewBox` part de `page.largeur`, et `ech` n'est
     * qu'un arrondi), donc aucune conversion. Le prochain `dessiner()` reconstruit l'`innerHTML` et
     * efface cet aperçu de lui-même — c'est exactement ce qu'on veut au relâchement, où la VRAIE
     * bande prend sa place.
     *
     * @param {Array} rects  sortie de `rectsBoucle`, ou `[]` pour effacer.
     * @param {string} genre 'apercu' (le geste en cours) ou 'fantome' (le survol).
     */
    poserApercuBoucle(rects, genre = 'apercu') {
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return;
        // ON RETIENT L'APERÇU COURANT, et c'est le défilement automatique qui l'exige : il fait
        // défiler la zone, ce qui déclenche `surDefilement`, qui peut appeler `dessiner()` — lequel
        // reconstruit l'`innerHTML` du SVG et emporte l'aperçu avec. Sans cette mémoire, la bande
        // clignoterait ou disparaîtrait au moment précis où elle doit s'allonger.
        this._apercuCourant = rects.length ? { rects, genre } : null;
        let g = svg.querySelector('#apercu-boucle');
        if (!rects.length) { if (g) g.remove(); return; }
        if (!g) {
            g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            g.setAttribute('id', 'apercu-boucle');
            // `pointer-events: none` : l'aperçu se dessine SOUS le doigt, il ne doit jamais lui voler
            // l'évènement suivant — sans quoi le geste s'interromprait dès le premier rectangle posé.
            g.setAttribute('pointer-events', 'none');
            svg.appendChild(g);
        }
        g.setAttribute('class', genre === 'fantome' ? 'fantome-boucle' : 'apercu-boucle');

        // LES DEUX BOUTS PLEINS, comme la bande posée (voir marquesBoucle, LARGEUR_POIGNEE_BOUCLE) —
        // et ce n'est pas une coquetterie. Mesuré en capture : le halo SEUL est bien trop pâle pour
        // se remarquer sous le doigt, et la bande posée ne doit sa lisibilité qu'à ses deux poignées
        // pleines. Un aperçu sans elles reste exactement aussi difficile à voir que ce dont
        // l'utilisateur se plaignait. Les deux bouts font en plus la promesse juste : ce qu'on
        // dessine ressemble à ce qu'on obtiendra.
        // PAS DE BOUTS AU FANTÔME, en revanche : lui ne dit pas « voici la bande » mais « on peut en
        // poser une ici », et son cadre en tirets tient déjà ce discours-là.
        const S = this.page ? this.page.geo.S : 10;
        const bouts = [];
        if (genre !== 'fantome' && rects.length) {
            const l = LARGEUR_POIGNEE_BOUCLE * S;
            const premier = rects[0], dernier = rects[rects.length - 1];
            bouts.push({ x: premier.x - l / 2, y: premier.y, w: l, h: premier.h, plein: true });
            bouts.push({ x: dernier.x + dernier.w - l / 2, y: dernier.y, w: l, h: dernier.h, plein: true });
        }
        const tous = [...rects, ...bouts];
        const voulu = tous.length;
        while (g.childNodes.length > voulu) g.removeChild(g.lastChild);
        while (g.childNodes.length < voulu) {
            g.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'rect'));
        }
        tous.forEach((r, i) => {
            const el = g.childNodes[i];
            el.setAttribute('x', r.x); el.setAttribute('y', r.y);
            el.setAttribute('width', Math.max(0, r.w)); el.setAttribute('height', r.h);
            el.setAttribute('class', r.plein ? 'bout-apercu' : '');
        });
    }

    /**
     * Mesure visée par un point d'écran DANS LA BANDE DE BOUCLE (voir marquesBoucle) — ou `null` hors
     * de cette bande. Même conversion écran -> SVG que cibleDepuisClic ; une bande à part, pour ne
     * jamais confondre ce geste avec celui qui place le curseur.
     */
    mesureDansBandeBoucle(clientX, clientY) {
        if (!this.page) return null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return null;
        const boite = svg.getBoundingClientRect();
        const x = (clientX - boite.left) * (this.page.largeur / boite.width);
        const y = (clientY - boite.top) * (this.page.hauteur / boite.height);
        const S = this.page.geo.S;
        const systeme = this.page.ancrages.systemes.find(s =>
            y >= s.yBas + HAUT_BANDE_BOUCLE * S && y <= s.yBas + this.basBandeDuSysteme(s) * S);
        if (!systeme) return null;
        return this._mesureDuSysteme(systeme, x);
    }

    /**
     * LES DEUX BORDS DE LA BANDE DE BOUCLE SUR UN SYSTÈME — `{x1, x2, aDebut, aFin}` en coordonnées
     * de la partition, ou `null` si ce système n'en porte aucun morceau.
     *
     * UNE SEULE LECTURE POUR DEUX LECTEURS, et c'est tout l'objet de cette méthode. Ce qui DESSINE la
     * bande (marquesBoucle), ce qui ATTRAPE ses poignées (poigneeBoucleAuPoint) et ce qui décide
     * qu'un clic est tombé DESSUS (pointSurLaBoucle) doivent parler du même x, sans quoi la poignée
     * se voit là où elle ne se prend pas. C'est exactement ce qui était arrivé : le dessin lisait les
     * BORNES FINES (player.js#bornesBoucle, depuis que la boucle se cale au temps), la prise lisait
     * encore les seuls BORDS DE MESURE. MESURÉ à S=9, sur quatre mesures de noires :
     *   • poignée de DÉBUT sur la 1re mesure — dessinée à 189,2, cherchée à 119,8 : 69,3 px d'écart,
     *     soit SEPT fois le rayon de prise (1,1 × S = 9,9 px). Le bord de mesure y inclut la clef et
     *     le chiffrage, que la première note ne commence qu'après ;
     *   • poignée de FIN d'une boucle finissant au 3e temps — dessinée à 471,8, cherchée à 574,4 :
     *     102,6 px, soit DIX fois le rayon.
     * Les deux poignées étaient donc insaisissables (retour utilisateur : « je ne peux plus attraper
     * de poignée sur la droite, je suis obligé de redessiner la barre ») — et, avec elles, la
     * surbrillance au survol, qui interroge la même méthode. Pire : le clic manqué retombait sur le
     * geste générique de la bande, qui RETIRE la boucle (« souvent je la supprime sans faire
     * exprès »). Un seul défaut, trois symptômes.
     *
     * `aDebut`/`aFin` disent si le VRAI bout de la boucle tombe sur CE système : une boucle qui court
     * sur plusieurs lignes n'a de poignée à étirer qu'à ses deux extrémités réelles, jamais au simple
     * retour à la ligne (même distinction que HarmoHub, voir buildLoopRangeBars).
     */
    bordsBoucleDuSysteme(sys) {
        const boucle = this.lecteur.boucleLecture;
        if (!boucle || !this.page || !sys) return null;
        const touche = this.page.ancrages.mesures.filter(a =>
            a.systeme === sys.index && a.index >= boucle.debut && a.index <= boucle.fin);
        if (!touche.length) return null;
        const aDebut = touche.some(a => a.index === boucle.debut);
        const aFin = touche.some(a => a.index === boucle.fin);
        // LES BORNES FINES DÉCIDENT DES DEUX BOUTS (voir player.js#bornesBoucle) : une boucle peut
        // commencer ou finir EN COURS de mesure depuis qu'elle se cale au temps. Sur les systèmes du
        // MILIEU d'une longue boucle, en revanche, il n'y a pas de bout à placer — la bande y couvre
        // toute la largeur, et c'est `aDebut`/`aFin` qui le disent.
        const bornes = this.lecteur.bornesBoucle(this.editeur.partition);
        // LA FIN SE LIT « EN FERMETURE » (voir lieuDeLaPosition) : l'endroit où la dernière figure de
        // la boucle s'achève, jamais le bord gauche de la mesure suivante.
        let portDebut = aDebut && bornes ? this.lieuDeLaPosition(bornes.debut) : null;
        let portFin = aFin && bornes ? this.lieuDeLaPosition(bornes.fin, null, { fermeture: true }) : null;
        // FILET : un bord qu'on irait chercher sur un AUTRE système ne dit rien de celui-ci — on
        // retombe alors sur le bord de mesure, qui, lui, est toujours ici. C'est exactement ce qui
        // manquait quand la fin partait sur le système suivant.
        if (portDebut && portDebut.systeme !== sys.index) portDebut = null;
        if (portFin && portFin.systeme !== sys.index) portFin = null;
        return {
            x1: portDebut ? portDebut.x : Math.min(...touche.map(a => a.x)),
            x2: portFin ? portFin.x : Math.max(...touche.map(a => a.xFin)),
            aDebut, aFin,
        };
    }

    /** Système dont la BANDE DE BOUCLE contient ce point d'écran, et le point en coordonnées de la
     *  partition — le petit calcul commun à poigneeBoucleAuPoint et pointSurLaBoucle. */
    _pointDansBandeBoucle(clientX, clientY) {
        if (!this.page) return null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return null;
        const boite = svg.getBoundingClientRect();
        const x = (clientX - boite.left) * (this.page.largeur / boite.width);
        const y = (clientY - boite.top) * (this.page.hauteur / boite.height);
        const S = this.page.geo.S;
        const systeme = this.page.ancrages.systemes.find(s =>
            y >= s.yBas + HAUT_BANDE_BOUCLE * S && y <= s.yBas + this.basBandeDuSysteme(s) * S);
        return systeme ? { systeme, x, y, S } : null;
    }

    /**
     * Poignée de boucle (voir marquesBoucle) sous le point d'écran donné — 'debut', 'fin', ou `null`
     * hors de toute poignée. Zone de PRISE bien plus large que le trait visuel (PRISE_POIGNEE_BOUCLE,
     * environ le double de LARGEUR_POIGNEE_BOUCLE) : un doigt vise rarement le pixel exact, et
     * HarmoHub élargit pareillement sa propre zone de préhension au-delà de ce qu'elle montre.
     * MÊME PLAGE VERTICALE que mesureDansBandeBoucle, volontairement : jamais un pixel au-delà de ce
     * que `.bande-boucle` (touch-action: none) couvre déjà, voir la remarque de LARGEUR_POIGNEE_BOUCLE.
     * Testée AVANT mesureDansBandeBoucle par l'appelant (demarrerGeste) : une poignée gagne toujours
     * sur le geste générique « redéfinir depuis ce point » quand les deux zones se recouvrent.
     * LA PLUS PROCHE GAGNE quand les deux sont à portée (boucle très courte) : sans cela le début
     * confisquait la fin, et une boucle d'un temps n'avait plus qu'une seule poignée utilisable.
     */
    poigneeBoucleAuPoint(clientX, clientY) {
        const dans = this._pointDansBandeBoucle(clientX, clientY);
        if (!dans) return null;
        const bords = this.bordsBoucleDuSysteme(dans.systeme);
        if (!bords) return null;
        const prise = prisePoigneeBoucle() * dans.S;
        const dDebut = bords.aDebut ? Math.abs(dans.x - bords.x1) : Infinity;
        const dFin = bords.aFin ? Math.abs(dans.x - bords.x2) : Infinity;
        if (Math.min(dDebut, dFin) > prise) return null;
        return dDebut <= dFin ? 'debut' : 'fin';
    }

    /**
     * LE POINT TOMBE-T-IL SUR LA BANDE ORANGE ELLE-MÊME ? — ce qui distingue « j'ai cliqué SUR la
     * boucle » de « j'ai cliqué à côté, dans la piste vide ».
     *
     * POURQUOI CETTE DISTINCTION EXISTE. Un clic immobile alors qu'une boucle est posée la RETIRAIT,
     * où qu'il tombe — y compris à l'autre bout de la ligne, loin de toute trace orange. Rien sous le
     * pointeur n'annonçait la disparition, et c'est la deuxième moitié du retour utilisateur
     * (« souvent je la supprime sans faire exprès »). Désormais la règle se lit sur ce qu'on voit :
     * cliquer LA BARRE la retire, cliquer la piste VIDE y pose la boucle — exactement ce que fait
     * déjà le même clic quand aucune boucle n'existe.
     */
    pointSurLaBoucle(clientX, clientY) {
        const dans = this._pointDansBandeBoucle(clientX, clientY);
        if (!dans) return false;
        const bords = this.bordsBoucleDuSysteme(dans.systeme);
        if (!bords) return false;
        return dans.x >= bords.x1 && dans.x <= bords.x2;
    }

    /**
     * Système le plus proche d'un point, en Y — pour la SUITE d'un glisser de boucle déjà commencé
     * (voir demarrerGesteBoucle) : une fois le geste engagé, un tremblement vertical ne doit jamais
     * l'interrompre, à la différence du point de départ (mesureDansBandeBoucle), qui lui reste précis
     * pour ne jamais confisquer un clic destiné à autre chose.
     */
    mesureLaPlusProche(clientX, clientY) {
        if (!this.page) return null;
        const svg = this.el.feuille.querySelector('svg');
        if (!svg) return null;
        const boite = svg.getBoundingClientRect();
        const x = (clientX - boite.left) * (this.page.largeur / boite.width);
        const y = (clientY - boite.top) * (this.page.hauteur / boite.height);
        const systemes = this.page.ancrages.systemes;
        let systeme = null, ecart = Infinity;
        for (const s of systemes) {
            const e = Math.abs(y - s.yBas);
            if (e < ecart) { ecart = e; systeme = s; }
        }
        if (!systeme) return null;
        return this._mesureDuSysteme(systeme, x);
    }

    /** Mesure d'un système donné la plus proche de l'abscisse `x` — partagé par les deux méthodes ci-dessus. */
    _mesureDuSysteme(systeme, x) {
        const mesures = this.page.ancrages.mesures.filter(a => a.systeme === systeme.index);
        if (!mesures.length) return null;
        const dans = mesures.find(a => x >= a.x && x < a.xFin);
        return (dans || (x < mesures[0].x ? mesures[0] : mesures[mesures.length - 1])).index;
    }

    /**
     * EMPÊCHE LE NAVIGATEUR DE S'EMPARER DU GESTE POUR FAIRE DÉFILER, le temps d'un glisser de boucle
     * — et rend la fonction qui débranche tout, à appeler au relâchement.
     *
     * POURQUOI `touch-action: none` NE SUFFIT PAS (retour utilisateur, capture à l'appui : « lorsque
     * je place la boucle orange de gauche à droite, l'écran se décale encore au lieu de comprendre
     * qu'il faut uniquement placer la barre orange »). Deux raisons se cumulent, et AUCUNE des deux ne
     * se voit sur un banc Chromium :
     *   • `touch-action` posé sur un <rect> SVG (voir .bande-boucle dans style.css) n'est pas honoré
     *     par WebKit — c'est le moteur de l'iPhone d'où vient ce retour. La déclaration reste juste et
     *     utile ailleurs, elle ne peut simplement pas porter seule ;
     *   • `preventDefault()` sur un `pointerdown` (ce que faisaient les deux gestes ci-dessous) ne
     *     prévient PAS le défilement : la spécification Pointer Events le dit noir sur blanc, seuls
     *     `touch-action` ou un `touchmove` NON PASSIF peuvent l'annuler.
     * D'où ce filet, indépendant du moteur : un `touchmove` non passif qui refuse le geste par
     * défaut. Il doit être branché AVANT le tout premier `touchmove` — sur iOS, un défilement déjà
     * commencé ne se rattrape plus — d'où l'appel dès le `pointerdown` (le doigt est posé, il n'a pas
     * encore bougé). Le TAP, lui, n'émet aucun `touchmove` : ce filet ne le voit jamais passer.
     */
    _bloquerDefilementPendantGeste() {
        const bloquer = (ev) => ev.preventDefault();
        window.addEventListener('touchmove', bloquer, { passive: false });
        return () => window.removeEventListener('touchmove', bloquer);
    }

    /**
     * RÉCLAME LA SÉQUENCE DE TOUCHER DÈS `touchstart`, quand le doigt se pose DANS LA BANDE.
     *
     * LE DÉFAUT, SIGNALÉ TROIS FOIS ET TOUJOURS PAS RÉGLÉ : « je ne peux pas l'étirer car c'est
     * l'écran avec la portée qui bouge et qui réagit aux mouvements de mon doigt […] j'appuie et je
     * glisse pour étirer la barre, et le logiciel comprend que j'ajoute une barre, puis que je
     * scrolle horizontalement sur la portée ». Cette description dit exactement ce qui se passe, et
     * dans le bon ordre — c'est elle qui a permis de trouver la cause.
     *
     * POURQUOI LES DEUX FILETS PRÉCÉDENTS NE SUFFISENT PAS. Il y en avait déjà deux :
     *   • `touch-action: none` sur les `<rect>` de la bande — non honoré par WebKit sur du SVG,
     *     c'était déjà écrit ici ;
     *   • un `touchmove` non passif posé depuis `pointerdown` (_bloquerDefilementPendantGeste).
     * Le second arrive TROP TARD, et c'est le point qui manquait : `pointerdown` est émis APRÈS
     * `touchstart`, et un navigateur mobile décide de défiler DÈS `touchstart` dès que `touch-action`
     * le lui permet. Le défilement part alors sur le thread de composition, où un `preventDefault`
     * ultérieur ne l'atteint plus. Le seul instant où l'on peut réclamer une séquence de toucher
     * entière, c'est `touchstart` lui-même.
     *
     * ET C'EST EXACTEMENT CE QUE DEMANDE L'UTILISATEUR : « lorsque je suis dans la zone de la bande,
     * seule la barre orangée doit pouvoir réagir avec un étirement ». D'où la condition — on ne
     * réclame le toucher QUE dans la bande ou sur une poignée. Partout ailleurs sur la partition, un
     * doigt continue de faire défiler normalement : un `preventDefault` inconditionnel ici
     * paralyserait la lecture du morceau au doigt, ce qui serait bien pire.
     *
     * UN SEUL DOIGT : deux doigts sont un pincement de zoom (voir brancherZoomGeste), qui a ses
     * propres écouteurs et ne doit pas se voir confisquer son geste par la bande.
     */
    brancherPriseBoucleTactile() {
        const feuille = this.el.feuille;
        if (!feuille) return;
        feuille.addEventListener('touchstart', (e) => {
            if (e.touches.length !== 1) return;
            const t = e.touches[0];
            const dansLaBande = this.poigneeBoucleAuPoint(t.clientX, t.clientY)
                || this.mesureDansBandeBoucle(t.clientX, t.clientY) != null;
            if (dansLaBande) e.preventDefault();
        }, { passive: false });
    }

    /**
     * CAPTURE LE POINTEUR SUR UN ÉLÉMENT STABLE pour toute la durée d'un geste — et rend de quoi la
     * relâcher.
     *
     * POURQUOI. Sans elle, un geste qui commence sur le SVG de la partition en dépend : le
     * navigateur pose une capture IMPLICITE sur l'élément touché, et `dessiner()` remplace tout le
     * contenu de la feuille (`innerHTML`) — l'élément capturé disparaît donc sous le doigt, et le
     * navigateur cesse purement et simplement de livrer la suite du geste. Plus aucun pointermove ni
     * pointerup : la boucle restait figée sur sa toute première position (vérifié — un seul mouvement
     * passait avant que tout s'arrête). C'est ce qui interdisait de redessiner PENDANT le glisser, et
     * donc ce qui faisait attendre le relâchement pour voir la barre orange (retour utilisateur : « la
     * barre de lecture orange doit se dessiner pendant que je suis en train de la définir »).
     *
     * `#zone-partition` est l'hôte : c'est le plus proche ancêtre que `dessiner()` ne touche JAMAIS
     * (il n'écrit que dans `.feuille`, son enfant). La capture y survit donc à autant de redessins
     * qu'on veut. Sans effet sur le défilement, déjà neutralisé pendant le geste (voir
     * _bloquerDefilementPendantGeste).
     */
    _capturerPointeur(e) {
        const hote = this.el.zone;
        try { hote.setPointerCapture(e.pointerId); } catch (err) { return () => {}; }
        return () => { try { hote.releasePointerCapture(e.pointerId); } catch (err) { /* déjà relâché */ } };
    }

    /**
     * GLISSER LA BANDE DE BOUCLE : définit une zone [mesureAncre, mesure courante] à rejouer en
     * boucle. Un tap/clic SANS glisser retire la boucle en place, s'il y en avait une — sans ça,
     * aucun moyen tactile d'en annuler une (à la souris, Échap ne fait pas ce lien).
     *
     * DESSINÉE EN DIRECT, pendant qu'on glisse (retour utilisateur : « la barre de lecture orange doit
     * se dessiner pendant que je suis en train de la définir. Pour le moment, elle apparaît lorsque
     * j'ai arrêté de cliquer »). Une version antérieure attendait le relâchement, pour une raison
     * réelle : `dessiner()` remplace le SVG sous le doigt et coupait la capture implicite du pointeur
     * en plein geste. La réponse n'est pas de redessiner moins, c'est de capturer le pointeur sur un
     * élément que le rendu ne touche pas — voir _capturerPointeur.
     *
     * REDESSINÉE SEULEMENT QUAND LA PLAGE CHANGE, c'est-à-dire au franchissement d'une mesure : une
     * boucle se borne en MESURES, pas en pixels, et remettre toute la page en page à chaque pixel
     * parcouru serait du travail jeté. Et plus aucune légende (« Boucle : mesures 1 à 3 ») : la barre
     * orange elle-même le dit désormais, à l'instant où on la trace.
     */
    demarrerGesteBoucle(e, mesureAncre) {
        e.preventDefault();   // sélection de texte et souris de synthèse — PAS le défilement, voir ci-dessous
        const debloquer = this._bloquerDefilementPendantGeste();
        const relacherCapture = this._capturerPointeur(e);
        const depart = { x: e.clientX, y: e.clientY };
        const SEUIL = 6;
        let bouge = false;
        let derniere = null;

        // L'ANCRE EST UN INSTANT, PAS UNE MESURE : c'est le point exact où le doigt s'est posé, et
        // c'est de LUI que part la bande. Poser l'ancre au début de la mesure ferait sauter la bande
        // au premier pixel parcouru.
        const ancre = this.instantSousLePoint(e.clientX, e.clientY, mesureAncre);
        // Une seule étape d'annulation pour tout le geste — voir etapeBoucle.
        const cloreEtape = this.etapeBoucle();

        /**
         * LE MÊME TRAVAIL POUR LE POINTEUR ET POUR LE DÉFILEMENT AUTOMATIQUE — un seul corps, appelé
         * par les deux. Un doigt immobile au bord d'un écran doit continuer d'allonger la bande
         * pendant que la page monte à sa rencontre, donc le défilement rappelle ceci à chaque pas.
         *
         * `surMouvement` RECOPIAIT CES QUATRE LIGNES, et c'est une neutralisation de banc qui l'a
         * révélé : la vérification « un geste = une étape » restait verte alors qu'on avait
         * délibérément cassé le regroupement — parce que le sabotage avait atterri dans la copie que
         * le geste à la souris ne traverse jamais. Deux exemplaires du même travail, dont un seul
         * éprouvé : exactement ce que ce projet évite partout ailleurs.
         *
         * L'ŒIL SUIT LE PIXEL, L'OREILLE SUIT LE TEMPS, et c'est délibérément deux finesses pour
         * deux sens. L'aperçu se retrace aux coordonnées exactes du pointeur (quelques attributs
         * réécrits, pas une remise en page) ; la boucle, elle, n'est reposée dans le lecteur qu'au
         * changement de plage CALÉE, parce que glisser la bande pendant que ça joue doit s'entendre
         * tout de suite — mais que le pixel n'aurait aucun sens à l'oreille (le transport sauterait
         * soixante fois par seconde). Aucun `dessiner()` ici : la bande posée est masquée le temps du
         * geste (voir `_gesteBoucle` dans marquesBoucle), l'aperçu est seul à l'écran.
         */
        const rafraichir = (point) => {
            const ici = this.instantSousLePoint(point.x, point.y);
            if (!ici) return;
            derniere = ici;
            this.poserApercuBoucle(this.rectsBoucle(ancre.systeme, ancre.x, ici.systeme, ici.x));
            this.poserBornesCalees(ancre.position, ici.position, { redessiner: false });
        };
        const defilement = this.defilementAuBord(rafraichir);

        const surMouvement = (ev) => {
            if (!bouge && Math.hypot(ev.clientX - depart.x, ev.clientY - depart.y) < SEUIL) return;
            if (!bouge) { bouge = true; this._gesteBoucle = true; this.dessiner(); }
            defilement.suivre(ev);
            rafraichir({ x: ev.clientX, y: ev.clientY });
        };
        // RANGEMENT COMMUN aux trois façons de finir : doigt levé, geste annulé, ou pointeur perdu.
        const detacher = () => {
            relacherCapture();
            debloquer();
            window.removeEventListener('pointermove', surMouvement);
            window.removeEventListener('pointerup', surRelache);
            window.removeEventListener('pointercancel', surAnnulation);
            defilement.arreter();
            this.poserApercuBoucle([]);
            this._gesteBoucle = false;
        };
        const surRelache = () => {
            detacher();
            if (bouge && derniere) {
                this.poserBornesCalees(ancre.position, derniere.position);
            } else if (!bouge) {
                // TAP IMMOBILE. Deux gestes distincts, et c'est CE QU'IL Y A SOUS LE POINTEUR qui
                // tranche, pas l'existence d'une boucle quelque part sur la page :
                //   • sur la BARRE ORANGE elle-même -> on la RETIRE. Seul moyen tactile d'annuler une
                //     boucle (à la souris, Échap ne fait pas ce lien), et il se lit directement : on
                //     a cliqué la chose, la chose s'en va ;
                //   • sur la piste VIDE -> on pose la boucle sur la mesure visée (retour utilisateur :
                //     « si je clique, elle sera mise en place sur la mesure considérée »), qu'une
                //     boucle existe ailleurs ou non.
                // AVANT, N'IMPORTE QUEL CLIC IMMOBILE LA SUPPRIMAIT dès qu'elle existait — même à
                // l'autre bout de la ligne, sans rien d'orange sous le pointeur. Combiné aux poignées
                // devenues insaisissables (voir bordsBoucleDuSysteme), c'était la mécanique exacte du
                // retour utilisateur : on visait la poignée, on manquait de 100 px, et le clic
                // manqué effaçait la boucle (« souvent je la supprime sans faire exprès »).
                // LE POINT DE DÉPART, pas celui de relâche : un tap immobile tient dans SEUIL px (6),
                // et c'est le point qu'on a visé des yeux.
                if (this.lecteur.boucleLecture && this.pointSurLaBoucle(depart.x, depart.y)) {
                    this.lecteur.retirerBoucle(this.editeur.partition);
                } else {
                    this.poserBoucleSurMesure(mesureAncre);
                }
                this.dessiner();
            }
            cloreEtape();
            this.el.zone.focus();
        };
        /**
         * UN POINTEUR ANNULÉ N'EST PAS UN APPUI, et c'est le défaut exact que l'utilisateur
         * décrivait : « j'appuie et je glisse pour étirer la barre, et le logiciel comprend que
         * j'ajoute une barre, puis que je scrolle horizontalement ».
         *
         * `pointercancel` est précisément ce que le navigateur émet quand il s'emparre du geste pour
         * défiler — et il l'émet souvent AVANT que le seuil de 6px soit franchi, donc avec
         * `bouge` encore faux. L'ancienne version branchait le MÊME `surRelache` sur `pointerup` et
         * sur `pointercancel` : l'annulation tombait donc dans la branche « tap immobile » et posait
         * une boucle d'une mesure que personne n'avait demandée, juste avant que l'écran se mette à
         * glisser. Les deux moitiés de la phrase de l'utilisateur, dans l'ordre.
         *
         * Un geste avorté ne laisse donc AUCUNE trace nouvelle. S'il avait déjà bougé, en revanche,
         * on garde la plage déjà posée pendant le glisser : c'est ce que l'utilisateur voyait à
         * l'écran, et la lui retirer serait une seconde surprise.
         * (demarrerGesteTactile faisait déjà cette distinction, avec son `surAnnulation` à part —
         * elle manquait ici, et nulle part ailleurs.)
         */
        // MÊME SUR ANNULATION on clôt l'étape : le glisser avait déjà posé la plage qu'on voit à
        // l'écran (voir la docblock ci-dessus), et ce qui est visible doit être annulable. Si rien
        // n'a bougé, `cloreEtape` n'enregistre rien.
        const surAnnulation = () => { detacher(); cloreEtape(); this.el.zone.focus(); };
        window.addEventListener('pointermove', surMouvement);
        window.addEventListener('pointerup', surRelache);
        window.addEventListener('pointercancel', surAnnulation);
    }

    /**
     * GLISSER UNE POIGNÉE (voir marquesBoucle/poigneeBoucleAuPoint) : étire ou rétrécit la boucle par
     * UN SEUL bord, l'autre restant FIXE — sans avoir à retracer toute la zone pour corriger une
     * seule extrémité (retour utilisateur, HarmoHub cité en modèle : « il faut ajouter des
     * poignées »). Bloquée au bord FIXE, jamais au-delà : glisser la poignée gauche plus loin que le
     * bord droit inverserait silencieusement leurs rôles plutôt que de simplement buter — même choix
     * que HarmoHub (voir onLoopRangeMove, mode edge-left/edge-right). Un tap immobile sur une
     * poignée ne supprime PAS la boucle (à la différence d'un tap sur le corps de la bande, voir
     * demarrerGesteBoucle) : saisir précisément un bord n'est jamais le geste de « je veux
     * l'annuler ». Dessinée EN DIRECT comme son aînée, et pour les mêmes raisons exactement (voir sa
     * docblock et _capturerPointeur) : étirer un bord doit se voir pendant qu'on l'étire.
     */
    demarrerGesteBoucleBord(e, bord) {
        e.preventDefault();   // même remarque qu'à demarrerGesteBoucle : ne couvre PAS le défilement
        const debloquer = this._bloquerDefilementPendantGeste();
        const relacherCapture = this._capturerPointeur(e);
        let derniere = null;
        const cloreEtape = this.etapeBoucle();
        // LE BORD QUI NE BOUGE PAS, retenu comme un INSTANT une fois pour toutes : c'est lui qui
        // ancre la bande pendant tout le geste. Le relire à chaque mouvement le ferait dériver, la
        // boucle étant justement en train d'être redéfinie sous nos pieds.
        const bornes = this.lecteur.bornesBoucle(this.editeur.partition);
        const positionFixe = bord === 'debut' ? bornes.fin : bornes.debut;
        // MÊME RÈGLE QUE LA BANDE POSÉE (voir bordsBoucleDuSysteme) : quand c'est la FIN qui reste
        // fixe, on veut l'endroit où elle ferme, pas le début de la mesure d'après — sans quoi
        // l'aperçu tracé pendant le geste ne tomberait pas où la bande se reposera.
        const lieuFixe = this.lieuDeLaPosition(positionFixe, null, { fermeture: bord === 'debut' });
        this._gesteBoucle = true;
        this.dessiner();

        // BUTÉE AU BORD FIXE, jamais d'inversion : tirer la poignée gauche au-delà de la droite
        // échangerait silencieusement leurs rôles plutôt que de simplement buter — même choix que
        // HarmoHub (voir onLoopRangeMove), et déjà celui de la version d'avant ce correctif.
        const buter = (position) => (bord === 'debut'
            ? Math.min(position, positionFixe) : Math.max(position, positionFixe));

        // Le même travail pour le pointeur et pour le défilement automatique — voir
        // demarrerGesteBoucle, qui explique pourquoi un doigt IMMOBILE au bord doit continuer
        // d'allonger la bande.
        const rafraichir = (point) => {
            const ici = this.instantSousLePoint(point.x, point.y);
            if (!ici || !lieuFixe) return;
            // L'œil suit le pixel, l'oreille le temps — exactement le même partage qu'à
            // demarrerGesteBoucle, et pour les mêmes raisons (voir sa docblock).
            const xBute = bord === 'debut'
                ? Math.min(ici.x, ici.systeme < lieuFixe.systeme ? Infinity : lieuFixe.x)
                : Math.max(ici.x, ici.systeme > lieuFixe.systeme ? -Infinity : lieuFixe.x);
            this.poserApercuBoucle(this.rectsBoucle(lieuFixe.systeme, lieuFixe.x, ici.systeme, xBute));
            this.poserBornesCalees(positionFixe, buter(ici.position), { redessiner: false });
            derniere = ici;
        };
        const defilement = this.defilementAuBord(rafraichir);

        const surMouvement = (ev) => {
            defilement.suivre(ev);
            rafraichir({ x: ev.clientX, y: ev.clientY });
        };
        const detacher = () => {
            relacherCapture();
            debloquer();
            window.removeEventListener('pointermove', surMouvement);
            window.removeEventListener('pointerup', surRelache);
            window.removeEventListener('pointercancel', surAnnulation);
            defilement.arreter();
            this.poserApercuBoucle([]);
            this._gesteBoucle = false;
        };
        const surRelache = () => {
            detacher();
            if (derniere) this.poserBornesCalees(positionFixe, buter(derniere.position));
            else this.dessiner();
            cloreEtape();
            this.el.zone.focus();
        };
        // Même distinction qu'à demarrerGesteBoucle, et pour la même raison exactement (voir sa
        // docblock) : un geste que le navigateur annule ne doit rien décider à notre place.
        const surAnnulation = () => { detacher(); this.dessiner(); cloreEtape(); this.el.zone.focus(); };
        window.addEventListener('pointermove', surMouvement);
        window.addEventListener('pointerup', surRelache);
        window.addEventListener('pointercancel', surAnnulation);
    }

    /** « Copier cette mesure » ou « Copier les 4 mesures » — le menu dit sur quoi il va agir. */
    libelleCopie() {
        const plage = this.plageChoisie();
        const n = plage ? plage.fin - plage.debut + 1 : 1;
        return n > 1 ? `Copier les ${n} mesures (${plage.debut + 1}–${plage.fin + 1})` : 'Copier cette mesure';
    }

    /** Les trois collages, nommés par ce qu'ils feront au nombre de mesures qu'on tient. */
    libelleCollage(genre) {
        const n = this.editeur.nbMesuresCopiees();
        const quoi = n > 1 ? `les ${n} mesures` : 'la mesure';
        if (genre === 'avant') return `Coller ${quoi} avant (en insérant)`;
        if (genre === 'apres') return `Coller ${quoi} après (en insérant)`;
        return `Coller ${quoi} ici (remplace)`;
    }

    /**
     * COPIE la plage choisie, ou à défaut la mesure du curseur.
     *
     * Copier ne modifie rien : pas d'`action()`, pas de point d'annulation. Un MESSAGE le confirme à
     * la place — sans quoi le geste n'aurait aucun retour visible et on ne saurait pas s'il a pris.
     */
    copierPlage() {
        const plage = this.plageChoisie() || { debut: this.editeur.curseur.mesure, fin: this.editeur.curseur.mesure };
        this.editeur.copierMesures(plage.debut, plage.fin);
        const n = plage.fin - plage.debut + 1;
        this.message(n > 1
            ? `${n} mesures copiées (${plage.debut + 1} à ${plage.fin + 1}) — Ctrl+V les recopie à partir du curseur`
            : `Mesure ${plage.debut + 1} copiée — Ctrl+V la recopie à partir du curseur`, 3600);
    }

    /**
     * Relais du collage — il ne se contente pas de redessiner, il REND COMPTE.
     *
     * Ce que le collage détruit ou écarte passe par `dernierBilan` (voir Editeur.collerMesures), donc
     * par `annoncerConsequences`, comme toutes les autres conséquences de l'application : un collage
     * qui écrase huit notes le dit dans la même phrase, au même endroit, que tout le reste. Ce relais
     * n'a plus qu'à confirmer ce qui s'est bien passé.
     */
    _collerMesures({ inserer = false, avant = false } = {}) {
        return () => {
            this.fermerMenuContextuel();
            const at = inserer && !avant ? this.editeur.curseur.mesure + 1 : this.editeur.curseur.mesure;
            const bilan = this.editeur.collerMesures(at, { inserer });
            if (this.editeur.derniereErreur) { this.message(this.editeur.derniereErreur); this.editeur.derniereErreur = null; return; }
            // La plage choisie désignait la SOURCE ; après un collage, elle ne désigne plus rien
            // qu'on ait encore sous les yeux. La laisser teintée ferait croire qu'elle est la cible.
            this.selectionMesures = null;
            this.dessiner();
            if (bilan && !this.editeur.dernierBilan) {
                this.message(`${bilan.colees} mesure${bilan.colees > 1 ? 's' : ''} collée${bilan.colees > 1 ? 's' : ''}`
                    + (bilan.ajoutees ? ` — le morceau a gagné ${bilan.ajoutees} mesure${bilan.ajoutees > 1 ? 's' : ''}` : ''));
            }
        };
    }

    /** Efface toutes les notes sélectionnées en UNE seule action d'annulation (voir Editeur.effacerNotes). */
    effacerSelection() {
        if (!this.selectionNotes.size) return;
        const refs = [...this.selectionNotes].map(cle => {
            const [mesure, voix, evenement, corde, frette] = cle.split(':').map(Number);
            return { mesure, voix, evenement, corde, frette };
        });
        this.selectionNotes.clear();
        this.editeur.effacerNotes(refs);
    }

    /** Les Réglages, sur une page précise quand un bouton y renvoie (« Instrument » → Morceau). */
    ouvrirReglages(page = null) {
        fermerPanneau();
        this.remplirReglages();
        if (page) this.ongletsReglages.montrer(page);
        this.ouvrirFenetre('fenetre-reglages');
    }

    ouvrirFenetre(id) { const voile = document.getElementById(id); voile.hidden = false; this._focusDansLaFenetre(voile); }

    /** Le voile de la fenêtre ouverte (la dernière, s'il y en a deux), ou `null`. */
    fenetreOuverte() { return [...document.querySelectorAll('.voile:not([hidden])')].pop() || null; }

    /** Le clavier entre dans la fenêtre : resté sur la partition, Tab parcourrait la barre d'outils, dessous. */
    _focusDansLaFenetre(voile) {
        const fenetre = voile.querySelector('.fenetre');
        if (fenetre) { fenetre.tabIndex = -1; fenetre.focus({ preventScroll: true }); }
    }

    /** Depuis les Réglages ou le panneau du métronome : le même volume, retenu pareil. */
    reglerVolumeMetronome(p) {
        this.lecteur.definirVolumeMetronome(p);
        localStorage.setItem(CLE_VOLUME_METRONOME, String(p));
    }

    /** Clic sur les croches et longueur du décompte : réglés dans le panneau du métronome (ui/panneaux-musique.js), et nulle part ailleurs. */
    basculerSubdivision() {
        this.lecteur.metronomeSubdivision = !this.lecteur.metronomeSubdivision;
        localStorage.setItem(CLE_METRONOME_SUBDIVISION, this.lecteur.metronomeSubdivision ? '1' : '0');
    }
    reglerMesuresDecompte(n) {
        this.lecteur.mesuresDecompte = n === 2 ? 2 : 1;
        localStorage.setItem('tabhub.mesuresDecompte', String(this.lecteur.mesuresDecompte));
    }

    /** Ce qu'un réglage de ui/preferences.js oblige à refaire. L'aperçu sonore et le suivi se relisent au moment de servir. */
    surPreference(nom) {
        if (['ecartLignes', 'ecartTab', 'chiffres', 'numeros'].includes(nom)) this.dessiner();
        if (nom === 'ecranAllume') this.rafraichirVeille();
    }
    rafraichirVeille() { this.veille.garder(this.lecteur.etat === 'lecture' && this.prefs.lire('ecranAllume')); }

    fermerFenetres() {
        // LA BOUCLE DU SÉQUENCEUR S'ARRÊTE AVEC SA FENÊTRE. Sans ça, fermer l'aide rythmique laissait
        // tourner un rythme jetable en boucle, avec sa tête de lecture abonnée au transport pour
        // toujours — et la boucle du séquenceur serait restée posée sur la partition du morceau.
        if (this._rythme?.boucle) this.arreterBoucleRythme();
        this._rythme?.detacherTete?.();
        for (const v of document.querySelectorAll('.voile')) v.hidden = true;
        this.el.zone.focus();
    }

    /**
     * Bascule la barre d'outils entre haut (par défaut) et gauche — préférence d'affichage, comme le
     * zoom ou la réglette. `zone-partition` change de largeur disponible en même temps que la grille
     * CSS se redessine ; on remet donc la partition en page à la frame suivante (le temps que le
     * navigateur applique le nouveau `grid-template-columns` et que `clientWidth` reflète la largeur
     * RÉELLE, pas celle d'avant le changement).
     */
    positionnerOutils(valeur) {
        this.positionOutils = valeur === 'gauche' ? 'gauche' : 'haut';
        localStorage.setItem(CLE_POSITION_OUTILS, this.positionOutils);
        document.body.classList.toggle('outils-gauche', this.positionOutils === 'gauche');
        requestAnimationFrame(() => this.dessiner());
    }

    /**
     * Affiche ou replie le pavé de saisie tactile (voir ui/pave.js) — CHIFFRES + Effacer/Insérer ET
     * la croix de déplacement flottante, ENSEMBLE : `body.avec-pave` (voir style.css .dpad-flottant)
     * est le seul interrupteur des deux, jamais l'un sans l'autre. TOUJOURS absent sur un appareil
     * non tactile (aucun réglage ne peut l'y faire apparaître : la souris fait déjà tout) ; sur un
     * appareil tactile, visible sauf si `actif` est éteint dans les Réglages (voir remplirReglages,
     * le seul endroit où ce réglage est même montré).
     *
     * Le pavé (chiffres) prend de la hauteur à la partition (il occupe sa propre rangée de la grille,
     * il ne la recouvre pas) : il faut donc remettre en page APRÈS que le navigateur a appliqué la
     * nouvelle grille, sinon le découpage en systèmes se calcule sur la hauteur d'avant — d'où le
     * passage par requestAnimationFrame, exactement comme pour la barre d'outils juste au-dessus. La
     * croix, elle, flotte PAR-DESSUS (retour utilisateur) : sa propre apparition/disparition ne
     * change rien à la hauteur disponible, mais elle suit ce même passage puisqu'il ne coûte rien de
     * plus à partager.
     */
    appliquerPave(actif) {
        this.paveActif = !!actif;
        localStorage.setItem(CLE_PAVE, this.paveActif ? '1' : '0');
        const visible = this.paveActif && appareilTactile();
        this.el.pave.hidden = !visible;
        if (this.telephone?.actif() && !visible) this.telephone.fermer();
        document.body.classList.toggle('tel-lire', !this.paveActif);
        document.body.classList.toggle('avec-pave', visible);
        requestAnimationFrame(() => this.dessiner());
    }

    /** Avance automatique après une case tapée (voir Editeur.saisirChiffre). Portée par l'ÉDITEUR
     *  et non par l'interface : c'est lui qui décide, et un seul éditeur sert tous les onglets. */
    appliquerAvanceAuto(actif) {
        this.editeur.avanceAuto = !!actif;
        localStorage.setItem(CLE_AVANCE_AUTO, this.editeur.avanceAuto ? '1' : '0');
    }

    /** TAB seule (voir dessiner, engine/layout.js#mettreEnPage option `avecPortee`). */
    appliquerTabSeule(actif) {
        this.tabSeule = !!actif;
        localStorage.setItem(CLE_TAB_SEULE, this.tabSeule ? '1' : '0');
        this.dessiner();
    }

    /** Diagrammes d'accords (voir model/diagrammes.js) : comme la TAB seule, un choix de l'appareil, que le PDF suit. */
    appliquerDiagrammes(mode) {
        this.diagrammes = MODES_DIAGRAMMES.includes(mode) ? mode : 'premiere';
        localStorage.setItem(CLE_DIAGRAMMES, this.diagrammes);
        this.dessiner();
    }

    /** Peuple la fenêtre « Instrument et accordage » depuis l'état courant. */
    remplirReglages() {
        // Le dossier de rangement se rafraîchit AVEC le reste du panneau : c'est là qu'il s'affiche,
        // et son état peut avoir changé depuis (dossier oublié dans un autre onglet, par exemple).
        this.rafraichirDossierRangement();
        const piste = this.editeur.partition.piste;
        const selInstrument = document.getElementById('champ-instrument');
        const selAccordage = document.getElementById('champ-accordage');
        const selCapo = document.getElementById('champ-capo');
        const grille = document.getElementById('grille-cordes');
        if (!selInstrument) return;

        selInstrument.innerHTML = Object.values(INSTRUMENTS)
            .map(i => `<option value="${i.id}"${i.id === piste.instrument ? ' selected' : ''}>${i.nom}</option>`).join('');
        selInstrument.onchange = () => this.editeur.definirInstrument(selInstrument.value);

        const liste = ACCORDAGES[piste.instrument] || [];
        const connu = liste.some(a => a.id === piste.accordage.id);
        // LES NOTES SEULES, sans le nom de l'accordage (retour utilisateur : « les indications
        // d'accordage : standard, drop D etc… je le sais en lisant les notes »). Et c'est vrai : « Drop
        // D — D A D G » disait deux fois la même chose à qui lit la seconde moitié, en occupant la
        // largeur d'un menu déroulant sur un écran de téléphone. Le nom ne subsiste que là où il n'y a
        // AUCUNE note à lire — le piano, dont l'accordage est une liste de cordes vide : sans lui,
        // l'option n'aurait plus de libellé du tout.
        selAccordage.innerHTML = liste
            .map(a => `<option value="${a.id}"${a.id === piste.accordage.id ? ' selected' : ''}>${a.cordes.length ? libelleAccordage(a.cordes) : a.nom}</option>`).join('')
            + (connu ? '' : `<option value="personnalise" selected>${libelleAccordage(piste.accordage.cordes)}</option>`);
        selAccordage.onchange = () => { if (selAccordage.value !== 'personnalise') this.editeur.definirAccordage(selAccordage.value); };

        selCapo.innerHTML = Array.from({ length: 13 }, (_, n) =>
            `<option value="${n}"${n === (piste.capo || 0) ? ' selected' : ''}>${n === 0 ? 'Aucun' : `Case ${n}`}</option>`).join('');
        selCapo.onchange = () => this.editeur.definirCapo(parseInt(selCapo.value, 10));

        // Du grave à l'aigu : l'ordre dans lequel un instrumentiste énonce son accordage, donc
        // l'inverse de l'ordre interne (voir model/instruments.js).
        const cordes = piste.accordage.cordes;
        grille.innerHTML = cordes.map((midi, i) => i).reverse().map((i) => {
            const midi = cordes[i];
            return `<label class="corde-reglage">
                <span>Corde ${cordes.length - i}</span>
                <select class="champ" data-corde="${i}">
                    ${Array.from({ length: 49 }, (_, k) => midi - 24 + k)
                        .filter(m => m >= 12 && m <= 96)
                        .map(m => `<option value="${m}"${m === midi ? ' selected' : ''}>${nomDeHauteur(m)}</option>`).join('')}
                </select>
            </label>`;
        }).join('');
        for (const sel of grille.querySelectorAll('select[data-corde]')) {
            sel.onchange = () => this.editeur.definirCorde(parseInt(sel.dataset.corde, 10), parseInt(sel.value, 10));
        }

        // TITRE, SOUS-TITRE, ARTISTE NE SONT PLUS ICI : voir index.html, là où se trouvait la
        // rubrique « Morceau ». Ils se modifient sur la partition, au panneau d'en-tête
        // (ouvrirEditeurEnTete) — un seul chemin, donc plus de valeur à tenir synchronisée en deux
        // endroits.

        // Préférence d'AFFICHAGE, pas de contenu musical (voir `positionnerOutils`) : ne dépend pas
        // de la partition, mais se remet à jour ici comme le reste du panneau, par simplicité.
        const selPosition = document.getElementById('champ-position-outils');
        selPosition.value = this.positionOutils;
        selPosition.onchange = () => this.positionnerOutils(selPosition.value);

        // Le réglage lui-même n'a de sens QUE sur un appareil tactile (voir appliquerPave) : sur
        // ordinateur, la ligne entière reste masquée plutôt que d'exposer un interrupteur qui ne
        // ferait jamais rien.
        const lignePave = document.getElementById('ligne-pave');
        const btnPave = document.getElementById('champ-pave');
        lignePave.hidden = !appareilTactile();
        if (!lignePave.hidden) {
            btnPave.setAttribute('aria-checked', String(this.paveActif));
            btnPave.onclick = () => {
                this.appliquerPave(!this.paveActif);
                btnPave.setAttribute('aria-checked', String(this.paveActif));
            };
        }

        // TAB SEULE : n'a de sens que pour un instrument qui A une tablature (voir appliquerTabSeule) —
        // masqué au piano, même logique que le pavé tactile juste au-dessus.
        // L'INTERRUPTEUR DE L'HISTORIQUE. Recalé à chaque ouverture des Réglages (comme les autres) :
        // l'état peut avoir changé depuis, une confirmation refusée ayant pu le laisser où il était.
        const btnVersions = document.getElementById('champ-versions');
        if (btnVersions) {
            btnVersions.setAttribute('aria-checked', String(this.versionsActives));
            btnVersions.onclick = async () => {
                // ON REPART DE L'ÉTAT RENDU, pas de celui qu'on visait : éteindre peut être ANNULÉ
                // dans la confirmation, et l'interrupteur doit alors revenir où il était plutôt que
                // de montrer un état qui n'a pas eu lieu.
                const retenu = await this.basculerVersions(!this.versionsActives);
                btnVersions.setAttribute('aria-checked', String(retenu));
            };
        }
        this.rafraichirEtatVersions();

        // ACCORDAGE ET OPTIONS AVANCÉES : SANS OBJET AU PIANO. Un clavier n'a ni corde à accorder,
        // ni case où poser un capodastre — et la grille corde par corde, dans le repli, n'a rien à
        // montrer. Le même traitement que « TAB seule » et le pavé tactile juste en dessous : on
        // masque plutôt que d'exposer des commandes qui ne feraient jamais rien. (Trouvé à l'audit :
        // ces deux-là étaient restées visibles, alors que les deux autres se masquaient déjà.)
        const clavier = piste.instrument === 'piano';
        const ligneAccordage = document.getElementById('ligne-accordage');
        const repliAvance = document.getElementById('repli-instrument-avance');
        if (ligneAccordage) ligneAccordage.hidden = clavier;
        if (repliAvance) repliAvance.hidden = clavier;
        document.getElementById('ligne-chiffres').hidden = clavier;
        // Sans portée, il n'y a pas d'écart à régler entre elle et la tablature.
        const montrerEcartTab = () => { document.getElementById('ligne-ecart-tab').hidden = clavier || this.tabSeule; };
        montrerEcartTab();

        const btnAvance = document.getElementById('champ-avance-auto');
        if (btnAvance) {
            btnAvance.setAttribute('aria-checked', String(this.editeur.avanceAuto));
            btnAvance.onclick = () => {
                this.appliquerAvanceAuto(!this.editeur.avanceAuto);
                btnAvance.setAttribute('aria-checked', String(this.editeur.avanceAuto));
            };
        }

        const ligneTabSeule = document.getElementById('ligne-tab-seule');
        const btnTabSeule = document.getElementById('champ-tab-seule');
        ligneTabSeule.hidden = clavier;   // `clavier`, calculé juste au-dessus : une seule expression de l'idée
        if (!ligneTabSeule.hidden) {
            btnTabSeule.setAttribute('aria-checked', String(this.tabSeule));
            btnTabSeule.onclick = () => {
                this.appliquerTabSeule(!this.tabSeule);
                btnTabSeule.setAttribute('aria-checked', String(this.tabSeule));
                montrerEcartTab();
            };
        }

        // DIAGRAMMES : guitare seulement, une basse ne se lit pas ainsi.
        const selDiagrammes = document.getElementById('champ-diagrammes');
        document.getElementById('ligne-diagrammes').hidden = piste.accordage.cordes.length !== 6;
        selDiagrammes.value = this.diagrammes;
        selDiagrammes.onchange = () => this.appliquerDiagrammes(selDiagrammes.value);

        const curseurVolGeneral = document.getElementById('champ-volume-general');
        const valeurVolGeneral = document.getElementById('valeur-volume-general');
        curseurVolGeneral.value = this.lecteur.volumeGeneral;
        valeurVolGeneral.textContent = this.lecteur.volumeGeneral;
        curseurVolGeneral.oninput = () => {
            const p = parseInt(curseurVolGeneral.value, 10);
            this.lecteur.definirVolumeGeneral(p);
            valeurVolGeneral.textContent = p;
            localStorage.setItem(CLE_VOLUME_GENERAL, String(p));
        };

        const curseurVolMetronome = document.getElementById('champ-volume-metronome');
        const valeurVolMetronome = document.getElementById('valeur-volume-metronome');
        curseurVolMetronome.value = this.lecteur.volumeMetronome;
        valeurVolMetronome.textContent = this.lecteur.volumeMetronome;
        curseurVolMetronome.oninput = () => {
            const p = parseInt(curseurVolMetronome.value, 10);
            this.reglerVolumeMetronome(p);
            valeurVolMetronome.textContent = p;
        };

        this.commandesPrefs?.montrer();

        // BROUILLON LOCAL : une INDICATION, jamais un interrupteur. La rubrique « Brouillon local »
        // qu'il a eue autrefois — statut + « Vider le brouillon local » — a bien été retirée, et pour
        // une bonne raison : un réglage dont le seul pouvoir est de défaire ce que l'appli fait pour
        // vous se paie en attention à chaque ouverture du panneau. Ce qui revient ici n'est pas ce
        // réglage mais sa MOITIÉ INFORMATIVE, dans le groupe Fichiers : l'absence de tout message
        // laissait sans réponse « mon travail est-il gardé quelque part ? », et un panneau de réglages
        // est l'endroit où l'on va la poser. Repartir de zéro reste à un clic : Fichiers → Nouveau.
        this.rafraichirEtatBrouillon();
        this.rafraichirBrouillonAbime();
    }

    /** L'aide-mémoire se GÉNÈRE depuis la table des actions : elle ne peut pas mentir sur les touches. */
    remplirAide() {
        const table = document.getElementById('table-raccourcis');
        const lignes = [
            ['<kbd>0</kbd> … <kbd>9</kbd>', 'Poser une case (deux chiffres rapides = case 10 à 24)'],
            ['<kbd>Espace</kbd>', 'Lecture / pause, depuis le curseur'],
            ['<kbd>Échap</kbd>', 'Arrêter la lecture, ou fermer la fenêtre ouverte'],
            ['<kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd>', 'Annuler / rétablir'],
            ['<kbd>Ctrl</kbd>+<kbd>S</kbd>', 'Enregistrer en .json'],
            ['<kbd>Ctrl</kbd>+<kbd>O</kbd>', 'Mes morceaux : ouvrir, ranger, importer'],
            ['<kbd>Ctrl</kbd>+<kbd>P</kbd>', 'Exporter en PDF'],
            // ONGLETS — listés ici et non dans la table des actions : celle-ci ne connaît que
            // l'ÉDITION (voir edit/raccourcis.js), et changer de morceau n'en est pas.
            ['<kbd>Alt</kbd>+<kbd>1</kbd> … <kbd>9</kbd>', 'Aller au Nième onglet (ordinateur)'],
            ['<kbd>Alt</kbd>+<kbd>Maj</kbd>+<kbd>3</kbd>', 'Aller au 3e onglet (Alt+3 fait un triolet)'],
            ['<kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>→</kbd>', 'Onglet précédent / suivant'],
            ...ACTIONS.filter(a => a.touches?.length).map(a => [
                a.touches.map(t => `<kbd>${escapeHtml(toucheDeSig(t))}</kbd>`).join(' ou '),
                a.libelle,
            ]),
            // Les gestes TACTILES : ils n'ont pas de touche, donc rien dans la table des actions ne
            // les décrit — et un appui long ne se devine pas. Listés à la suite plutôt que dans une
            // fenêtre à part : sur un appareil hybride (portable à écran tactile), les deux jeux de
            // gestes coexistent, et les séparer obligerait à choisir lequel montrer.
            ['<kbd>♭</kbd> / <kbd>♯</kbd> (barre d\'outils)', 'Transposer TOUT le morceau d\'un demi-ton'],
            // Étirer À LA SOURIS (voir demarrerEtirement) : un glisser n'a pas de touche non plus,
            // pour la même raison que les gestes tactiles ci-dessous — listé ici, pas deviné.
            ['<kbd>Glisser ↔</kbd> (souris, sur une note)', 'Étirer sa durée — droite = plus long, gauche = plus court'],
            ['<kbd>Tap</kbd>', 'Tactile : placer le curseur sur une note'],
            ['<kbd>Appui long</kbd>', 'Tactile : ouvrir le menu d\'une note (équivaut au clic droit)'],
            ['<kbd>Glisser</kbd>', 'Tactile : faire défiler la partition'],
            // LE ZOOM PAR GESTE (voir brancherZoomGeste) : il confisque un geste que le navigateur
            // faisait déjà — il faut donc dire qu'il ne fait plus la même chose, et quoi à la place.
            ['<kbd>Ctrl</kbd>+<kbd>molette</kbd> (sur la partition)', 'Zoomer la PARTITION seule — la page, elle, ne bouge pas'],
            ['<kbd>Pincer</kbd> (sur la partition)', 'Tactile ou pavé tactile : même zoom, à deux doigts'],
        ];
        table.innerHTML = lignes.map(([t, l]) => `<tr><td>${t}</td><td>${escapeHtml(l)}</td></tr>`).join('');
    }

    /** Message éphémère en bas de l'écran — même mécanique que le « toast » de HarmoHub. */
    /**
     * DIT CE QUE LE DERNIER GESTE A PRODUIT — en un seul endroit, pour tous les chemins.
     *
     * TROIS CANAUX, TROIS NATURES, et c'est pour ça qu'ils sont trois plutôt qu'un.
     *   • `derniereDette` — un ÉTAT qui attend une décision : la mesure déborde, et deux gestes la
     *     règlent. C'est le plus important des trois, donc le premier annoncé.
     *   • `dernierBilan` — ce qu'un geste a COÛTÉ alors que son nom ne le disait pas : changer
     *     d'instrument efface les notes des cordes qui disparaissent, retirer la seconde voix
     *     emporte ce qu'elle portait.
     *   • `derniersLiensRetires` — une CONSÉQUENCE mécanique : une liaison dont la note d'arrivée
     *     n'existe plus est retirée (voir Editeur._nettoyerLiens). La plus discrète des trois, et la
     *     plus sournoise : ni le son ni la gravure ne montraient déjà cette liaison-là, donc rien à
     *     l'écran n'aurait signalé sa disparition.
     *
     * UN SEUL POINT D'ANNONCE, parce qu'une commande peut arriver par six chemins différents (le
     * clavier, la palette, le menu contextuel, l'étirement à la souris, le pavé tactile, un bouton
     * de la barre). `prevenir()` passe par ici quoi qu'il arrive : un endroit à tenir juste plutôt
     * que six, et aucune chance qu'un septième chemin ajouté demain oublie de le faire.
     *
     * TOUT DANS LE MÊME MESSAGE quand plusieurs s'appliquent, séparés par un point médian. Les
     * afficher l'un après l'autre ferait disparaître le premier avant qu'on ait fini de le lire —
     * `message` remplace ce qu'il trouve, le dernier appelé gagnerait.
     */
    annoncerConsequences() {
        const ed = this.editeur;
        const dits = [];

        // LA MESURE EST REDEVENUE JUSTE : l'avis de débordement resté à l'écran disait le contraire.
        if (this._messageDette && !ed.derniereDette && !(ed.partition.mesures[this._messageDette.mesure] && ed.ecartMesure(this._messageDette.mesure, 0) > 1e-9)) {
            if (this.el.message.textContent.startsWith(this._messageDette.debut)) this.el.message.classList.remove('visible');
            this._messageDette = null;
        }
        if (ed.derniereDette) {
            const d = ed.derniereDette;
            ed.derniereDette = null;
            if (!d.voix) this._messageDette = { mesure: d.mesure, debut: `La mesure ${d.mesure + 1} déborde` };
            // L'ÉLISION EST FAITE ICI : « déborde de une noire » se lit mal, et un message qu'on
            // relit deux fois pour le comprendre a déjà raté son but. Toutes les durées nommées
            // commencent par « une », « un » ou « deux » (voir texteDeDuree), donc une seule règle —
            // voyelle en tête — suffit et le restera.
            const combien = texteDeDuree(d.dette);
            const de = /^[aeiouéè]/i.test(combien) ? `d'${combien}` : `de ${combien}`;
            dits.push(`La mesure ${d.mesure + 1} déborde ${de}. `
                + 'Alt+A absorbe ce qui suit, Alt+R le déverse dans une mesure neuve.');
        }

        if (ed.dernierBilan) { dits.push(ed.dernierBilan); ed.dernierBilan = null; }

        // UN GESTE QUI N'A PAS ABOUTI, ET CELUI QUI IRAIT AU BUT, en bouton : lire un raccourci ne suffit pas quand on a déjà la main sur la souris.
        const p = ed.derniereProposition;
        ed.derniereProposition = null;
        if (p && !dits.length) {
            this.message(p.texte, 7000, { libelle: p.libelle, faire: () => {
                p.faire(); this.el.zone.focus();
                if (ed.derniereErreur) { this.message(ed.derniereErreur); ed.derniereErreur = null; }
            } });
            return;
        }

        if (ed.derniersLiensRetires) {
            const n = ed.derniersLiensRetires;
            ed.derniersLiensRetires = 0;
            dits.push(n === 1
                ? 'Une liaison a été retirée : sa note d\'arrivée n\'existe plus.'
                : `${n} liaisons ont été retirées : leur note d'arrivée n'existe plus.`);
        }

        if (dits.length) this.message(dits.join(' · '), 4200);
    }

    /**
     * LE TEST DE PRÉCISION DE LA LECTURE (Réglages, tout en bas ; voir audio/precision.js pour le pourquoi). Le geste part
     * DIRECTEMENT du clic : le navigateur ne démarre le contexte audio que dans un geste de l'utilisateur. Le rapport
     * s'affiche en texte brut dans un champ en lecture seule — sélectionnable au doigt comme à la souris — et peut aussi
     * se copier d'un bouton.
     */
    brancherPrecisionLecture() {
        const bouton = document.getElementById('btn-precision');
        if (!bouton) return;
        const etat = document.getElementById('etat-precision');
        const champ = document.getElementById('rapport-precision');
        const ligneCopie = document.getElementById('ligne-copie-precision');
        let essai = null;
        bouton.addEventListener('click', async () => {
            if (essai) { essai.arreter(); return; }                       // un second clic arrête la mesure
            champ.hidden = true; ligneCopie.hidden = true; champ.value = '';
            bouton.textContent = 'Arrêter le test';
            etat.textContent = 'préparation…';
            essai = mesurerLecture(this.lecteur, this.editeur.partition, {
                surAvancement: ({ etape, secondes }) => { etat.textContent = secondes === undefined ? etape : `${etape} ${Math.round(secondes)} s`; },
            });
            let rapport;
            try { rapport = await essai.fin; }
            catch (e) { rapport = { erreur: 'Le test a échoué : ' + (e && e.message ? e.message : e) }; }
            essai = null;
            bouton.textContent = 'Relancer le test';
            if (rapport.erreur) { etat.textContent = 'impossible'; champ.value = rapport.erreur; }
            else { etat.textContent = 'terminé'; champ.value = rapport.texte; this.dernierRapportPrecision = rapport; }
            champ.hidden = false; ligneCopie.hidden = !!rapport.erreur;
            champ.scrollTop = 0;
        });
        document.getElementById('btn-precision-copier')?.addEventListener('click', async () => {
            const texte = champ.value;
            try { await navigator.clipboard.writeText(texte); this.message('Rapport copié'); }
            catch (e) { champ.focus(); champ.select(); this.message('Sélectionne le texte et copie-le (⌘C)'); }
        });
    }

    /** @param {{libelle: string, faire: Function}} [action] un bouton dans le message, pour revenir sur ce qui vient d'être fait. */
    message(texte, duree = 2600, action = null) {
        const el = this.el.message;
        el.textContent = texte;
        if (action) {
            const b = document.createElement('button'); b.type = 'button'; b.textContent = action.libelle;
            b.addEventListener('click', () => { el.classList.remove('visible'); b.remove(); action.faire(); });
            el.append(b);
        }
        el.classList.add('visible');
        clearTimeout(this._minuterieMessage);
        this._minuterieMessage = setTimeout(() => el.classList.remove('visible'), duree);
    }
}

/**
 * Une durée en noires, dite comme un musicien la dit — « une croche », « un temps et demi ».
 *
 * Le message d'une dette doit se lire sans traduction mentale : « déborde de 0,5 » oblige à convertir,
 * « déborde d'une croche » nomme la figure qu'on vient de poser. Au-delà des quelques valeurs
 * usuelles, on retombe sur les noires, qui restent justes faute d'être élégantes.
 */
function texteDeDuree(noires) {
    const NOMS = [[0.125, 'une triple-croche'], [0.25, 'une double-croche'], [1 / 3, 'un tiers de temps'],
                  [0.375, 'une double-croche pointée'], [0.5, 'une croche'], [2 / 3, 'deux tiers de temps'],
                  [0.75, 'une croche pointée'], [1, 'une noire'], [1.5, 'une noire pointée'],
                  [2, 'une blanche'], [3, 'une blanche pointée'], [4, 'une ronde']];
    const trouve = NOMS.find(([v]) => Math.abs(v - noires) < 1e-6);
    if (trouve) return trouve[1];
    const arrondi = Math.round(noires * 100) / 100;
    return `${arrondi} ♩`;
}

function toucheDeSig(sig) {
    const jolis = {
        arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓',
        space: 'Espace', escape: 'Échap', enter: 'Entrée', backspace: '⌫', delete: 'Suppr',
        home: 'Origine', end: 'Fin', insert: 'Inser', ctrl: 'Ctrl', alt: 'Alt', shift: 'Maj',
    };
    return sig.split('+').map(p => jolis[p] || (p.length === 1 ? p.toUpperCase() : p)).join('+');
}

function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const arrondi = (n) => Math.round(n * 100) / 100;

window.app = new TabHubApp();

/**
 * S'OUVRIR SANS CONNEXION (voir sw.js). La page confie à l'appareil la liste de ce qu'elle vient de charger, une fois ouverte pour ne rien
 * ralentir, et l'état s'affiche dans Réglages > Fichiers.
 *
 * JAMAIS SUR `localhost`, sauf demande : quand on travaille sur l'application, c'est le fichier du disque qu'on veut voir, pas une copie.
 */
async function preparerHorsConnexion() {
    const ligne = document.getElementById('ligne-hors-connexion'), etat = document.getElementById('etat-hors-connexion');
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname) && localStorage.getItem('tabhub.horsConnexion') !== '1') return;
    if (!navigator.serviceWorker) return;
    ligne.hidden = false; etat.textContent = 'en préparation…';
    try {
        const suivi = !!navigator.serviceWorker.controller;
        navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'garde') etat.textContent = e.data.pret ? 'prêt' : 'incomplet : rouvrir TabHub en étant connecté'; });
        await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
        const actif = (await navigator.serviceWorker.ready).active;
        if (document.readyState !== 'complete') await new Promise((ok) => window.addEventListener('load', ok, { once: true }));
        const urls = performance.getEntriesByType('resource').map((r) => r.name);
        for (const l of document.querySelectorAll('link[rel="manifest"], link[rel="icon"], link[rel="apple-touch-icon"]')) urls.push(l.href);
        actif.postMessage({ type: 'garder', suivi, urls: urls.filter((u) => /^https?:/.test(u)) });
    } catch (err) { etat.textContent = 'indisponible dans ce navigateur'; }
}

/**
 * UNE NOUVELLE VERSION EST EN LIGNE : on le dit, sans recharger d'autorité. Installée comme une application, TabHub reste ouverte des jours et garde
 * l'ancienne version sans que rien le montre : le 27/12, une saisie corrigée l'avant-veille était encore fausse à l'écran.
 *
 * On compare le numéro de `main.js` dans la page en ligne à celui d'ici, au retour sur la fenêtre, une fois par quart d'heure au plus. « Recharger »
 * redemande d'abord chaque fichier au serveur : gardés dix minutes par le navigateur, les modules seraient sinon un mélange des deux versions.
 */
function surveillerVersion() {
    const numero = (html) => /src\/main\.js\?v=(\w+)/.exec(html)?.[1], ici = numero(document.documentElement.outerHTML);
    let dernier = 0;
    const regarder = async () => {
        if (document.visibilityState !== 'visible' || navigator.onLine === false || Date.now() - dernier < 15 * 60e3) return;
        dernier = Date.now();
        try {
            const r = await fetch(`index.html?controle=${dernier}`, { cache: 'no-store' });
            const la = r.ok ? numero(await r.text()) : null;
            if (!ici || !la || la === ici || window.app.lecteur.etat === 'lecture') return;
            window.app.message('Une nouvelle version de TabHub est prête.', 60e3, { libelle: 'Recharger', faire: async () => {
                window.app.ecrireAvantDePartir();
                const siens = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin) && !u.includes('controle='));
                await Promise.all([...new Set([location.href, ...siens])].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
                location.reload();
            } });
        } catch (err) { /* hors connexion : on regardera au prochain retour */ }
    };
    for (const e of ['focus', 'visibilitychange']) (e === 'focus' ? window : document).addEventListener(e, regarder);
    setInterval(regarder, 30 * 60e3);
}

// ── PROTECTIONS DU TRAVAIL, au démarrage et à la mise en veille ──────────────────────────────────
//
// APRÈS la construction de l'application, jamais dedans : ce sont des gestes de la PAGE, pas de
// l'éditeur, et les mêler au constructeur ferait échouer l'application entière si l'un d'eux levait.
//
// `persist()` demande au navigateur de garder le stockage plutôt que de le vider pour faire de la
// place. Le rappel de fraîcheur, lui, attend une seconde : au chargement, le message d'accueil et le
// premier dessin ont la priorité, et un avertissement qui apparaît pendant que la page se monte n'est
// pas lu.
demanderStockageDurable();
preparerHorsConnexion();
surveillerVersion();
setTimeout(() => window.app.verifierFraicheur(), 1200);

// LE REPÈRE SE POSE SUR `visibilitychange`, ET NON SUR `beforeunload` : ce dernier n'arrive PAS sur
// iOS, où l'on ne ferme pas un onglet mais où l'on passe à autre chose. Un repère qui ne serait posé
// qu'à la fermeture ne le serait jamais là où il compte le plus.
document.addEventListener('visibilitychange', () => {
    // LE BROUILLON N'EST ÉCRIT ICI QUE SI UN CHANGEMENT ATTENDAIT ENCORE sa minuterie de 700 ms (voir ecrireAvantDePartir) :
    // sans lui, la dernière frappe avant de recharger, de fermer ou de changer d'application (iOS gèle la page) était perdue.
    // SANS CHANGEMENT EN ATTENTE, ON N'ÉCRIT RIEN, et la nuance n'est pas un détail : écrire à tous les coups avait fait tomber
    // le banc des onglets. Un rechargement fait passer la page par `hidden`, et l'ancienne page écrivait son état PAR-DESSUS
    // le brouillon que la nouvelle s'apprêtait à relire. Le repère de séance, lui, ne peut rien écraser : c'est une date.
    if (document.visibilityState === 'hidden') {
        window.app.ecrireAvantDePartir();
        try { localStorage.setItem(CLE_DERNIERE_SEANCE, String(Date.now())); } catch (e) {}
    }
});
// `pagehide` EN PLUS : à la fermeture d'une fenêtre, certains navigateurs n'envoient que lui.
window.addEventListener('pagehide', () => window.app.ecrireAvantDePartir());
if (stockageInterdit) window.app.message('Ce navigateur interdit l\'enregistrement : rien ne sera gardé à la fermeture. Fichiers > Exporter pour garder ton travail.', 12000);
else if (window.app._messageDepart) window.app.message(window.app._messageDepart, 12000);
