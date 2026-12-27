// Moteur de mise en page : partition (modèle) → LISTE D'AFFICHAGE (primitives géométriques).
//
// L'IDÉE CENTRALE : CE MODULE NE DESSINE RIEN. Il produit une liste de primitives neutres — lignes,
// chemins, textes, polygones — exprimées en coordonnées de page. Deux moteurs de rendu la consomment
// ensuite : le SVG pour l'écran (render/svg.js) et jsPDF pour l'export (render/pdf.js).
//
// C'est ce qui garantit que LE PDF EST EXACTEMENT CE QU'ON VOIT. L'approche courante — rastériser
// l'écran avec html2canvas, comme le fait HarmoHub pour sa grille d'accords — convenait à une grille
// d'accords faite de blocs et de texte ; elle donnerait ici une partition floue et un fichier lourd,
// alors qu'une partition est par nature du trait fin. En passant par une liste d'affichage, le PDF
// sort en VECTORIEL, net à n'importe quel zoom, et sans qu'aucune règle de mise en page n'ait à être
// écrite deux fois — la seule façon fiable d'éviter que les deux sorties divergent avec le temps.
//
// La liste s'accompagne d'ANCRAGES : où se trouve chaque évènement et chaque mesure à l'écran. Ils
// servent au curseur d'édition, au clic pour se positionner, et à la tête de lecture. Ce sont les
// mêmes données que celles qui ont servi à poser les notes, donc le curseur ne peut pas se décaler
// de ce qui est dessiné.

import * as G from './glyphs.js';
import { departsDeGroupes, uniteTempo, tempoAffiche, dureeEnNoires, crochetsDe, uniteDeGroupement, noiresParMesure, nomDeFraction } from '../model/duration.js';
import {
    signatureEffective, armureEffective, modeEffectif, positionDansMesure, hauteurDeNote, noteLiee, nbCordes, REPERES,
    numeroDeMesure, capaciteMesure, longueurMesure, figuresPour,
} from '../model/score.js';
import { diagrammesDuMorceau } from '../model/diagrammes.js';
import { ecrireHauteur, hauteurDepuisPas, alterationsDeLArmure, NOMS_LETTRES, tonaliteDe } from '../model/theory.js';
import { INSTRUMENTS } from '../model/instruments.js';

// ---------------------------------------------------------------------------------------------
// Géométrie de référence, en interlignes de portée (`S`). Tout le reste en découle : changer `S`
// change l'échelle de la partition entière sans toucher à une seule autre valeur.
// ---------------------------------------------------------------------------------------------

export const GEO_DEFAUT = {
    S: 8,                       // interligne de la portée solfège, en px
    ratioTab: 1.42,             // interligne de la TAB, en multiples de S — plus large : il doit
                                // loger deux chiffres sans qu'ils touchent la ligne voisine
    ecartPorteeTab: 4.6,        // du bas de la portée au haut de la TAB, en S
    margeHaut: 4.2,             // au-dessus de la portée : numéros de mesure, lignes supplémentaires
    margeBas: 3.4,              // sous la TAB : P.M., doigtés
    ecartSystemes: 3.2,         // entre deux systèmes, en S
    margeGauche: 34,            // px — accolade + « TAB » vertical y logent
    margeDroite: 22,
    largeurPage: 1100,
    tailleChiffreTab: 1.42,     // hauteur du chiffre de frette, en S
    mesuresParLigne: null,      // null/"Auto" = glouton ; sinon N mesures par ligne (borné à la
                                // baisse si besoin — voir decouperEnSystemesParCompte)
    avertirErreurs: true,      // fond teinté sur une mesure dont une voix ne totalise pas la
                                // bonne durée — mis à false pour l'export PDF (couleur translucide,
                                // non portable vers jsPDF)
    // ÉCHELLE DU BLOC DE TITRE (titre, sous-titre, artiste), en facteur — 1 = les proportions de
    // gravure d'origine. Réglable pour l'export PDF (retour utilisateur : « me permettre d'ajuster
    // [...] la taille des titres »), où un titre long peut voler une ligne de musique à la première
    // page, et où l'inverse — un titre trop discret sur une fiche d'exercices — se voit aussi.
    // UN FACTEUR, PAS DES TAILLES : les trois lignes gardent ainsi leurs rapports entre elles (le
    // titre reste presque deux fois le nom de l'artiste), et les interlignes du bloc suivent la
    // même échelle — sans quoi agrandir le titre l'aurait fait mordre sur le sous-titre.
    echelleEnTete: 1,
    // CE QUI FIGURE AUTOUR DE LA MUSIQUE (27/12, « paramètres exports PDF comme sur harmohub ») : le PDF coche ce qu'il imprime. À l'écran,
    // titre et tempo restent toujours : c'est là qu'on les modifie.
    avecTitres: true,
    avecTempo: true,
    numeros: 'toutes',          // numéros de mesure : 'toutes', 'lignes' (la première de chaque ligne) ou 'non'
};

/** Le numéro à écrire au-dessus d'une mesure, ou `null` : une levée n'en porte pas, et le réglage peut n'en garder qu'un par ligne, ou aucun. */
function numeroAEcrire(partition, m, ctx) {
    const voulu = ctx.geo.numeros;
    if (voulu === 'non' || (voulu === 'lignes' && !ctx.premiereDuSysteme)) return null;
    return numeroDeMesure(partition, m.index);
}

/**
 * Descripteurs de clé. `pasRef` est la position diatonique absolue de la note portée par la ligne de
 * référence de la clé — sol4 pour la clé de sol, fa3 pour la clé de fa. Tout le placement vertical
 * d'une note en découle par une simple soustraction, sans table de correspondance.
 *
 * `transposition` traduit le fait que guitare et basse SONNENT une octave sous ce qui est écrit :
 * on écrit la hauteur MIDI + 12, on joue la hauteur MIDI. Séparer les deux est indispensable — sans
 * ça, une partition de basse se retrouverait sous six lignes supplémentaires.
 */
export const CLEFS = {
    sol: { glyphe: G.CLE_SOL, ligne: 3, pasRef: 32, transposition: 0 },
    sol8vb: { glyphe: G.CLE_SOL_8VB, ligne: 3, pasRef: 32, transposition: 12 },
    fa: { glyphe: G.CLE_FA, ligne: 1, pasRef: 24, transposition: 0 },
    fa8vb: { glyphe: G.CLE_FA_8VB, ligne: 1, pasRef: 24, transposition: 12 },
};

// Positions diatoniques des altérations à l'armure, en clé de sol. La clé de fa reprend le MÊME
// dessin deux octaves plus bas (−14 pas) : c'est exactement la règle de gravure, et l'écrire ainsi
// évite une seconde table qui pourrait diverger de la première.
const ARMURE_DIESES_SOL = [38, 35, 39, 36, 33, 37, 34];
const ARMURE_BEMOLS_SOL = [34, 37, 33, 36, 32, 35, 31];

function positionsArmure(armure, clef) {
    const decalage = clef.pasRef === 24 ? -14 : 0;
    const base = armure > 0 ? ARMURE_DIESES_SOL : ARMURE_BEMOLS_SOL;
    return base.slice(0, Math.abs(armure)).map(p => p + decalage);
}

// ---------------------------------------------------------------------------------------------
// Fabriques de primitives. Une seule forme par type, produite ici et nulle part ailleurs.
// ---------------------------------------------------------------------------------------------

const ligne = (x1, y1, x2, y2, ep, couleur = 'encre') => ({ t: 'ligne', x1, y1, x2, y2, ep, couleur });
const rect = (x, y, w, h, couleur = 'encre') => ({ t: 'rect', x, y, w, h, couleur });

/**
 * LARGEUR APPROCHÉE D'UN TEXTE. Le moteur n'a ni canvas ni DOM (il sert l'écran ET le PDF) : il ne mesure pas, il estime,
 * famille de lettres par famille de lettres et un peu LARGE. Trop large, une ligne se coupe un mot plus tôt ; trop étroit,
 * elle sortirait de la feuille.
 */
function largeurTexte(s, taille, police = 'serif') {
    let em = 0;
    for (const c of String(s)) {
        em += c.codePointAt(0) > 0x2E80 ? 1.3                    // emoji, idéogrammes : un cadratin et plus
            : /[MWmw@%]/.test(c) ? 0.98 : /[A-ZÀ-ÖØ-Þ&+<>=♯♭]/.test(c) ? 0.74
            : /[iljtfrI.,;:'!|()\[\] /-]/.test(c) ? 0.36 : 0.56;
    }
    return em * taille * (police === 'serif' ? 1 : 1.06);
}

/** Coupe un texte en lignes qui tiennent dans `largeur` : entre deux mots, ou dans un mot plus long que la ligne entière. */
function couperTexte(s, taille, largeur) {
    const lignes = [];
    let courante = '';
    for (const mot of String(s).split(/\s+/).filter(Boolean)) {
        const essai = courante ? `${courante} ${mot}` : mot;
        if (largeurTexte(essai, taille) <= largeur) { courante = essai; continue; }
        if (courante) lignes.push(courante);
        courante = '';
        for (const c of mot) {
            if (courante && largeurTexte(courante + c, taille) > largeur) { lignes.push(courante); courante = ''; }
            courante += c;
        }
    }
    if (courante) lignes.push(courante);
    return lignes;
}

/** L'ENCRE d'une primitive, en rectangle { x0, x1, y0, y1 } — ou `null` si elle n'en a pas. */
function boiteDePrimitive(p) {
    const autour = (xs, ys, m = 0) => ({ x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, y0: Math.min(...ys) - m, y1: Math.max(...ys) + m });
    if (p.t === 'ligne') return { ...autour([p.x1, p.x2], [p.y1, p.y2]), y0: Math.min(p.y1, p.y2) - p.ep / 2, y1: Math.max(p.y1, p.y2) + p.ep / 2 };
    if (p.t === 'rect') return { x0: p.x, x1: p.x + p.w, y0: p.y, y1: p.y + p.h };
    if (p.t === 'texte') {
        const l = largeurTexte(p.s, p.taille, p.police), g = p.x - (p.ancre === 'debut' ? 0 : p.ancre === 'fin' ? l : l / 2);
        return { x0: g, x1: g + l, y0: p.y - p.taille * 0.75, y1: p.y + p.taille * 0.05 };
    }
    if (p.t === 'glyphe') { const b = G.boiteDe(p.traits); return { x0: p.x + b.gauche * p.echelle, x1: p.x + b.droite * p.echelle, y0: p.y + b.haut * p.echelle, y1: p.y + b.bas * p.echelle }; }
    if (p.t === 'poly') return autour(p.pts.map(q => q[0]), p.pts.map(q => q[1]));
    if (p.t === 'courbe') {
        // Bouts et milieu de chaque segment « C » : les points de contrôle, eux, sont hors du trait.
        const n = (p.d.match(/-?\d+(\.\d+)?/g) || []).map(Number), xs = [n[0]], ys = [n[1]];
        if (!/C/.test(p.d)) return autour(n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2));
        for (let i = 2; i + 5 < n.length; i += 6) {
            const [ax, ay] = [xs[xs.length - 1], ys[ys.length - 1]];
            xs.push((ax + 3 * n[i] + 3 * n[i + 2] + n[i + 4]) / 8, n[i + 4]); ys.push((ay + 3 * n[i + 1] + 3 * n[i + 3] + n[i + 5]) / 8, n[i + 5]);
        }
        return autour(xs, ys);
    }
    return null;
}

/** Le haut et le bas de l'ENCRE d'une tranche de primitives (les étiquettes des bandes, marquées `bande`, ne comptent pas). */
function etendueVerticale(primitives, debut = 0, fin = primitives.length) {
    let haut = Infinity, bas = -Infinity;
    for (let i = debut; i < fin; i++) {
        if (primitives[i].bande) continue;
        const b = boiteDePrimitive(primitives[i]);
        if (!b) continue;
        if (b.y0 < haut) haut = b.y0;
        if (b.y1 > bas) bas = b.y1;
    }
    return { haut, bas };
}

/**
 * LA PREMIÈRE PLACE LIBRE AU-DESSUS D'UN POINT, pour une étiquette haute de `h` entre xA et xB : on monte par quarts d'interligne tant
 * qu'elle toucherait de l'encre déjà posée (hampe, bend, « sl. », autre étiquette). Rend l'ordonnée de son BAS. Au-delà de neuf
 * interlignes il n'y a plus rien à éviter : on la laisse à sa place d'origine plutôt que de l'envoyer hors de la page.
 */
function placeLibreAuDessus(out, depuis, xA, xB, yBas, h, S) {
    const obstacles = [];
    for (let i = depuis; i < out.length; i++) {
        if (out[i].bande) continue;
        const b = boiteDePrimitive(out[i]);
        if (b && b.x1 > xA && b.x0 < xB && b.y0 < yBas && b.y1 > yBas - h - 9 * S) obstacles.push(b);
    }
    for (let y = yBas; y > yBas - 9 * S; y -= 0.25 * S) {
        if (!obstacles.some(b => b.y0 < y + 0.1 * S && b.y1 > y - h - 0.1 * S)) return y;
    }
    return yBas;
}

/**
 * RANGE DES ÉTIQUETTES SUR AUTANT D'ÉTAGES QU'IL FAUT pour qu'aucune n'en recouvre une autre (noms d'accords longs sur deux
 * croches voisines, titres de section sur deux mesures de suite). L'étage 0 touche la portée ; une étiquette qui dépasserait le
 * bord droit recule. Rend la place de chacune, par référence, et le nombre d'étages.
 */
function rangerEtiquettes(etiquettes, bord, xMin, ecart) {
    const finDesRangs = [], places = new Map();
    for (const e of etiquettes) {
        const x = Math.max(xMin, Math.min(e.x, bord - e.largeur));
        let rang = finDesRangs.findIndex(fin => fin + ecart <= x);
        if (rang < 0) rang = finDesRangs.length;
        finDesRangs[rang] = x + e.largeur;
        places.set(e.ref, { rang, x });
    }
    return { places, rangs: finDesRangs.length };
}

/**
 * CE QUI NE SE SAIT QU'UNE FOIS LE SYSTÈME POSÉ : une note plus haute que la marge, des étiquettes qui se recouvrent, de
 * l'encre qui descend plus bas que prévu. On pose donc chaque système une première fois avec les réserves ordinaires, on
 * regarde, et on ne le repose que s'il lui manque de la place : l'immense majorité ne change pas d'un pixel.
 */
const SANS_AJUSTEMENT = { extraHaut: 0, places: new Map(), rangsAccords: 1, rangsAnnotations: 1 };
function poserAvecAjustement(poserSysteme, sys, iSys, primitives, ancrages, liaisons) {
    const avant = { p: primitives.length, e: ancrages.evenements.length, m: ancrages.mesures.length, l: [...liaisons] };
    const ajustement = poserSysteme(sys, iSys, SANS_AJUSTEMENT);
    if (!ajustement) return;
    primitives.length = avant.p; ancrages.evenements.length = avant.e; ancrages.mesures.length = avant.m; ancrages.systemes.pop();
    liaisons.clear(); for (const [k, v] of avant.l) liaisons.set(k, v);
    poserSysteme(sys, iSys, ajustement);
}

/**
 * DES CASES À DEUX CHIFFRES SERRÉES SE RECOUVRENT (seize doubles-croches en 12, 13, 14, 15 : « 1:1:1‹15 »). La largeur d'une
 * mesure ne dépend que de sa signature, et ça reste vrai tant que c'est lisible. Quand ça ne l'est plus, les chiffres de la
 * mesure rapetissent un peu, puis la mesure ENTIÈRE s'élargit, temps égaux compris, juste assez pour un blanc entre deux chiffres
 * de la MÊME corde (deux cordes voisines ne se gênent pas).
 */
const CHIFFRES_SERRES = 0.85;
const demiChiffre = (n, taille) => (n.ghost ? 1 : String(n.frette).length + (n.harmonique ? 1.6 : 0)) * 0.278 * taille;
function desserrerChiffres(colonnes, tailleChiffre, S) {
    const demi = (n, echelle) => demiChiffre(n, tailleChiffre * echelle);
    const manque = (echelle) => {
        let pire = 1;
        const derniere = new Map();      // corde → { x, demi } du dernier chiffre posé dessus
        let x = 0;
        for (const c of colonnes) {
            const centre = x + c.largeur * 0.42;
            for (const { ref } of c.evenements) for (const n of ref.notes) {
                const d = demi(n, echelle), p = derniere.get(n.corde);
                if (p && centre > p.x) pire = Math.max(pire, (p.demi + d + 0.3 * S) / (centre - p.x));
                derniere.set(n.corde, { x: centre, demi: d });
            }
            x += c.largeur;
        }
        return pire;
    };
    if (manque(1) <= 1) return { echelle: 1, facteur: 1 };
    const facteur = manque(CHIFFRES_SERRES);
    for (const c of colonnes) c.largeur *= facteur;
    return { echelle: CHIFFRES_SERRES, facteur };
}

/**
 * LA PLACE D'UNE ALTÉRATION, D'UN ACCORD ÉGRENÉ, D'UNE PREMIÈRE NOTE. Une tête se pose à 42 % de sa colonne et ce qui la précède se dessine
 * à sa gauche, hors de toute largeur réservée : sur une note brève, le dièse recouvrait la tête d'avant, et la première note mordait la
 * barre. Deux remèdes, qui ne touchent QUE les mesures où ça se produit : `degagerAlterations` (entre deux notes) et `retraitDevant`
 * (après la barre). En interlignes : le blanc après la barre, celui devant une altération, l'écart sous lequel deux têtes se touchent.
 */
const AIR = { barre: 0.3, alteration: 0.12, tetes: 1.25 };
/** Jusqu'où une mesure peut s'élargir pour ses altérations : le double suffit à des doubles croches toutes altérées. Au-delà (des triples), on resserre, plutôt que de remplir la page d'une seule mesure. */
const ELARGISSEMENT_MAX = 2;

/**
 * Ce que chaque note occupe à gauche et à droite de son axe, portée par portée : [[{ col, gauche, droite, barre, devant }]]. `barre` compte
 * aussi le chiffre de tablature et son masque ; `devant` dit qu'un signe précède la tête. Les altérations se décident dans l'ordre même
 * où poserEvenement les demandera (voix, évènement, hauteur) : c'est la même mémoire, elle doit être interrogée pareil.
 */
function encombrements(partition, mesure, colonnes, armure, clefs, { avecPortee = true, cordes = 0, tailleChiffre = 0 }) {
    const memoire = memoireAlterations(armure), portees = clefs.map(() => new Map());
    mesure.voix.forEach((voix, iVoix) => {
        if (!voix.evenements.some((e) => e.notes.length)) return;   // une pause, posée au milieu
        const iPortee = Math.min(iVoix, clefs.length - 1), clef = clefs[iPortee];
        let t = 0;
        for (const ref of voix.evenements) {
            const debut = t, col = colonnes.findIndex((c) => Math.abs(c.debut - debut) < 1e-5);
            t += dureeEnNoires(ref.duree);
            if (col < 0) continue;
            const silence = ref.silence || !ref.notes.length;
            const demi = silence ? G.largeurDe(G.SILENCES[ref.duree.valeur] || G.SILENCES[4]) / 2 : avecPortee ? G.demiTete(ref.duree.valeur) : 0;
            let gauche = demi;
            if (!silence && avecPortee) {
                const ecritures = ref.notes.map((n) => hauteurDeNote(partition, n)).filter((m) => m != null).map((m) => ecrireHauteur(m + clef.transposition, armure));
                for (const e of ecritures.sort((a, b) => a.pas - b.pas)) {
                    const alt = memoire.besoin(e);
                    if (alt !== null) gauche = Math.max(gauche, G.largeurDe(G.ALTERATIONS[String(alt)]) + demi + 0.2);
                }
            }
            const chiffres = silence || !cordes ? 0 : Math.max(...ref.notes.map((n) => tailleChiffre * (0.32 + 0.19 * (n.ghost ? 1 : String(n.frette).length) + (n.harmonique && !n.ghost ? 0.36 : 0))));
            const onde = !silence && ref.arpege && ref.notes.length > 1 ? 0.84 : 0;
            // La demi-largeur de chaque chiffre, par corde, une fois réduit (voir desserrerChiffres) : les deux besoins se comptent ENSEMBLE, sinon ils s'ajoutent.
            const chiffre = new Map(silence || !cordes ? [] : ref.notes.map((n) => [n.corde, demiChiffre(n, tailleChiffre * CHIFFRES_SERRES)]));
            const ici = { col, chiffre, gauche: gauche + onde, droite: demi + (ref.duree.points || 0) * 0.42, barre: Math.max(gauche, chiffres) + onde, devant: gauche + onde > demi + 1e-6 };
            const deja = portees[iPortee].get(col);
            portees[iPortee].set(col, deja ? { col, chiffre: new Map([...deja.chiffre, ...ici.chiffre]), gauche: Math.max(deja.gauche, ici.gauche), droite: Math.max(deja.droite, ici.droite), barre: Math.max(deja.barre, ici.barre), devant: deja.devant || ici.devant } : ici);
        }
    });
    return portees.map((p) => [...p.values()].sort((a, b) => a.col - b.col));
}

/**
 * Fait la place des altérations : d'abord prise aux AUTRES notes du même temps, tant que leurs têtes ne se touchent pas ; si le temps n'y
 * suffit pas, la mesure entière s'élargit de ce qui manque. Les temps restent donc égaux entre eux (voir repartirParTemps), et une mesure
 * sans conflit garde ses positions exactes. `bruts` : les poids d'avant la répartition ; `place` : la largeur qu'une ligne peut offrir. Rend le facteur d'élargissement.
 */
function degagerAlterations(colonnes, bruts, portees, repartir, S, place) {
    const distance = (a, b) => { let d = 0.42 * (colonnes[b].largeur - colonnes[a].largeur); for (let i = a; i < b; i++) d += colonnes[i].largeur; return d; };
    const paires = portees.flatMap((p) => p.slice(1).map((n, i) => ({ a: p[i].col, b: n.col, besoin: n.devant ? (p[i].droite + n.gauche + AIR.alteration) * S : 0,
        chiffres: Math.max(0, ...[...n.chiffre].filter(([corde]) => p[i].chiffre.has(corde)).map(([corde, demi]) => p[i].chiffre.get(corde) + demi + 0.3)) * S })));
    if (!paires.some((q) => q.besoin > distance(q.a, q.b) + 1e-6)) return 1;
    // Les autres peuvent céder de la place, pas jusqu'à se toucher ; celles qui étaient déjà plus serrées ne le sont pas davantage.
    for (const q of paires) q.besoin = Math.max(q.besoin, q.chiffres, Math.min(distance(q.a, q.b), AIR.tetes * S));
    const poids = [...bruts], avant = colonnes.map((c) => c.largeur);
    let mieux = { facteur: Infinity, largeurs: null };
    for (let tour = 0; tour < 30; tour++) {
        const facteur = Math.max(1, ...paires.map((q) => q.besoin / distance(q.a, q.b)));
        if (facteur < mieux.facteur - 1e-6) mieux = { facteur, largeurs: colonnes.map((c) => c.largeur) };
        if (facteur <= 1 + 1e-6) break;
        for (const q of paires) { const manque = q.besoin / distance(q.a, q.b); if (manque > 1) for (let i = q.a; i < q.b; i++) poids[i] *= manque; }
        colonnes.forEach((c, i) => { c.largeur = poids[i]; });
        repartir();
    }
    const facteur = Math.max(1, Math.min(mieux.facteur, ELARGISSEMENT_MAX, place / mieux.largeurs.reduce((t, l) => t + l, 0)));
    // PLAFONNÉE, la mesure n'a pas la place demandée : on ne sert les altérations qu'à proportion, pour que les autres notes ne se retrouvent
    // jamais plus serrées qu'avant (avec cette part `p`, elles gardent au moins leur écart d'origine).
    const p = facteur < mieux.facteur - 1e-6 ? (1 - 1 / facteur) / (1 - 1 / mieux.facteur) : 1;
    colonnes.forEach((c, i) => { c.largeur = (p * mieux.largeurs[i] + (1 - p) * avant[i]) * facteur; });
    return facteur;
}

/**
 * Recule la musique après la barre (ou après l'en-tête, qui a déjà sa respiration) pour que rien ne la touche. Pris d'abord sur le blanc
 * d'AVANT la barre suivante, dont il reste assez pour un crochet : la largeur de la mesure reste ainsi celle de sa signature dans presque
 * tous les cas. Seul l'excédent (`m.elargie`) l'agrandit.
 */
function reculerLaMusique(m, S) {
    m.retrait = retraitDevant(m, m.enTete, S);
    m.elargie = Math.max(0, m.retrait - 0.6 * S);
    m.enTete += m.elargie;
}
function retraitDevant(m, enTete, S) {
    const besoin = Math.max(0, ...m.portees.map((p) => (p[0]?.col === 0 ? p[0].barre + AIR.barre : 0))) * S;
    return Math.max(0, besoin - 0.42 * (m.colonnes[0]?.largeur || 0) - (enTete > 0 ? 1.5 * S : 0));
}

/**
 * L'écart le plus GRAND EN VALEUR ABSOLUE entre ce qu'une voix de la mesure écrit et la capacité —
 * positif si la mesure déborde, négatif s'il lui manque du temps, 0 si tout tombe juste.
 */
function ecartLePlusGrand(mesure, capacite) {
    let pire = 0;
    for (const v of mesure.voix) {
        const e = v.evenements.reduce((t, ev) => t + dureeEnNoires(ev.duree), 0) - capacite;
        if (Math.abs(e) > Math.abs(pire)) pire = e;
    }
    return Math.abs(pire) > 1e-6 ? pire : 0;
}

/**
 * L'ÉTIQUETTE D'UNE MESURE ENDETTÉE — « +½ ♩ », « −1 ♩ », « +⅔ ♩ ».
 *
 * EN FRACTIONS PLUTÔT QU'EN DÉCIMALES, parce qu'un musicien compte en fractions de temps et jamais
 * en 0,666. Les huit fractions couvertes sont exactement celles que les figures de TabHub savent
 * produire (moitiés, quarts, huitièmes, tiers) ; au-delà, deux décimales valent mieux qu'une
 * fraction inventée.
 *
 * LE SIGNE EST LE VRAI MESSAGE : « + » dit qu'il y a trop, donc qu'Absorber (Alt+A) et Déverser
 * (Alt+R) s'appliquent tous deux ; « − » dit qu'il manque, et seul Déverser sait combler. Le symbole
 * ♩ rappelle l'unité — des NOIRES, pas des temps, qui n'est pas la même chose en 6/8.
 */
function libelleEcart(ecart) {
    const signe = ecart > 0 ? '+' : '−';
    const a = Math.abs(ecart);
    const entier = Math.floor(a + 1e-9);
    const reste = a - entier;
    // La table des fractions vit dans model/duration.js, lue aussi par le repère de temps de la
    // barre du bas : une même fraction doit s'écrire pareil aux deux endroits.
    const frac = nomDeFraction(reste);
    if (reste > 1e-9 && !frac) return `${signe}${a.toFixed(2)} ♩`;
    const corps = `${entier || (frac ? '' : '0')}${frac}`;
    return `${signe}${corps} ♩`;
}
/**
 * LES BENDS D'UN ÉVÈNEMENT : une flèche par corde poussée, et son amplitude AU-DESSUS de la tablature. ½, full, 1½ : les trois qu'un guitariste écrit
 * (voir Editeur.bendSuivant) ; la pointe et non le seul texte, c'est la convention de gravure.
 *
 * TOUTES LES FLÈCHES MONTENT À LA MÊME HAUTEUR, quelle que soit la corde. Elles avaient toutes la même longueur : sur une corde grave, « full » s'écrivait
 * au milieu des cordes, barré par l'une d'elles (27/12). Deux cordes poussées ensemble partagent leur étiquette, qui s'imprimait deux fois.
 * Un seul segment « C » : le PDF ne sait lire que M/L/C/Z (voir render/pdf.js).
 */
const LIBELLES_BEND = { 1: '½', 2: 'full', 3: '1½' };
function poserBends(out, pose, x, yTab, S, tailleChiffre) {
    const poussees = pose.notes.filter(n => n.yTab != null && n.note.bend && !n.note.ghost);
    if (!poussees.length) return;
    const basse = Math.max(...poussees.map(n => n.yTab)), demi = Math.max(...pose.notes.filter(n => n.yTab <= basse).map(n => n.demiLargeurTab));
    const xB = x + demi + 0.7 * S, yB = yTab - tailleChiffre * 1.9, f = (v) => v.toFixed(2);
    for (const n of poussees) {
        const xA = x + n.demiLargeurTab + 0.2 * S, yA = n.yTab - tailleChiffre * 0.1, yM = yA - tailleChiffre * 0.9;
        // La courbe part de la case et rejoint la verticale ; le reste est droit, pour longer les chiffres des autres cordes sans les toucher.
        out.push(courbe(`M ${f(xA)} ${f(yA)} C ${f(xA + 0.6 * (xB - xA))} ${f(yA)} ${f(xB)} ${f(yA - 0.3 * tailleChiffre)} ${f(xB)} ${f(yM)} L ${f(xB)} ${f(yB + 0.3 * S)}`, G.EPAISSEURS.liaison * S, 'discret'));
    }
    const demiPointe = 0.22 * S;
    out.push(poly([[xB, yB], [xB - demiPointe, yB + 0.4 * S], [xB + demiPointe, yB + 0.4 * S]], 'discret'));
    const libelles = [...new Set(poussees.map(n => LIBELLES_BEND[n.note.bend.demiTons] || 'full'))];
    out.push(texte(xB, yB - 0.3 * S, libelles.join(' / '), { taille: S * 0.95, police: 'sans-serif', poids: '600', ancre: 'milieu', couleur: 'discret' }));
}

