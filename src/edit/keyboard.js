// Branchement du clavier sur l'éditeur.
//
// TROIS RÈGLES, dans cet ordre :
//   1. Si la frappe vise un champ de saisie (titre, tempo), on ne fait RIEN. Sans cette garde, taper
//      « 120 » dans le tempo poserait aussi trois notes dans la partition — le genre de bug qu'on ne
//      soupçonne qu'après l'avoir vu.
//   2. Un CHIFFRE seul est une case de tablature. C'est le geste central de l'application, et il
//      passe donc avant toute autre interprétation.
//   3. Le reste est cherché dans la table des actions.

import { PAR_TOUCHE, signatureTouche } from './raccourcis.js';

const CHAMPS_DE_SAISIE = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** Les raccourcis qui ne touchent pas au morceau. Tout le reste est retenu en lecture seule : un raccourci ajouté demain l'est d'office. */
const SANS_ECRIRE = new Set(['ctrl+s', 'ctrl+shift+s', 'ctrl+o', 'ctrl+p', 'ctrl+c', '?', 'shift+?']);

/** Vrai si l'évènement part d'un champ où l'utilisateur est en train d'écrire du texte. */
function dansUnChamp(cible) {
    return !!cible && (CHAMPS_DE_SAISIE.has(cible.tagName) || cible.isContentEditable);
}

/**
 * @param {Editeur} editeur
 * @param {object} actions  crochets pour ce que l'éditeur ne gère pas : lecture, fichiers, aide.
 * @returns {function} détacheur
 */
