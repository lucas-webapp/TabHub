// Export PDF : de la partition au fichier téléchargé, en un clic.
//
// SANS `window.print()`, ET C'EST LE POINT. La boîte d'impression du navigateur, avec
// « Enregistrer en PDF » comme destination, dépend d'un pilote PDF système qui peut manquer ou être
// mal réglé, impose deux clics de plus, et repagine selon les réglages de l'imprimante — pas selon
// les nôtres. Ici jsPDF écrit le fichier et le navigateur l'enregistre : le résultat est identique
// d'une machine à l'autre, et le geste est un « Enregistrer sous », rien d'autre.

import { mettreEnPage, GEO_DEFAUT } from '../engine/layout.js';
import { sectionsDe } from '../model/score.js';
import { dessinerPrimitives, PALETTE_PDF } from '../render/pdf.js';
import { nomPour, nomDuMorceau, enregistrerFichier, TYPES, morceauDe } from './fichiers.js';

/**
 * Formats de page, en millimètres. La mise en page est calculée DIRECTEMENT dans cette unité — un
 * interligne de 2,1 mm, la taille des éditions pédagogiques — donc rien n'est mis à l'échelle ensuite.
 * Redimensionner après coup ferait varier l'épaisseur des traits fins avec le format de page.
 */
export const FORMATS = {
    a4: { nom: 'A4', largeur: 210, hauteur: 297, format: 'a4' },
    lettre: { nom: 'Lettre', largeur: 215.9, hauteur: 279.4, format: 'letter' },
};

// `MARGES` a disparu : la constante unique est devenue JEUX_MARGES, dont « normales » reprend ses
// valeurs exactes (voir juste en dessous). Personne d'autre ne l'importait.
const INTERLIGNE_MM = 2.1;

/**
 * TROIS JEUX DE MARGES, nommés plutôt que chiffrés (retour utilisateur : « me permettre d'ajuster
 * [...] l'espacement entre les portées (pour optimiser le nombre de pages si besoin), la taille des
 * titres, et d'autres paramètres que tu trouves intéressants »).
 *
 * POURQUOI TROIS CHOIX ET NON QUATRE CURSEURS. Régler quatre marges indépendamment, c'est quatre
 * décisions pour un seul but — « fais-moi tenir ça sur moins de pages » — et trois chances de
 * produire une page bancale (une marge basse plus petite que la haute se voit immédiatement). Les
 * trois jeux restent typographiquement cohérents : le bas garde toujours un millimètre de plus que
 * le haut, la place du numéro de page.
 * « Normales » vaut exactement les marges d'origine : le réglage par défaut ne change rien à ce
 * qu'exportaient les versions antérieures.
 */
export const JEUX_MARGES = {
    serrees:  { nom: 'Serrées',  gauche: 9,  droite: 9,  haut: 10, bas: 11 },
    normales: { nom: 'Normales', gauche: 14, droite: 14, haut: 15, bas: 16 },
    larges:   { nom: 'Larges',   gauche: 20, droite: 20, haut: 22, bas: 23 },
};

/**
 * BORNES DES RÉGLAGES DE MISE EN PAGE, en un seul endroit — l'interface construit ses curseurs
 * d'après cette table (voir main.js#ouvrirApercuPdf) plutôt qu'avec ses propres min/max recopiés.
 * Chaque borne a une raison, pas un chiffre rond :
 *   • `interligne` — 1,5 mm est la limite sous laquelle deux chiffres de frette se touchent dans la
 *     tablature ; 3 mm est déjà la taille des éditions pour débutants.
 *   • `ecartSystemes` — en interlignes. Sous 1,6, les lignes supplémentaires d'un système mordent
 *     sur la tablature du précédent.
 *   • `echelleEnTete` — 0,6 rend le titre plus petit que le nom de l'artiste à l'échelle 1 ; au-delà
 *     de 1,5 il déborde la largeur utile sur un titre de longueur courante.
 */
export const BORNES_PDF = {
    interligne:    { min: 1.5, max: 3.0, pas: 0.05, defaut: INTERLIGNE_MM, unite: 'mm' },
    ecartSystemes: { min: 1.6, max: 6.0, pas: 0.1,  defaut: 3.2 },
    echelleEnTete: { min: 0.6, max: 1.5, pas: 0.05, defaut: 1 },
};

/** La taille des chiffres de la tablature : au-delà de « grande », ils toucheraient la corde voisine (ratioTab, engine/layout.js). */
export const TAILLES_CHIFFRES = { petite: 1.2, normale: GEO_DEFAUT.tailleChiffreTab, grande: 1.72 };

/**
 * CE QUI FIGURE SUR LA FEUILLE, comme la fenêtre d'export de HarmoHub (demande de l'utilisateur, 27/12). Les valeurs d'origine redonnent
 * exactement le PDF d'avant : `contenu` et `diagrammes` à « ecran » suivent ce que la partition montre à l'écran.
 */
export const CONTENU_PDF = {
    orientation: 'portrait', contenu: 'ecran', diagrammes: 'ecran', chiffres: 'normale', numeros: 'toutes',
    titres: true, tempo: true, numerosPages: true, partieParPage: false,
};