/** Une ondulation de `a` à `b` : verticale pour l'accord égrené, horizontale pour le vibrato. `pas` est la longueur d'une vague. */
function onde(a, b, fixe, amplitude, pas, verticale) {
    const n = Math.max(2, Math.round(Math.abs(b - a) / (pas / 2))), d = (b - a) / n;
    const pt = (t, ecart) => (verticale ? [fixe + ecart, t] : [t, fixe + ecart]).map(v => v.toFixed(2)).join(' ');
    let trace = `M ${pt(a, 0)}`;
    // 4/3 : un segment dont les deux points de contrôle sont à 4/3 de l'amplitude culmine exactement à l'amplitude.
    for (let i = 0; i < n; i++) { const t = a + i * d, e = (i % 2 ? 1 : -1) * amplitude * 4 / 3; trace += ` C ${pt(t + d / 3, e)} ${pt(t + d * 2 / 3, e)} ${pt(t + d, 0)}`; }
    return trace;
}

/** L'onde d'un accord égrené entre deux ordonnées, sa flèche du côté où la main finit. */
function poserArpege(out, x, yHaut, yBas, sens, S) {
    const pointe = 0.55 * S, versLeHaut = sens === 'haut';
    out.push(courbe(onde(yHaut + (versLeHaut ? pointe : 0), yBas - (versLeHaut ? 0 : pointe), x, 0.17 * S, 0.9 * S, true), 0.14 * S));
    const yP = versLeHaut ? yHaut - 0.1 * S : yBas + 0.1 * S, dy = versLeHaut ? 0.75 * S : -0.75 * S;
    out.push(poly([[x, yP], [x - 0.34 * S, yP + dy], [x + 0.34 * S, yP + dy]]));
}
const poly = (pts, couleur = 'encre') => ({ t: 'poly', pts, couleur });
const texte = (x, y, s, o = {}) => ({
    t: 'texte', x, y, s,
    taille: o.taille ?? 10, police: o.police ?? 'serif', poids: o.poids ?? 'normal',
    italique: !!o.italique, ancre: o.ancre ?? 'milieu', couleur: o.couleur ?? 'encre',
    // `classe`, optionnelle : le seul moyen pour l'interface de retrouver un texte PRÉCIS dans le
    // SVG rendu (voir main.js, l'édition de l'en-tête au clic). Le PDF l'ignore : une classe CSS
    // n'a aucun sens dans un document imprimé (voir render/pdf.js).
    ...(o.classe ? { classe: o.classe } : {}),
    // `bande` : une étiquette posée dans sa propre bande réservée, que etendueVerticale ne doit pas prendre pour de la musique.
    ...(o.bande ? { bande: true } : {}),
});
/**
 * Pose un glyphe (liste de traits) à l'échelle voulue. L'échelle est TOUJOURS l'interligne courant.
 * `nom` identifie le dessin : c'est lui qui permet au moteur SVG de ne l'écrire qu'une fois.
 */
const glyphe = (traits, x, y, echelle, couleur = 'encre') => ({ t: 'glyphe', traits, nom: traits.nom, x, y, echelle, couleur });
const courbe = (d, ep, couleur = 'encre') => ({ t: 'courbe', d, ep, couleur });

/**
 * Arc de liaison entre deux points. `sens` = -1 pour un arc bombé vers le haut, +1 vers le bas :
 * une liaison se place toujours du côté opposé aux hampes, sans quoi elle les coupe.
 */