export function brancherClavier(editeur, actions = {}) {
    const surTouche = (e) => {
        // UNE FENÊTRE EST OUVERTE (Réglages, Aide, Rythme, PDF…) : la partition est derrière, on ne la voit pas, donc on n'y
        // écrit pas. Sans cette garde, taper 7 ou Suppr dans l'aide-mémoire modifiait le morceau caché.
        //   • Échap ferme la fenêtre, comme partout ailleurs ;
        //   • une touche tapée DANS la fenêtre garde son effet ordinaire (Tab, Entrée sur un bouton, les flèches de la grille) ;
        //   • une touche tapée AILLEURS (le focus est resté sur un bouton de la barre d'outils, dessous) est retenue ;
        //   • Ctrl+S enregistre quand même : c'est sans risque, et le laisser au navigateur ouvrirait « Enregistrer la page ».
        const fenetre = actions.fenetreOuverte?.();
        if (fenetre) {
            const raccourci = e.ctrlKey || e.metaKey;
            if (e.key === 'Escape') { e.preventDefault(); actions.fermerFenetre?.(); }
            else if (raccourci && /^[sop]$/i.test(e.key)) { e.preventDefault(); if (/^s$/i.test(e.key) && !e.shiftKey) actions.enregistrer?.(); }
            else if (!fenetre.contains(e.target) && !raccourci && e.key !== 'Tab') e.preventDefault();
            return;
        }
        if (dansUnChamp(e.target)) {
            // Échap rend la main au document depuis n'importe quel champ : la seule exception, parce
            // qu'un utilisateur bloqué dans un champ n'a sinon plus de sortie au clavier.
            if (e.key === 'Escape') { e.target.blur(); actions.focusPartition?.(); }
            return;
        }
        const sig = signatureTouche(e);

        // 1. Transport et fichiers — hors de la table des actions, qui ne connaît que l'édition.
        if (sig === 'space') { e.preventDefault(); actions.lectureAlternee?.(); return; }
        // ÉCHAP ABANDONNE D'ABORD LA PLAGE CHOISIE, et n'arrête la lecture que s'il n'y en a pas.
        // L'ordre est celui de l'attente : quand quelque chose est sélectionné à l'écran, Échap veut
        // dire « laisse tomber cette sélection » dans toutes les applications du monde.
        if (sig === 'escape') {
            e.preventDefault();
            if (actions.abandonnerPlage?.()) return;
            actions.arreter?.();
            return;
        }
        // EN « LIRE » (téléphone), un clavier branché joue et ouvre, il n'écrit pas : « rien ne peut être modifié » doit être vrai aussi pour lui.
        // Et il le DIT : une touche refusée en silence passe pour une panne.
        if (actions.lectureSeule?.() && !SANS_ECRIRE.has(sig)) {
            if (/^[0-9]$/.test(e.key) || PAR_TOUCHE.has(sig)) { e.preventDefault(); actions.signalerErreur?.('Tu es en lecture : touche « Écrire », en bas, pour modifier.'); }
            return;
        }
        if (sig === 'ctrl+z') { e.preventDefault(); editeur.annuler(); return; }
        if (sig === 'ctrl+y' || sig === 'ctrl+shift+z') { e.preventDefault(); editeur.retablir(); return; }
        if (sig === 'ctrl+s') { e.preventDefault(); actions.enregistrer?.(); return; }
        if (sig === 'ctrl+shift+s') { e.preventDefault(); actions.exporterJson?.(); return; }
        if (sig === 'ctrl+o') { e.preventDefault(); actions.morceaux?.(); return; }        // « Ouvrir » : la liste des morceaux, d'où l'on importe aussi un fichier
        if (sig === 'ctrl+p') { e.preventDefault(); actions.exporterPdf?.(); return; }
        // COPIER / COLLER UN BLOC DE MESURES — le geste central de la recopie. Ctrl+C et Ctrl+V,
        // c'est-à-dire ce que tout le monde tape sans y penser ; le menu contextuel les propose
        // aussi, pour qui ne cherche pas au clavier.
        //
        // AUCUN CONFLIT AVEC LA COPIE DU NAVIGATEUR : la zone de partition ne contient pas de texte
        // sélectionnable (voir style.css, `user-select: none`), donc rien à copier au sens du
        // navigateur. On préempte quand même explicitement, pour que le geste ne dépende pas de
        // l'absence de sélection.
        // RÉENTENDRE LA MESURE QU'ON RETOUCHE (voir main.js#boucleSurMesureCourante). Alt+Espace
        // parce qu'Espace joue déjà, depuis le début : la même famille de geste, un cran plus près.
        if (sig === 'alt+space') { e.preventDefault(); actions.boucleMesure?.(); return; }
        // ALLER À UNE MESURE — le « go to » de toutes les applications qui en ont un. Ctrl+G est libre
        // ici, et le navigateur ne le réclame pas (à la différence de Ctrl+F, sa recherche de page).
        if (sig === 'ctrl+g') { e.preventDefault(); actions.allerAMesure?.(); return; }
        if (sig === 'ctrl+c') { e.preventDefault(); actions.copierMesures?.(); return; }
        if (sig === 'ctrl+v') { e.preventDefault(); actions.collerMesures?.({}); return; }
        if (sig === 'ctrl+shift+v') { e.preventDefault(); actions.collerMesures?.({ inserer: true }); return; }
        if (sig === '?' || sig === 'shift+?') { e.preventDefault(); actions.aide?.(); return; }
        // ONGLETS — Alt+chiffre va DIRECTEMENT au Nième morceau ouvert, Alt+←/→ au voisin.
        //
        // SAUF SI LA TABLE DES ACTIONS EMPLOIE CE CHIFFRE : Alt+3 est le TRIOLET, annoncé par son bouton, et ce bloc le lui
        // prenait. Avec Maj en plus, c'est toujours l'onglet : Alt+Maj+3 va au troisième.
        //
        // POURQUOI ALT ET NON CTRL+TAB, le réflexe qu'on aurait eu : Ctrl+Tab est capté par le
        // navigateur lui-même (il change d'onglet DU NAVIGATEUR) et ne parvient pas à la page. Alt+N
        // est la convention des applications qui vivent dans un onglet, et Alt seul ne sert à rien
        // d'autre ici — la table des actions n'emploie Alt qu'avec des lettres (alt+m, alt+r) et le 3.
        //
        // `preventDefault` même quand il n'y a pas d'onglet à ce numéro : sur plusieurs navigateurs
        // Alt+chiffre atteint un menu ou un signet, et une touche qui agit UNE FOIS SUR DEUX selon le
        // nombre d'onglets ouverts est pire qu'une touche qui n'agit pas.
        // `e.code` ET NON `e.key` POUR LE CHIFFRE, et c'est indispensable : sur un clavier AZERTY la
        // rangée des chiffres rend « & é " ' ( » sans Maj, et avec Alt des caractères plus exotiques
        // encore selon le système. `signatureTouche` lit `e.key` (ce qu'il faut pour toutes les autres
        // touches, qui sont des lettres), mais ici c'est la POSITION physique qu'on veut — Digit1 est
        // Digit1 sur tous les claviers du monde.
        const chiffre = e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code) ? e.code.slice(5) : null;
        const reserve = chiffre && !e.shiftKey ? PAR_TOUCHE.get('alt+' + chiffre) : null;
        if (chiffre && !reserve) {
            e.preventDefault();
            actions.allerOnglet?.(Number(chiffre) - 1);
            return;
        }
        if (sig === 'alt+arrowright') { e.preventDefault(); actions.ongletVoisin?.(1); return; }
        if (sig === 'alt+arrowleft') { e.preventDefault(); actions.ongletVoisin?.(-1); return; }

        // 1b. Une sélection multiple active (glisser un rectangle sur la partition, voir main.js)
        //     absorbe Suppr/Retour arrière : effacer TOUT ce qui est sélectionné, pas seulement la
        //     case sous le curseur. Sans ce court-circuit, ces mêmes touches tomberaient dans la
        //     table des actions (étape 3) et n'effaceraient que la case courante — la sélection
        //     resterait affichée mais mensongère, comme si elle n'avait jamais servi à rien.
        if ((sig === 'delete' || sig === 'backspace') && actions.aUneSelection?.()) {
            e.preventDefault();
            actions.effacerSelection?.();
            return;
        }

        // 2. Un chiffre seul = une case. Jamais avec Ctrl/Alt, qui appartiennent au navigateur ou aux
        //    raccourcis composés (Alt+3 = triolet).
        if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
            e.preventDefault();
            // Touche MAINTENUE (`repeat`) : des notes répétées, jamais une case 11 ou 22.
            editeur.saisirChiffre(parseInt(e.key, 10), { enchainer: !e.repeat });
            // Refusé au piano (voir Editeur.saisirChiffre) : même relais que la table des actions
            // juste en dessous, pour que le message s'affiche au lieu de disparaître en silence.
            if (editeur.derniereErreur) { actions.signalerErreur?.(editeur.derniereErreur); editeur.derniereErreur = null; }
            return;
        }

        // 3. Table des actions.
        const action = reserve || PAR_TOUCHE.get(sig);
        if (action) {
            e.preventDefault();
            // Voir Editeur.derniereErreur : une commande refusée (pas assez de place dans la
            // mesure, par exemple) le signale ici plutôt que dans l'éditeur, qui ne touche pas au DOM.
            const signaler = () => {
                if (editeur.derniereErreur) { actions.signalerErreur?.(editeur.derniereErreur); editeur.derniereErreur = null; }
            };
            // UN `faire()` PEUT RENDRE UNE PROMESSE (les deux actions qui demandent une valeur —
            // annotation de section, nom d'accord — depuis qu'elles passent par une fenêtre maison
            // plutôt que par `window.prompt`, qui bloquait le fil). On attend alors la fin avant de
            // relever l'erreur, sinon on la lirait AVANT que la commande ait eu lieu. Les autres
            // actions restent strictement synchrones : ce chemin-là ne change pas d'un iota.
            const r = action.faire(editeur, actions);
            if (r && typeof r.then === 'function') r.then(signaler); else signaler();
        }
    };

    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
}