/** Les mesures où commence une partie (une annotation : « Couplet », « Refrain »), la première comprise. */
const debutsDeParties = (partition) => new Set(sectionsDe(partition).map((s) => s.debut));

/**
 * Répartit les systèmes en pages.
 *
 * Un système ne se coupe JAMAIS entre deux pages : couper une portée en deux la rend illisible, et
 * la tablature correspondante se retrouverait sur la page suivante, séparée de son solfège. On
 * préfère donc une page qui finit tôt.
 */
function paginer(page, hauteurUtile, hauteurEnTete, coupures = new Set()) {
    const pages = [];
    let courante = null;
    for (const sys of page.ancrages.systemes) {
        const hautDuBloc = sys.y;
        const basDuBloc = sys.y + sys.hauteur;
        if (!courante) {
            courante = { systemes: [], y0: hautDuBloc, decalageEnTete: hauteurEnTete };
        } else if (coupures.has(sys.premiereMesure) || basDuBloc - courante.y0 > hauteurUtile - courante.decalageEnTete) {
            pages.push(courante);
            courante = { systemes: [], y0: hautDuBloc, decalageEnTete: 0 };
        }
        courante.systemes.push(sys);
    }
    if (courante && courante.systemes.length) pages.push(courante);
    return pages;
}

/**
 * LA MISE EN PAGE PAGINÉE, SANS ÉCRIRE DE PDF — le calcul commun à l'export et à son APERÇU.
 *
 * Extrait de `construirePdf` (juste en dessous, qui l'appelle) pour que l'aperçu à l'écran ne soit
 * pas une approximation : il montre la MÊME liste d'affichage, découpée par le MÊME paginateur, aux
 * MÊMES marges. Un aperçu recalculé de son côté aurait été un second moteur à tenir d'accord avec le
 * premier — et un aperçu qui ne dit pas exactement la vérité sur le nombre de pages ne sert à rien,
 * puisque c'est précisément la question posée (retour utilisateur : « me montrer la mise en page
 * avant d'enregistrer le PDF [...] pour optimiser le nombre de pages si besoin »).
 *
 * Aucune dépendance à jsPDF ici : l'aperçu s'affiche même si la bibliothèque n'a pas chargé.
 * @returns {{page, feuilles, format, marges, hauteurEnTete, largeurUtile, hauteurUtile}}
 */
export function preparerPdf(partition, options = {}) {
    const papier = FORMATS[options.format || 'a4'] || FORMATS.a4;
    const format = options.orientation === 'paysage' ? { ...papier, largeur: papier.hauteur, hauteur: papier.largeur } : papier;
    const marges = JEUX_MARGES[options.marges] || JEUX_MARGES.normales;
    const largeurUtile = format.largeur - marges.gauche - marges.droite;
    const hauteurUtile = format.hauteur - marges.haut - marges.bas;

    // UNE PARTIE PAR PAGE : chaque partie doit d'abord commencer une LIGNE, d'où un saut posé sur une copie — le morceau n'en sait rien.
    const coupures = options.partieParPage ? debutsDeParties(partition) : new Set();
    const aGraver = coupures.size < 2 ? partition : { ...partition, mesures: partition.mesures.map((m, i) => (i && coupures.has(i) ? { ...m, sautAvant: true } : m)) };

    const graver = (reduction) => mettreEnPage(aGraver, {
        S: (options.interligne || INTERLIGNE_MM) * reduction,
        largeurPage: largeurUtile,
        margeGauche: 9,     // place de l'accolade et du « TAB » vertical, à l'intérieur de la page
        margeDroite: 1,
        avecEnTete: true,
        yDepart: 0,
        avertirErreurs: false,   // fond translucide : couleur écran, non portable vers jsPDF
        // TAB seule (voir main.js#appliquerTabSeule) : le PDF suit le même réglage que l'écran, la
        // même liste d'affichage partagée s'en charge sans code de plus ici.
        avecPortee: options.avecPortee, avecTab: options.avecTab, diagrammes: options.diagrammes,
        avecTitres: options.titres !== false, avecTempo: options.tempo !== false, numeros: options.numeros || 'toutes',
        tailleChiffreTab: TAILLES_CHIFFRES[options.chiffres] || TAILLES_CHIFFRES.normale,
        // LES TROIS RÉGLAGES DE L'APERÇU. `mesuresParLigne` n'était pas transmis du tout jusqu'ici :
        // le PDF découpait toujours au plus serré (mode glouton), quel que soit l'affichage à
        // l'écran. Ce n'était pas un oubli sans conséquence — c'est exactement ce qui empêchait de
        // faire une fiche d'exercices de deux mesures par ligne en PDF.
        mesuresParLigne: options.mesuresParLigne || null,
        ecartSystemes: options.ecartSystemes ?? BORNES_PDF.ecartSystemes.defaut,
        echelleEnTete: (options.echelleEnTete ?? BORNES_PDF.echelleEnTete.defaut) / reduction,     // le titre garde sa taille
    });
    // UNE LIGNE PLUS LARGE QUE LE PAPIER EST UNE LIGNE COUPÉE. « 8 mesures par ligne » défile à l'écran, mais sur la feuille les
    // dernières mesures disparaissaient. On réduit la gravure juste assez pour que tout tienne. En deux ou trois passes : les
    // marges de l'accolade, elles, ne rétrécissent pas.
    let reduction = 1, page = graver(1);
    for (let k = 0; k < 4 && page.largeur > largeurUtile + 0.01; k++) {
        reduction *= largeurUtile / page.largeur * 0.995;
        page = graver(reduction);
    }

    const hauteurEnTete = page.ancrages.systemes.length ? page.ancrages.systemes[0].y : 0;
    const feuilles = paginer(page, hauteurUtile, hauteurEnTete, coupures);
    return { page, feuilles, format, marges, hauteurEnTete, largeurUtile, hauteurUtile };
}