function arcLiaison(x1, y1, x2, y2, sens, hauteur) {
    const dx = x2 - x1;
    const fleche = sens * Math.max(hauteur, Math.min(dx * 0.22, hauteur * 2.2));
    const cx1 = x1 + dx * 0.25, cx2 = x1 + dx * 0.75;
    return `M ${x1.toFixed(2)} ${y1.toFixed(2)} C ${cx1.toFixed(2)} ${(y1 + fleche).toFixed(2)} ${cx2.toFixed(2)} ${(y2 + fleche).toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// ---------------------------------------------------------------------------------------------
// Mesurage : combien de place demande chaque évènement, chaque mesure.
// ---------------------------------------------------------------------------------------------

/**
 * Largeur demandée par une COLONNE — un instant de temps partagé par toutes les voix de la mesure.
 *
 * Deux exigences se disputent la place, et l'espacement retenu est le MAXIMUM des deux :
 *   • PROPORTIONNELLE, LINÉAIREMENT, À L'ÉCART jusqu'au prochain instant (`gapNoires`) — et non à la
 *     durée propre d'un évènement. C'est ce qui donne la bonne largeur à une VOIX À DEUX RYTHMES :
 *     une basse tenue (blanche pointée) posée sous une mélodie de croches n'impose PAS trois croches
 *     de large à sa propre colonne — elle n'a besoin que de la place qu'y réclame ce qui s'y joue
 *     vraiment, à savoir la croche voisine. Une seule voix est le cas particulier où « le prochain
 *     instant » est toujours la fin de son propre évènement.
 *
 *     LINÉAIRE, PAS COMPRESSÉ PAR UNE PUISSANCE — une version antérieure compressait par ~0,62 (une
 *     gravure classique, qui resserre les passages denses sans les priver de toute respiration), mais
 *     ÉCART ÉGAL NE DONNAIT ALORS PAS LARGEUR ÉGALE : deux temps de la même mesure, l'un dense (une
 *     rafale de doubles-croches) et l'autre clairsemé, se retrouvaient à des largeurs différentes une
 *     fois recalées sur la largeur fixe de la mesure (voir LARGEUR_PAR_NOIRE) — la réglette, qui pose
 *     ses graduations sur ces mêmes colonnes, en héritait des espacements irréguliers d'un temps à
 *     l'autre, en contradiction directe avec l'exigence : un temps est un temps, sa durée en noires
 *     ne varie jamais, sa largeur affichée ne doit donc pas varier non plus selon ce qui s'y joue. Le
 *     linéaire garantit qu'un ÉCART ÉGAL donne une LARGEUR ÉGALE — donc une grille de temps parfaitement
 *     régulière — tant que le plancher ci-dessous ne s'en mêle pas.
 *   • UN SUPPLÉMENT matériel, AJOUTÉ à cette part et non mis en concurrence avec elle : le champ
 *     qu'un chiffre de tablature à DEUX chiffres ou un point d'augmentation réclame en plus de sa
 *     part de temps, pour CHAQUE voix présente à cet instant.
 *
 * ADDITIF, ET C'EST TOUT L'OBJET DE CE CORRECTIF. Une version antérieure prenait le MAXIMUM des deux
 * — `max(proportionnelle, 3,2 S)`. Ce plancher de 3,2 S est atteint dès que l'écart descend sous
 * 3,2/3,9 = 0,82 noire : TOUTES les figures plus brèves qu'une noire pointée s'y écrasaient donc à la
 * MÊME largeur. MESURÉ à S=10, sur un temps contenant deux doubles-croches et une croche : 16,7 px
 * chacune, alors que la croche dure le DOUBLE des autres. Un soupir de croche, un demi-soupir et une
 * double-croche recevaient tous les trois le même champ.
 *
 * CE QUE ÇA COÛTAIT À LA LECTURE, et c'est par là que le retour utilisateur est arrivé (« les deux
 * premières doubles croches sont beaucoup plus rapides que celles d'après ») : la tête de lecture
 * interpole À L'INTÉRIEUR de chaque colonne (voir main.js#lieuDeLaPosition). À largeur égale et durée
 * inégale, elle traverse donc la même distance à des vitesses différentes — MESURÉ à ♩=90 et S=10 :
 * 100 px/s sur les doubles-croches, 50 px/s sur les soupirs de croche, 28 px/s sur le soupir de
 * noire. Le son était juste, l'œil voyait un rubato qui n'existait pas.
 *
 * ET LE PLANCHER NE PROTÉGEAIT RIEN : `repartirParTemps` rescale ensuite les colonnes d'un temps pour
 * qu'elles tiennent EXACTEMENT dans le budget de ce temps (largeur fixée par la signature, voir
 * LARGEUR_PAR_NOIRE) — un plancher absolu y est donc systématiquement ramené à l'échelle, quelle que
 * soit sa valeur. Son seul effet réel était d'égaliser les colonnes entre elles. Le supplément, lui,
 * survit à ce rescale puisqu'il pèse sur le POIDS RELATIF de sa colonne : « 12 » garde bien le champ
 * de plus qu'il réclame, ce qui était l'intention d'origine.
 */
function largeurColonne(gapNoires, evenementsIci, S) {
    const d = Math.max(gapNoires, 1 / 64);
    const proportionnelle = 3.9 * S * d;

    // Les deux suppléments reprennent EXACTEMENT l'écart que les anciens planchers creusaient au-dessus
    // du plancher de base (3,9 - 3,2 et 3,7 - 3,2) : l'intention de gravure est conservée, seule la
    // façon de la composer change — ajoutée plutôt que substituée.
    let supplement = 0;
    for (const { ref } of evenementsIci) {
        if (ref.notes.some(n => n.frette >= 10)) supplement = Math.max(supplement, 0.7 * S);
        if (ref.duree.points > 0) supplement = Math.max(supplement, 0.5 * S);
        if (ref.arpege) supplement += 0.9 * S;      // l'onde se pose à gauche de l'accord
    }
    return proportionnelle + supplement;
}

/**
 * Répartit la largeur FIXE d'une mesure (`largeurNotes`) ENTRE SES TEMPS, à parts ÉGALES —
 * plutôt qu'entre ses colonnes au seul prorata de leur poids matériel (voir `largeurColonne`), ce
 * qui donnait des temps de largeurs différentes selon la densité de ce qui s'y joue — en
 * contradiction directe avec ce qu'est un temps : une durée qui NE VARIE JAMAIS, sa largeur
 * affichée ne doit donc pas varier non plus selon ce qui s'y joue.
 *
 * CHAQUE TEMPS REÇOIT EXACTEMENT largeurNotes/nTemps, INCONDITIONNELLEMENT — qu'il contienne une
 * rafale de doubles-croches ou une seule ronde.
 *
 * UNE COLONNE EST PAYÉE PAR CHAQUE TEMPS QU'ELLE TRAVERSE, au prorata de ce qu'elle y occupe — et
 * c'est ce qui la distingue d'une version antérieure, qui rangeait chaque colonne dans le SEUL temps
 * où elle attaque. Une figure à cheval sur deux temps (un soupir de noire posé sur la seconde moitié
 * du 3e temps, par exemple) était alors entièrement financée par son temps de départ, tandis que le
 * temps suivant payait à lui seul le peu qui restait après elle. MESURÉ à ♩=90, S=10, sur la mesure
 * du retour utilisateur : la tête de lecture tombait à 25 px/s sur ce soupir de noire puis remontait
 * à 135 px/s sur le demi-soupir suivant — plus de CINQ fois plus vite, pour de la musique qui ne
 * change pas de tempo.
 *
 * LES DEUX EXIGENCES TIENNENT ENSEMBLE, et c'est la propriété qui justifie ce calcul : les colonnes
 * PAVENT exactement la mesure, donc ce que chaque temps distribue revient toujours à largeurNotes /
 * nTemps (la grille des temps reste rigoureusement régulière, ce dont dépend la réglette), pendant
 * qu'une colonne collecte une part exactement proportionnelle à sa DURÉE (écart égal, largeur égale,
 * partout dans la mesure — donc une tête de lecture à vitesse constante). Le supplément matériel
 * d'une colonne (voir largeurColonne) voyage avec elle, temps par temps : il ne déforme jamais que
 * son propre voisinage.
 *
 * LE CAS « TEMPS SANS AUCUNE ATTAQUE » se traite tout seul, sans le rattrapage que demandait
 * l'ancien calcul : le temps qu'une longue figure traverse sans que personne n'y attaque n'a qu'UNE
 * colonne qui le chevauche — la sienne —, qui en reçoit donc tout le budget.
 */
function repartirParTemps(colonnes, capacite, unite, largeurNotes) {
    const nTemps = Math.max(1, Math.round(capacite / unite));
    const largeurParTemps = largeurNotes / nTemps;
    const parts = colonnes.map(() => 0);
    for (let i = 0; i < nTemps; i++) {
        const debutTemps = i * unite, finTemps = (i + 1) * unite;
        const poids = [];
        let total = 0;
        colonnes.forEach((c, k) => {
            const chevauche = Math.min(c.debut + c.gap, finTemps) - Math.max(c.debut, debutTemps);
            if (chevauche <= 1e-9) return;
            // `c.largeur * (chevauche / c.gap)` : la part proportionnelle ET le supplément matériel,
            // tous deux ramenés à ce que cette colonne occupe DANS ce temps-ci.
            const p = c.largeur * (chevauche / c.gap);
            poids.push([k, p]);
            total += p;
        });
        // Un temps que RIEN ne chevauche ne devrait jamais se produire — les colonnes pavent la
        // mesure (voir calculerColonnes) — mais si ça arrivait (données malformées), son budget reste
        // simplement de côté plutôt que de faire planter la mise en page.
        if (total <= 1e-9) continue;
        for (const [k, p] of poids) parts[k] += largeurParTemps * (p / total);
    }
    colonnes.forEach((c, k) => { c.largeur = parts[k]; });
}

/**
 * Largeur (à l'échelle S=1) allouée par NOIRE de capacité rythmique — INDÉPENDANTE du contenu réel
 * de la mesure. Deux mesures de même signature (donc même capacité) reçoivent ainsi TOUJOURS
 * exactement la même largeur, qu'elles contiennent une ronde ou une rafale de doubles-croches ; une
 * mesure à 3/4 réserve les 3/4 de la largeur d'une mesure à 4/4 — jamais une proportion qui
 * dépendrait de ce qui s'y trouve. Voir l'étape 1 de `mettreEnPage` : le contenu s'ajuste DANS ce
 * budget fixe (plus dense, il s'y resserre ; plus clairsemé, il s'y étale) au lieu que le budget
 * s'ajuste au contenu — c'est l'inverse qui donnait des mesures de largeurs incohérentes d'une
 * mesure à l'autre pour un même chiffrage, une mesure de croches régulières écrasant une mesure
 * voisine réduite à un silence.
 */
const LARGEUR_PAR_NOIRE = 5;

/**
 * Bande RÉSERVÉE au-dessus d'un système pour une annotation de section (« Couplet 1 », « Refrain »,
 * « Pont »…, voir Editeur.definirAnnotation), en S. Ajoutée à `geo.margeHaut` — jamais à la place de
 * cette marge, qui garde son rôle propre (numéro de mesure, lignes supplémentaires) — et SEULEMENT
 * pour les systèmes qui en ont réellement besoin (voir mettreEnPage) : une partition qui n'utilise
 * jamais cette fonctionnalité ne paie donc rien pour elle, système après système.
 */
const HAUTEUR_ANNOTATION = 2.4;

/**
 * Bande RÉSERVÉE au-dessus d'un système pour les noms d'accords (« A7 », « E7 »…, voir
 * Editeur.definirAccord et Évènement#accord), en S. Même principe que HAUTEUR_ANNOTATION — ajoutée
 * SOUS elle si les deux coexistent (l'annotation de section reste le repère le plus large qu'on
 * cherche d'abord), et seulement pour les systèmes qui en ont réellement besoin. Plus PETITE que
 * HAUTEUR_ANNOTATION : un nom d'accord (« A7 ») est plus court et plus léger qu'un titre de section,
 * il n'a pas besoin d'autant de champ.
 */
const HAUTEUR_ACCORDS = 1.8;

/** DIAGRAMMES D'ACCORDS (voir model/diagrammes.js), en S : posés AU-DESSUS du nom, qui garde ainsi sa hauteur avec ou sans diagramme. */
const DIAGRAMME = { corde: 0.62, case: 0.86, cases: 4, haut: 1, bas: 0.45 };
const HAUTEUR_DIAGRAMME = DIAGRAMME.haut + DIAGRAMME.cases * DIAGRAMME.case + DIAGRAMME.bas;
const LARGEUR_DIAGRAMME = 5 * DIAGRAMME.corde;

/** Première case dessinée : 1 (avec le sillet) tant que tout y tient, sinon celle du doigt le plus bas, dont le numéro s'écrit à côté. */
function departDuDiagramme({ cases }) {
    const tenues = cases.filter((f) => f > 0);
    return Math.max(0, ...tenues) <= DIAGRAMME.cases ? 1 : Math.min(...tenues);
}
const largeurDuDiagramme = (d, S) => (LARGEUR_DIAGRAMME + (departDuDiagramme(d) > 1 ? 1.3 : 0.3)) * S;

/** Le diagramme : `x` = corde GRAVE (à gauche, comme partout), `yBas` = bas de la grille. */
function poserDiagramme(out, d, x, yBas, S) {
    const u = DIAGRAMME, depart = departDuDiagramme(d), y0 = yBas - u.cases * u.case * S, l = LARGEUR_DIAGRAMME * S, ep = Math.max(0.6, S * 0.075);
    const poser = (p) => out.push({ ...p, bande: true });
    const xCorde = (c) => x + (5 - c) * u.corde * S, yCase = (f) => y0 + (f - depart + 0.5) * u.case * S;
    const rond = (cx, cy, r) => poser({ t: 'poly', couleur: 'encre', pts: Array.from({ length: 16 }, (_, i) => [cx + r * Math.cos(i * Math.PI / 8), cy + r * Math.sin(i * Math.PI / 8)]) });
    for (let c = 0; c < 6; c++) poser(ligne(xCorde(c), y0, xCorde(c), yBas, ep));
    for (let f = 0; f <= u.cases; f++) poser(ligne(x - ep / 2, y0 + f * u.case * S, x + l + ep / 2, y0 + f * u.case * S, ep));
    // Le sillet, trait épais : c'est lui qui dit « tout en haut du manche ». Plus loin, le numéro de la case le remplace.
    if (depart === 1) poser(rect(x - ep / 2, y0 - 0.2 * S, l + ep, 0.24 * S));
    else poser(texte(x + l + 0.35 * S, yCase(depart) + 0.32 * S, String(depart), { taille: S * 0.9, police: 'sans-serif', poids: '600', ancre: 'debut', couleur: 'encre' }));
    if (d.barre) poser(rect(xCorde(d.barre.a), yCase(d.barre.case) - 0.2 * S, xCorde(d.barre.de) - xCorde(d.barre.a), 0.4 * S));
    d.cases.forEach((f, c) => {
        const cx = xCorde(c), cy = y0 - 0.56 * S, r = 0.19 * S;
        if (f > 0) rond(cx, yCase(f), 0.27 * S);
        else if (f === 0) poser({ t: 'courbe', ep, couleur: 'encre', d: `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy}` });
        else { poser(ligne(cx - r, cy - r, cx + r, cy + r, ep)); poser(ligne(cx - r, cy + r, cx + r, cy - r, ep)); }
    });
}

/**
 * Hauteur de la bande des REPÈRES DE NAVIGATION (Segno, Coda, D.C., D.S., al Coda, Fine), en S.
 * Même principe qu'HAUTEUR_ANNOTATION et HAUTEUR_ACCORDS : réservée SEULEMENT si l'un des systèmes
 * en porte un — une partition sans renvoi ne doit voir aucune de ses lignes s'écarter pour rien.
 *
 * LA PLUS BASSE DES TROIS BANDES, juste au-dessus de la portée. C'est l'ordre de la gravure : le
 * titre de section coiffe le tout, les noms d'accords viennent ensuite, et les renvois se posent au
 * plus près de la musique qu'ils commandent. Sans cette bande, un Segno se dessinait PAR-DESSUS les
 * numéros de mesure — deux signes superposés, aucun des deux lisible.
 */
const HAUTEUR_REPERE = 2.6;

/**
 * Découpe une mesure en COLONNES : les instants de temps où AU MOINS UNE voix attaque une note ou un
 * silence, triés, avec la largeur que chacun réclame (voir largeurColonne). Une seule voix produit
 * exactement la même suite de colonnes que ses propres évènements ; deux voix produisent l'UNION de
 * leurs attaques respectives — c'est cette union qui aligne visuellement la mélodie et la basse
 * tenue sur les mêmes abscisses, sans quoi les deux portées de voix dériveraient l'une de l'autre dès
 * la première note où leurs rythmes diffèrent.
 */
function calculerColonnes(mesure, capaciteNoires, S) {
    const arrondi = (n) => Math.round(n * 1e6) / 1e6;
    const parTemps = new Map();   // temps (noires depuis le début de la mesure) → évènements qui y attaquent
    mesure.voix.forEach((voix, iVoix) => {
        let t = 0;
        for (const ref of voix.evenements) {
            const cle = arrondi(t);
            if (!parTemps.has(cle)) parTemps.set(cle, []);
            parTemps.get(cle).push({ voix: iVoix, ref });
            t += dureeEnNoires(ref.duree);
        }
    });
    const temps = [...parTemps.keys()].sort((a, b) => a - b);
    if (!temps.length || temps[0] > 1e-9) temps.unshift(0);   // filet : toujours une colonne à l'origine

    return temps.map((debut, i) => {
        const prochain = i + 1 < temps.length ? temps[i + 1] : Math.max(arrondi(capaciteNoires), debut);
        const gap = Math.max(prochain - debut, 1 / 128);
        const evenementsIci = parTemps.get(debut) || [];
        return { debut, gap, evenements: evenementsIci, largeur: largeurColonne(gap, evenementsIci, S) };
    });
}

/**
 * Largeur de l'en-tête d'une mesure : clé, armure, signature — seulement ce qui doit y figurer.
 *
 * Chaque largeur est MESURÉE sur la boîte englobante du glyphe réel, jamais devinée. Une version
 * antérieure portait une table de largeurs écrite à la main ; elle a cessé d'être juste dès que les
 * dessins ont changé, et les altérations d'armure se chevauchaient.
 */
function largeurEnTete(besoins, armure, signature, clef, S, ST, cordes) {
    let w = 0;
    if (besoins.clef) w += (G.largeurDe(clef.glyphe) + 0.9) * S;
    if (besoins.cleTab) w += largeurCleTab(ST, cordes) + 0.9 * S;
    if (besoins.armure && armure !== 0) {
        w += Math.abs(armure) * (G.largeurDe(armure > 0 ? G.DIESE : G.BEMOL) + 0.08) * S + 0.5 * S;
    }
    if (besoins.signature) {
        w += (Math.max(G.chiffresDe(signature.battements).largeur, G.chiffresDe(signature.unite).largeur) + 0.9) * S;
    }
    if (besoins.repriseDebut) w += 1.8 * S;
    // RESPIRATION APRÈS L'EN-TÊTE. Une altération accidentelle se dessine À GAUCHE de sa tête de note,
    // hors de la largeur allouée à l'évènement : sans cette marge, le dièse de la première note d'une
    // mesure venait se poser sur le chiffre de la signature rythmique. La marge est comptée ici, dans
    // la largeur, et non ajoutée au moment de dessiner — sinon la barre de mesure, calculée depuis
    // cette largeur, tomberait au mauvais endroit.
    if (w > 0) w += 1.5 * S;
    return w;
}

/**
 * Espace nécessaire entre la portée et la tablature quand une SECONDE voix existe.
 *
 * Une voix secondaire reçoit systématiquement une hampe vers le BAS (voir poserEvenement,
 * `sensImpose`) — la convention de gravure pour deux voix sur une même portée. Si elle porte des
 * notes graves (une basse tenue, exactement le cas visé par cette fonctionnalité), leur hampe
 * s'étire vers le bas depuis un point déjà SOUS la portée — alors qu'une voix UNIQUE, elle, aurait
 * reçu la règle automatique et une hampe vers le HAUT sur ces mêmes notes graves, qui ne se serait
 * jamais approchée de la tablature. L'écart par défaut est calibré pour ce cas courant (une seule
 * voix) ; sans cette fonction, la hampe d'une basse tenue traverserait purement et simplement la TAB.
 *
 * On mesure la partition ENTIÈRE pour ne grandir l'écart que de ce qu'il faut : une partition sans
 * seconde voix, ou dont la seconde reste dans le registre aigu, garde l'écart compact par défaut.
 */
function ecartPorteeTabRequis(partition, clef, S, ecartDefaut) {
    let pasMin = clef.pasRef;
    let trouve = false;
    for (const mesure of partition.mesures) {
        if (mesure.voix.length < 2) continue;
        for (const voix of mesure.voix.slice(1)) {
            for (const e of voix.evenements) {
                for (const note of e.notes) {
                    const midi = hauteurDeNote(partition, note);
                    if (midi == null) continue;
                    const pas = ecrireHauteur(midi + clef.transposition, 0).pas;
                    if (pas < pasMin) pasMin = pas;
                    trouve = true;
                }
            }
        }
    }
    // UN ÉTAGE PAR SIGNE posé entre la portée et la tablature (vibrato et tapping sur l'un, « laisser sonner » et P.M. sur les autres) : sans lui
    // ils mordraient sur les hampes de la portée. Rien de tout ça dans le morceau : l'écart ne bouge pas.
    const evs = partition.mesures.flatMap(m => m.voix.flatMap(v => v.evenements));
    ecartDefaut += (evs.some(e => e.notes.some(n => n.vibrato || n.tapping)) ? 0.8 : 0) + (evs.some(e => e.laisserSonner) ? 1.1 : 0) + (evs.some(e => e.palmMute) ? 0.6 : 0);
    if (!trouve) return ecartDefaut;
    // Position (en « pas ») de la 5e ligne, la plus basse de la portée — celle sous laquelle
    // commencent les lignes supplémentaires. `clef.ligne` compte les lignes depuis le HAUT (0..4).
    const pasLigneBas = clef.pasRef - (4 - clef.ligne) * 2;
    const debordement = Math.max(0, (pasLigneBas - pasMin) * 0.5);   // en interlignes, sous la 5e ligne
    // Marge : le débordement sous la portée, PLUS la longueur d'une hampe, PLUS une respiration —
    // LONGUEUR_HAMPE est définie plus bas dans ce fichier mais déjà initialisée au moment où cette
    // fonction est réellement appelée (elle ne l'est jamais avant la fin du chargement du module).
    return Math.max(ecartDefaut, debordement + LONGUEUR_HAMPE + 1.4);
}

/**
 * Pendant de ecartPorteeTabRequis pour le mode « TAB seule » (voir HAUTEUR_ZONE_HAMPE_TAB) : la
 * marge SOUS la TAB ne grandit que si une seconde voix existe réellement (une voix seule ne pousse
 * jamais de hampe en dessous). Pas besoin d'y mesurer un registre comme le fait la fonction
 * ci-dessus : sans portée, toutes les hampes d'une même voix ont la MÊME longueur nominale, quelle
 * que soit la hauteur jouée — la marge nécessaire est donc un simple FORFAIT, jamais un calcul sur
 * le contenu.
 */
function margeBasRequise(partition, margeBasDefaut) {
    const aSeconde = partition.mesures.some(m => m.voix.length > 1
        && m.voix[1].evenements.some(e => !e.silence && e.notes.length));
    if (!aSeconde) return margeBasDefaut;
    return Math.max(margeBasDefaut, ECART_ZONE_HAMPE_TAB + LONGUEUR_HAMPE + 1.4);
}

// ---------------------------------------------------------------------------------------------
// Altérations accidentelles : mémoire à l'échelle de la mesure
// ---------------------------------------------------------------------------------------------

/**
 * Une altération accidentelle vaut jusqu'à la fin de la MESURE, pour toutes les notes de même nom et
 * même octave. C'est une règle de notation vieille de trois siècles, et l'ignorer produit des
 * partitions bruyantes : un riff chromatique répétant la même note afficherait un dièse devant
 * chacune de ses occurrences. Cet objet retient, mesure par mesure, ce qui a déjà été annoncé.
 */
// EXPORTÉE, et pour une seule raison : l'export MusicXML doit écrire LES MÊMES altérations que
// celles qu'on voit à l'écran (voir io/musicxml.js). Recopier la règle là-bas aurait donné deux
// vérités pour une notation vieille de trois siècles, et elles auraient fini par diverger.
export function memoireAlterations(armure) {
    const parArmure = alterationsDeLArmure(armure);
    // L'armure voyage AVEC la mémoire : l'orthographe d'une note (fa♯ ou sol♭) et la décision de
    // dessiner ou non l'altération sont deux facettes de la même règle, et les séparer en deux
    // paramètres invitait à en oublier un — ce qui donnait des partitions orthographiées en do majeur
    // quelle que soit l'armure réelle.
    const annoncees = new Map();   // pas → altération en vigueur
    return {
        armure,
        /** Faut-il dessiner une altération devant cette note ? Met la mémoire à jour au passage. */
        besoin(ecriture) {
            const enVigueur = annoncees.has(ecriture.pas)
                ? annoncees.get(ecriture.pas)
                : (parArmure[ecriture.lettre] || 0);
            if (ecriture.alteration === enVigueur) return null;
            annoncees.set(ecriture.pas, ecriture.alteration);
            return ecriture.alteration;
        },
    };
}

// ---------------------------------------------------------------------------------------------
// Découpage en systèmes : deux stratégies, une mesure commune
// ---------------------------------------------------------------------------------------------

/**
 * Ce qu'il faut redessiner en tête d'une mesure : la clé et l'armure à chaque nouveau système, la
 * signature seulement à la toute première mesure du morceau ou quand elle change réellement
 * (`m.changeSignature`) — la convention de gravure usuelle, qui ne répète pas un chiffrage resté
 * inchangé à chaque nouvelle ligne.
 */
/**
 * `avecPortee` (mode « TAB seule », voir mettreEnPage) supprime CLÉ et ARMURE — l'une comme l'autre
 * n'existent que pour dire comment LIRE des positions sur une portée qui, ici, ne se dessine pas.
 * La SIGNATURE rythmique reste montrée dans les deux modes : combien de temps compte une mesure ne
 * dépend pas de la présence d'une portée, une tablature seule en a tout autant besoin.
 */
function besoinsDe(m, premiereDuSysteme, avecPortee = true) {
    return {
        clef: avecPortee && premiereDuSysteme,
        // Sans portée, la clé de TAB (déjà dessinée par système, voir poserCleTab) partage
        // désormais la même ligne que la signature (voir plus bas, poserMesure) : sa largeur doit
        // être réservée en tête de mesure exactement comme l'était celle de la clé de notation —
        // sans quoi la signature viendrait s'y superposer (retour utilisateur, capture à l'appui).
        cleTab: !avecPortee && premiereDuSysteme,
        armure: avecPortee && (premiereDuSysteme || m.changeArmure),
        signature: m.index === 0 || m.changeSignature,
        repriseDebut: m.ref.repriseDebut,
    };
}

/** Calcule et mémorise l'en-tête et la largeur totale d'une mesure pour les besoins donnés. */
function mesurerMesure(m, besoins, clef, S, ST, cordes) {
    m.besoins = besoins;
    m.enTete = largeurEnTete(besoins, m.armure, m.signature, clef, S, ST, cordes);
    reculerLaMusique(m, S);
    m.largeurTotale = m.enTete + m.largeurNotes + 1.4 * S;   // marge avant la barre de mesure
    return m.largeurTotale;
}

/**
 * Découpage AUTOMATIQUE (« Auto ») : glouton, on remplit chaque ligne tant que ça rentre. Une
 * mesure seule qui déborde reste seule sur sa ligne plutôt que d'être coupée — une mesure coupée en
 * deux n'a aucun sens musical.
 */
// `mesurer(m, premiereDuSysteme)` encapsule le mesurage propre à l'instrument (besoinsDe +
// mesurerMesure, avec la clé qui va avec) : cette fonction ne connaît QUE le découpage en lignes,
// jamais ce qui distingue une portée de guitare/basse (avec TAB) d'une portée de piano (sans TAB,
// deux clés) — voir mettreEnPage et mettreEnPagePiano, qui lui passent chacun leur propre mesurage.
function decouperEnSystemesGloutons(mesures, largeurUtile, mesurer) {
    const systemes = [];
    let courant = null;
    for (const m of mesures) {
        const premiereDuSysteme = !courant || courant.mesures.length === 0;
        const largeurTotale = mesurer(m, premiereDuSysteme);
        // RETOUR À LA LIGNE DEMANDÉ (voir Mesure#sautAvant) : il l'emporte sur le remplissage, même
        // s'il reste de la place sur la ligne. C'est tout l'objet du réglage — voir Editeur.basculerSautDeLigne.
        const saut = !!m.ref.sautAvant && courant && courant.mesures.length > 0;
        if (!courant) {
            courant = { mesures: [], largeur: 0 };
        } else if (saut || (courant.largeur + largeurTotale > largeurUtile && courant.mesures.length > 0)) {
            systemes.push(courant);
            courant = { mesures: [], largeur: 0 };
            // Nouveau système : la clé et l'armure s'y redessinent, donc la mesure est remesurée.
            mesurer(m, true);
        }
        courant.mesures.push(m); courant.largeur += m.largeurTotale;
    }
    if (courant && courant.mesures.length) systemes.push(courant);
    return systemes;
}

/**
 * Découpage à COMPTE FIXE : `n` mesures par ligne, comme le demande un musicien qui veut une lecture
 * régulière d'un bout à l'autre de la partition — plutôt que le remplissage au plus large que fait
 * le mode automatique.
 *
 * Chaque mesure a désormais une largeur FIXE, dictée par sa seule capacité rythmique (voir
 * LARGEUR_PAR_NOIRE) — il n'y a donc plus de « compression illisible » possible : `n` mesures
 * tiennent ou ne tiennent pas, un point c'est tout. LE COMPTE N'EST RÉDUIT QUE SI `n` MESURES
 * DÉBORDERAIENT LITTÉRALEMENT LA LIGNE (une mesure à 7/8 est déjà, largeur fixe oblige, plus large
 * qu'une mesure à 2/4 — demander 6 mesures par ligne sur un passage aux mesures très capacitives se
 * voit donc ramené de lui-même à 4 ou 3 pour CE passage-là, et revient à 6 dès que le chiffrage
 * s'allège) : on retire alors la DERNIÈRE mesure de la ligne (elle glisse sur la suivante) et on
 * réessaie, jusqu'à n'en garder plus qu'une si littéralement une seule mesure ne tient déjà pas —
 * dans ce cas, elle reste seule, exactement comme le ferait le mode automatique.
 */
function decouperEnSystemesParCompte(mesures, n, mesurer) {
    // `n` est un CHOIX EXPLICITE (voir groupe-mesures-ligne) — contrairement au mode « Auto », qui
    // vise justement à toujours tenir dans la largeur, ce chiffre-ci dit combien de mesures l'œil
    // doit voir par ligne, quitte à ce que la ligne déborde et se parcoure au défilement horizontal
    // (retour utilisateur : « je veux pouvoir scroller horizontalement... en définissant le nombre de
    // mesures visibles par ligne »). Une version antérieure RÉDUISAIT ce chiffre jusqu'à ce que ça
    // tienne dans `largeurUtile` — un choix explicite qui se faisait discrètement écraser dès l'écran
    // trop étroit pour lui, exactement le cas d'un téléphone, là où ce réglage sert le plus. La page
    // grandit maintenant pour accueillir tout système trop large plutôt que d'en rogner le contenu
    // (voir mettreEnPage, plus bas, et `.zone-partition { overflow: auto }`) : rien n'empêche plus de
    // tenir cette promesse au pied de la lettre.
    const systemes = [];
    let i = 0;
    while (i < mesures.length) {
        let tranche = mesures.slice(i, Math.min(i + n, mesures.length));
        // UN RETOUR À LA LIGNE DEMANDÉ COUPE LA TRANCHE (voir Mesure#sautAvant). Honoré ICI AUSSI, et
        // pas seulement dans le mode automatique : sans quoi une fiche d'exercices bâtie sur des
        // systèmes de deux mesures (retour utilisateur : « si je veux uniquement créer une fiche
        // d'exercices avec plusieurs petits morceaux de 2 mesures ») se recollerait dès qu'on
        // choisirait « 4 » dans le réglage Affichage — le réglage global écrasant en silence une
        // intention posée mesure par mesure. Jamais sur la PREMIÈRE de la tranche : un saut y est déjà
        // honoré, c'est précisément là que la tranche commence.
        const coupe = tranche.findIndex((m, k) => k > 0 && m.ref.sautAvant);
        if (coupe > 0) tranche = tranche.slice(0, coupe);
        tranche.forEach((m, k) => mesurer(m, k === 0));
        systemes.push({ mesures: tranche, largeur: tranche.reduce((t, m) => t + m.largeurTotale, 0) });
        i += tranche.length;
    }
    return systemes;
}

// ---------------------------------------------------------------------------------------------
// Mise en page principale
// ---------------------------------------------------------------------------------------------

/**
 * @param {object} partition
 * @param {object} options  { S, largeurPage, avecEnTete, mesuresParLigne, couleurs… }
 * @returns {{largeur, hauteur, primitives, ancrages}}
 */
export function mettreEnPage(partition, options = {}) {
    const geo = { ...GEO_DEFAUT, ...options };
    // GRAND-PORTÉE (piano) : un instrument à clavier n'a ni corde ni case, sa portée n'a rien de
    // commun avec la TAB — voir mettreEnPagePiano, un chemin volontairement à part plutôt qu'un
    // maillage de conditions dans les 800 lignes qui suivent, pensées pour guitare/basse depuis le
    // début. `nMesuresParLigne` s'y calcule de la même façon (voir plus bas) : les deux chemins
    // partagent decouperEnSystemesGloutons/ParCompte, seul le MESURAGE (une portée, deux clés,
    // jamais de TAB) diffère.
    if (INSTRUMENTS[partition.piste.instrument]?.clef === 'grandPortee') return mettreEnPagePiano(partition, geo);
    const S = geo.S;
    const ST = S * geo.ratioTab;                        // interligne de la tablature
    const clef = CLEFS[INSTRUMENTS[partition.piste.instrument]?.clef || 'sol8vb'];
    // MODE « TAB SEULE » (retour utilisateur, voir HAUTEUR_ZONE_HAMPE_TAB) : `false` seulement sur
    // demande explicite — absent (undefined), l'option retombe sur le comportement historique.
    //
    // ET SON MIROIR, « PORTÉE SEULE » (`avecTab: false`), pour l'aide rythmique (voir ui/rythme.js) :
    // elle montre la VRAIE écriture d'un rythme, or une tablature n'y dirait rien — toutes ses notes
    // étant à la même hauteur, elle afficherait « 5 — 5 — 5 » sous la portée, du bruit pur.
    //
    // LES DEUX À LA FOIS NE DESSINERAIENT RIEN : `avecPortee` est donc forcé quand la TAB s'absente.
    // Mieux vaut une portée qu'on n'a pas demandée qu'une page blanche.
    //
    // CORDES = 0, ET C'EST LA MÉCANIQUE DÉJÀ ÉPROUVÉE : c'est exactement ce que vaut `ctx.cordes` au
    // piano (voir poserMesurePiano), et tout le tracé de tablature est déjà gardé par `cordes > 0`
    // (chiffres de case, masque de ligne, bends). Passer par ce chemin plutôt que par un nouveau
    // drapeau enfilé dans dix fonctions évite d'en oublier une.
    const avecTab = geo.avecTab !== false;
    const avecPortee = avecTab ? geo.avecPortee !== false : true;
    const cordes = avecTab ? nbCordes(partition) : 0;
    // Voir ecartPorteeTabRequis : agrandi seulement si une seconde voix descend assez bas pour que
    // sa hampe (systématiquement vers le bas) risquerait de traverser la tablature. Sans portée,
    // c'est un simple forfait (voir ECART_ZONE_HAMPE_TAB) : aucun registre à mesurer, toutes les
    // hampes y ont la même longueur nominale quelle que soit la hauteur jouée.
    // Sans TAB, aucun écart à ménager entre deux portées dont une seule existe.
    const ecartPorteeTab = !avecTab ? 0
        : avecPortee ? ecartPorteeTabRequis(partition, clef, S, geo.ecartPorteeTab) : ECART_ZONE_HAMPE_TAB;
    // Idem sous la TAB (voir margeBasRequise) : n'agrandit que si une seconde voix existe VRAIMENT.
    const margeBas = avecPortee ? geo.margeBas : margeBasRequise(partition, geo.margeBas);

    const hauteurPortee = avecPortee ? 4 * S : HAUTEUR_ZONE_HAMPE_TAB * S;
    const hauteurTab = avecTab ? (cordes - 1) * ST : 0;
    const hauteurSysteme = geo.margeHaut * S + hauteurPortee + ecartPorteeTab * S + hauteurTab + margeBas * S;
    const largeurUtile = geo.largeurPage - geo.margeGauche - geo.margeDroite;

    // --- 1. Mesurer chaque mesure isolément -----------------------------------------------------
    // Le mesurage se fait par COLONNES (voir calculerColonnes) — l'union des attaques de toutes les
    // voix de la mesure. Une mesure à une seule voix retombe exactement sur son propre découpage
    // d'évènements ; c'est le cas général qui compte pour deux voix ou davantage.
    const mesures = partition.mesures.map((mesure, i) => {
        const sig = signatureEffective(partition, i);
        const arm = armureEffective(partition, i);
        // `capaciteMesure` ET NON `noiresParMesure(sig)` : une LEVÉE porte sa propre longueur, plus
        // courte que la signature. Et comme la largeur se déduit de la capacité (largeurNotes plus
        // bas), une levée d'une noire en 4/4 se grave au quart de la largeur d'une mesure pleine —
        // ce qui est exactement ce qu'on voit sur une partition imprimée, et ce qui la rend
        // reconnaissable d'un coup d'œil sans lire son contenu.
        const capacite = capaciteMesure(partition, i);
        // `calculerColonnes` borne la DERNIÈRE colonne à ce qu'on lui donne : sur l'étendue, pour
        // qu'une note qui déborde garde une largeur au lieu d'être rabattue sur la barre.
        const colonnes = calculerColonnes(mesure, longueurMesure(partition, i), S);
        // Largeur FIXÉE par la capacité, jamais par le contenu réel (voir LARGEUR_PAR_NOIRE), et
        // répartie À PARTS ÉGALES entre les TEMPS de la mesure — jamais au prorata de la densité de
        // chacun (voir repartirParTemps) : sans quoi un temps dense (une rafale de doubles-croches)
        // se retrouvait plus large qu'un temps voisin clairsemé, et la réglette — qui pose ses
        // graduations sur ces mêmes colonnes — héritait de cet espacement irrégulier entre ses
        // graduations de temps. Les colonnes gardent leurs poids relatifs SEULEMENT entre elles, à
        // l'intérieur d'un même temps (une case à deux chiffres réclame plus de champ qu'une simple).
        // L'ÉTENDUE, ET NON LA SEULE CAPACITÉ — c'est-à-dire la plus longue des deux : ce que la
        // signature accorde, ou ce qui est RÉELLEMENT écrit. Pour une mesure juste les deux sont
        // égales et il ne se passe rigoureusement rien : la règle « largeur fixée par la signature,
        // jamais par le contenu » tient pour toutes les mesures correctes, qui sont l'immense
        // majorité.
        //
        // POUR UNE MESURE QUI PORTE UNE DETTE, elle change tout. Le modèle de dette laisse écrire six
        // temps dans une mesure qui en accorde quatre (la mesure le dit, « +2 ♩ », et deux gestes la
        // soldent) — mais la gravure, elle, tassait ces six temps dans la largeur de quatre. Pire :
        // `repartirParTemps` range chaque colonne dans SON temps et rabat tout ce qui dépasse sur le
        // dernier (le Math.min), si bien que la totalité du débordement se retrouvait empilée sur un
        // seul temps. Mesuré sur la mesure d'une capture utilisateur — ♩ ♪ ♪ ♩ puis six croches :
        // les six croches recevaient 8 px chacune quand leurs voisines en avaient 30 à 40. Illisible,
        // et exactement là où on a le plus besoin de lire, puisque c'est la mesure qu'on est en train
        // de corriger.
        //
        // LES TEMPS RESTENT ÉGAUX ENTRE EUX : c'est la mesure ENTIÈRE qui s'élargit, à proportion de
        // ce qu'elle porte. La réglette, qui pose ses graduations sur ces mêmes colonnes, garde donc
        // son espacement régulier — la raison d'être de toute cette répartition.
        const etendue = longueurMesure(partition, i);
        let largeurNotes = etendue * LARGEUR_PAR_NOIRE * S;
        const bruts = colonnes.map((c) => c.largeur), repartir = () => repartirParTemps(colonnes, etendue, uniteDeGroupement(sig), etendue * LARGEUR_PAR_NOIRE * S);
        repartir();
        const portees = encombrements(partition, mesure, colonnes, arm, [clef], { avecPortee, cordes, tailleChiffre: geo.tailleChiffreTab });
        largeurNotes *= degagerAlterations(colonnes, bruts, portees, repartir, S, largeurUtile - 14 * S);
        const serre = cordes > 0 ? desserrerChiffres(colonnes, geo.tailleChiffreTab * S, S) : { echelle: 1, facteur: 1 };
        largeurNotes *= serre.facteur;
        return {
            index: i, ref: mesure, signature: sig, armure: arm, capacite, colonnes, portees, echelleChiffres: serre.echelle,
            largeurNotes,
            // Une signature ou une armure ne se redessine que si la mesure la CHANGE (champ non nul) —
            // c'est précisément l'information que porte le `null` du modèle.
            changeSignature: !!mesure.signature,
            changeArmure: mesure.armure !== null && mesure.armure !== undefined,
            // Une voix dont le total des durées ne tombe pas EXACTEMENT sur la capacité de la
            // mesure (trop ou pas assez) est signalée à la pose (voir poserMesure) plutôt que
            // laissée à se désaccorder en silence — c'est ce que produit, par exemple, un
            // changement de durée qui déborde sur ce qui suit (voir Editeur.appliquerDuree).
            invalide: mesure.voix.some(v => Math.abs(
                v.evenements.reduce((t, e) => t + dureeEnNoires(e.duree), 0) - capacite) > 1e-6),
            // DE COMBIEN, et dans quel sens — le fond teinté dit qu'il y a un problème, ce chiffre
            // dit lequel. On garde l'écart le plus GRAND EN VALEUR ABSOLUE parmi les voix : c'est
            // celui qui décide de la longueur réelle de la mesure (voir score.js#longueurMesure), et
            // afficher deux chiffres pour deux voix demanderait de dire laquelle est laquelle, ce
            // qu'une seule étiquette ne peut pas faire sans devenir illisible.
            ecart: ecartLePlusGrand(mesure, capacite),
        };
    });

    // --- 2. Découper en systèmes ----------------------------------------------------------------
    // Deux stratégies, choisies par `geo.mesuresParLigne` (voir plus haut, juste avant cette
    // fonction, pour le détail des deux algorithmes) :
    //   • absent/« Auto » (null) : GLOUTON — chaque ligne se remplit tant que ça rentre.
    //   • un nombre N : COMPTE FIXE — exactement N mesures par ligne, sauf à devenir illisible, une
    //     mesure à la fois, pour rester lisible quel que soit le chiffrage rythmique en cours.
    const nMesuresParLigne = geo.mesuresParLigne ? Math.max(1, Math.round(geo.mesuresParLigne)) : null;
    const mesurer = (m, premiere) => mesurerMesure(m, besoinsDe(m, premiere, avecPortee), clef, S, ST, cordes);
    const systemes = nMesuresParLigne
        ? decouperEnSystemesParCompte(mesures, nMesuresParLigne, mesurer)
        : decouperEnSystemesGloutons(mesures, largeurUtile, mesurer);

    // --- 3. (plus de justification) -------------------------------------------------------------
    // Une version antérieure étirait chaque système pour occuper toute la largeur utile, comme sur
    // une partition gravée classique — mais la partie qui absorbait cet étirement était le contenu
    // NOTES de la mesure, dont la largeur naturelle dépendait déjà du contenu (voir calculerColonnes).
    // Deux mesures de MÊME signature mais de densités différentes recevaient ainsi, une fois
    // étirées, des largeurs encore différentes selon ce qui restait sur leur ligne — exactement le
    // défaut signalé : la largeur d'une mesure ne doit dépendre QUE de sa signature (voir l'étape 1,
    // LARGEUR_PAR_NOIRE), jamais de son contenu ni de ses voisines de ligne. Chaque système garde
    // donc un facteur à 1 : une ligne qui n'atteint pas `largeurUtile` laisse simplement du blanc à
    // droite plutôt que d'étirer les notes pour le combler.
    systemes.forEach(sys => { sys.facteur = 1; });

    // --- 4. Poser ------------------------------------------------------------------------------
    const primitives = [];
    const ancrages = { evenements: [], mesures: [], systemes: [] };
    // Une entrée par voix : la liaison qu'une mesure laisse ouverte, que la suivante refermera
    // (voir reporterLiaison).
    const liaisons = new Map();
    // LES MESURES QUI COMMENCENT UN SYSTÈME, connues AVANT la pose : c'est ce qui permet de savoir,
    // en posant une mesure, si un saut de ligne la sépare de la suivante — donc s'il faut tracer un
    // demi-arc de départ tout de suite, dans la tranche de primitives de CE système.
    const debutsDeSysteme = new Set(systemes.map(sys => sys.mesures[0]?.index).filter(i => i != null));
    let y = geo.yDepart ?? 0;
    // Le décalage s'applique AUSSI à l'en-tête : l'indication de tempo se pose depuis la marge
    // gauche (voir poserEnTete) et doit rester alignée sur le début des portées, pas sur le bord de
    // la page. Le titre, lui, est déjà centré sur la page — et le bloc l'étant désormais aussi, les
    // deux centres coïncident.
    const decalage = decalageDeCentrage(systemes, geo, S);
    const geoDecalee = decalage ? { ...geo, margeGauche: geo.margeGauche + decalage } : geo;
    if (geo.avecEnTete !== false) y = poserEnTete(primitives, partition, geoDecalee, y);

    // Chaque système note la PLAGE de primitives qu'il a produite. Comme ils se posent l'un après
    // l'autre, deux index suffisent — et la pagination du PDF découpe alors la liste au bon endroit
    // sans avoir à deviner à quel système appartient telle ligne d'après son ordonnée.
    const debutCorps = primitives.length;
    const diagrammes = avecTab ? diagrammesDuMorceau(partition, geo.diagrammes) : new Map();
    const poserSysteme = (sys, iSys, aj) => {
        const debutPrimitives = primitives.length;
        // Bande d'annotation : réservée pour CE système SEULEMENT si l'une de ses mesures en porte
        // une (voir HAUTEUR_ANNOTATION) — jamais pour tous les systèmes, une partition qui n'annote
        // rien ne doit voir aucune de ses lignes s'écarter.
        const aUneAnnotation = sys.mesures.some(m => (m.ref.annotation || '').trim());
        const extraAnnotation = aUneAnnotation ? HAUTEUR_ANNOTATION * S * aj.rangsAnnotations : 0;
        // Bande des noms d'accords (« A7 », « E7 »… voir Évènement#accord) : même principe, réservée
        // seulement si l'un des évènements de CE système en porte un — SOUS l'annotation de section
        // si les deux coexistent, celle-ci restant le repère le plus large qu'on cherche d'abord en
        // parcourant la page (voir edit/raccourcis.js#accord).
        const aUnAccord = sys.mesures.some(m => m.ref.voix.some(v => v.evenements.some(e => (e.accord || '').trim())));
        // Un système dont un nom porte un diagramme donne sa hauteur à TOUS les étages : deux noms serrés gardent des étages réguliers.
        const pasAccords = HAUTEUR_ACCORDS + (diagrammes.size && sys.mesures.some(m => m.ref.voix.some(v => v.evenements.some(e => diagrammes.has(e)))) ? HAUTEUR_DIAGRAMME : 0);
        const extraAccords = aUnAccord ? pasAccords * S * aj.rangsAccords : 0;
        // Bande des repères de navigation : voir HAUTEUR_REPERE. LES MAISONS DE REPRISE (1re / 2e
        // fois) l'occupent aussi — ce sont des instructions de parcours au même titre qu'un D.C., et
        // elles se posent au plus près de la musique qu'elles commandent. Les faire cohabiter dans
        // une seule bande plutôt que d'en réserver une cinquième : un Segno et une maison sur la MÊME
        // mesure ne s'écrivent pas (l'un renvoie ailleurs, l'autre choisit un passage), et réserver
        // deux hauteurs pour un cas qui n'arrive pas écarterait toutes les lignes pour rien.
        const aUnRepere = sys.mesures.some(m => !!m.ref.repere || m.ref.volta?.length);
        const extraRepere = aUnRepere ? HAUTEUR_REPERE * S : 0;
        // L'étage 0 d'une bande est le plus BAS : les suivants s'empilent au-dessus (voir rangerEtiquettes).
        const yAccords = y + extraAnnotation + (aj.rangsAccords * pasAccords - HAUTEUR_ACCORDS) * S + 1.5 * S;
        const yAnnotation = y + (aj.rangsAnnotations - 1) * HAUTEUR_ANNOTATION * S + 1.6 * S;
        // `extraHaut` : la place d'une note plus haute que la marge, ENTRE les étiquettes et la portée.
        const yPortee = y + geo.margeHaut * S + extraAnnotation + extraAccords + extraRepere + aj.extraHaut;
        const yRepere = yPortee - aj.extraHaut - geo.margeHaut * S - 0.2 * S;
        const releve = { haut: Infinity, accords: [], annotations: [] };
        const yTab = yPortee + hauteurPortee + ecartPorteeTab * S;
        const xDebut = geo.margeGauche + decalage;
        // Largeur RÉELLE de ce système : la somme des largeurs FIXES de ses propres mesures (voir
        // l'étape 1, LARGEUR_PAR_NOIRE) — jamais la largeur nominale de la page. La justification par
        // étirement a disparu (étape 3, facteur toujours 1) : une ligne qui n'épuise pas la largeur
        // utile doit voir ses lignes de portée/TAB, son accolade et sa réglette s'arrêter où s'arrête
        // RÉELLEMENT sa dernière mesure. Les laisser courir jusqu'au bord nominal de la page (comme
        // avant, quand les mesures étaient de toute façon étirées jusque-là) dessinerait un blanc qui
        // ressemble à s'y méprendre à une mesure vide en trop.
        const xFin = xDebut + sys.mesures.reduce((t, m) => t + m.enTete + m.largeurNotes + 1.4 * S, 0);

        poserLignesSysteme(primitives, xDebut, xFin, yPortee, yTab, S, ST, cordes, avecPortee);
        // L'accolade dit « lisez ces deux portées ensemble » — sans portée de notation, il n'y a
        // plus qu'UNE portée (la TAB), rien à relier.
        // L'accolade relie DEUX portées : il en faut donc deux. Et la clé de TAB n'a pas de TAB à
        // coiffer quand celle-ci s'absente — sans ce garde-fou, son glyphe serait étiré sur une
        // hauteur nulle.
        if (avecPortee && avecTab) poserAccolade(primitives, xDebut, yPortee, yTab + hauteurTab, S);
        if (avecTab) poserCleTab(primitives, xDebut, yTab, ST, cordes);

        let x = xDebut;
        sys.mesures.forEach((m, iDansSys) => {
            // `sys.facteur` vaut toujours 1 (voir l'étape 3) : la largeur des notes est déjà fixée à
            // l'étape 1, indépendamment du contenu. On garde ce passage par `sys.facteur` — plutôt
            // qu'un `1` écrit en dur ici — pour qu'un seul endroit (l'étape 3) décide de la valeur.
            const facteurEffectif = sys.facteur;
            const largeurMesure = m.enTete + (m.largeurNotes + 1.4 * S) * facteurEffectif;
            const finMesure = x + largeurMesure;
            x = poserMesure(primitives, ancrages, partition, m, {
                x, largeurMesure, facteur: facteurEffectif, finMesure,
                yPortee, yTab, yAnnotation, yAccords, pasAccords, diagrammes, yRepere, S, ST, cordes, clef, geo, iSys, avecPortee,
                premiereDuSysteme: iDansSys === 0,
                liaisons, coupeApres: debutsDeSysteme.has(m.index + 1),
                xDebutSysteme: xDebut, xFinSysteme: xFin, releve, places: aj.places,
            });
        });

        // Ce qui descend sous la marge du bas (hampes et ligatures en tablature seule) agrandit le système : sans quoi la
        // dernière ligne était coupée par le bord de la feuille.
        let hauteur = hauteurSysteme + extraAnnotation + extraAccords + extraRepere + aj.extraHaut;
        const { bas } = etendueVerticale(primitives, debutPrimitives);
        if (bas > y + hauteur - 0.3 * S) hauteur = bas - y + 0.3 * S;

        ancrages.systemes.push({
            index: iSys, y, hauteur, yPortee, yTab, xDebut, xFin, hauteurTab,
            // `yBas` : bas de la grille de notation, générique entre les deux mises en page (voir son
            // pendant côté piano dans mettreEnPagePiano) — pour que la bande de boucle et le reste du
            // code d'interaction n'aient jamais à savoir s'il existe une TAB sous la portée.
            yBas: yTab + hauteurTab,
            debutPrimitives, finPrimitives: primitives.length,
            premiereMesure: sys.mesures[0].index, derniereMesure: sys.mesures[sys.mesures.length - 1].index,
        });
        if (aj === SANS_AJUSTEMENT) {
            const bord = Math.max(geo.largeurPage, xFin + geo.margeDroite) - 0.4 * S;
            const accords = rangerEtiquettes(releve.accords, bord, xDebut, 0.6 * S);
            const annotations = rangerEtiquettes(releve.annotations, bord, xDebut, 0.8 * S);
            const manque = yPortee - geo.margeHaut * S - releve.haut;
            const deplace = [...releve.accords, ...releve.annotations].some(e => (accords.places.get(e.ref) || annotations.places.get(e.ref)).x !== e.x);
            if (manque > 0.01 || accords.rangs > 1 || annotations.rangs > 1 || deplace) return {
                extraHaut: manque > 0.01 ? manque + 0.3 * S : 0,
                places: new Map([...accords.places, ...annotations.places]),
                rangsAccords: Math.max(1, accords.rangs), rangsAnnotations: Math.max(1, annotations.rangs),
            };
        }
        y += hauteur + geo.ecartSystemes * S;
        return null;
    };
    systemes.forEach((sys, iSys) => poserAvecAjustement(poserSysteme, sys, iSys, primitives, ancrages, liaisons));

    // LA PAGE NE RÉTRÉCIT JAMAIS SON CONTENU POUR TENIR DANS largeurPage — un système qui ne peut
    // matériellement pas accueillir sa mesure la plus large sans dépasser (zoom élevé sur un écran
    // étroit, ou une seule mesure trop dense pour la largeur demandée) reste à sa largeur RÉELLE
    // (voir plus haut, xFin de chaque système), jamais compressé : la largeur fixe des mesures
    // (LARGEUR_PAR_NOIRE) est un invariant, pas une simple préférence qu'on écraserait ici en douce.
    // Sans ce `Math.max`, `largeur` valait TOUJOURS `geo.largeurPage`, même quand le contenu réel
    // allait plus loin — le SVG (voir render/svg.js, qui pose `width`/`viewBox` sur cette même
    // valeur) rognait alors silencieusement tout ce qui dépassait, INVISIBLE et INACCESSIBLE : rien
    // à voir, et donc rien à faire défiler pour l'atteindre — pas un geste de défilement bloqué, un
    // contenu qui n'existait tout simplement plus à l'écran (trouvé en vérifiant un signalement
    // « impossible de défiler horizontalement au téléphone »).
    const largeurContenu = Math.max(0, ...ancrages.systemes.map(s => s.xFin)) + geo.margeDroite;

    return {
        largeur: Math.max(geo.largeurPage, largeurContenu),
        hauteur: Math.max(y - geo.ecartSystemes * S, hauteurSysteme),
        primitives, ancrages,
        enTete: { debut: 0, fin: debutCorps },
        geo: { ...geo, S, ST, cordes, hauteurPortee, hauteurTab, hauteurSysteme, clef },
    };
}

// ---------------------------------------------------------------------------------------------
// PIANO — grand-portée (clé de sol + clé de fa), sans tablature.
//
// PREMIER JALON DU CHANTIER : la mise en page seule. Aucune note ne s'affiche encore (la saisie
// directement sur la portée viendra ensuite) — chaque mesure, toujours entièrement vide à ce stade,
// se dessine avec un simple silence de mesure entière sur chacune des deux portées, comme le fait
// toute partition gravée pour une mesure qui ne joue rien. Partage delibérément le MOINS de code
// possible avec mettreEnPage (seuls les découpages en systèmes, qui ignorent le contenu d'une
// portée, et les fabriques de primitives) : un maillage de conditions dans une fonction pensée pour
// guitare/basse depuis le début aurait fini par rendre LES DEUX plus difficiles à lire.
// ---------------------------------------------------------------------------------------------

/** Au piano, la hauteur (en S) laissée aux notes sous la portée de fa : jusqu'à do2, deux lignes supplémentaires. */
const NOTES_SOUS_LA_FA = 2.3;

function mettreEnPagePiano(partition, geo) {
    const S = geo.S;
    const clefSol = CLEFS.sol, clefFa = CLEFS.fa;
    const hauteurPortee = 4 * S;
    // Entre les deux portées : assez pour que la clé de fa, son armure et son chiffrage (chacune sa
    // PROPRE portée les affiche, jamais partagés — la convention de gravure d'un grand-portée) s'y
    // tiennent sans jamais toucher la portée de sol au-dessus.
    const ecartPortees = 7 * S;
    // SOUS LA CLÉ DE FA, la place des notes graves AVANT celle de la piste de boucle. Collée à la portée comme sous une
    // tablature, la piste prenait le clic : mi2, ré2 et do2 ne s'écrivaient pas.
    const margeBas = Math.max(geo.margeBas, NOTES_SOUS_LA_FA + 2.4);
    const hauteurSysteme = geo.margeHaut * S + hauteurPortee + ecartPortees + hauteurPortee + margeBas * S;
    const largeurUtile = geo.largeurPage - geo.margeGauche - geo.margeDroite;

    // --- 1. Mesurer : la largeur d'une mesure ne dépend QUE de sa capacité (LARGEUR_PAR_NOIRE,
    // exactement la même règle que guitare/basse), JAMAIS de son contenu — voir repartirParTemps.
    // Les COLONNES, elles, en dépendent bien (calculerColonnes, la même fonction que guitare/basse,
    // déjà générique : elle ne lit que `mesure.voix`, jamais ce qui distingue un manche d'un clavier) —
    // c'est elles qui donnent à chaque évènement sa vraie place quand deux mains n'attaquent pas au
    // même instant. L'en-tête (clé/armure/chiffrage) se calcule pour LES DEUX clés, et c'est la plus
    // large des deux qui compte : les deux portées doivent démarrer leurs notes au MÊME x, sans quoi
    // la promesse même d'un grand-portée (lire les deux mains ensemble) serait rompue au premier
    // changement d'armure. -----------------------------------------------------------------------
    const mesures = partition.mesures.map((mesure, i) => {
        const sig = signatureEffective(partition, i);
        const arm = armureEffective(partition, i);
        // `capaciteMesure` ET NON `noiresParMesure(sig)` : une LEVÉE porte sa propre longueur, plus
        // courte que la signature. Et comme la largeur se déduit de la capacité (largeurNotes plus
        // bas), une levée d'une noire en 4/4 se grave au quart de la largeur d'une mesure pleine —
        // ce qui est exactement ce qu'on voit sur une partition imprimée, et ce qui la rend
        // reconnaissable d'un coup d'œil sans lire son contenu.
        const capacite = capaciteMesure(partition, i);
        // `calculerColonnes` borne la DERNIÈRE colonne à ce qu'on lui donne : sur l'étendue, pour
        // qu'une note qui déborde garde une largeur au lieu d'être rabattue sur la barre.
        const colonnes = calculerColonnes(mesure, longueurMesure(partition, i), S);
        // L'ÉTENDUE, ET NON LA SEULE CAPACITÉ — c'est-à-dire la plus longue des deux : ce que la
        // signature accorde, ou ce qui est RÉELLEMENT écrit. Pour une mesure juste les deux sont
        // égales et il ne se passe rigoureusement rien : la règle « largeur fixée par la signature,
        // jamais par le contenu » tient pour toutes les mesures correctes, qui sont l'immense
        // majorité.
        //
        // POUR UNE MESURE QUI PORTE UNE DETTE, elle change tout. Le modèle de dette laisse écrire six
        // temps dans une mesure qui en accorde quatre (la mesure le dit, « +2 ♩ », et deux gestes la
        // soldent) — mais la gravure, elle, tassait ces six temps dans la largeur de quatre. Pire :
        // `repartirParTemps` range chaque colonne dans SON temps et rabat tout ce qui dépasse sur le
        // dernier (le Math.min), si bien que la totalité du débordement se retrouvait empilée sur un
        // seul temps. Mesuré sur la mesure d'une capture utilisateur — ♩ ♪ ♪ ♩ puis six croches :
        // les six croches recevaient 8 px chacune quand leurs voisines en avaient 30 à 40. Illisible,
        // et exactement là où on a le plus besoin de lire, puisque c'est la mesure qu'on est en train
        // de corriger.
        //
        // LES TEMPS RESTENT ÉGAUX ENTRE EUX : c'est la mesure ENTIÈRE qui s'élargit, à proportion de
        // ce qu'elle porte. La réglette, qui pose ses graduations sur ces mêmes colonnes, garde donc
        // son espacement régulier — la raison d'être de toute cette répartition.
        const etendue = longueurMesure(partition, i);
        const bruts = colonnes.map((c) => c.largeur), repartir = () => repartirParTemps(colonnes, etendue, uniteDeGroupement(sig), etendue * LARGEUR_PAR_NOIRE * S);
        repartir();
        // Une altération de la main gauche ne gêne pas la main droite : chaque portée fait sa place, sur les mêmes colonnes.
        const portees = encombrements(partition, mesure, colonnes, arm, [clefSol, clefFa], {});
        const largeurNotes = etendue * LARGEUR_PAR_NOIRE * S * degagerAlterations(colonnes, bruts, portees, repartir, S, largeurUtile - 14 * S);
        return {
            index: i, ref: mesure, signature: sig, armure: arm, capacite, colonnes, portees,
            largeurNotes,
            changeSignature: !!mesure.signature,
            changeArmure: mesure.armure !== null && mesure.armure !== undefined,
            // Même signal d'alerte que guitare/basse (voir poserMesure) : une voix dont le total ne
            // tombe PAS exactement sur la capacité de la mesure, à traiter avant que la portée
            // n'affiche silencieusement un rythme qui ne correspond plus à ce qui est réellement écrit.
            invalide: mesure.voix.some(v => Math.abs(
                v.evenements.reduce((t, e) => t + dureeEnNoires(e.duree), 0) - capacite) > 1e-6),
            ecart: ecartLePlusGrand(mesure, capacite),
        };
    });

    const besoinsDePiano = (m, premiereDuSysteme) => ({
        clef: premiereDuSysteme,
        armure: premiereDuSysteme || m.changeArmure,
        signature: m.index === 0 || m.changeSignature,
        repriseDebut: m.ref.repriseDebut,
    });
    const mesurerPiano = (m, besoins) => {
        m.besoins = besoins;
        m.enTete = Math.max(
            largeurEnTete(besoins, m.armure, m.signature, clefSol, S),
            largeurEnTete(besoins, m.armure, m.signature, clefFa, S),
        );
        reculerLaMusique(m, S);
        m.largeurTotale = m.enTete + m.largeurNotes + 1.4 * S;
        return m.largeurTotale;
    };

    // --- 2. Découpage en systèmes : les MÊMES fonctions que guitare/basse (voir plus haut) — elles
    // ne lisent que largeurTotale/besoins, jamais ce qui distingue une TAB d'une seconde portée. ---
    const nMesuresParLigne = geo.mesuresParLigne ? Math.max(1, Math.round(geo.mesuresParLigne)) : null;
    const mesurer = (m, premiere) => mesurerPiano(m, besoinsDePiano(m, premiere));
    const systemes = nMesuresParLigne
        ? decouperEnSystemesParCompte(mesures, nMesuresParLigne, mesurer)
        : decouperEnSystemesGloutons(mesures, largeurUtile, mesurer);

    // --- 3. Poser --------------------------------------------------------------------------------
    const primitives = [];
    const ancrages = { evenements: [], mesures: [], systemes: [] };
    // Une entrée par voix : la liaison qu'une mesure laisse ouverte, que la suivante refermera
    // (voir reporterLiaison).
    const liaisons = new Map();
    // LES MESURES QUI COMMENCENT UN SYSTÈME, connues AVANT la pose : c'est ce qui permet de savoir,
    // en posant une mesure, si un saut de ligne la sépare de la suivante — donc s'il faut tracer un
    // demi-arc de départ tout de suite, dans la tranche de primitives de CE système.
    const debutsDeSysteme = new Set(systemes.map(sys => sys.mesures[0]?.index).filter(i => i != null));
    let y = geo.yDepart ?? 0;
    const decalage = decalageDeCentrage(systemes, geo, S);   // voir decalageDeCentrage
    const geoDecalee = decalage ? { ...geo, margeGauche: geo.margeGauche + decalage } : geo;
    if (geo.avecEnTete !== false) y = poserEnTete(primitives, partition, geoDecalee, y);
    const debutCorps = primitives.length;

    const poserSysteme = (sys, iSys, aj) => {
        const debutPrimitives = primitives.length;
        const releve = { haut: Infinity };
        const yPortee = y + geo.margeHaut * S + aj.extraHaut;          // portée de SOL — même nom que guitare/basse,
        const yPorteeFa = yPortee + hauteurPortee + ecartPortees;   // pour que les ancrages restent lisibles pareil
        const xDebut = geo.margeGauche + decalage;
        const xFin = xDebut + sys.mesures.reduce((t, m) => t + m.enTete + m.largeurNotes + 1.4 * S, 0);

        for (let i = 0; i < 5; i++) {
            primitives.push(ligne(xDebut, yPortee + i * S, xFin, yPortee + i * S, G.EPAISSEURS.ligneePortee * S));
            primitives.push(ligne(xDebut, yPorteeFa + i * S, xFin, yPorteeFa + i * S, G.EPAISSEURS.ligneePortee * S));
        }
        poserAccolade(primitives, xDebut, yPortee, yPorteeFa + 4 * S, S);

        let x = xDebut;
        sys.mesures.forEach((m, iDansSys) => {
            const largeurMesure = m.enTete + m.largeurNotes + 1.4 * S;
            const finMesure = x + largeurMesure;
            x = poserMesurePiano(primitives, ancrages, partition, m, {
                x, finMesure, yPortee, yPorteeFa, S, iSys, premiereDuSysteme: iDansSys === 0, geo, facteur: 1,
                liaisons, coupeApres: debutsDeSysteme.has(m.index + 1),
                xDebutSysteme: xDebut, xFinSysteme: xFin, releve,
            });
        });

        // LES NOTES TRÈS GRAVES poussent le bas du système (piste de boucle comprise) : elles étaient coupées par le bord de la
        // feuille sur la dernière ligne, et se mêlaient à la ligne suivante sur les autres.
        const basOrdinaire = yPorteeFa + hauteurPortee + NOTES_SOUS_LA_FA * S;
        const enPlus = Math.max(0, etendueVerticale(primitives, debutPrimitives).bas + 0.4 * S - basOrdinaire);
        const hauteur = hauteurSysteme + aj.extraHaut + enPlus;

        ancrages.systemes.push({
            index: iSys, y, hauteur, yPortee, yPorteeFa, xDebut, xFin,
            // Pendant de guitare/basse (voir l'autre ancrages.systemes.push) : c'est là que commence la piste de boucle, donc
            // sous la place laissée aux notes graves (voir NOTES_SOUS_LA_FA).
            yBas: basOrdinaire + enPlus,
            debutPrimitives, finPrimitives: primitives.length,
            premiereMesure: sys.mesures[0].index, derniereMesure: sys.mesures[sys.mesures.length - 1].index,
        });
        const manque = yPortee - geo.margeHaut * S - releve.haut;
        if (aj === SANS_AJUSTEMENT && manque > 0.01) return { ...SANS_AJUSTEMENT, extraHaut: manque + 0.3 * S };
        y += hauteur + geo.ecartSystemes * S;
        return null;
    };
    systemes.forEach((sys, iSys) => poserAvecAjustement(poserSysteme, sys, iSys, primitives, ancrages, liaisons));

    // Même invariant que guitare/basse (voir mettreEnPage) : la page grandit pour accueillir un
    // système trop large plutôt que d'en rogner le contenu.
    const largeurContenu = Math.max(0, ...ancrages.systemes.map(s => s.xFin)) + geo.margeDroite;

    return {
        largeur: Math.max(geo.largeurPage, largeurContenu),
        hauteur: Math.max(y - geo.ecartSystemes * S, hauteurSysteme),
        primitives, ancrages,
        enTete: { debut: 0, fin: debutCorps },
        geo: { ...geo, S, hauteurPortee, hauteurSysteme, ecartPortees, grandPortee: true },
    };
}

/** Une mesure de piano : clé(s), armure, chiffrage — sur les DEUX portées —, un silence de mesure
 *  entière sur chacune (aucune note n'existe encore à ce stade du chantier), et la barre de fin,
 *  qui doit traverser les DEUX portées d'un seul trait — la convention de gravure d'un grand-portée,
 *  à la différence de guitare/basse où portée et TAB restent deux systèmes verticalement distincts. */
function poserMesurePiano(out, ancrages, partition, m, ctx) {
    const { yPortee, yPorteeFa, S, geo, facteur } = ctx;
    const xDebutMesure = ctx.x;

    // Même signal qu'en guitare/basse (voir poserMesure) : une voix dont le total ne tombe pas
    // EXACTEMENT sur la capacité de la mesure, teintée en fond plutôt que laissée à se désaccorder
    // en silence — sur TOUTE la largeur du grand-portée, portée de fa comprise.
    if (m.invalide && geo?.avertirErreurs !== false) {
        out.push(rect(xDebutMesure, yPortee, ctx.finMesure - xDebutMesure, (yPorteeFa + 4 * S) - yPortee, 'avertissement'));
    }

    const poserEnTeteStaff = (x0, yP, clef) => {
        let x = x0;
        if (m.besoins.clef) {
            out.push(glyphe(clef.glyphe, x + 0.45 * S, yP + clef.ligne * S, S));
            x += (G.largeurDe(clef.glyphe) + 0.9) * S;
        }
        if (m.besoins.armure && m.armure !== 0) {
            const alt = m.armure > 0 ? G.DIESE : G.BEMOL;
            const avance = (G.largeurDe(alt) + 0.08) * S;
            positionsArmure(m.armure, clef).forEach(pas => {
                out.push(glyphe(alt, x, yDeLaPosition(pas, yP, S, clef), S));
                x += avance;
            });
            x += 0.5 * S;
        }
        if (m.besoins.signature) {
            const haut = G.chiffresDe(m.signature.battements);
            const bas = G.chiffresDe(m.signature.unite);
            const largeur = Math.max(haut.largeur, bas.largeur);
            const poserSuite = (suite, y) => {
                let cx = x + 0.45 * S + ((largeur - suite.largeur) / 2) * S;
                for (const g of suite.glyphes) {
                    cx += (G.largeurDe(g) / 2) * S;
                    out.push(glyphe(g, cx, y, S));
                    cx += (G.largeurDe(g) / 2) * S;
                }
            };
            poserSuite(haut, yP + 1 * S);
            poserSuite(bas, yP + 3 * S);
            x += (largeur + 0.9) * S;
        }
    };
    // Barre de reprise ouvrante — comme la barre de fin plus bas, un seul trait/une seule paire de
    // points qui traverse les DEUX portées (jamais deux barres de reprise indépendantes) : décale le
    // point de départ des DEUX en-têtes d'autant, exactement l'espace réservé par largeurEnTete.
    let xApresReprise = xDebutMesure;
    if (m.ref.repriseDebut) {
        const yBasGrandPortee = yPorteeFa + 4 * S;
        out.push(rect(xDebutMesure, yPortee, G.EPAISSEURS.barreEpaisse * S, yBasGrandPortee - yPortee));
        const xf = xDebutMesure + G.EPAISSEURS.barreEpaisse * S + 0.32 * S;
        out.push(ligne(xf, yPortee, xf, yBasGrandPortee, G.EPAISSEURS.barreMesure * S));
        const xp = xf + 0.55 * S;
        out.push(glyphe(G.POINT, xp, yPortee + 1.5 * S, S));
        out.push(glyphe(G.POINT, xp, yPortee + 2.5 * S, S));
        out.push(glyphe(G.POINT, xp, yPorteeFa + 1.5 * S, S));
        out.push(glyphe(G.POINT, xp, yPorteeFa + 2.5 * S, S));
        xApresReprise = xp + 0.9 * S;
    }
    poserEnTeteStaff(xApresReprise, yPortee, CLEFS.sol);
    poserEnTeteStaff(xApresReprise, yPorteeFa, CLEFS.fa);

    // Numéro de mesure, au-dessus de la portée de sol — la même place que guitare/basse.
    const numeroPiano = numeroAEcrire(partition, m, ctx);
    const texteNumero = numeroPiano == null ? null : texte(xDebutMesure + m.enTete - m.elargie + 0.2 * S, yPortee - 1.6 * S, String(numeroPiano), {
        taille: S * 1.05, police: 'sans-serif', poids: '600', ancre: 'debut', couleur: 'discret',
    });
    if (texteNumero) out.push(texteNumero);

    // Et de combien elle déborde, à l'autre bout — voir poserMesure, qui raconte pourquoi le chiffre
    // vaut mieux qu'un simple signe et pourquoi il est ancré à droite.
    if (m.ecart && geo?.avertirErreurs !== false) {
        out.push(texte(ctx.finMesure - 0.3 * S, yPortee - 1.6 * S, libelleEcart(m.ecart), {
            taille: S * 1.05, police: 'sans-serif', poids: '700', ancre: 'fin', couleur: 'dette',
        }));
    }

    // --- Les notes : VOIX 0 sur la portée de sol (main droite), VOIX 1 sur celle de fa (main
    // gauche) — deux voix déjà du modèle (voir edit/commands.js#ajouterVoix, jusqu'ici mélodie +
    // basse tenue sur une seule portée guitare/basse), ici réparties chacune sur SA PROPRE portée :
    // la convention même de la musique pianistique, et ELLE ÉVITE d'avoir à décider quelle hauteur
    // « appartient » à quelle main d'après sa seule valeur — la partition le dit déjà. Une mesure
    // sans voix 1 (le cas courant tant qu'on n'a rien joué à la main gauche) montre un silence de
    // mesure entière sur la portée de fa, comme une voix normalement remplie mais vide.
    // Même moteur, mêmes TROIS PASSES que poserMesure (têtes puis hampes/ligatures puis liaisons) —
    // voir son commentaire pour la justification de l'ordre. `cordes: 0` y désactive la tablature
    // (voir poserEvenement) : seule la portée compte au piano.
    const xNotes = xDebutMesure + m.enTete - m.elargie + m.retrait;
    const xColonnes = [];
    { let xx = xNotes; for (const c of m.colonnes) { xColonnes.push(xx); xx += c.largeur * facteur; } }
    const xFinMesureNotes = xColonnes.length ? xColonnes[xColonnes.length - 1] + m.colonnes[m.colonnes.length - 1].largeur * facteur : xNotes;
    const colonneA = (t) => {
        const cible = Math.round(t * 1e6) / 1e6;
        const i = m.colonnes.findIndex(c => c.debut >= cible - 1e-6);
        return i < 0 ? m.colonnes.length : i;
    };

    const memoire = memoireAlterations(m.armure);   // partagée par les deux mains, comme la mesure entière
    const notesParPasEtColonne = new Map();
    const STAVES = [{ yPortee: yPortee, clef: CLEFS.sol }, { yPortee: yPorteeFa, clef: CLEFS.fa }];
    const nbVoix = m.ref.voix.length;

    const debutMusique = out.length;
    m.ref.voix.forEach((voixRef, iVoix) => {
        const staff = STAVES[iVoix] || STAVES[1];   // filet : jamais plus de deux voix (MAX_VOIX)
        const poses = [];
        let t = 0;
        const pause = pauseDeMesure(voixRef, m, (xColonnes[0] + xFinMesureNotes) / 2);
        voixRef.evenements.forEach((ref, iEvenement) => {
            const duree = dureeEnNoires(ref.duree);
            const iCol = colonneA(t);
            const xDebutEvt = xColonnes[iCol];
            const largeurPremiereColonne = m.colonnes[iCol].largeur * facteur;
            const xNote = xDebutEvt + largeurPremiereColonne * 0.42;
            const iColFin = colonneA(t + duree);
            const xFinEvt = iColFin < xColonnes.length ? xColonnes[iColFin] : xFinMesureNotes;

            const pose = poserEvenement(out, partition, ref, {
                pause: pause == null ? null : iEvenement === 0 ? pause : 0,
                x: xNote, xDebut: xDebutEvt, largeur: largeurPremiereColonne,
                yPortee: staff.yPortee, yTab: undefined, S, ST: undefined, cordes: 0, clef: staff.clef,
                memoire, geo, sensImpose: null, decalageSilence: 0, notesParPasEtColonne, cleColonne: `${iVoix}:${iCol}`,
            });
            poses.push(pose);
            ancrages.evenements.push({
                mesure: m.index, voix: iVoix, evenement: iEvenement, ref,
                x: xNote, xDebut: xDebutEvt, xFin: xFinEvt, yPortee: staff.yPortee, yPorteeFa,
                // L'ordonnée de chaque tête : au clavier il n'y a pas de corde pour la retrouver, et le curseur doit montrer LA note visée.
                tetes: pose.notes.map(n => ({ frette: n.note.frette, y: n.yPortee })),
                // Pendant de guitare/basse (voir l'autre ancrages.evenements.push) : bas de la grille
                // de notation — ici le bas de la portée de FA, quelle que soit la main (voix) visée,
                // pour que le bandeau du curseur (main.js#marquesCurseur) couvre le grand-portée
                // ENTIER plutôt que de s'arrêter au milieu, entre les deux mains.
                yBas: yPorteeFa + 4 * S,
            });
            t += duree;
        });

        const groupes = grouperLigatures(poses, m.signature);
        poserHampes(out, poses, groupes, S);
        poserArticulations(out, poses, S);
        poserNolets(out, poses, groupes, S, staff.yPortee, m.signature);
        poserLiaisons(out, poses, S, undefined);
        // Voir son pendant guitare/basse. `ST` absent : un grand-portée n'a pas de tablature.
        reporterLiaison(out, partition, ctx, iVoix, m.index, poses, S, undefined, !!ctx.coupeApres);
    });
    if (texteNumero) degagerNumero(texteNumero, out, debutMusique, ctx.releve, S);
    ctx.releve.haut = Math.min(ctx.releve.haut, etendueVerticale(out, debutMusique).haut);

    // Voix 1 absente (mesure jamais jouée à la main gauche) : la portée de fa garde son silence de
    // mesure entière, comme une voix qui existerait mais n'aurait rien à y dire.
    if (nbVoix < 2) {
        const g = G.SILENCES[1];
        const demi = (G.largeurDe(g) / 2) * S;
        const centre = xNotes + m.largeurNotes / 2;
        out.push(glyphe(g, centre - demi, yPorteeFa + (G.LIGNE_SILENCE[1] ?? 1) * S, S));
    }

    // Barre de fin de mesure — un seul trait continu du haut de la portée de sol au bas de celle de
    // fa (jamais deux traits séparés comme portée/TAB) : sur un grand-portée, c'est la MÊME barre.
    const xBarre = ctx.finMesure;
    if (m.ref.repriseFin) {
        const xp = xBarre - 1.5 * S;
        out.push(glyphe(G.POINT, xp, yPortee + 1.5 * S, S));
        out.push(glyphe(G.POINT, xp, yPortee + 2.5 * S, S));
        out.push(glyphe(G.POINT, xp, yPorteeFa + 1.5 * S, S));
        out.push(glyphe(G.POINT, xp, yPorteeFa + 2.5 * S, S));
        const xf = xBarre - 0.75 * S;
        out.push(ligne(xf, yPortee, xf, yPorteeFa + 4 * S, G.EPAISSEURS.barreMesure * S));
        out.push(rect(xBarre - G.EPAISSEURS.barreEpaisse * S - 0.1 * S, yPortee, G.EPAISSEURS.barreEpaisse * S, (yPorteeFa + 4 * S) - yPortee));
    } else if (m.ref.barre === 'finale') {
        const xf = xBarre - G.EPAISSEURS.barreEpaisse * S - 0.6 * S;
        out.push(ligne(xf, yPortee, xf, yPorteeFa + 4 * S, G.EPAISSEURS.barreMesure * S));
        out.push(rect(xBarre - G.EPAISSEURS.barreEpaisse * S, yPortee, G.EPAISSEURS.barreEpaisse * S, (yPorteeFa + 4 * S) - yPortee));
    } else if (m.ref.barre === 'double') {
        const xf = xBarre - 0.55 * S;
        out.push(ligne(xf, yPortee, xf, yPorteeFa + 4 * S, G.EPAISSEURS.barreMesure * S));
        out.push(ligne(xBarre, yPortee, xBarre, yPorteeFa + 4 * S, G.EPAISSEURS.barreMesure * S));
    } else {
        out.push(ligne(xBarre, yPortee, xBarre, yPorteeFa + 4 * S, G.EPAISSEURS.barreMesure * S));
    }

    poserRepere(out, m.ref, xDebutMesure, xBarre, yPortee, S);   // voir poserRepere

    ancrages.mesures.push({
        index: m.index, x: xDebutMesure, xFin: xBarre, xNotes, yPortee, yPorteeFa, systeme: ctx.iSys,
        capacite: m.capacite, largeurNotes: m.largeurNotes,
    });
    return xBarre;
}

// ---------------------------------------------------------------------------------------------
// En-tête du morceau
// ---------------------------------------------------------------------------------------------

/**
 * SEGNO (𝄋) et CODA (𝄌), tracés à la main.
 *
 * POURQUOI TRACÉS et non écrits. Ces deux signes n'existent ni dans Times New Roman ni dans
 * Helvetica — les deux seules familles que la partition s'autorise, parce que ce sont celles que
 * jsPDF sait composer (voir render/svg.js, qui commente ce choix) : les demander en caractères
 * Unicode sortirait un carré vide à l'impression, là où tout le reste est juste. Ils ne figurent pas
 * davantage dans le jeu de glyphes de l'application (voir engine/glyphs.js), qui couvre la notation
 * de hauteur et de durée, jamais les renvois. Deux tracés, donc — écran et PDF identiques, comme
 * tout le reste de cette feuille.
 *
 * L'échelle est TOUJOURS l'interligne (`S`), comme pour n'importe quelle primitive d'ici : changer S
 * change la partition entière sans toucher à une seule coordonnée.
 */
function tracerSegno(out, x, y, S) {
    // Un S oblique barré, flanqué de deux points — la forme consacrée.
    // LE S EN DEUX LOBES, chacun une cubique dont les poignées partent DU MÊME CÔTÉ que le lobe :
    // c'est ce qui fait le contre-courbe. Une première version plaçait ces poignées de part et
    // d'autre, et les deux moitiés se repliaient l'une sur l'autre — à la taille d'une portée, le
    // résultat ne se lisait pas comme un S mais comme une tache (vérifié à la loupe).
    const a = S * 0.42;
    const ep = G.EPAISSEURS.barreMesure * S * 1.1;
    out.push(courbe(`M ${x + a} ${y - 2 * a} `
        + `C ${x - a} ${y - 2.6 * a} ${x - a} ${y - 0.4 * a} ${x} ${y} `
        + `C ${x + a} ${y + 0.4 * a} ${x + a} ${y + 2.6 * a} ${x - a} ${y + 2 * a}`, ep));
    // La diagonale traverse le S de bas gauche à haut droite, et déborde des deux lobes.
    out.push(courbe(`M ${x - 1.5 * a} ${y + 2.4 * a} L ${x + 1.5 * a} ${y - 2.4 * a}`, ep));
    // Les deux points : le MÊME glyphe que les points de reprise (G.POINT), à une échelle réduite —
    // plutôt qu'une primitive « cercle » que le moteur n'a pas, et qu'il faudrait faire porter aux
    // deux renderers (écran ET PDF) pour deux points.
    // Les deux points, chacun dans le quadrant libre laissé par la diagonale (haut-gauche et
    // bas-droite) : le MÊME glyphe que les points de reprise (G.POINT), à une échelle réduite —
    // plutôt qu'une primitive « cercle » que le moteur n'a pas, et qu'il faudrait faire porter aux
    // deux renderers (écran ET PDF) pour deux points.
    out.push(glyphe(G.POINT, x - 1.35 * a, y - 1.1 * a, S * 0.55));
    out.push(glyphe(G.POINT, x + 1.35 * a, y + 1.1 * a, S * 0.55));
}

function tracerCoda(out, x, y, S) {
    // Un cercle traversé d'une croix, débordant de part et d'autre — le signe de la coda.
    const r = S * 0.78;
    const ep = G.EPAISSEURS.barreMesure * S * 1.3;
    const c = r * 0.72;
    // Le cercle en DEUX ARCS (`courbe` est un tracé au trait, jamais rempli) : un seul arc de 360°
    // est dégénéré en SVG — début et fin confondus, le navigateur ne dessine alors rien du tout.
    out.push(courbe(`M ${x - c} ${y} A ${c} ${c} 0 0 1 ${x + c} ${y} A ${c} ${c} 0 0 1 ${x - c} ${y}`, ep));
    out.push(courbe(`M ${x - r * 1.15} ${y} L ${x + r * 1.15} ${y}`, ep));
    out.push(courbe(`M ${x} ${y - r * 1.15} L ${x} ${y + r * 1.15}`, ep));
}

/**
 * Pose le repère de navigation d'une mesure, s'il en porte un — signe tracé ou instruction écrite,
 * selon la famille (voir model/score.js, REPERES).
 *
 * À GAUCHE DE LA MESURE et au-dessus de la portée : c'est là qu'un musicien cherche un renvoi, parce
 * que c'est là qu'il arrive en lisant. Les instructions sont en ITALIQUE, comme toute indication de
 * jeu sur une partition gravée — et en retrait à droite (`al Coda` se lit après la barre qu'il
 * concerne), tandis qu'un signe se pose franchement sur le début de la mesure.
 */
/**
 * LA MAISON DE REPRISE (« 1re fois », « 2e fois ») — le crochet horizontal au-dessus de la mesure.
 *
 * TRACÉE MESURE PAR MESURE, jamais d'un seul trait sur toute la maison. Une maison couvre souvent
 * plusieurs mesures, et ces mesures peuvent se retrouver sur deux systèmes différents : un tracé
 * global devrait alors savoir où la ligne se coupe, et rouvrir un crochet au début du système
 * suivant. En traçant chaque mesure pour elle-même, la coupure se fait toute seule — chaque système
 * dessine ce qu'il porte, et rien d'autre.
 *
 * LES DEUX CROCHETS DESCENDANTS marquent les BORDS de la maison, pas ceux de la mesure : celui de
 * gauche n'apparaît que si la mesure précédente ne porte pas la même maison, celui de droite que si
 * la suivante ne la porte pas. Au milieu d'une maison de quatre mesures, on ne voit donc qu'un trait
 * continu — exactement ce que grave une partition.
 *
 * LE NUMÉRO suit le crochet de gauche, et lui seul : « 1. » se lit une fois, au début de la maison.
 */
function poserMaison(out, partition, m, x, xFin, y, S) {
    const volta = m.ref.volta;
    if (!volta?.length) return;
    // LES VOISINES SE LISENT DANS LA PARTITION, pas dans le système : une maison peut commencer à la
    // dernière mesure d'une ligne et finir à la première de la suivante, et c'est bien le voisinage
    // MUSICAL qui décide où se ferme le crochet, pas la mise en page.
    const memeMaison = (autre) => {
        const v = autre?.volta;
        return !!v?.length && v.length === volta.length && v.every((n, i) => n === volta[i]);
    };
    const ouvre = !memeMaison(partition.mesures[m.index - 1]);
    const ferme = !memeMaison(partition.mesures[m.index + 1]);
    const epaisseur = Math.max(1, S * 0.16);
    const hauteurCrochet = S * 1.1;
    out.push(rect(x, y, Math.max(0, xFin - x), epaisseur));
    if (ouvre) out.push(rect(x, y, epaisseur, hauteurCrochet));
    if (ferme) out.push(rect(xFin - epaisseur, y, epaisseur, hauteurCrochet));
    if (ouvre) {
        out.push(texte(x + S * 0.45, y + S * 1.15, volta.join('.') + '.', {
            taille: S * 1.15, police: 'sans-serif', poids: '700', ancre: 'debut',
        }));
    }
}

function poserRepere(out, mesure, x, xFin, y, S) {
    const def = REPERES[mesure.repere];
    if (!def) return;
    // Les deux SIGNES sont dessinés à 1,25 S : à l'échelle de la portée, ils doivent se reconnaître
    // d'un coup d'œil comme une cible de renvoi, pas se deviner. Mesuré à 0,9 S d'abord — illisible.
    if (def.symbole === 'segno') { tracerSegno(out, x + S * 1.3, y, S * 1.25); return; }
    if (def.symbole === 'coda') { tracerCoda(out, x + S * 1.3, y, S * 1.25); return; }
    // Les INSTRUCTIONS se calent à DROITE de la mesure : « D.C. » ou « Fine » se lisent après ce qui
    // les précède, jamais avant — c'est l'ordre dans lequel on joue.
    out.push(texte(xFin - S * 0.4, y + S * 0.55, def.texte, {
        taille: S * 1.75, police: 'serif', poids: '700', italique: true, ancre: 'fin',
    }));
}

/**
 * DÉCALAGE HORIZONTAL qui centre le bloc de musique dans la page.
 *
 * Retour utilisateur : « la portée doit être centrée horizontalement (attention, sur téléphone elle
 * doit rester à gauche) ». La largeur des mesures est FIXÉE par leur signature (voir LARGEUR_PAR_NOIRE)
 * et la justification par étirement n'existe plus (voir l'étape 3) : une page plus large que sa
 * musique laissait donc tout le blanc à DROITE, la portée collée à la marge gauche — ce que montrait
 * la capture, avec la moitié droite du papier vide.
 *
 * UN SEUL décalage pour tous les systèmes, calculé sur le PLUS LARGE d'entre eux, et jamais un
 * centrage ligne par ligne : dans une partition gravée, toutes les portées d'une page partagent la
 * même marge gauche. Les centrer chacune sur sa propre largeur ferait zigzaguer leurs débuts d'un
 * système à l'autre, et le regard perdrait le repère vertical qui lui sert à descendre la page.
 *
 * Ne se déclenche que sur demande (`geo.centrer`) : sur téléphone la portée reste à gauche, et le
 * PDF garde sa marge gauche de document imprimé.
 */
function decalageDeCentrage(systemes, geo, S) {
    if (!geo.centrer) return 0;
    const largeurBloc = Math.max(0, ...systemes.map(sys =>
        sys.mesures.reduce((t, m) => t + m.enTete + m.largeurNotes + 1.4 * S, 0)));
    // Centré sur la PAGE, et non dans la largeur utile (page moins les deux marges) : les marges
    // gauche et droite sont inégales (34 contre 22 — l'accolade et le « TAB » vertical logent à
    // gauche, voir GEO_DEFAUT), si bien qu'un centrage dans la largeur utile décalait l'encre de 6px
    // du vrai centre. Six pixels invisibles en soi, mais le TITRE se pose exactement sur
    // `largeurPage / 2` (voir poserEnTete) : il ne se serait plus trouvé à l'aplomb du milieu de sa
    // propre portée, et c'est ce genre de désalignement qu'on voit sans savoir le nommer.
    // `xDebut` valant `margeGauche + decalage`, on retire la marge pour viser le centre exact ; le
    // plancher à zéro rend sa marge gauche normale à une musique plus large que sa page.
    return Math.max(0, (geo.largeurPage - largeurBloc) / 2 - geo.margeGauche);
}

/**
 * Titre, sous-titre, artiste centrés, puis l'indication de tempo à gauche.
 *
 * Les trois lignes de titre sont facultatives et le bloc se resserre quand elles manquent : une
 * partition sans artiste ne doit pas garder un blanc à sa place. Renvoie l'ordonnée où le premier
 * système peut commencer.
 */
function poserEnTete(out, partition, geo, y) {
    const S = geo.S;
    const centre = geo.largeurPage / 2;
    const meta = partition.meta || {};
    // `E` : l'échelle du bloc de titre (voir GEO_DEFAUT#echelleEnTete). Elle multiplie les tailles
    // ET les avances verticales du bloc, jamais la musique qui suit — le tempo, la tonalité et les
    // portées gardent leurs proportions de gravure quoi qu'on fasse du titre.
    const E = geo.echelleEnTete ?? 1;
    // Sans titre ni artiste à imprimer, la marge du haut de ce bloc n'a plus de raison d'être.
    const titres = geo.avecTitres !== false;
    let yy = y + (titres ? S * 2.6 * E : 0);
    // UN TITRE LONG PASSE À LA LIGNE : centré sur la page et jamais coupé, il sortait des deux côtés, à l'écran comme au PDF.
    const largeurTitres = geo.largeurPage - 2 * Math.min(geo.margeDroite, geo.margeGauche) * 0.8;
    const poserLignes = (contenu, taille, descente, avance, options) => {
        let lignes = couperTexte(contenu, taille, largeurTitres);
        // Plus de trois lignes (un très long titre au téléphone) : en plus petit, pour ne pas prendre tout l'écran.
        if (lignes.length > 3) { taille *= 0.7; lignes = couperTexte(contenu, taille, largeurTitres); }
        lignes.forEach((l, i) => out.push(texte(centre, yy + descente + i * taille * 1.12, l, { taille, ...options })));
        yy += avance + Math.max(0, lignes.length - 1) * taille * 1.12;
    };

    // LES TROIS LIGNES SE MODIFIENT D'UN CLIC, là où elles s'affichent (retour utilisateur : « on
    // risque de se perdre pour savoir comment changer le titre [...] permets-moi de modifier titre /
    // sous-titre / artiste au niveau du titre au-dessus de la portée directement »). La `classe` est
    // tout ce que le moteur fournit : elle donne à l'interface une prise sur le texte rendu (voir
    // main.js#ouvrirEditeurEnTete), et le moteur n'en sait pas plus — il ne connaît ni clic ni DOM.
    if (titres && meta.titre) {
        poserLignes(meta.titre, S * 3.1 * E, S * 2.1 * E, S * 3.6 * E, { police: 'serif', poids: '700', classe: 'en-tete-champ en-tete-titre' });
    } else if (titres && geo.enTeteEditable) {
        // TITRE VIDE : un fantôme cliquable, à l'écran SEULEMENT. Sans lui, effacer son titre
        // supprimerait du même coup le seul endroit où le retaper — un cul-de-sac dont on ne sort
        // plus que par les Réglages, ce qui est exactement le détour que ce clic vient supprimer.
        // Absent du PDF (`enTeteEditable` n'y est pas posé) : un document imprimé n'a pas de champ
        // à remplir, et le bloc de titre y retrouve sa hauteur exacte, resserrée sur ce qui existe.
        out.push(texte(centre, yy + S * 2.1 * E, 'Titre', { taille: S * 3.1 * E, police: 'serif', poids: '700', couleur: 'discret', classe: 'en-tete-champ en-tete-titre en-tete-vide' }));
        yy += S * 3.6 * E;
    }
    if (titres && meta.sousTitre) {
        poserLignes(meta.sousTitre, S * 1.6 * E, S * 1.1 * E, S * 2.1 * E, { police: 'serif', poids: '500', classe: 'en-tete-champ en-tete-sous-titre' });
    }
    if (titres && meta.artiste) {
        poserLignes(meta.artiste, S * 1.75 * E, S * 1.15 * E, S * 2.3 * E, { police: 'serif', poids: '700', classe: 'en-tete-champ en-tete-artiste' });
    }

    // Indication de tempo : la FIGURE de note plutôt que le mot « noire ». C'est la notation
    // universelle, lisible sans traduction, et elle dit du même coup quelle figure vaut le battement.
    if (meta.tempo && geo.avecTempo !== false) {
        // La figure du tempo est un glyphe à part entière de Bravura (tête ET hampe d'un seul tenant),
        // et non une tête à laquelle on ajouterait un trait : ses proportions sont celles d'une note
        // d'indication métronomique, plus ramassée qu'une note de portée.
        // ATTENTION À L'ÉCHELLE : l'argument d'un glyphe est une TAILLE D'INTERLIGNE, pas un facteur.
        const ech = S * 0.95;
        const xt = geo.margeGauche + S * 0.7;
        const yt = yy + S * 2.4;
        const figure = uniteTempo(meta), corps = G.NOIRE_TEMPO;
        let finFigure = xt + G.largeurDe(corps) * ech;
        if (figure.valeur === 2) {          // la tête évidée d'une blanche, sous la même hampe
            out.push(glyphe(G.TETE_BLANCHE, xt + 0.664 * ech, yt, ech * 1.12));
            out.push(ligne(finFigure - 0.06 * ech, yt - 0.18 * ech, finFigure - 0.06 * ech, yt - G.HAUTEUR_TEMPO * ech, 0.12 * ech));
        } else out.push(glyphe(corps, xt, yt, ech));
        if (figure.valeur === 8) {          // le crochet au bout de la hampe de la noire
            out.push(glyphe(G.crochet(1, -1), finFigure - 0.12 * ech, yt - G.HAUTEUR_TEMPO * ech, ech * 0.8));
            finFigure += S * 0.75;
        }
        if (figure.points) { out.push(glyphe(G.POINT, finFigure + S * 0.45, yt, ech)); finFigure += S * 0.6; }
        const apresFigure = finFigure + S * 0.4;
        const battement = `= ${tempoAffiche(meta)}`;
        out.push(texte(apresFigure, yt + S * 0.3, battement, {
            taille: S * 1.7, police: 'serif', poids: '700', ancre: 'debut',
        }));
        // Où la ligne d'indications peut continuer. La largeur du texte est APPROCHÉE (0,52 em par
        // caractère en Times gras) : le moteur ne mesure pas de texte — il n'a ni canvas ni DOM, et
        // c'est ce qui lui permet de servir l'écran ET le PDF sans les départager. Une approximation
        // généreuse suffit : elle ne sert qu'à espacer des mentions, pas à aligner quoi que ce soit.
        let xSuite = apresFigure + battement.length * S * 1.7 * 0.52;
        // LA TONALITÉ, à côté du tempo (retour utilisateur : « j'aimerais voir la tonalité du morceau
        // à côté de l'indication de tempo au-dessus de la portée »). Elle est DÉJÀ sur la portée, en
        // altérations à la clé — mais une armure ne dit pas si le morceau est en do majeur ou en la
        // mineur : les deux portent exactement les mêmes altérations, aucune. C'est précisément la
        // distinction que le nom apporte, et la raison pour laquelle TabHub liste des TONALITÉS
        // plutôt que des armures dans sa barre d'outils (voir ui/toolbar.js, selTonalite).
        //
        // Celle de la PREMIÈRE mesure : c'est la tonalité du morceau. Un changement en cours de route
        // se lit à son armure, là où il se produit — l'annoncer en tête serait faux pour tout ce qui
        // précède. `partition` est passée entière ici (et non la seule `meta`) : armure et mode
        // s'héritent de mesure en mesure, seules armureEffective/modeEffectif savent les résoudre.
        if (partition.mesures?.length) {
            const t = tonaliteDe(armureEffective(partition, 0), modeEffectif(partition, 0));
            // `nomLong` (« C majeur ») et non `nom` (« CM ») : voir TONALITES dans model/theory.js.
            const xTonalite = xSuite + S * 1.1;
            out.push(texte(xTonalite, yt + S * 0.3, t.nomLong, {
                taille: S * 1.7, police: 'serif', poids: '500', ancre: 'debut',
            }));
            xSuite = xTonalite + t.nomLong.length * S * 1.7 * 0.52;
        }
        // LE TERNAIRE SE DÉCLARE LÀ, au bout de la ligne des indications : tempo, tonalité, puis
        // la façon de lire les croches. Les trois disent comment jouer ce qui suit, et se lisent
        // d'un seul balayage — un signe posé ailleurs demanderait de le chercher.
        if (meta.ternaire) poserIndicationTernaire(out, xSuite + S * 1.4, yt - S * 0.15, S);
        yy += S * 3.2;
    } else if (meta.ternaire) {
        // SANS TEMPO, l'indication tient sa ligne seule : le ternaire ne dépend pas d'un battement
        // chiffré, et une partition sans tempo se lit tout aussi ternaire.
        poserIndicationTernaire(out, geo.margeGauche + S * 0.7, yy + S * 2.25, S);
        yy += S * 3.2;
    }
    return yy + S * 0.4;
}

/**
 * Indication de RYTHME TERNAIRE : deux croches ligaturées « = » un triolet noire + croche.
 *
 * C'est la convention universelle du jazz, du blues et de la plupart des musiques populaires : on
 * ÉCRIT des croches droites — bien plus lisibles, et c'est tout l'intérêt — et cette indication dit
 * une fois pour toutes qu'elles se JOUENT longue-brève, deux tiers du temps puis un tiers. Sans
 * elle, il faudrait porter un triolet sur chaque temps : la partition devient illisible, et le
 * moindre remaniement oblige à recompter toutes les divisions à la main.
 *
 * Elle est GRAVÉE — têtes, hampes, ligature, crochet et chiffre de n-olet, les mêmes signes que la
 * musique en dessous — et non écrite en caractères Unicode. Trois raisons, dans cet ordre :
 *   1. le signe n'existe pas en un caractère : ni « deux croches ligaturées », ni « triolet » ;
 *   2. aucune police de texte ne dessine de ligature ni de crochet de n-olet ;
 *   3. le PDF reçoit exactement le même tracé que l'écran, sans police à embarquer — c'est la raison
 *      d'être de l'extraction des contours (voir outils/generer-glyphes.py).
 *
 * L'ÉCHELLE est celle d'une mention secondaire de gravure imprimée : un peu plus de la moitié de
 * l'interligne de la portée. Le repère `yBase` est le CENTRE des têtes de note, comme l'origine du
 * glyphe de tête (voir glyphs.js) — la hampe sort du flanc de la tête, à mi-hauteur, et tout le
 * reste du signe se mesure depuis là. Renvoie la largeur occupée, pour que l'appelant sache où
 * continuer sa ligne d'indications.
 */
function poserIndicationTernaire(out, x, yBase, S) {
    const ech = S * 0.58;
    const demi = G.largeurDe(G.TETE_NOIRE) / 2;              // demi-largeur d'une tête, en interlignes
    const epHampe = G.EPAISSEURS.hampe * ech;
    const xHampe = (xc) => xc + (demi - G.EPAISSEURS.hampe / 2) * ech;   // hampe montante : flanc droit
    const HAMPE = 3.0;                                        // longueur de hampe, en interlignes
    const yBout = yBase - HAMPE * ech;
    // Les deux paires n'ont pas le même écartement : celle de droite doit loger le crochet de n-olet
    // ET son chiffre entre ses deux hampes, là où celle de gauche n'a qu'une ligature à porter.
    const ECART_PAIRE = 1.75, ECART_NOLET = 2.7;

    const tete = (xc) => out.push(glyphe(G.TETE_NOIRE, xc, yBase, ech));
    const hampe = (xc) => {
        const xh = xHampe(xc);
        out.push(ligne(xh, yBase, xh, yBout, epHampe));
        return xh;
    };

    // --- Membre de gauche : deux croches ligaturées ------------------------------------------------
    const g1 = x + demi * ech;
    const g2 = g1 + ECART_PAIRE * ech;
    tete(g1); tete(g2);
    const xg1 = hampe(g1), xg2 = hampe(g2);
    // La ligature descend depuis le bout des hampes, comme dans poserHampes (hampe montante : le
    // rectangle s'épaissit vers le BAS, jamais au-delà du bout de la hampe).
    const epLigature = G.EPAISSEURS.ligature * ech;
    out.push(poly([[xg1, yBout], [xg2, yBout], [xg2, yBout + epLigature], [xg1, yBout + epLigature]]));

    // --- Le signe « égale » ------------------------------------------------------------------------
    // Le seul caractère de texte du signe, et le seul qui puisse l'être : « = » se dessine
    // identiquement dans toutes les polices à empattements, contrairement aux figures de note.
    const xEgal = g2 + (demi + 1.15) * ech;
    out.push(texte(xEgal, yBase + 0.52 * ech, '=', {
        taille: ech * 2.3, police: 'serif', poids: '700', ancre: 'milieu',
    }));

    // --- Membre de droite : triolet noire + croche -------------------------------------------------
    const d1 = xEgal + (1.15 + demi) * ech;
    const d2 = d1 + ECART_NOLET * ech;
    tete(d1); tete(d2);
    const xd1 = hampe(d1), xd2 = hampe(d2);
    // Le crochet de croche s'ancre par le HAUT de son dessin, au bout de la hampe (voir poserHampes) :
    // c'est l'ancrage SMuFL, et il fait tomber la courbe du bon côté sans calcul.
    out.push(glyphe(G.crochet(1, -1), xd2 - (G.EPAISSEURS.hampe / 2) * ech, yBout, ech));

    // Le crochet de n-olet ET son chiffre : ici le groupe n'est PAS ligaturé (une noire n'a pas de
    // ligature), donc le crochet est indispensable — c'est lui seul qui dit sur quoi porte le « 3 ».
    // Mêmes proportions que poserNolets, à l'échelle de l'indication.
    const yNolet = yBout - 0.95 * ech;
    const trois = G.CHIFFRES_NOLET[3];
    out.push(glyphe(trois, (xd1 + xd2) / 2, yNolet, ech));
    const patte = 0.55 * ech, marge = 0.78 * ech, epTrait = G.EPAISSEURS.liaison * ech;
    const milieu = (xd1 + xd2) / 2;
    out.push(ligne(xd1, yNolet + patte, xd1, yNolet, epTrait));
    out.push(ligne(xd1, yNolet, milieu - marge, yNolet, epTrait));
    out.push(ligne(milieu + marge, yNolet, xd2, yNolet, epTrait));
    out.push(ligne(xd2, yNolet, xd2, yNolet + patte, epTrait));

    return (d2 + demi * ech) - x;
}

// ---------------------------------------------------------------------------------------------
// Éléments de système
// ---------------------------------------------------------------------------------------------

function poserLignesSysteme(out, x1, x2, yPortee, yTab, S, ST, cordes, avecPortee = true) {
    if (avecPortee) for (let i = 0; i < 5; i++) out.push(ligne(x1, yPortee + i * S, x2, yPortee + i * S, G.EPAISSEURS.ligneePortee * S));
    for (let i = 0; i < cordes; i++) out.push(ligne(x1, yTab + i * ST, x2, yTab + i * ST, G.EPAISSEURS.ligneePortee * S));
}

/** Accolade droite reliant portée et tablature : elle dit qu'on lit les deux ENSEMBLE. */
function poserAccolade(out, x, yHaut, yBas, S) {
    const e = 0.42 * S, d = 0.55 * S;
    out.push(rect(x - d - e, yHaut, e, yBas - yHaut));
    out.push(rect(x - d - e, yHaut, d + e, 0.36 * S));
    out.push(rect(x - d - e, yBas - 0.36 * S, d + e, 0.36 * S));
    out.push(ligne(x, yHaut, x, yBas, G.EPAISSEURS.barreMesure * S));
}

/**
 * Clé de tablature — le glyphe SMuFL officiel, à la place de trois lettres empilées.
 *
 * Bravura en dessine un « TAB » vertical conçu pour ENJAMBER la portée de tablature, avec les
 * proportions et l'inclinaison des éditions gravées. Trois caractères d'une police de labeur posés
 * l'un sur l'autre, comme dans une version antérieure, se lisaient comme un mot écrit à la verticale,
 * pas comme une clé.
 */
/** Échelle et largeur RÉELLES (glyphe étiré à la hauteur de la TAB) — voir poserCleTab et
 * largeurEnTete, qui doivent s'accorder sur le MÊME calcul plutôt que le deviner chacune à part. */
function echelleCleTab(ST, cordes) {
    const hauteur = (cordes - 1) * ST;
    const g = G.cleTabPour(cordes);
    return hauteur / (G.boiteDe(g).bas - G.boiteDe(g).haut);
}
function largeurCleTab(ST, cordes) {
    return G.largeurDe(G.cleTabPour(cordes)) * echelleCleTab(ST, cordes);
}

function poserCleTab(out, x, yTab, ST, cordes) {
    const hauteur = (cordes - 1) * ST;
    const g = G.cleTabPour(cordes);
    // Le glyphe est dessiné pour une portée standard : on l'étire à la hauteur RÉELLE de la
    // tablature, qui dépend du nombre de cordes et de l'espacement choisi. Exactement à cette
    // hauteur, sans marge : la clé de tablature ENJAMBE la portée, elle n'en déborde pas.
    out.push(glyphe(g, x + 0.5 * ST, yTab + hauteur / 2, echelleCleTab(ST, cordes)));
}

// ---------------------------------------------------------------------------------------------
// Une mesure
// ---------------------------------------------------------------------------------------------

function poserMesure(out, ancrages, partition, m, ctx) {
    const { yPortee, yTab, yAnnotation, yAccords, yRepere, S, ST, cordes, clef, geo, facteur, avecPortee = true } = ctx;
    const hauteurTab = (cordes - 1) * ST;
    let x = ctx.x;
    const xDebutMesure = x;

    // Une voix qui ne totalise pas la capacité de la mesure (trop ou pas assez, voir l'étape 1) est
    // signalée par un fond teinté couvrant portée ET tablature — visible au premier coup d'œil,
    // SOUS la notation (posé en premier) pour ne rien masquer. Absent du PDF (voir GEO_DEFAUT).
    // `yPortee`/`yTab` couvrent déjà toute la zone réservée quel que soit le mode (voir mettreEnPage) :
    // rien à adapter ici pour le mode TAB seule.
    if (m.invalide && geo.avertirErreurs !== false) {
        out.push(rect(xDebutMesure, yPortee, ctx.finMesure - xDebutMesure, (yTab + hauteurTab) - yPortee, 'avertissement'));
    }

    // Barre de reprise ouvrante — épaisse puis fine, puis les deux points. Le TRACÉ SUR LA PORTÉE
    // n'a de sens que si elle existe (avecPortee) ; celui sur la TAB reste, lui, toujours dessiné.
    if (m.ref.repriseDebut) {
        if (avecPortee) out.push(rect(x, yPortee, G.EPAISSEURS.barreEpaisse * S, 4 * S));
        out.push(rect(x, yTab, G.EPAISSEURS.barreEpaisse * S, hauteurTab));
        const xf = x + G.EPAISSEURS.barreEpaisse * S + 0.32 * S;
        if (avecPortee) {
            out.push(ligne(xf, yPortee, xf, yPortee + 4 * S, G.EPAISSEURS.barreMesure * S));
            out.push(glyphe(G.POINT, xf + 0.55 * S, yPortee + 1.5 * S, S));
            out.push(glyphe(G.POINT, xf + 0.55 * S, yPortee + 2.5 * S, S));
        }
        out.push(ligne(xf, yTab, xf, yTab + hauteurTab, G.EPAISSEURS.barreMesure * S));
        const xp = xf + 0.55 * S;
        x = xp + 0.9 * S;
    }

    // Clé. L'ancrage SMuFL place l'origine au bord GAUCHE, sur la ligne que la clé désigne — le
    // centre de la spirale pour une clé de sol. Les variantes « 8vb » portent leur petit 8 dans le
    // glyphe même : guitare et basse sonnent une octave plus bas, et Bravura dessine ce 8 à sa place
    // exacte, mieux qu'un chiffre posé à la main sous la clé.
    if (m.besoins.clef) {
        out.push(glyphe(clef.glyphe, x + 0.45 * S, yPortee + clef.ligne * S, S));
        x += (G.largeurDe(clef.glyphe) + 0.9) * S;
    }
    // Sans portée : RIEN à dessiner ici (la clé de TAB se dessine une fois par système, voir
    // poserCleTab plus haut) — seulement laisser filer `x` de la même largeur que largeurEnTete en
    // a réservée, pour que la signature ci-dessous ne vienne pas s'y superposer.
    if (m.besoins.cleTab) x += largeurCleTab(ST, cordes) + 0.9 * S;

    // Armure
    if (m.besoins.armure && m.armure !== 0) {
        const alt = m.armure > 0 ? G.DIESE : G.BEMOL;
        const avance = (G.largeurDe(alt) + 0.08) * S;
        positionsArmure(m.armure, clef).forEach(pas => {
            out.push(glyphe(alt, x, yDeLaPosition(pas, yPortee, S, clef), S));
            x += avance;
        });
        x += 0.5 * S;
    }

    // Signature rythmique, en chiffres de Bravura plutôt qu'en texte gras d'une police de labeur.
    // Ces chiffres-là sont dessinés pour la musique : hauteur exactement deux interlignes, centrés
    // verticalement sur leur ligne. Avec du texte, la taille devait être devinée et retouchée à
    // chaque changement d'échelle — et « 12 » ne s'alignait pas sur « 8 ».
    if (m.besoins.signature) {
        const haut = G.chiffresDe(m.signature.battements);
        const bas = G.chiffresDe(m.signature.unite);
        const largeur = Math.max(haut.largeur, bas.largeur);
        const poserSuite = (suite, y) => {
            let cx = x + 0.45 * S + ((largeur - suite.largeur) / 2) * S;
            for (const g of suite.glyphes) {
                cx += (G.largeurDe(g) / 2) * S;
                out.push(glyphe(g, cx, y, S));
                cx += (G.largeurDe(g) / 2) * S;
            }
        };
        if (avecPortee) {
            poserSuite(haut, yPortee + 1 * S);   // centré entre la ligne du haut et la médiane
            poserSuite(bas, yPortee + 3 * S);    // centré entre la médiane et la ligne du bas
        } else {
            // TAB seule (retour utilisateur : « on voit encore la signature rythmique [...] à
            // placer sur la ligne de TAB ») : la portée a disparu, la signature reste pourtant
            // ancrée à SA hauteur — flottante dans l'espace qu'elle occupait encore. Recentrée ici
            // sur la TAB elle-même, même convention que poserCleTab (proportionnelle à sa hauteur
            // réelle, donc juste aussi pour 4 cordes que pour 6) : chiffre du haut au quart
            // supérieur, chiffre du bas au quart inférieur — la même disposition « à cheval sur le
            // milieu » que sur une portée, juste rapportée à la TAB.
            poserSuite(haut, yTab + hauteurTab * 0.25);
            poserSuite(bas, yTab + hauteurTab * 0.75);
        }
        x += (largeur + 0.9) * S;
    }
    if (m.enTete - m.elargie > 0) x += 1.5 * S;   // la respiration comptée par largeurEnTete

    // Numéro de mesure, au-dessus de la portée, à l'aplomb du début de la mesure. `null` pour une
    // LEVÉE, qui n'en porte pas (voir numeroDeMesure) : c'est la convention de la gravure, et elle
    // fait que « mesure 12 » désigne la même mesure ici que dans n'importe quelle édition imprimée.
    const numero = numeroAEcrire(partition, m, ctx);
    let texteNumero = null;
    if (numero != null) {
        texteNumero = texte(x + 0.2 * S, yPortee - 1.6 * S, String(numero), {
            taille: S * 1.05, police: 'sans-serif', poids: '600', ancre: 'debut', couleur: 'discret',
        });
        out.push(texteNumero);
    }

    // DE COMBIEN LA MESURE DÉBORDE (ou de combien il lui manque), à l'autre bout de la même ligne.
    //
    // Le fond teinté dit qu'il y a un problème ; ce chiffre dit LEQUEL, et c'est ce qui manquait.
    // Sans lui, une mesure signalée n'apprend rien d'autre que « quelque chose ne va pas », et il
    // faut aller poser le curseur dedans pour lire l'écart dans la barre de sélection. MuseScore
    // grave un « + » ou un « − » au même endroit, sans le chiffre ; on donne le chiffre, parce que
    // c'est lui qui dit s'il faut absorber une croche ou trois temps.
    //
    // À DROITE, ancré sur la fin de la mesure : le numéro de mesure et l'annotation de section sont
    // tous deux ancrés à GAUCHE, et rien ne garantit leur largeur. Deux étiquettes qui se
    // rapprochent l'une de l'autre depuis des bords opposés ne se chevauchent que dans une mesure
    // assez étroite pour être déjà illisible.
    //
    // ABSENT DU PDF, comme le fond teinté (voir GEO_DEFAUT.avertirErreurs) : une partition imprimée
    // ne porte pas les avertissements de son éditeur.
    if (m.ecart && geo.avertirErreurs !== false) {
        out.push(texte(ctx.finMesure - 0.3 * S, yPortee - 1.6 * S, libelleEcart(m.ecart), {
            taille: S * 1.05, police: 'sans-serif', poids: '700', ancre: 'fin', couleur: 'dette',
        }));
    }

    // Annotation de section (« Couplet 1 », « Refrain »…) — encre pleine et nettement plus grande
    // que le numéro de mesure juste en dessous : c'est elle qu'on doit repérer d'un coup d'œil en
    // parcourant la partition, le numéro de mesure ne sert qu'une fois qu'on a déjà localisé l'endroit.
    // `yAnnotation` n'est calculé par mettreEnPage QUE pour un système qui a réservé la bande
    // correspondante — jamais posé sur un système qui n'a aucune mesure annotée.
    if (m.ref.annotation) {
        const place = ctx.places?.get(m.ref);
        ctx.releve?.annotations?.push({ ref: m.ref, x: x + 0.2 * S, largeur: largeurTexte(m.ref.annotation, S * 1.5, 'sans-serif') });
        out.push(texte(place?.x ?? x + 0.2 * S, yAnnotation - (place?.rang || 0) * HAUTEUR_ANNOTATION * S, m.ref.annotation, {
            taille: S * 1.5, police: 'sans-serif', poids: '700', ancre: 'debut', couleur: 'encre', bande: true,
        }));
    }
    const debutMusique = out.length;

    // --- Les COLONNES : une abscisse par instant, PARTAGÉE par toutes les voix -------------------
    // C'est ce qui aligne verticalement une mélodie et une basse tenue qui n'ont pas le même rythme :
    // les deux lisent leur position dans la MÊME suite d'abscisses (voir calculerColonnes), plutôt
    // que d'avancer chacune à son compte — ce qui les ferait dériver l'une de l'autre dès leur
    // premier désaccord rythmique.
    x += m.retrait;   // après le numéro et l'annotation, qui restent à l'aplomb de la barre
    const xColonnes = [];
    { let xx = x; for (const c of m.colonnes) { xColonnes.push(xx); xx += c.largeur * facteur; } }
    const xFinMesureNotes = xColonnes.length ? xColonnes[xColonnes.length - 1] + m.colonnes[m.colonnes.length - 1].largeur * facteur : x;

    /** Index de colonne dont le `debut` correspond au temps `t` (en noires depuis le début de la mesure). */
    // Sentinelle : `m.colonnes.length` (une case AU-DELÀ de la dernière) veut dire « la fin de la
    // mesure », pas « recale-toi sur la dernière colonne existante ». La distinction compte pour la
    // note qui se termine exactement à la fin de la mesure (le cas normal du DERNIER évènement d'une
    // voix) : une première version renvoyait `length - 1`, qui pointe vers la colonne où cette même
    // note COMMENCE — son xFin se retrouvait alors AVANT son xDebut.
    const colonneA = (t) => {
        const cible = Math.round(t * 1e6) / 1e6;
        const i = m.colonnes.findIndex(c => c.debut >= cible - 1e-6);
        return i < 0 ? m.colonnes.length : i;
    };

    // --- Les évènements de CHAQUE VOIX, EN TROIS PASSES -------------------------------------------
    // L'ordre compte, et une première version l'avait manqué : elle dessinait la hampe de chaque note
    // au moment de poser sa tête, PUIS décidait des ligatures — qui imposent au groupe entier un sens
    // commun. Les notes dont le sens changeait se retrouvaient avec DEUX hampes, l'une vers le haut
    // héritée de la première passe, l'autre vers le bas rejoignant la ligature. Le sens d'une hampe
    // n'est pas une propriété de la note : c'est une décision du GROUPE, et elle doit donc être prise
    // avant qu'aucune hampe ne soit tracée.
    //   1. les têtes, altérations, lignes supplémentaires, et toute la tablature ;
    //   2. les groupes de ligature et le sens de hampe commun à chacun ;
    //   3. les hampes, crochets, ligatures et n-olets.
    // Chaque voix mène ces trois passes INDÉPENDAMMENT (ses propres ligatures, ses propres liaisons) —
    // seule l'abscisse de chaque instant leur est commune.
    const nbVoix = m.ref.voix.length;
    const memoire = memoireAlterations(m.armure);   // partagée : une altération vaut pour la MESURE entière, toutes voix confondues
    const toutesPoses = [];
    const notesParPasEtColonne = new Map();          // "iCol:pas" → notes déjà posées là, pour l'évitement de collision

    m.ref.voix.forEach((voixRef, iVoix) => {
        // Sens de hampe imposé : voix 0 vers le haut, voix 1 vers le bas — la convention de gravure
        // pour deux voix sur une même portée. Une seule voix garde la règle AUTOMATIQUE (fondée sur
        // la hauteur), qui reste la bonne règle dans ce cas — imposer un sens fixe à une voix seule
        // produirait des hampes vers le bas sur des mélodies aiguës.
        const sensImpose = nbVoix > 1 ? (iVoix === 0 ? -1 : 1) : null;
        // Les silences de deux voix simultanées se chevauchent s'ils restent tous deux centrés sur la
        // portée : la voix 0 se pousse légèrement au-dessus de la ligne médiane, la voix 1 en dessous.
        const decalageSilence = nbVoix > 1 ? (iVoix === 0 ? -1 : 1) : 0;

        const poses = [];
        let t = 0;
        const pause = pauseDeMesure(voixRef, m, (xColonnes[0] + xFinMesureNotes) / 2);
        voixRef.evenements.forEach((ref, iEvenement) => {
            const duree = dureeEnNoires(ref.duree);
            const iCol = colonneA(t);
            const xDebutEvt = xColonnes[iCol];
            const largeurPremiereColonne = m.colonnes[iCol].largeur * facteur;
            const xNote = xDebutEvt + largeurPremiereColonne * 0.42;
            // xFin s'étend jusqu'à la colonne où cette voix attaque SA note suivante — pas seulement
            // jusqu'à la colonne suivante en général. Une blanche tenue sous des croches réserve ainsi
            // à l'écran (curseur, clic, tête de lecture) tout le temps qu'elle occupe réellement,
            // même si elle n'a, elle, besoin que de la largeur de sa première colonne pour sa tête.
            const iColFin = colonneA(t + duree);
            const xFinEvt = iColFin < xColonnes.length ? xColonnes[iColFin] : xFinMesureNotes;

            const pose = poserEvenement(out, partition, ref, {
                pause: pause == null ? null : iEvenement === 0 ? pause : 0,
                x: xNote, xDebut: xDebutEvt, largeur: largeurPremiereColonne, yPortee, yTab, yAccords, pasAccords: ctx.pasAccords, diagrammes: ctx.diagrammes, S, ST, cordes, clef, memoire, geo,
                sensImpose, decalageSilence, notesParPasEtColonne, cleColonne: iCol, avecPortee,
                releve: ctx.releve, places: ctx.places, echelleChiffres: m.echelleChiffres,
            });
            pose.xFin = xFinEvt;
            poses.push(pose);
            ancrages.evenements.push({
                mesure: m.index, voix: iVoix, evenement: iEvenement, ref,
                x: xNote, xDebut: xDebutEvt, xFin: xFinEvt, yPortee, hauteurTab,
                // `yTab` ABSENT quand il n'y a pas de tablature (`avecTab: false`, voir mettreEnPage) —
                // exactement comme le fait le piano (voir poserMesurePiano, `yTab: undefined`). C'est
                // ce champ que main.js#marquesCurseur interroge pour décider de tracer le trait « sur
                // quelle corde » : le laisser renseigné dessinerait ce trait dans le vide, sous une
                // portée qui n'a pas de corde. `cordes` vaut 0 dans ce cas précis, et seulement
                // celui-là — on s'appuie sur le signal qui existe déjà plutôt que d'en ajouter un.
                ...(cordes > 0 ? { yTab } : {}),
                // Générique entre les deux mises en page (voir son pendant piano dans
                // poserMesurePiano) : bas de la grille de notation, que main.js peut lire pour le
                // curseur/la tête de lecture SANS savoir s'il existe une TAB sous cette portée.
                yBas: yTab + hauteurTab,
            });
            t += duree;
        });

        const groupes = grouperLigatures(poses, m.signature);
        poserHampes(out, poses, groupes, S);
        poserArticulations(out, poses, S);
        poserNolets(out, poses, groupes, S, yPortee, m.signature);
        poserLiaisons(out, poses, S, ST);
        // LA LIAISON QUI FRANCHIT LA BARRE — refermée ici si la mesure précédente en a laissé une,
        // reportée à la suivante si celle-ci en laisse une (voir reporterLiaison).
        reporterLiaison(out, partition, ctx, iVoix, m.index, poses, S, ST, !!ctx.coupeApres);
        toutesPoses.push(poses);
    });
    // APRÈS TOUTES LES VOIX : ces signes cherchent une place libre, il faut donc que tout le reste soit déjà posé.
    if (cordes > 0) toutesPoses.forEach((poses, iVoix) => poserSignesDeJeu(out, poses, {
        S, yTab, depuis: debutMusique,
        dejaCommence: !ctx.premiereDuSysteme && !!dernierEvenement(partition, m.index - 1, iVoix)?.laisserSonner,
        continueApres: !!partition.mesures[m.index + 1]?.voix[iVoix]?.evenements[0]?.laisserSonner,
    }));
    if (texteNumero) degagerNumero(texteNumero, out, debutMusique, ctx.releve, S);
    if (ctx.releve) ctx.releve.haut = Math.min(ctx.releve.haut, etendueVerticale(out, debutMusique).haut);

    // Barre de fin de mesure — SUR LA PORTÉE seulement si elle existe (avecPortee) ; sur la TAB,
    // toujours.
    const xBarre = ctx.finMesure;
    if (m.ref.repriseFin) {
        if (avecPortee) {
            const xp = xBarre - 1.5 * S;
            out.push(glyphe(G.POINT, xp, yPortee + 1.5 * S, S));
            out.push(glyphe(G.POINT, xp, yPortee + 2.5 * S, S));
        }
        const xf = xBarre - 0.75 * S;
        if (avecPortee) out.push(ligne(xf, yPortee, xf, yPortee + 4 * S, G.EPAISSEURS.barreMesure * S));
        out.push(ligne(xf, yTab, xf, yTab + hauteurTab, G.EPAISSEURS.barreMesure * S));
        if (avecPortee) out.push(rect(xBarre - G.EPAISSEURS.barreEpaisse * S - 0.1 * S, yPortee, G.EPAISSEURS.barreEpaisse * S, 4 * S));
        out.push(rect(xBarre - G.EPAISSEURS.barreEpaisse * S - 0.1 * S, yTab, G.EPAISSEURS.barreEpaisse * S, hauteurTab));
    } else if (m.ref.barre === 'finale') {
        // BARRE FINALE : un trait fin doublé d'un trait épais — la fin du morceau.
        const xf = xBarre - G.EPAISSEURS.barreEpaisse * S - 0.6 * S;
        if (avecPortee) {
            out.push(ligne(xf, yPortee, xf, yPortee + 4 * S, G.EPAISSEURS.barreMesure * S));
            out.push(rect(xBarre - G.EPAISSEURS.barreEpaisse * S, yPortee, G.EPAISSEURS.barreEpaisse * S, 4 * S));
        }
        out.push(ligne(xf, yTab, xf, yTab + hauteurTab, G.EPAISSEURS.barreMesure * S));
        out.push(rect(xBarre - G.EPAISSEURS.barreEpaisse * S, yTab, G.EPAISSEURS.barreEpaisse * S, hauteurTab));
    } else if (m.ref.barre === 'double') {
        // DOUBLE BARRE : deux traits fins — une fin de SECTION, pas du morceau.
        const xf = xBarre - 0.55 * S;
        if (avecPortee) {
            out.push(ligne(xf, yPortee, xf, yPortee + 4 * S, G.EPAISSEURS.barreMesure * S));
            out.push(ligne(xBarre, yPortee, xBarre, yPortee + 4 * S, G.EPAISSEURS.barreMesure * S));
        }
        out.push(ligne(xf, yTab, xf, yTab + hauteurTab, G.EPAISSEURS.barreMesure * S));
        out.push(ligne(xBarre, yTab, xBarre, yTab + hauteurTab, G.EPAISSEURS.barreMesure * S));
    } else {
        if (avecPortee) out.push(ligne(xBarre, yPortee, xBarre, yPortee + 4 * S, G.EPAISSEURS.barreMesure * S));
        out.push(ligne(xBarre, yTab, xBarre, yTab + hauteurTab, G.EPAISSEURS.barreMesure * S));
    }

    // REPÈRE DE NAVIGATION (Segno, Coda, D.C., D.S., al Coda, Fine) — voir poserRepere. Posé APRÈS
    // les barres pour qu'il se dessine par-dessus si les deux se croisaient, jamais dessous.
    poserRepere(out, m.ref, xDebutMesure, xBarre, yRepere ?? (yPortee - HAUTEUR_REPERE * S), S);
    poserMaison(out, partition, m, xDebutMesure, xBarre, yRepere ?? (yPortee - HAUTEUR_REPERE * S), S);

    ancrages.mesures.push({
        index: m.index, x: xDebutMesure, xFin: xBarre, yPortee, yTab, hauteurTab, systeme: ctx.iSys,
        // `capacite`/`largeurNotes` : exposés pour que qui lit l'ancrage (bancs d'essai, futures
        // fonctionnalités comme la boucle de lecture) puisse vérifier la largeur FIXE par signature
        // sans redupliquer le calcul de l'étape 1 de mettreEnPage.
        capacite: m.capacite, largeurNotes: m.largeurNotes,
    });
    return xBarre;
}

const dernierEvenement = (partition, iMesure, iVoix) => partition.mesures[iMesure]?.voix[iVoix]?.evenements.slice(-1)[0];

/**
 * VIBRATO, TAPPING ET « LAISSER SONNER », au-dessus de la tablature : là où les éditions imprimées et Guitar Pro les mettent, une seule
 * fois pour la portée et la tablature à la fois. Chacun prend la première place libre au-dessus de sa note.
 *
 * « Laisser sonner » se dit une fois, puis un pointillé court jusqu'à la dernière note concernée : le mot répété à chaque mesure
 * couvrirait la page. Il revient en tête de ligne, où l'œil n'a plus le début sous les yeux.
 */
function poserSignesDeJeu(out, poses, { S, yTab, depuis, dejaCommence, continueApres }) {
    const yBas = yTab - 0.75 * S;
    for (const p of poses) {
        if (p.notes.some(n => n.note.tapping)) {
            const y = placeLibreAuDessus(out, depuis, p.x - 0.5 * S, p.x + 0.5 * S, yBas, 0.9 * S, S);
            out.push(texte(p.x, y, 'T', { taille: S * 1.15, police: 'serif', poids: '700' }));
        }
        if (p.notes.some(n => n.note.vibrato)) {
            const xA = p.x - 0.4 * S, xB = Math.max(xA + 2 * S, Math.min(p.xFin - 0.5 * S, xA + 7 * S));
            const y = placeLibreAuDessus(out, depuis, xA, xB, yBas, 0.6 * S, S) - 0.3 * S;
            out.push(courbe(onde(xA, xB, y, 0.22 * S, 1.1 * S, false), 0.17 * S));
        }
    }
    // PALM MUTE : « P.M. », puis un pointillé sur toute la plage qui le porte (un P.M. par note serait illisible). AU-DESSUS DE LA TABLATURE, comme dans les
    // éditions imprimées : posé au-dessus de sa note, il était barré par une corde dès qu'elle était grave, donc presque toujours (27/12).
    for (let i = 0; i < poses.length; i++) {
        if (!poses[i].ref.palmMute) continue;
        let j = i;
        while (j + 1 < poses.length && poses[j + 1].ref.palmMute) j++;
        const xA = poses[i].x - 0.5 * S, fin = poses[j].x + 0.6 * S, xB = j > i ? Math.max(fin, xA + 2.9 * S) : xA + 2.2 * S;
        const y = placeLibreAuDessus(out, depuis, xA, xB, yBas, 0.95 * S, S);
        out.push(texte(xA, y, 'P.M.', { taille: S * 1.05, police: 'serif', italique: true, poids: '600', ancre: 'debut' }));
        if (j > i) out.push({ ...ligne(xA + 2.4 * S, y - 0.3 * S, xB, y - 0.3 * S, G.EPAISSEURS.liaison * S), pointille: [2.2, 2.2] });
        i = j;
    }
    for (let i = 0; i < poses.length; i++) {
        if (!poses[i].ref.laisserSonner) continue;
        let j = i;
        while (j + 1 < poses.length && poses[j + 1].ref.laisserSonner) j++;
        const suite = i === 0 && dejaCommence, file = j === poses.length - 1 && continueApres;
        const mot = suite ? 0 : largeurTexte('laisser sonner', S * 1.05) * 0.86;
        const xA = suite ? poses[i].x - 1.4 * S : poses[i].x - 0.5 * S, xB = Math.max(xA + mot + 0.6 * S, file ? poses[j].xFin : poses[j].xFin - 0.6 * S);
        const y = placeLibreAuDessus(out, depuis, xA, xB, yBas, 0.95 * S, S), yTrait = y - 0.3 * S, ep = G.EPAISSEURS.liaison * S;
        if (mot) out.push(texte(xA, y, 'laisser sonner', { taille: S * 1.05, police: 'serif', italique: true, ancre: 'debut' }));
        if (xB > xA + mot + S) out.push({ ...ligne(xA + mot + 0.4 * S, yTrait, xB, yTrait, ep), pointille: [2.2, 2.2] });
        if (!file) out.push(ligne(xB, yTrait, xB, yTrait + 0.55 * S, ep));
        i = j;
    }
}

/** Ordonnée d'une position diatonique sur la portée. Une position = un demi-interligne. */
function yDeLaPosition(pas, yPortee, S, clef) {
    return yPortee + clef.ligne * S - (pas - clef.pasRef) * (S / 2);
}

/**
 * INVERSE de yDeLaPosition — la position diatonique la plus proche d'une ordonnée d'écran, ARRONDIE
 * à la ligne ou à l'interligne le plus proche. C'est elle qui traduit un CLIC direct sur la portée
 * (voir main.js#cibleDepuisClicPiano) en une position exploitable par theory.js#hauteurDepuisPas —
 * exportée pour ça, seule fonction de ce module dont l'édition (hors moteur de mise en page) a besoin.
 */
export function pasDeLaPosition(y, yPortee, S, clef) {
    return clef.pasRef + Math.round((yPortee + clef.ligne * S - y) / (S / 2));
}

// ---------------------------------------------------------------------------------------------
// Un évènement : les chiffres de la tablature, et leur reflet sur la portée
// ---------------------------------------------------------------------------------------------

/**
 * LE NUMÉRO DE MESURE MONTE AU-DESSUS D'UNE NOTE AIGUË. Posé à hauteur fixe, il tombait derrière la tête ou la hampe de la première note
 * (un mi aigu, case 12) et ne se lisait plus. Seuls comptent les tracés qui passent au-dessus de lui.
 */
function degagerNumero(numero, out, depuis, releve, S) {
    const x1 = numero.x - 0.2 * S, x2 = numero.x + (numero.s.length * 0.65 + 0.2) * S;
    // Des plus bas aux plus hauts, ce qui le surplombe : franchir une ligne supplémentaire peut l'amener sur la tête de la note.
    const obstacles = [];
    for (let i = depuis; i < out.length; i++) {
        const p = out[i];
        let g, d;
        if (p.t === 'ligne') { g = Math.min(p.x1, p.x2); d = Math.max(p.x1, p.x2); }
        else if (p.t === 'glyphe') { const b = G.boiteDe(p.traits); g = p.x + b.gauche * p.echelle; d = p.x + b.droite * p.echelle; }
        else if (p.t === 'poly') { g = Math.min(...p.pts.map(q => q[0])); d = Math.max(...p.pts.map(q => q[0])); }
        else continue;
        if (g <= x2 && d >= x1) obstacles.push(etendueVerticale(out, i, i + 1));
    }
    const depart = numero.y;
    for (const o of obstacles.sort((a, b) => b.bas - a.bas)) if (o.haut < numero.y + 0.2 * S && o.bas > numero.y - S) numero.y = o.haut - 0.35 * S;
    if (numero.y !== depart && releve) releve.haut = Math.min(releve.haut, numero.y - 0.9 * S);
}

/**
 * Où poser la PAUSE d'une voix vide, ou `null` si la voix n'est pas vide. Un silence qu'on a découpé soi-même (quatre soupirs) reste tel
 * qu'écrit : on ne remplace que le remplissage d'office d'une mesure neuve, sans quoi raccourcir un silence ne se verrait pas.
 */
function pauseDeMesure(voix, m, xMilieu) {
    const evs = voix.evenements;
    if (m.ref.levee > 0 || evs.some(e => !e.silence && e.notes.length)) return null;
    if (evs.length === 1 && evs[0].duree.valeur === 1 && !evs[0].duree.points) return null;      // déjà une pause : rien à changer
    const neuve = figuresPour(noiresParMesure(m.signature));
    return evs.length === neuve.length && evs.every((e, i) => !e.duree.nolet && e.duree.valeur === neuve[i].valeur && (e.duree.points || 0) === neuve[i].points)
        ? xMilieu : null;
}

function poserEvenement(out, partition, evenement, ctx) {
    const { x, yPortee, yTab, yAccords, S, ST, cordes, clef, memoire, geo, sensImpose = null, decalageSilence = 0, avecPortee = true } = ctx;
    const crochets = crochetsDe(evenement.duree.valeur);
    const estSilence = evenement.silence || evenement.notes.length === 0;

    const pose = {
        ref: evenement, x, crochets, estSilence,
        notes: [], yHampe: null, sensHampe: 1, yTeteExtreme: null,
    };

    // Nom d'accord (« A7 », « E7 »…, voir Évènement#accord) : posé à l'aplomb de CET évènement
    // précis, qu'il soit silencieux ou non (un accord peut très bien continuer de sonner sous un
    // silence de la voix qu'on écrit) — donc AVANT tout retour anticipé plus bas, silence ou TAB
    // seule. `yAccords` n'existe (voir mettreEnPage) que pour un système dont au moins un évènement
    // en porte un ; `ctx.yAccords` reste sinon `undefined` (voir poserMesurePiano, qui ne le passe
    // pas — les noms d'accords, comme l'annotation de section, n'existent pour l'instant que côté
    // guitare/basse) et ce bloc ne s'exécute alors jamais.
    if (evenement.accord && yAccords != null) {
        const place = ctx.places?.get(evenement);
        const diagramme = ctx.diagrammes?.get(evenement), xNom = place?.x ?? x, yNom = yAccords - (place?.rang || 0) * ctx.pasAccords * S;
        ctx.releve?.accords?.push({ ref: evenement, x, largeur: Math.max(largeurTexte(evenement.accord, S * 1.2, 'sans-serif'), diagramme ? largeurDuDiagramme(diagramme, S) : 0) });
        out.push(texte(xNom, yNom, evenement.accord, {
            taille: S * 1.2, police: 'sans-serif', poids: '700', ancre: 'debut', couleur: 'encre', bande: true,
        }));
        if (diagramme) poserDiagramme(out, diagramme, xNom + 0.1 * S, yNom - (1.2 + DIAGRAMME.bas) * S, S);
    }

    // ANCRE DES HAMPES EN MODE « TAB SEULE » (voir HAUTEUR_ZONE_HAMPE_TAB/ECART_ZONE_HAMPE_TAB) :
    // sans portée, aucune tête de note n'a de hauteur réelle à rejoindre — chaque hampe part donc
    // d'un point fixe, juste au-dessus OU en dessous de la TAB. LEQUEL exactement suit la MÊME règle
    // que sur la portée (retour utilisateur : « les hampes doivent pouvoir descendre [...] comme pour
    // une vraie partition », pas un sens unique et fixe pour toute la voix) : c'est la CORDE la plus
    // éloignée du milieu du manche qui décide — une corde AIGUË (index bas, près du haut du manche)
    // pousse la hampe vers le BAS, une corde GRAVE vers le HAUT, exactement le même principe que
    // ecartHaut/ecartBas plus bas pour la hauteur réelle, appliqué à la seule chose qui varie ici : la
    // position de corde. `sensImpose` garde priorité (deux voix : mélodie toujours en haut, basse
    // toujours en bas, quelle que soit la corde — même raison qu'en notation). Les SILENCES, qui ne
    // jouent aucune corde, gardent le sens par défaut de la voix : rien à faire varier pour eux, comme
    // sur la portée (ecartHaut/ecartBas, plus bas, ne portent déjà que sur des notes SONNANTES).
    let sensTab = sensImpose ?? -1;
    if (!estSilence && evenement.notes.length && cordes > 0) {
        const pasMedianTab = -(cordes - 1) / 2;
        const positionsTab = evenement.notes.map(n => -n.corde);
        const ecartHautTab = Math.max(...positionsTab) - pasMedianTab;
        const ecartBasTab = pasMedianTab - Math.min(...positionsTab);
        sensTab = sensImpose ?? (ecartHautTab >= ecartBasTab ? 1 : -1);
    }
    const yAncreTab = sensTab < 0 ? yTab - ECART_ZONE_HAMPE_TAB * S : yTab + (cordes - 1) * ST + ECART_ZONE_HAMPE_TAB * S;

    if (estSilence) {
        // MESURE VIDE : une seule pause au milieu, dans TOUTES les signatures — c'est ainsi qu'on l'écrit, même en 5/8. Voir pauseDeMesure.
        if (ctx.pause != null) {
            if (!ctx.pause) return pose;
            const g = G.SILENCES[1];
            const y = avecPortee ? yPortee + ((G.LIGNE_SILENCE[1] ?? 1) + decalageSilence) * S : yAncreTab + decalageSilence * S;
            out.push(glyphe(g, ctx.pause - (G.largeurDe(g) / 2) * S, y, S));
            return pose;
        }
        // La pause et la demi-pause sont le MÊME rectangle : seule leur position les distingue — la
        // première suspendue sous la 4e ligne, la seconde posée sur la médiane. Les confondre décale
        // la lecture d'un temps entier, l'erreur la plus coûteuse qu'un silence puisse porter. Cette
        // distinction n'a de sens que sur une portée à 5 lignes : sans elle (TAB seule), toutes les
        // durées de silence se posent au MÊME repère — l'ancre des hampes, celle de la voix — comme
        // n'importe quelle autre pause dans ce mode.
        const g = G.SILENCES[evenement.duree.valeur] || G.SILENCES[4];
        const yLigne = avecPortee
            ? yPortee + (G.LIGNE_SILENCE[evenement.duree.valeur] ?? 2) * S + decalageSilence * S
            : yAncreTab + decalageSilence * S;
        const demi = (G.largeurDe(g) / 2) * S;
        out.push(glyphe(g, x - demi, yLigne, S));
        for (let i = 0; i < (evenement.duree.points || 0); i++) {
            const yPoint = avecPortee ? yPortee + 1.5 * S + decalageSilence * S : yLigne;
            out.push(glyphe(G.POINT, x + demi + (0.5 + i * 0.42) * S, yPoint, S));
        }
        return pose;
    }

    // --- Tablature : le chiffre de case, posé SUR sa ligne, qu'il interrompt -----------------------
    // Absente au PIANO (`ctx.cordes` vaut alors 0, voir poserMesurePiano) : ni corde ni case n'y ont
    // de sens, seule la portée (ci-dessous) porte la note. `pose.notes` garde quand même une entrée
    // par note quoi qu'il arrive — c'est elle que la section Portée complète ensuite (`.yPortee = …`).
    const tailleChiffre = geo.tailleChiffreTab * S * (ctx.echelleChiffres ?? 1);
    for (const note of evenement.notes) {
        if (ctx.cordes > 0) {
            const yLigne = yTab + note.corde * ST;
            const libelle = note.ghost ? 'x' : String(note.frette);
            // Le masque : la ligne de corde s'arrête de part et d'autre du chiffre. C'est ce qui rend
            // une tablature lisible — un « 0 » barré d'un trait horizontal se lit comme un « ø ».
            // HARMONIQUE : la case entre chevrons, « <12> », tracés et non écrits — la police du PDF ne les a pas.
            const chevron = note.harmonique && !note.ghost ? tailleChiffre * 0.36 : 0;
            const demiLargeur = tailleChiffre * (0.32 + 0.19 * libelle.length) + chevron;
            out.push(rect(x - demiLargeur, yLigne - tailleChiffre * 0.5, demiLargeur * 2, tailleChiffre, 'papier'));
            out.push(texte(x, yLigne + tailleChiffre * 0.35, libelle, {
                taille: tailleChiffre, police: 'sans-serif', poids: '600', ancre: 'milieu',
                // `horsManche` : posé par une transposition qui n'a trouvé AUCUNE corde capable de
                // jouer la hauteur voulue (voir Editeur.transposerMorceau). La note reste écrite et
                // éditable, mais en rouge — c'est le seul signe qui dise « celle-ci est à reprendre ».
                couleur: note.horsManche ? 'horsManche' : undefined,
            }));
            if (chevron) for (const cote of [-1, 1]) {
                const xC = x + cote * (demiLargeur - 0.05 * tailleChiffre), xO = xC - cote * chevron * 0.75, dy = tailleChiffre * 0.3;
                out.push(courbe(`M ${xO.toFixed(2)} ${(yLigne - dy).toFixed(2)} L ${xC.toFixed(2)} ${yLigne.toFixed(2)} L ${xO.toFixed(2)} ${(yLigne + dy).toFixed(2)}`, 0.13 * S));
            }
            pose.notes.push({ note, yTab: ligneTab(note, yTab, ST), demiLargeurTab: demiLargeur });
        } else {
            pose.notes.push({ note });
        }
    }

    poserBends(out, pose, x, yTab, S, tailleChiffre);
    if (evenement.arpege && ctx.cordes > 0 && pose.notes.length > 1) {
        const ys = pose.notes.map(n => n.yTab), demi = Math.max(...pose.notes.map(n => n.demiLargeurTab));
        poserArpege(out, x - demi - 0.45 * S, Math.min(...ys) - 0.42 * ST, Math.max(...ys) + 0.42 * ST, evenement.arpege, S);
    }

    // --- MODE « TAB SEULE » : la hampe rejoint l'ancre commune (voir plus haut), jamais une tête de
    // note qui n'existe pas ici — sortie avant la section Portée, qui n'a plus rien à faire. `yHaut`
    // ET `yBas` valent tous deux `yAncreTab` : poserHampes (déjà générique) en déduit une hampe de la
    // longueur nominale exacte, sans le moindre changement de son côté (voir boutDeHampe/xDeHampe).
    // `demiTete` est OMIS à dessein : le repli de xDeHampe (`p.demiTete ?? 0.59`) donne déjà le petit
    // décalage voulu, celui qu'aurait une tête de note ordinaire.
    if (!avecPortee) {
        pose.sensHampe = sensTab;
        pose.yHaut = yAncreTab;
        pose.yBas = yAncreTab;
        return pose;
    }

    // --- Portée : les mêmes notes, converties en hauteurs puis en positions ----------------------
    const ecritures = [];
    for (const note of evenement.notes) {
        const midi = hauteurDeNote(partition, note);
        if (midi == null) continue;
        const e = ecrireHauteur(midi + clef.transposition, memoire.armure);
        ecritures.push({ note, midi, ecriture: e, y: yDeLaPosition(e.pas, yPortee, S, clef) });
    }
    if (!ecritures.length) return pose;

    ecritures.sort((a, b) => a.ecriture.pas - b.ecriture.pas);
    // SENS DE HAMPE : c'est la note la plus ÉLOIGNÉE de la ligne médiane qui décide, pas la moyenne
    // des hauteurs. La règle de gravure vise à garder la hampe dans la portée : sur un accord large,
    // la moyenne se laisse tirer par les notes du milieu et sort la hampe du mauvais côté, alors que
    // l'extrême, elle, dit exactement de quel côté il y a de la place. Égalité → hampe vers le bas.
    const pasMedian = clef.pasRef + (clef.ligne - 2) * 2;
    const ecartHaut = ecritures[ecritures.length - 1].ecriture.pas - pasMedian;
    const ecartBas = pasMedian - ecritures[0].ecriture.pas;
    // `sensImpose` prime sur la règle automatique : à deux voix sur la même portée, le sens dépend
    // de la VOIX (mélodie en haut, basse en bas), pas de la hauteur — sans quoi une basse tenue très
    // grave et une mélodie très aiguë pourraient toutes deux se voir attribuer des hampes vers le
    // haut, qui se chevaucheraient au lieu de rester chacune de son côté.
    pose.sensHampe = sensImpose ?? (ecartHaut >= ecartBas ? 1 : -1);
    pose.sensLibre = sensImpose == null;
    pose.pasMedian = pasMedian;

    const teteGlyphe = G.teteDe(evenement.duree.valeur);
    // Demi-largeur de la tête : c'est elle qui donne l'écart de la hampe, la place du point et
    // l'accroche des liaisons. MESURÉE sur le glyphe, car une ronde est nettement plus large qu'une
    // noire (1,69 contre 1,18 interligne) — un écart constant flotterait à côté de l'une tout en
    // mordant sur l'autre.
    const demiTete = G.demiTete(evenement.duree.valeur);
    pose.demiTete = demiTete;

    let yMin = Infinity, yMax = -Infinity, gaucheTetes = demiTete;
    for (const e of ecritures) {
        // Lignes supplémentaires : au-dessus et en dessous de la portée, de demi-interligne en
        // demi-interligne, seulement sur les LIGNES (positions paires depuis la référence).
        poserLignesSupplementaires(out, x, e.y, yPortee, S, demiTete);

        const alt = memoire.besoin(e.ecriture);
        if (alt !== null) {
            const ga = G.ALTERATIONS[String(alt)];
            out.push(glyphe(ga, x - (G.largeurDe(ga) + demiTete + 0.2) * S, e.y, S));
            gaucheTetes = Math.max(gaucheTetes, G.largeurDe(ga) + demiTete + 0.2);
        }

        // ÉVITEMENT DE COLLISION ENTRE VOIX : si une autre voix a DÉJÀ posé une tête à ce même
        // instant (même colonne) et cette même hauteur (même position diatonique), les deux têtes se
        // superposeraient exactement. On décale celle-ci d'une largeur de tête vers la droite — la
        // convention de gravure pour deux voix à l'unisson — plutôt que de laisser un unique rond
        // noir là où deux notes distinctes devraient se lire. Ne traite que l'UNISSON exact ; deux
        // hauteurs voisines (tierce, seconde) different assez à l'œil pour rester superposables sans
        // ambiguïté, et c'est là que s'arrête cette règle en V1.
        let xTete = x;
        if (ctx.notesParPasEtColonne) {
            const cle = `${ctx.cleColonne}:${e.ecriture.pas}`;
            if (ctx.notesParPasEtColonne.has(cle)) xTete = x + demiTete * 2.1 * S;
            else ctx.notesParPasEtColonne.set(cle, true);
        }

        // TÊTE EN LOSANGE pour un harmonique : pleine ou creuse selon la figure, comme une tête ordinaire.
        if (e.note.harmonique && !e.note.ghost) {
            const dx = 0.6 * S, dy = 0.5 * S, creuse = evenement.duree.valeur <= 2, k = creuse ? 0.88 : 1;
            const coins = [[xTete - dx * k, e.y], [xTete, e.y - dy * k], [xTete + dx * k, e.y], [xTete, e.y + dy * k]];
            out.push(creuse ? courbe(`M ${coins.map(q => q.map(v => v.toFixed(2)).join(' ')).join(' L ')} Z`, 0.16 * S) : poly(coins));
        } else out.push(glyphe(e.note.ghost ? G.TETE_CROIX : teteGlyphe, xTete, e.y, S));
        if (evenement.duree.points) {
            // Un point posé sur une LIGNE se décale d'un demi-interligne vers le haut : sinon il
            // disparaît dans le trait.
            const surLigne = Math.round((e.y - yPortee) / (S / 2)) % 2 === 0;
            for (let i = 0; i < evenement.duree.points; i++) {
                out.push(glyphe(G.POINT, xTete + (demiTete + 0.42 + i * 0.42) * S, e.y - (surLigne ? S / 2 : 0), S));
            }
        }
        yMin = Math.min(yMin, e.y); yMax = Math.max(yMax, e.y);
        pose.notes.find(n => n.note === e.note).yPortee = e.y;
    }

    if (evenement.arpege && ecritures.length > 1) poserArpege(out, x - (gaucheTetes + 0.5) * S, yMin - 0.5 * S, yMax + 0.5 * S, evenement.arpege, S);

    pose.yHaut = yMin; pose.yBas = yMax;
    pose.teteGlyphe = teteGlyphe;
    return pose;
}

function ligneTab(note, yTab, ST) {
    return yTab + note.corde * ST;
}

// PLAFOND DE LIGNES SUPPLÉMENTAIRES, au-dessus comme en dessous. Aucune musique n'en demande autant :
// la note la plus aiguë d'une guitare (mi 6, case 24) en réclame cinq sur une portée de sol 8vb, et
// au-delà de deux ou trois la gravure passe de toute façon à une 8va. Ce n'est donc pas une limite
// musicale, c'est un FILET : les deux boucles ci-dessous comptent en interlignes depuis la portée, et
// une hauteur aberrante — un document abîmé, une case lue comme du texte, un import mal formé — les
// fait tourner autant de fois qu'il y a d'interlignes jusqu'à cette hauteur. MESURÉ, une seule note
// dont la hauteur avait dérivé : 188 710 éléments <line> et 23 Mo de SVG pour QUATRE mesures, la page
// figée près de quatre secondes à chaque redessin, et le coût doublant à chaque note ajoutée. Une
// note fausse doit se voir et se corriger, jamais bloquer l'application ; passé ce plafond elle
// s'affiche donc sans son échelle de lignes, ce qui la signale au moins aussi bien.
const MAX_LIGNES_SUPPLEMENTAIRES = 12;

function poserLignesSupplementaires(out, x, y, yPortee, S, demiTete = 0.59) {
    const ep = G.EPAISSEURS.ligneSupplementaire * S;
    // La ligne dépasse la tête d'un quart d'interligne de chaque côté — proportion de gravure. Une
    // largeur fixe, comme dans une version antérieure, était trop courte pour une ronde (nettement
    // plus large qu'une noire) et la ligne disparaissait sous la tête.
    const larg = (demiTete + 0.26) * S;
    let reste = MAX_LIGNES_SUPPLEMENTAIRES;
    if (y < yPortee - 0.1) {
        for (let yy = yPortee - S; yy >= y - 0.1 && reste > 0; yy -= S, reste--) out.push(ligne(x - larg, yy, x + larg, yy, ep));
    } else if (y > yPortee + 4 * S + 0.1) {
        for (let yy = yPortee + 5 * S; yy <= y + 0.1 && reste > 0; yy += S, reste--) out.push(ligne(x - larg, yy, x + larg, yy, ep));
    }
}

// ---------------------------------------------------------------------------------------------
// Hampes, crochets, ligatures et n-olets — la passe qui suit les têtes de note
// ---------------------------------------------------------------------------------------------

const LONGUEUR_HAMPE = 3.4;   // en interlignes, longueur nominale d'une hampe

// MODE « TAB SEULE » (retour utilisateur : « visualiser uniquement la portée de tablature, sans la
// partition [...] le rythme doit être visible sur la portée de la tablature directement ») — voir
// mettreEnPage#avecPortee, poserEvenement. Sans portée, une hampe n'a plus de hauteur RÉELLE à
// rejoindre (aucune tête de note n'existe) : toutes celles d'une même voix partent du MÊME point fixe,
// juste au-dessus (voix 0/seule) ou en dessous (voix 1, deux voix) de la TAB, comme le fait Guitar Pro
// en vue TAB seule. `HAUTEUR_ZONE_HAMPE_TAB` doit loger une hampe pleine longueur PLUS son crochet,
// un point, un chiffre de n-olet — moins que les 4 S d'une portée à 5 lignes, sans quoi le gain de
// hauteur qui motive ce mode n'existerait pas, mais pas la longueur de la hampe SEULE non plus.
const HAUTEUR_ZONE_HAMPE_TAB = 5.6;   // × S, au-dessus (ou en dessous) de la TAB
const ECART_ZONE_HAMPE_TAB = 0.4;     // × S, entre cette zone et la TAB elle-même — juste un peu d'air

/**
 * Répartit les évènements en groupes de ligature.
 *
 * Le découpage suit l'UNITÉ DE TEMPS de la mesure (voir duration.uniteDeGroupement) : c'est ce qui
 * fait qu'une mesure à 6/8 se lit en deux groupes de trois croches et non en trois paires — donc
 * qu'elle ne se confond pas avec du 3/4. Une ligature n'est pas une décoration : c'est ce qui donne
 * la pulsation à voir, sans avoir à compter.
 *
 * Un silence ou une note d'au moins une noire ferme le groupe en cours : on ne ligature pas
 * par-dessus un silence.
 */
export function grouperLigatures(poses, signature) {
    const unite = uniteDeGroupement(signature), departs = departsDeGroupes(signature);
    const groupes = [];
    let courant = [];
    let t = 0;
    for (const p of poses) {
        const d = dureeEnNoires(p.ref.duree);
        // MESURE IRRÉGULIÈRE : un paquet de deux ou trois croches à la fois (voir groupesIrreguliers). Au-delà de la mesure, le dernier.
        const numeroTemps = departs ? departs.filter(x => x <= t + 1e-9).length : Math.floor(t / unite + 1e-9);
        const ligaturable = p.crochets > 0 && !p.estSilence;
        if (!ligaturable || (courant.length && courant[0].temps !== numeroTemps)) {
            if (courant.length > 1) groupes.push(courant.map(x => x.p));
            courant = [];
        }
        if (ligaturable) courant.push({ p, temps: numeroTemps });
        t += d;
    }
    if (courant.length > 1) groupes.push(courant.map(x => x.p));
    return groupes;
}

/** Ordonnée du bout d'une hampe isolée, du côté `sens`. */
function boutDeHampe(p, sens, S) {
    return sens < 0 ? p.yHaut - LONGUEUR_HAMPE * S : p.yBas + LONGUEUR_HAMPE * S;
}

/**
 * Abscisse de la hampe : au bord DROIT de la tête pour une hampe montante, au bord GAUCHE pour une
 * descendante — la règle de gravure, qui fait que la hampe prolonge la tête au lieu de la traverser.
 * L'écart est mesuré sur le glyphe, moins la demi-épaisseur du trait pour que la hampe affleure.
 */
function xDeHampe(p, sens, S) {
    const d = (p.demiTete ?? 0.59) - G.EPAISSEURS.hampe / 2;
    return p.x + (sens < 0 ? d : -d) * S;
}

/**
 * Trace toutes les hampes : celles des notes isolées (avec leur crochet), puis celles des groupes
 * ligaturés (qui rejoignent une ligne de ligature commune).
 */
function poserHampes(out, poses, groupes, S) {
    const enGroupe = new Set(groupes.flat());

    // --- Notes isolées ---------------------------------------------------------------------------
    for (const p of poses) {
        if (p.estSilence || enGroupe.has(p) || p.ref.duree.valeur < 2) continue;
        // LE CROCHET D'UNE NOTE SEULE NE TOMBE PAS SUR LA SUIVANTE. Hampe en haut, il part du bord droit de la tête et avance d'un interligne : une double isolée,
        // serrée contre la note d'après, lui dessinait dessus (25/12). Hampe en bas, il tient sous sa propre tête. On retourne donc la hampe plutôt que
        // d'écarter les notes, ce qui casserait la vitesse constante de la tête de lecture. Une note plus grave passe dessous et ne gêne pas.
        const apres = p.crochets > 0 && p.sensHampe < 0 && p.sensLibre ? poses[poses.indexOf(p) + 1] : null;
        if (apres && !apres.estSilence && apres.yHaut <= p.yHaut + 0.01 && apres.x - p.x < (2 * (p.demiTete ?? 0.59) + G.boiteDe(G.crochet(p.crochets, -1)).droite) * S) p.sensHampe = 1;
        const sens = p.sensHampe;
        const xh = xDeHampe(p, sens, S);
        const attache = sens < 0 ? p.yBas : p.yHaut;
        const bout = boutDeHampe(p, sens, S);
        out.push(ligne(xh, attache, xh, bout, G.EPAISSEURS.hampe * S));
        p.xHampe = xh; p.yHampe = bout;
        if (p.crochets > 0) {
            // Bravura fournit DEUX dessins, un par sens de hampe — ce ne sont pas des miroirs l'un de
            // l'autre : le crochet descendant est plus large et sa courbure diffère. Une version
            // antérieure retournait le dessin montant, et toutes les hampes descendantes penchaient
            // du mauvais côté.
            out.push(glyphe(G.crochet(p.crochets, sens), xh - (G.EPAISSEURS.hampe / 2) * S, bout, S));
        }
    }

    // --- Groupes ligaturés -------------------------------------------------------------------------
    for (const g of groupes) {
        // Sens commun au groupe : une ligature ne peut pas pointer des deux côtés. On additionne les
        // ÉCARTS à la ligne médiane plutôt que de compter les voix, pour qu'une note très aiguë pèse
        // dans la décision à proportion de ce qu'elle dépasse.
        const poids = g.reduce((t, p) => t + (p.sensHampe > 0 ? 1 : -1) * (1 + Math.abs(p.yBas - p.yHaut) / (4 * S)), 0);
        const sens = poids >= 0 ? 1 : -1;
        for (const p of g) p.sensHampe = sens;

        const xh = (p) => xDeHampe(p, sens, S);
        const premier = g[0], dernier = g[g.length - 1];
        const yIdeal = (p) => boutDeHampe(p, sens, S);

        // Ligne de ligature : une droite passant au-delà de TOUTES les hampes idéales du groupe, dont
        // la pente suit la courbe mélodique mais reste bornée — une ligature trop pentue se lit mal et
        // rend les hampes intérieures difformes.
        const largeur = xh(dernier) - xh(premier);
        const penteBrute = largeur ? (yIdeal(dernier) - yIdeal(premier)) / largeur : 0;
        const pente = Math.max(-0.26, Math.min(0.26, penteBrute));
        const yEn = (xx, origine) => origine + pente * (xx - xh(premier));
        // On cale l'origine pour qu'aucune hampe ne soit plus courte que le minimum acceptable.
        let origine = yIdeal(premier);
        for (const p of g) {
            const y = yEn(xh(p), origine);
            const manque = sens < 0 ? y - yIdeal(p) : yIdeal(p) - y;
            if (manque > 0) origine += sens < 0 ? -manque : manque;
        }

        for (const p of g) {
            const x = xh(p);
            const yb = yEn(x, origine);
            out.push(ligne(x, sens < 0 ? p.yBas : p.yHaut, x, yb, G.EPAISSEURS.hampe * S));
            p.xHampe = x; p.yHampe = yb;
        }

        const ep = G.EPAISSEURS.ligature * S;
        // Niveau 1 = la ligature principale, continue sur tout le groupe. Niveaux 2 et 3 = les
        // ligatures secondaires (doubles, triples croches), tracées seulement sur les PLAGES de notes
        // assez brèves — une double isolée au milieu de croches reçoit un moignon, orienté vers
        // l'intérieur du groupe comme le veut la gravure.
        for (let niveau = 1; niveau <= 3; niveau++) {
            const decalage = (niveau - 1) * (ep + 0.26 * S) * (sens < 0 ? 1 : -1);
            let debut = null;
            for (let i = 0; i <= g.length; i++) {
                const assez = i < g.length && g[i].crochets >= niveau;
                if (assez && debut === null) debut = i;
                if (!assez && debut !== null) {
                    const a = g[debut], b = g[i - 1];
                    let xa = a.xHampe, xb = b.xHampe;
                    if (debut === i - 1) {
                        const versDroite = debut === 0;
                        xa = a.xHampe + (versDroite ? 0 : -1.05 * S);
                        xb = a.xHampe + (versDroite ? 1.05 * S : 0);
                    }
                    const ya = yEn(xa, origine) + decalage, yb = yEn(xb, origine) + decalage;
                    const h = sens < 0 ? ep : -ep;
                    out.push(poly([[xa, ya], [xb, yb], [xb, yb + h], [xa, ya + h]]));
                    debut = null;
                }
            }
        }
    }
}

/**
 * Accents et staccatos, du côté OPPOSÉ à la hampe.
 *
 * C'est la règle de gravure : une articulation posée du côté de la hampe la croiserait. Le glyphe est
 * aligné par sa BOÎTE plutôt que par son origine — accent et staccato n'ancrent pas au même endroit,
 * et raisonner sur la boîte donne le même écart visible pour les deux, quel que soit leur dessin.
 */
function poserArticulations(out, poses, S) {
    const ECART = 0.75;
    for (const p of poses) {
        if (p.estSilence || (!p.ref.accent && !p.ref.staccato)) continue;
        const dessus = p.sensHampe > 0;      // hampe vers le bas → articulation au-dessus
        let decalage = 0;
        for (const g of [p.ref.accent ? (dessus ? G.ACCENT_DESSUS : G.ACCENT_DESSOUS) : null,
                         p.ref.staccato ? G.STACCATO : null].filter(Boolean)) {
            const b = G.boiteDe(g);
            const y = dessus
                ? p.yHaut - (ECART + decalage) * S - b.bas * S
                : p.yBas + (ECART + decalage) * S - b.haut * S;
            out.push(glyphe(g, p.x, y, S));
            decalage += (b.bas - b.haut) + 0.35;
        }
    }
}

/**
 * Crochet et chiffre des divisions irrégulières (« 3 » d'un triolet).
 *
 * Sans ce chiffre, trois croches en triolet sont IMPOSSIBLES à distinguer de trois croches
 * ordinaires : le dessin des notes est identique, seule la durée change. C'est le seul cas de la
 * notation où l'information rythmique ne tient pas dans la forme des notes.
 *
 * UNE COURSE DE N-OLETS NE DOIT JAMAIS ENJAMBER DEUX TEMPS, et il a fallu deux correctifs pour y
 * arriver :
 *
 *   1. D'abord l'appartenance à un groupe de ligature (`groupes`, les MÊMES que poserHampes, jamais
 *      recalculés ici). Trouvé en reproduisant un rythme en triolets répété tout du long : plusieurs
 *      temps consécutifs de triolets, qui partagent tous le MÊME descripteur `{dans, valent}`,
 *      étaient fusionnés en une seule course par la seule comparaison de descripteur.
 *   2. Puis LE NUMÉRO DE TEMPS, parce que le premier correctif ne couvrait pas le cas où les notes
 *      ne sont pas ligaturées DU TOUT. Mesuré : quatre temps portant chacun une croche de triolet
 *      suivie de silences donnaient encore UN seul « 3 » étiré sur toute la mesure. La raison est
 *      discrète — une note isolée par des silences n'appartient à aucun groupe, donc `groupeDe.get`
 *      rend `undefined` DES DEUX CÔTÉS, et `undefined !== undefined` est faux : la comparaison ne
 *      refermait jamais rien. Le temps, lui, est toujours connu.
 *
 *   3. Puis, troisième correctif, LA POSITION EXACTE plutôt que le numéro de temps — parce que le
 *      deuxième avait introduit sa propre régression. Mesuré : un triolet de NOIRES (trois noires
 *      dans le temps de deux) dure exactement deux temps, donc sa deuxième note enjambe la
 *      frontière et sa troisième tombe dans le temps suivant ; comparer les numéros de temps
 *      coupait ce triolet unique en deux courses et gravait DEUX « 3 ». Le critère juste n'est pas
 *      « le temps a changé » mais « ON PEUT REFERMER ICI » : une course ne se referme que si la
 *      pose suivante COMMENCE pile sur un temps. Quand la frontière tombe au MILIEU d'une figure,
 *      il n'y a aucun endroit où couper, et la course continue.
 *
 * Cette formulation absorbe la précédente : une pose qui commence pile sur un temps change
 * forcément de temps (les positions croissent), donc le numéro de temps n'a plus rien à dire de
 * plus. Elle règle du même coup deux cas que le numéro de temps traitait à l'envers — un triolet
 * posé à contretemps (croche puis triolet de croches : 0,5 / 0,8333 / 1,1667) reste UNE course,
 * et deux triolets de noires consécutifs en font bien DEUX, leur jointure tombant pile sur le
 * temps 2.
 *
 * CE QU'ELLE NE COUVRE PAS, et c'est assumé : un DUOLET en mesure composée (deux noires dans le
 * temps de trois, en 6/8) a sa seconde note pile sur le deuxième temps, et se verrait donc coupé
 * en deux « 2 ». Aucun chemin de l'application n'en fabrique — l'éditeur ne pose que des triolets
 * (voir edit/commands.js#basculerTriolet) et l'import rythmique n'émet que `T3` — seul un fichier
 * JSON étranger pourrait en porter un. Le cas inverse (fusionner deux triolets de noires en un
 * seul « 3 ») est lui atteignable au clavier, et c'est celui qu'on protège.
 *
 * Les deux gardes sont conservées : la position règle le cas général, le groupe de ligature sépare
 * encore deux courses distinctes qui tomberaient dans le même temps.
 */
function poserNolets(out, poses, groupes, S, yPortee, signature) {
    const groupeDe = new Map();
    groupes.forEach((g, ig) => { for (const p of g) groupeDe.set(p, ig); });
    // Le temps de chaque pose, compté comme le fait grouperLigatures : en cumulant les durées
    // écrites depuis le début de la mesure. Même notion de « temps » que les ligatures, le
    // métronome et la grille du séquenceur (voir duration.js#uniteDeGroupement).
    const unite = uniteDeGroupement(signature);
    const debutDe = new Map();
    let tCourant = 0;
    for (const p of poses) {
        debutDe.set(p, tCourant);
        tCourant += dureeEnNoires(p.ref.duree);
    }
    /** Cette pose commence-t-elle PILE sur un temps ? C'est là, et là seulement, qu'on peut couper. */
    const surUnTemps = (p) => {
        const x = debutDe.get(p) / unite;
        return Math.abs(x - Math.round(x)) < 1e-6;
    };

    let i = 0;
    while (i < poses.length) {
        const nolet = poses[i].ref.duree.nolet;
        if (!nolet) { i++; continue; }
        let j = i;
        while (j + 1 < poses.length) {
            const suivant = poses[j + 1].ref.duree.nolet;
            if (!suivant || suivant.dans !== nolet.dans || suivant.valent !== nolet.valent) break;
            // Un quintolet ou un sextolet peut s'étendre sur DEUX temps : il ne se coupe qu'une fois complet.
            if (surUnTemps(poses[j + 1]) && !(nolet.dans > 4 && j + 1 - i < nolet.dans)) break;
            if (groupeDe.get(poses[j]) !== groupeDe.get(poses[j + 1])) break;
            j++;
        }
        const groupe = poses.slice(i, j + 1);
        // UN SILENCE PEUT PORTER LE MÊME N-OLET QU'UNE NOTE VOISINE — la durée collante le lui donne
        // par construction (voir Editeur.deplacerEvenement, la prolongation : le silence qu'elle crée
        // copie {...dureeCourante}, triolet compris, s'il était actif). Un silence n'a ni hampe ni
        // tête (`poserEvenement` ne pose jamais `yHaut`/`yBas`/`yHampe` pour lui) : le laisser dans le
        // calcul du Math.min/max ci-dessous injecte un `undefined` et produit un NaN, qui plaçait le
        // chiffre hors de tout repère (et, sur certains moteurs SVG, faisait échouer l'attribut
        // `transform` du glyphe entier). On aligne donc le chiffre sur les seules poses SONNANTES du
        // groupe ; s'il n'y en a aucune (un n-olet entièrement fait de silences), un repère fixe
        // au-dessus de la portée sert de repli plutôt que de laisser NaN se propager.
        const sonnants = groupe.filter(p => !p.estSilence);
        const sens = (sonnants[0] ?? groupe[0]).sensHampe;
        const y = sonnants.length === 0
            ? yPortee - 2 * S
            : sens < 0
                ? Math.min(...sonnants.map(p => p.yHampe ?? p.yHaut)) - 0.95 * S
                : Math.max(...sonnants.map(p => p.yHampe ?? p.yBas)) + 1.5 * S;
        const xa = groupe[0].x, xb = groupe[groupe.length - 1].x;
        // Chiffres de n-olet de Bravura : penchés et plus étroits que ceux d'une signature, comme le
        // veut la gravure. Leur ligne de base est en bas du glyphe, d'où le décalage quand ils se
        // posent SOUS la ligature.
        const suite = G.chiffresDe(nolet.dans, G.CHIFFRES_NOLET);
        let cx = (xa + xb) / 2 - (suite.largeur / 2) * S;
        const yChiffre = y + (sens < 0 ? 0 : 1.35 * S);
        for (const gl of suite.glyphes) {
            cx += (G.largeurDe(gl) / 2) * S;
            out.push(glyphe(gl, cx, yChiffre, S));
            cx += (G.largeurDe(gl) / 2) * S;
        }
        // Le crochet n'est tracé que si le groupe n'est pas déjà tenu par une ligature : celle-ci
        // délimite déjà le n-olet à l'œil, un crochet par-dessus ferait redondance.
        const ligature = groupe.every(p => p.crochets > 0) && groupe.length > 1;
        if (!ligature && groupe.length > 1) {
            const patte = sens < 0 ? 0.55 * S : -0.55 * S;
            const marge = 1.1 * S;
            out.push(ligne(xa, y + patte, xa, y, G.EPAISSEURS.liaison * S));
            out.push(ligne(xa, y, (xa + xb) / 2 - marge, y, G.EPAISSEURS.liaison * S));
            out.push(ligne((xa + xb) / 2 + marge, y, xb, y, G.EPAISSEURS.liaison * S));
            out.push(ligne(xb, y, xb, y + patte, G.EPAISSEURS.liaison * S));
        }
        i = j + 1;
    }
}

// ---------------------------------------------------------------------------------------------
// Liaisons, hammer-on / pull-off / slides, palm mute
// ---------------------------------------------------------------------------------------------

/**
 * `ST` (interligne de tablature) absent : c'est un appel PIANO (voir poserMesurePiano), qui n'a ni
 * tablature ni palm mute (une technique de main droite sur cordes, sans équivalent au clavier) —
 * seul l'arc de liaison sur la PORTÉE (déjà générique, indépendant de ST) reste tracé.
 */
/**
 * UN ACCORD QUI GLISSE N'ÉCRIT « sl. » ET SON ARC QU'UNE FOIS, au-dessus de sa note la plus haute ; chaque corde garde son trait oblique. Trois « sl. »
 * et trois arcs empilés entre les cordes ne se lisaient plus (27/12). La portée et la tablature ont chacune leur note du haut.
 */
const SIGLE_PARTOUT = { tab: true, portee: true };
function siglesDeGlisse(paires) {
    const l = paires.filter(([na]) => na.note.lien === 'slide'), haut = (cle) => l.reduce((m, [na]) => (na[cle] != null && (!m || na[cle] < m[cle]) ? na : m), null);
    const tab = haut('yTab'), portee = haut('yPortee');
    return (na) => (na.note.lien === 'slide' ? { tab: na === tab, portee: na === portee } : SIGLE_PARTOUT);
}

/**
 * UNE liaison entre deux poses — l'arc de tenue, le trait de slide, la lettre du hammer/pull.
 *
 * EXTRAITE DE `poserLiaisons` pour être appelée DEUX FOIS : depuis la boucle d'une mesure, et depuis
 * le report qui relie une mesure à la suivante (voir reporterLiaison). Une liaison qui
 * franchit une barre est une écriture ordinaire — souvent la seule juste — et elle n'était pas
 * tracée : `poserLiaisons` travaille sur les poses d'UNE mesure et s'arrête à `length - 1`. Mesuré :
 * une liaison interne rendait 2 primitives de courbe, une liaison par-dessus la barre en rendait 0.
 * Le son était juste depuis toujours (le lecteur lit `note.lien`), seul le SIGNE manquait.
 *
 * Rien de son contenu n'a changé en devenant une fonction : les coordonnées sont celles des deux
 * poses, qui vivent déjà dans le même repère de page d'un bout à l'autre d'un système.
 */
function poserUneLiaison(out, a, na, b, nb, S, ST, sigle = SIGLE_PARTOUT) {
    // UN SLIDE NE S'ÉCRIT PAS COMME UNE LIAISON (retour utilisateur : « le slide n'a pas
    // marché sur ma partition, entre le 6 et 8 de la troisième corde »). Il ne s'agissait pas
    // du son — le glissando s'entendait déjà (voir audio/player.js#_jouerSlide) — mais du
    // SIGNE : la table d'étiquettes rendait une chaîne VIDE pour `slide`, et l'arc tracé était
    // exactement celui d'une liaison de tenue. À l'écran, un slide était donc un tie muet :
    // rien ne distinguait « glisse du 6 au 8 » de « tiens la même note ». D'où, ici, deux
    // écritures séparées plutôt qu'une seule paramétrée par une lettre.
    const glisse = na.note.lien === 'slide';
    // Le sens, lu sur la HAUTEUR et non sur la frette seule : deux notes de même corde se
    // comparent bien par leur frette, mais `hauteurVoulue` (note hors manche, voir
    // model/score.js) peut la contredire, et sur la portée seule il n'y a pas de frette.
    const monte = (na.yPortee != null && nb.yPortee != null)
        ? nb.yPortee < na.yPortee
        : (nb.note.frette ?? 0) > (na.note.frette ?? 0);

    // LA CONDITION PORTE SUR `yTab`, ET NON SUR `ST` — corrigé après un banc rouge. `ST`
    // (l'interligne de tablature) est TOUJOURS défini sur le chemin guitare/basse, même quand
    // il n'y a pas de tablature à dessiner (`avecTab: false`, voir mettreEnPage) ; il ne dit
    // donc rien de l'existence d'une TAB. Ce qui la dit, c'est l'ordonnée des notes dessus :
    // sans tablature, `poserEvenement` range ses notes SANS `yTab` (voir le garde
    // `ctx.cordes > 0`), et le calcul sortait « M NaN NaN C NaN… » — un chemin SVG invalide,
    // que le navigateur refusait en console. Le piano passait, lui, parce que son appelant met
    // `ST` à `undefined` ; l'aide rythmique, non.
    if (na.yTab != null && nb.yTab != null && ST != null) {
        const x1 = a.x + na.demiLargeurTab, x2 = b.x - nb.demiLargeurTab;
        if (glisse) {
            // LE TRAIT OBLIQUE, entre les deux chiffres, montant ou descendant selon le sens
            // — le signe qu'emploient les vraies tablatures. Les deux chiffres étant sur la
            // MÊME ligne de corde, ils partagent leur ordonnée : c'est l'obliquité seule qui
            // porte le sens, d'où une amplitude toujours visible.
            //
            // Sur une double-croche, l'écart entre deux chiffres se réduit à quelques pixels :
            // une amplitude fixe y ferait un trait quasi VERTICAL, illisible et trompeur (il
            // ressemblerait à une barre de mesure). L'amplitude se plafonne donc à la moitié
            // de l'écart disponible — la pente reste sous 45°, le trait reste un trait.
            const marge = 0.16 * S;
            const xa = x1 + marge, xb = x2 - marge;
            if (xb > xa) {
                const amp = Math.min(0.30 * ST, (xb - xa) * 0.5);
                const y1 = na.yTab + (monte ? amp : -amp);
                const y2 = nb.yTab + (monte ? -amp : amp);
                out.push(ligne(xa, y1, xb, y2, G.EPAISSEURS.glisse * S));
            }
            // ET L'ARC, ET « sl. » AU-DESSUS — la notation que l'utilisateur a apportée en
            // image (« peux-tu modifier sa notation comme sur l'image ? C'est plus clair »),
            // et celle des éditions imprimées : « 8⁄10 » sous un arc, « sl. » en italique
            // au-dessus de l'arc.
            //
            // CELA REVIENT SUR UN CHOIX ANTÉRIEUR, et c'est assumé : l'arc avait été RETIRÉ
            // parce qu'il rendait un slide indiscernable d'une liaison de tenue — le trait
            // oblique était alors le seul signe. Mais le trait oblique EXISTE maintenant, et
            // c'est lui qui porte la distinction ; l'arc ne fait plus que grouper les deux
            // chiffres, et « sl. » nomme le geste sans laisser place au doute. Les trois
            // ensemble, il n'y a plus d'ambiguïté possible — c'est bien plus lisible qu'un
            // trait oblique seul, que rien n'annonce.
            // L'ARC ENJAMBE LES DEUX CHIFFRES, il ne se glisse pas entre eux : il part du
            // bord GAUCHE du premier et arrive au bord DROIT du second (x1/x2, eux, sont les
            // bords INTÉRIEURS, ceux que le trait oblique relie). Un premier essai les
            // utilisait, et l'arc se réduisait à une petite bosse coincée entre « 8 » et
            // « 10 » — il ne groupait visiblement rien, ce qui est tout son rôle.
            if (sigle.tab) {
            const xArcA = a.x - na.demiLargeurTab, xArcB = b.x + nb.demiLargeurTab;
            const yArc = na.yTab - ST * 0.8;
            out.push(courbe(arcLiaison(xArcA, yArc, xArcB, nb.yTab - ST * 0.8, -1, 0.42 * S),
                G.EPAISSEURS.liaison * S));
            const xMot = (xArcA + xArcB) / 2, yMot = yArc - 0.95 * S;
            // Au milieu des cordes, le mot masque celle qu'il croise, comme les chiffres : une lettre barrée ne se lit pas.
            if (na.note.corde > 1) out.push(rect(xMot - 0.8 * S, yMot - 0.85 * S, 1.6 * S, 0.95 * S, 'papier'));
            out.push(texte(xMot, yMot, 'sl.', { taille: S * 1.05, police: 'serif', poids: '600', italique: true }));
            }
        } else {
            // Sur la tablature : l'arc relie les deux chiffres, en passant SOUS eux.
            const yT = na.yTab + ST * 0.42;
            out.push(courbe(arcLiaison(x1, yT, x2, nb.yTab + ST * 0.42, 1, 0.34 * S), G.EPAISSEURS.liaison * S));
            const etiquette = { hammer: 'H', pull: 'P', tie: '' }[na.note.lien];
            if (etiquette) {
                out.push(texte((x1 + x2) / 2, na.yTab - ST * 0.42, etiquette, {
                    taille: S * 1.1, police: 'serif', poids: '700', italique: true,
                }));
            }
        }
    }
    if (na.yPortee != null && nb.yPortee != null) {
        const dA = (a.demiTete ?? 0.59) * S, dB = (b.demiTete ?? 0.59) * S;
        if (glisse) {
            // Sur la portée, le glissando joint les deux TÊTES en ligne droite — et les joint
            // vraiment, d'une tête à l'autre, là où l'arc de liaison contourne par-dessus ou
            // par-dessous. Les deux notes différant de hauteur, la droite est naturellement
            // oblique : rien à forcer. Un léger retrait à chaque bout pour ne pas entamer les
            // têtes elles-mêmes.
            const dx = (b.x - dB) - (a.x + dA), dy = nb.yPortee - na.yPortee;
            const long = Math.hypot(dx, dy) || 1;
            const retrait = Math.min(0.28 * S, long * 0.22);
            const ux = dx / long, uy = dy / long;
            out.push(ligne(
                a.x + dA + ux * retrait, na.yPortee + uy * retrait,
                b.x - dB - ux * retrait, nb.yPortee - uy * retrait,
                G.EPAISSEURS.glisse * S));
            // L'ARC ET « sl. » AU-DESSUS, comme sur la tablature (voir là-haut le pourquoi).
            // TOUJOURS AU-DESSUS des têtes, et non du côté opposé aux hampes comme le fait un
            // arc de liaison : « sl. » est une indication de JEU, qui se lit au-dessus de la
            // portée avec les autres (P.M., les articulations) — pas un signe de liaison dont
            // la place dépend de la direction des hampes. C'est aussi ce que montre l'image.
            // AU-DESSUS DE TOUT CE QUI DÉPASSE, hampes comprises : quand elles montent, un
            // arc posé sur les seules têtes leur passerait au travers. `yHampe` (posé par la
            // passe des hampes, qui précède celle-ci) donne le bout réel de chacune ; on
            // prend le point le plus haut des deux notes, tête ou hampe selon le sens.
            const sommetDe = (p, n) => (p.sensHampe < 0 && p.yHampe != null
                ? Math.min(p.yHampe, n.yPortee) : n.yPortee);
            if (!sigle.portee) return;
            // Le point le plus haut des deux ACCORDS, notes immobiles comprises.
            const hautArc = Math.min(...a.notes.filter(n => n.yPortee != null).map(n => sommetDe(a, n)), ...b.notes.filter(n => n.yPortee != null).map(n => sommetDe(b, n))) - 0.7 * S;
            // Et l'arc enjambe les deux TÊTES, comme sur la tablature il enjambe les deux
            // chiffres : un arc pincé entre elles ne grouperait rien.
            out.push(courbe(arcLiaison(a.x - dA, hautArc, b.x + dB, hautArc, -1, 0.42 * S),
                G.EPAISSEURS.liaison * S));
            out.push(texte((a.x + b.x) / 2, hautArc - 1.05 * S, 'sl.', {
                taille: S * 1.05, police: 'serif', poids: '600', italique: true,
            }));
        } else {
            // Sur la portée : l'arc se place du côté opposé aux hampes.
            const sens = a.sensHampe < 0 ? 1 : -1;
            out.push(courbe(arcLiaison(a.x + dA, na.yPortee + sens * 0.55 * S, b.x - dB, nb.yPortee + sens * 0.55 * S, sens, 0.38 * S), G.EPAISSEURS.liaison * S));
        }
    }
}

/**
 * LES LIAISONS QUI FRANCHISSENT UNE BARRE DE MESURE.
 *
 * LE TROU. `poserLiaisons` travaille sur les poses d'UNE mesure : la seconde note d'une liaison qui
 * franchit la barre n'existe pas encore quand la première est posée. Mesuré, le signe manquait
 * complètement — 0 primitive de courbe là où une liaison interne en rend 2 — alors que le son était
 * juste depuis toujours. Le séquenceur rythmique sait désormais écrire ce cas couramment, ce qui
 * rendait le trou visible tous les jours.
 *
 * POURQUOI CE N'EST PAS UNE PASSE FINALE, et c'est le piège qui a coûté une première version. Une
 * passe posée APRÈS tous les systèmes émettait bien ses arcs — je les ai comptés dans le tableau de
 * primitives — mais AUCUN n'arrivait à l'écran. Les deux rendus, SVG et PDF, ne dessinent pas le
 * tableau entier : ils le DÉCOUPENT par système (`ancrages.systemes[].debutPrimitives/
 * finPrimitives`, voir render/svg.js et io/pdf.js), pour ne peindre que les lignes visibles et pour
 * paginer. Tout ce qui est ajouté après la dernière tranche n'appartient à aucune, et disparaît.
 * Chaque primitive doit donc naître DANS la tranche de son système.
 *
 * D'OÙ CE REPORT DE MESURE À MESURE. Une voix qui finit sa mesure sur une note liée laisse son
 * dernier geste « en attente » (`ctx.liaisons`, une entrée par voix) ; la mesure suivante le trouve
 * et referme l'arc — les deux poses étant alors connues, et dans le même système.
 *
 * ET LE SAUT DE LIGNE. Un arc unique traverserait la page de part en part, ce qu'aucune édition ne
 * fait : la convention est DEUX DEMI-ARCS, l'un qui s'échappe à droite après la première note,
 * l'autre qui arrive par la gauche avant la seconde. Le départ doit être tracé pendant la mesure qui
 * PART (sa tranche se referme avec son système), l'arrivée pendant celle qui ARRIVE. On sait lequel
 * des deux cas s'applique parce que le découpage en systèmes est décidé AVANT la pose (voir
 * `debutsDeSysteme`).
 */

/** La longueur d'un demi-arc de liaison coupé par un saut de ligne, en interlignes. */
const DEMI_LIAISON = 2.6;

/**
 * Un demi-arc. `vers` valant +1 il s'échappe à droite de `x`, -1 il arrive par la gauche ; `borne`
 * est le bord du système, qu'il ne franchit pas — sinon l'arc partirait dans la marge, ou
 * par-dessus la clé. Rend l'abscisse de son milieu (où poser une étiquette), ou `null` s'il n'y
 * avait pas la place : mieux vaut rien qu'un moignon de deux pixels.
 */
function demiArc(out, x, y, sens, vers, borne, S) {
    const xBout = vers > 0 ? Math.min(x + DEMI_LIAISON * S, borne) : Math.max(x - DEMI_LIAISON * S, borne);
    if (Math.abs(xBout - x) < 0.6 * S) return null;
    const x1 = Math.min(x, xBout), x2 = Math.max(x, xBout);
    // Le demi-arc s'aplatit vers son bout LIBRE : on tire l'ordonnée de ce bout vers la ligne, ce
    // qui donne la moitié d'arc des éditions plutôt qu'une bosse symétrique qui se lirait comme une
    // liaison complète miniature.
    const yLibre = y + sens * 0.34 * S;
    out.push(courbe(arcLiaison(x1, vers > 0 ? y : yLibre, x2, vers > 0 ? yLibre : y, sens, 0.38 * S),
        G.EPAISSEURS.liaison * S));
    return (x1 + x2) / 2;
}

/**
 * LE GLISSÉ COUPÉ PAR LE SAUT DE LIGNE garde son trait oblique, de part et d'autre : sans lui, il se lisait comme une note tenue (l'arc est le même). `vers`
 * vaut +1 au départ, -1 à l'arrivée ; « sl. » et l'arc ne s'écrivent que pour la corde du haut (voir siglesDeGlisse), et le mot au départ seulement.
 */
function poserDemiGlisse(out, p, n, vers, monte, sigle, borne, S, ST) {
    const poser = (y, demi, surPortee, avecSigle) => {
        const x = p.x + vers * (demi + 0.2 * S), bout = vers > 0 ? Math.min(x + 1.8 * S, borne - 0.3 * S) : Math.max(x - 1.8 * S, borne + 0.3 * S);
        if ((bout - x) * vers < 0.5 * S) return;
        // Sur la portée, le trait part de la tête (ou y arrive) ; sur la tablature, les deux cases sont à la même hauteur et il croise sa corde.
        const pente = monte ? -1 : 1, yPres = surPortee ? y : y - vers * pente * 0.3 * ST, yLoin = surPortee ? y + vers * pente * 0.7 * S : y + vers * pente * 0.3 * ST;
        out.push(ligne(x, yPres, bout, yLoin, G.EPAISSEURS.glisse * S));
        if (!avecSigle) return;
        // Au-dessus de tout l'accord, hampe comprise, comme le glissé entier.
        const haut = surPortee ? Math.min(...p.notes.filter(k => k.yPortee != null).map(k => k.yPortee), p.sensHampe < 0 && p.yHampe != null ? p.yHampe : Infinity) - 0.7 * S : y - 0.8 * ST;
        const cx = demiArc(out, p.x - vers * demi, haut, -1, vers, borne, S);
        if (vers > 0 && cx != null) out.push(texte(cx, haut - 0.95 * S, 'sl.', { taille: S * 1.05, police: 'serif', poids: '600', italique: true }));
    };
    if (n.yPortee != null) poser(n.yPortee, (p.demiTete ?? 0.59) * S, true, sigle.portee);
    if (n.yTab != null && ST != null) poser(n.yTab, n.demiLargeurTab, false, sigle.tab);
}

/** Le demi-arc de DÉPART, tracé dans la mesure qui part — avec son étiquette. */
function poserDemiLiaisonDepart(out, a, na, S, ST, xFinSysteme) {
    // « H » et « P » sont une notation de TABLATURE, et ne s'écrivent qu'AU DÉPART : répétés en tête de ligne, ils se liraient comme un second geste.
    const tab = { hammer: 'H', pull: 'P' }[na.note.lien];
    if (na.yPortee != null) {
        const dA = (a.demiTete ?? 0.59) * S;
        const sens = a.sensHampe < 0 ? 1 : -1;
        demiArc(out, a.x + dA, na.yPortee + sens * 0.55 * S, sens, 1, xFinSysteme, S);
    }
    if (na.yTab != null && ST != null) {
        const cx = demiArc(out, a.x + na.demiLargeurTab, na.yTab + ST * 0.42, 1, 1, xFinSysteme, S);
        if (tab && cx != null) {
            out.push(texte(cx, na.yTab - ST * 0.42, tab,
                { taille: S * 1.1, police: 'serif', poids: '700', italique: true }));
        }
    }
}

/** Le demi-arc d'ARRIVÉE, tracé dans la mesure qui arrive — muet, l'étiquette est au départ. */
function poserDemiLiaisonArrivee(out, d, nb, S, ST, xDebutSysteme) {
    if (nb.yPortee != null) {
        const dB = (d.demiTete ?? 0.59) * S;
        const sens = d.sensHampe < 0 ? 1 : -1;
        demiArc(out, d.x - dB, nb.yPortee + sens * 0.55 * S, sens, -1, xDebutSysteme, S);
    }
    if (nb.yTab != null && ST != null) {
        demiArc(out, d.x - nb.demiLargeurTab, nb.yTab + ST * 0.42, 1, -1, xDebutSysteme, S);
    }
}

/**
 * LE REPORT, appelé par chaque voix de chaque mesure une fois ses propres liaisons posées.
 *
 * Il fait les deux moitiés du travail : refermer ce que la mesure précédente a laissé en attente,
 * puis laisser en attente ce que celle-ci laisse ouvert. `coupe` dit qu'un saut de ligne sépare
 * cette mesure de la suivante — l'information vient du découpage en systèmes, décidé avant la pose.
 */
function reporterLiaison(out, partition, ctx, iVoix, iMesure, poses, S, ST, coupe) {
    const attentes = ctx.liaisons;
    if (!attentes) return;
    const attente = attentes.get(iVoix);
    attentes.delete(iVoix);
    // 1. Refermer.
    if (attente && attente.mesure === iMesure - 1 && poses.length) {
        const d = poses[0];
        const paires = attente.nas.map(na => [na, arriveeParmi(na, d.notes, ST)]).filter(([, nb]) => nb), sigle = siglesDeGlisse(paires);
        for (const [na, nb] of paires) {
            if (attente.iSys === ctx.iSys) poserUneLiaison(out, attente.pose, na, d, nb, S, ST, sigle(na));
            else if (na.note.lien === 'slide') poserDemiGlisse(out, d, nb, -1, attente.monte(na.note, nb.note), sigle(na), ctx.xDebutSysteme ?? -Infinity, S, ST);
            else poserDemiLiaisonArrivee(out, d, nb, S, ST, ctx.xDebutSysteme ?? -Infinity);
        }
    }
    // 2. Laisser en attente — ou, si la ligne se coupe ici, tracer tout de suite le départ.
    const derniere = poses[poses.length - 1];
    // TOUTES les notes liées de l'accord, pas la première : un accord tenu par-dessus la barre n'avait qu'un arc.
    const nas = (derniere?.notes || []).filter(n => n.note.lien);
    if (!nas.length) return;
    // Le sens d'un glissé se lit sur sa note d'arrivée, qui n'est pas encore posée : on la prend dans le morceau.
    const suite = partition.mesures[iMesure + 1]?.voix[iVoix]?.evenements[0]?.notes || [], monte = (n, vers) => (ST == null ? vers.frette > n.frette : (vers.frette ?? 0) > (n.frette ?? 0));
    if (coupe) {
        const paires = nas.map(na => [na, noteLiee(na.note, suite, ST == null)]), sigle = siglesDeGlisse(paires.filter(([, nb]) => nb));
        for (const [na, nb] of paires) {
            if (na.note.lien !== 'slide') poserDemiLiaisonDepart(out, derniere, na, S, ST, ctx.xFinSysteme ?? Infinity);
            else if (nb) poserDemiGlisse(out, derniere, na, 1, monte(na.note, nb), sigle(na), ctx.xFinSysteme ?? Infinity, S, ST);
        }
    }
    attentes.set(iVoix, { mesure: iMesure, iSys: ctx.iSys, pose: derniere, nas, monte });
}

/** La pose où arrive une liaison (voir model/score.js#noteLiee). `ST` absent : pas de tablature, donc un clavier — ou l'aide rythmique, à une note. */
function arriveeParmi(na, notes, ST) {
    const liee = noteLiee(na.note, notes.map(n => n.note), ST == null);
    return liee ? notes.find(n => n.note === liee) : null;
}

function poserLiaisons(out, poses, S, ST) {
    for (let i = 0; i < poses.length - 1; i++) {
        const a = poses[i], b = poses[i + 1];
        const paires = a.notes.filter(n => n.note.lien).map(na => [na, arriveeParmi(na, b.notes, ST)]).filter(([, nb]) => nb), sigle = siglesDeGlisse(paires);
        for (const [na, nb] of paires) poserUneLiaison(out, a, na, b, nb, S, ST, sigle(na));
    }
}