/**
 * Fabrique le document PDF. Séparé de `exporterPdf` pour que les bancs d'essai puissent l'éprouver
 * sans déclencher de téléchargement.
 * @returns {{pdf, nbPages, nomFichier}}
 */
export function construirePdf(partition, options = {}) {
    const jsPDFcls = (globalThis.jspdf && globalThis.jspdf.jsPDF) || globalThis.jsPDF;
    if (!jsPDFcls) throw new Error('jsPDF absent : vérifiez vendor/jspdf.umd.min.js dans index.html.');

    const { page, feuilles, format, marges, hauteurEnTete } = preparerPdf(partition, options);

    const pdf = new jsPDFcls({ unit: 'mm', format: format.format, orientation: options.orientation === 'paysage' ? 'landscape' : 'portrait', compress: true });
    pdf.setProperties({
        title: partition.meta.titre || 'Tablature',
        author: partition.meta.artiste || '',
        creator: 'TabHub',
        subject: 'Tablature et partition',
    });

    feuilles.forEach((feuille, iFeuille) => {
        if (iFeuille > 0) pdf.addPage();

        // L'en-tête (titre, artiste, tempo) n'appartient à aucun système : il ne va que sur la
        // première page, comme sur toute partition imprimée.
        if (iFeuille === 0 && page.enTete.fin > 0) {
            dessinerPrimitives(pdf, page.primitives.slice(page.enTete.debut, page.enTete.fin), {
                dx: marges.gauche, dy: marges.haut, palette: options.palette,
            });
        }
        const decalageY = marges.haut + (iFeuille === 0 ? hauteurEnTete : 0) - feuille.y0;
        for (const sys of feuille.systemes) {
            dessinerPrimitives(pdf, page.primitives.slice(sys.debutPrimitives, sys.finPrimitives), {
                dx: marges.gauche, dy: decalageY, palette: options.palette,
            });
        }

        // Pied de page discret : numéro seulement s'il y a plusieurs pages — sur une partition d'une
        // seule page, « 1 / 1 » n'apprend rien à personne.
        if (feuilles.length > 1 && options.numerosPages !== false) {
            pdf.setFont('times', 'normal');
            pdf.setFontSize(8.5);
            pdf.setTextColor(130, 124, 114);
            pdf.text(`${iFeuille + 1} / ${feuilles.length}`, format.largeur / 2, format.hauteur - 8, { align: 'center' });
        }
    });

    // « TabHub - Titre - Artiste - Partition - 2026-09-18 1432.pdf » : la forme commune aux cinq
    // routes d'export, décidée par io/fichiers.js (voir là-bas le pourquoi de chaque segment). Les
    // PROPRIÉTÉS du document, elles, gardent les deux champs séparés (title/author ci-dessus) —
    // c'est la place prévue pour chacun dans un PDF, et un lecteur qui afficherait « Titre - Artiste »
    // dans sa barre de titre aurait perdu la distinction.
    return { pdf, nbPages: feuilles.length, nomFichier: nomPour(partition, 'partition', 'pdf') };
}

/**
 * Construit le PDF et l'écrit — dans le dossier choisi si l'on en a un, en téléchargement sinon
 * (voir io/fichiers.js#enregistrerFichier, le point de passage unique des cinq routes).
 * `racine` est préparée PAR L'APPELANT, pendant le geste, et pour une raison qui ne se devine pas :
 * voir le commentaire dans le corps.
 */
export async function exporterPdf(partition, options = {}, racine) {
    const { pdf, nomFichier, nbPages } = construirePdf(partition, options);
    // ON DEMANDE LES OCTETS, on ne laisse pas jsPDF les enregistrer lui-même : sa méthode
    // d'enregistrement pose son propre lien de téléchargement et ne rend RIEN — il n'y aurait donc
    // rien à ranger dans le dossier choisi. C'est le premier des trois pièges relevés par HarmoHub
    // en posant cette couche chez lui.
    const resultat = await enregistrerFichier(pdf.output('blob'), {
        nom: nomFichier, dossier: 'pdf', typeMime: 'application/pdf', racine,
        morceau: morceauDe(partition), type: TYPES.partition, extension: 'pdf',
    });
    return { nomFichier, nbPages, resultat };
}

export { PALETTE_PDF };
