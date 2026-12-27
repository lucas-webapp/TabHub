// L'INTERFACE DU TÉLÉPHONE. Retour utilisateur (27/12) : « il serait bénéfique de changer l'interface pour plus de popovers. Aujourd'hui, c'est trop
// complexe et risqué à utiliser sur téléphone, et on ne comprend pas grand-chose. […] Sur ordinateur, je trouve que ça marche plutôt bien. »
//
// CE QU'ON VOYAIT AVANT : 26 boutons sans nom sur deux bandes qui défilent, la moitié hors de l'écran ; « Supprimer la mesure » contre « Vider la
// suite » ; un « +½ » qui transposait tout le morceau d'un toucher ; des flèches de 30 px posées sur la musique.
//
// CE QUI LE REMPLACE, et les trois règles à ne pas défaire :
//   1. TOUT A UN NOM. Cinq boutons (Durée, Effets, Mesure, Repères, Morceau) ouvrent chacun un popover dont chaque case porte son dessin ET son mot.
//      Le popover prend sa place AU-DESSUS du bouton et la partition se resserre : il ne cache jamais la note dont il parle.
//   2. RIEN NE SE PERD PAR ERREUR. Ce qui efface ou touche tout le morceau est en rouge, à part, et propose « Annuler » ; toucher la partition ne fait
//      jamais qu'y placer le curseur (au piano, on écrit sur le clavier du bas) ; « Lire » range tous les outils d'écriture.
//   3. L'ORDINATEUR ET LA TABLETTE NE CHANGENT PAS : tout dépend de `body.telephone` (telephone.css), posée ici et nulle part ailleurs.
//
// Aucune commande n'est réécrite : les cases rejouent la table edit/raccourcis.js ou les méthodes de main.js que le menu du clic droit appelle déjà.
import { ACTIONS } from '../edit/raccourcis.js';
import { rendreApercu } from './toolbar.js';
import { icone } from './icons.js';
import { el, ouvrirPanneau, ligne, interrupteur, choixMultiples } from './panneau.js';
import { panneauSignature, panneauTonalite, panneauTempo } from './panneaux-musique.js';
import { armureEffective, modeEffectif, signatureEffective, numeroDeMesure, nbMesuresNumerotees } from '../model/score.js';
import { tonaliteDe, nomDeHauteur } from '../model/theory.js';
import { tempoAffiche } from '../model/duration.js';
import { INSTRUMENTS } from '../model/instruments.js';

/** AU DOIGT, et petit dans un sens au moins. La borne de 959 px écarte la tablette couchée dont le clavier a mangé la moitié de l'écran. */
export const REQUETE_TELEPHONE = '(pointer: coarse) and (max-width: 720px), (pointer: coarse) and (max-height: 500px) and (max-width: 959px)';
export const estTelephone = () => window.matchMedia?.(REQUETE_TELEPHONE).matches ?? false;

/** Les noms COURTS, pour une case de 80 px. Le libellé entier reste lu par un lecteur d'écran. */
const NOMS = {
    duree1: 'Ronde', duree2: 'Blanche', duree4: 'Noire', duree8: 'Croche', duree16: 'Double', duree32: 'Triple',
    point: 'Pointée', triolet: 'Triolet', silence: 'Silence', memeRythme: 'Même rythme', aideRythme: 'Aide rythme',
    hammer: 'Hammer-on', pull: 'Pull-off', slide: 'Slide', tie: 'Liaison', bend: 'Bend', palmMute: 'Palm mute', ghost: 'Fantôme', accent: 'Accent',
    staccato: 'Staccato', vibrato: 'Vibrato', harmonique: 'Harmo\u00ADnique', tapping: 'Tapping', laisserSonner: 'Laisser sonner', arpege: 'Accord égrené',
    repriseDebut: 'Début reprise', repriseFin: 'Fin reprise', volta1: '1re fois', volta2: '2e fois', barreDouble: 'Double barre', barreFinale: 'Barre finale',
    levee: 'Levée', annotation: 'Section', accord: 'Accord',
};
const DESSINS = {
    copier: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V5a1 1 0 0 1 1-1h10v1"/>',
    coller: '<path d="M9 4h6v3H9z"/><path d="M9 5H6v15h12V5h-3"/><path d="M12 10v6"/><path d="m9.5 13.5 2.5 2.5 2.5-2.5"/>',
    repeter: '<rect x="3" y="6" width="8" height="12" rx="1.5"/><rect x="13" y="6" width="8" height="12" rx="1.5" stroke-dasharray="2.5 2.5"/>',
    boucle: '<path d="M17 3l3 3-3 3"/><path d="M4 11V9a3 3 0 0 1 3-3h13"/><path d="m7 21-3-3 3-3"/><path d="M20 13v2a3 3 0 0 1-3 3H4"/>',
    aller: '<path d="M4 12h13"/><path d="m12 7 5 5-5 5"/><path d="M20.5 5v14"/>',
    avant: '<path d="M8 8v8"/><path d="M4 12h8"/><path d="M17 5v14"/>',
    apres: '<path d="M16 8v8"/><path d="M12 12h8"/><path d="M7 5v14"/>',
    plusieurs: '<path d="M7 8v8"/><path d="M3 12h8"/><path d="M15 6v12"/><path d="M18.5 6v12"/><path d="M22 6v12"/>',
    inserer: '<path d="M12 4v16"/><path d="M4 12h4"/><path d="M16 12h4"/><path d="m6 10 2 2-2 2"/><path d="m18 10-2 2 2 2"/>',
    ligne: '<path d="M20 5v6a3 3 0 0 1-3 3H5"/><path d="m9 10-4 4 4 4"/>',
    mesure: '<path d="M4 6v12"/><path d="M20 6v12"/><path d="M4 9h16"/><path d="M4 12h16"/><path d="M4 15h16"/>',
    morceau: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    texte: '<path d="M5 6h14"/><path d="M12 6v13"/>',
    loupe: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/><path d="M7.5 10.5h6"/><path d="M10.5 7.5v6"/>',
    livre: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5Z"/><path d="M12 6.5v13"/>',
};
const dessin = (nom) => (DESSINS[nom]
    ? `<svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DESSINS[nom]}</svg>`
    : icone(nom));
const actionDe = (id) => ACTIONS.find((a) => a.id === id);

/** @param {object} app l'application (main.js)   @param {object} crochets ceux de la barre d'outils et du pavé, pour les mêmes refus et le même focus */
export function creerTelephone(app, crochets) {
    const ed = app.editeur, pave = app.el.pave, croix = app.el.dpadFlottant, maisonDeLaCroix = croix.parentElement;
    const L = () => app.lecteur, piano = () => ed.partition.piste.instrument === 'piano';
    let actif = false, ouvert = null, suivis = [], retour = null;

    // ------------------------------------------------------------------------------------------ exécuter, et savoir revenir
    const executer = (faire) => {
        const fini = () => {
            if (ed.derniereErreur) { app.message(ed.derniereErreur, 4000); ed.derniereErreur = null; }
            app.el.zone.focus({ preventScroll: true }); rafraichir();
        };
        const r = faire();
        if (r && typeof r.then === 'function') r.then(fini); else fini();
    };
    /**
     * CE QUI EFFACE LE DIT ET SE DÉFAIT SUR PLACE. Le jeton est l'entrée d'historique que le geste vient de créer : « Annuler » ne défait que CE geste-là,
     * et le message disparaît dès qu'on a fait autre chose — sinon il aurait annulé la suite.
     */
    const avecRetour = (texte, faire) => () => {
        const avant = ed.passe[ed.passe.length - 1], r = faire(), jeton = ed.passe[ed.passe.length - 1];
        if (ed.derniereErreur || jeton === avant || !jeton) return;
        const dit = typeof texte === 'function' ? texte(r) : texte;
        app.message(dit, 7000, { libelle: 'Annuler', faire: () => { retour = null; if (ed.passe[ed.passe.length - 1] === jeton) ed.annuler(); } });
        retour = { jeton, dit };
    };

    // ------------------------------------------------------------------------------------------ les cases d'un popover
    const suivre = (fn) => { suivis.push(fn); fn(); };
    const grille = (corps, colonnes = 4) => { const g = el('div', 'tel-grille'); g.style.setProperty('--colonnes', colonnes); corps.append(g); return g; };
    /** Une case : son dessin (ou sa valeur) au-dessus, son nom dessous. */
    const tuile = (hote, { id, nom, apercu, valeur, titre, faire, allumee, visible, classe = '' }) => {
        const b = el('button', 'tel-tuile ' + classe), haut = el('span', valeur ? 'tel-valeur' : 'tel-dessin'), bas = el('span', 'tel-nom');
        if (id) b.dataset.action = id;
        if (apercu) haut.innerHTML = apercu;
        b.append(haut, bas);
        b.addEventListener('click', () => executer(faire));
        suivre(() => {
            const n = typeof nom === 'function' ? nom() : nom; bas.textContent = n;
            if (valeur) haut.textContent = valeur();
            b.setAttribute('aria-label', (titre || n) + (valeur ? ` : ${valeur()}` : ''));
            if (visible) b.hidden = !visible();
            if (allumee) { const a = !!allumee(); b.classList.toggle('actif', a); b.setAttribute('aria-pressed', String(a)); }
        });
        hote.append(b); return b;
    };
    /** La case d'une action de la table : même geste, même état et même visibilité que son bouton d'ordinateur. */
    const deLaTable = (hote, id, plus = {}) => {
        const a = actionDe(id); if (!a) return null;
        return tuile(hote, { id, nom: NOMS[id] || a.libelle, titre: a.libelle, apercu: rendreApercu(a), faire: () => a.faire(ed, crochets),
            allumee: a.actif && (() => a.actif(ed)), visible: typeof a.palette === 'function' ? () => a.palette(ed) : null, ...plus });
    };
    const numero = () => numeroDeMesure(ed.partition, ed.curseur.mesure);
    const nomMesure = () => (numero() == null ? 'la levée' : `la mesure ${numero()}`);

    const TIROIRS = {
        duree: { nom: 'Durée', titre: () => 'Durée de la note', remplir(corps) {
            const figures = grille(corps, 6); for (const v of [1, 2, 4, 8, 16, 32]) deLaTable(figures, 'duree' + v);
            const g = grille(corps, 4);
            deLaTable(g, 'point'); deLaTable(g, 'triolet'); deLaTable(g, 'silence');
            tuile(g, { id: 'nolet', nom: '5, 6, 7…', titre: 'Autre n-olet : quintolet, sextolet, septolet', apercu: rendreApercu({ apercu: { type: 'glypheNolet', chiffre: 5 } }), faire: () => app.choisirNolet() });
            tuile(g, { id: 'inserer', nom: 'Insérer ici', titre: 'Insérer une note après celle-ci', apercu: dessin('inserer'), faire: () => ed.insererEvenement() });
            tuile(g, { id: 'retirer', nom: 'Retirer ici', titre: 'Retirer cette note et ramener la suite', apercu: dessin('moins'), faire: avecRetour('Note retirée, la suite a reculé', () => ed.supprimerEvenement()) });
            deLaTable(g, 'memeRythme', { titre: 'Reprendre le rythme de la mesure précédente' }); deLaTable(g, 'aideRythme');
        } },
        effets: { nom: 'Effets', titre: () => 'Effets sur la note', remplir(corps) {
            const aide = el('p', 'tel-aide'); corps.append(aide);
            const g = grille(corps, 5);
            for (const a of ACTIONS.filter((x) => x.groupe === 'effet')) deLaTable(g, a.id);
            // SANS NOTE, UN EFFET NE FAIT RIEN : le dire, plutôt que quatorze boutons muets.
            suivre(() => { const n = !!ed.noteVisee(); g.classList.toggle('tel-inerte', !n); aide.hidden = n; aide.textContent = 'Touche d\'abord une note sur la partition.'; });
        } },
        mesure: { nom: 'Mesure', large: true, titre: () => (numero() == null ? 'Levée' : `Mesure ${numero()} sur ${nbMesuresNumerotees(ed.partition)}`), remplir(corps) {
            const alerte = el('div', 'tel-alerte'), dit = el('p', 'tel-aide'), g0 = el('div', 'tel-grille'); g0.style.setProperty('--colonnes', 2);
            alerte.append(dit, g0); corps.append(alerte);
            tuile(g0, { id: 'corrigerDebordement', nom: () => (ed.ecartMesure() > 0 ? 'Mettre le trop après' : 'Compléter par un silence'), apercu: dessin('corriger'), faire: () => ed.corrigerDebordement() });
            tuile(g0, { id: 'absorberDette', nom: 'Raccourcir la suite', apercu: dessin('absorber'), faire: () => ed.absorberDette(), visible: () => ed.ecartMesure() > 1e-9 });
            suivre(() => {
                const e = ed.ecartMesure(); alerte.hidden = Math.abs(e) < 1e-9;
                dit.textContent = e > 0 ? `Cette mesure est trop longue : ${crochets.texteDeDuree(e)} de trop.` : `Cette mesure est trop courte : il manque ${crochets.texteDeDuree(-e)}.`;
            });
            const g = grille(corps, 4);
            tuile(g, { id: 'ajouterAvant', nom: 'Ajouter avant', apercu: dessin('avant'), faire: () => ed.ajouterMesure(false) });
            deLaTable(g, 'ajouterMesure', { nom: 'Ajouter après', apercu: dessin('apres') });
            tuile(g, { id: 'plusieurs', nom: 'En ajouter…', titre: 'Ajouter plusieurs mesures', apercu: dessin('plusieurs'), faire: () => app.ajouterDesMesures() });
            tuile(g, { id: 'dupliquerMesure', nom: 'Répéter', titre: 'Répéter cette mesure juste après', apercu: dessin('repeter'), faire: () => ed.dupliquerMesure() });
            tuile(g, { id: 'copier', nom: 'Copier', titre: 'Copier cette mesure', apercu: dessin('copier'), faire: () => {
                ed.copierMesures(ed.curseur.mesure, ed.curseur.mesure); app.message(`Copie de ${nomMesure()} prête : va où tu veux, puis « Coller après »`, 3600);
            } });
            tuile(g, { id: 'coller', nom: 'Coller après', titre: 'Coller la mesure copiée après celle-ci', apercu: dessin('coller'), faire: app._collerMesures({ inserer: true }), visible: () => ed.peutCollerMesures() });
            tuile(g, { id: 'boucle', nom: () => (app._mesureEnBoucle() ? 'Ôter la boucle' : 'En boucle'), titre: 'Répéter cette mesure pendant la lecture', apercu: dessin('boucle'), allumee: () => app._mesureEnBoucle(), faire: () => app.basculerBoucleIci() });
            tuile(g, { id: 'aller', nom: 'Aller à…', titre: 'Aller à une mesure', apercu: dessin('aller'), faire: () => app.allerAUneMesure() });
            // À PART ET EN ROUGE : ces deux-là voisinaient avec « Ajouter une mesure », sans un mot, à un doigt près.
            const d = grille(corps, 2); d.classList.add('tel-danger');
            tuile(d, { id: 'viderSuite', nom: 'Effacer à partir d\'ici', titre: 'Effacer les notes de cette mesure, du curseur à la barre', apercu: dessin('viderSuite'), classe: 'tel-rouge', faire: avecRetour('Fin de la mesure effacée', () => ed.viderSuite()) });
            tuile(d, { id: 'supprimerMesure', nom: 'Supprimer la mesure', apercu: dessin('poubelle'), classe: 'tel-rouge', faire: () => {
                if (ed.partition.mesures.length <= 1) { app.message('C\'est la seule mesure du morceau : elle reste.'); return; }
                const m = nomMesure(); avecRetour(`${m[0].toUpperCase()}${m.slice(1)} est supprimée`, () => ed.supprimerMesure())();
            } });
        } },
        reperes: { nom: 'Repères', large: true, titre: () => 'Reprises et repères', remplir(corps) {
            const g = grille(corps, 4);
            for (const id of ['annotation', 'accord', 'repriseDebut', 'repriseFin', 'volta1', 'volta2', 'barreDouble', 'barreFinale']) deLaTable(g, id);
            for (const a of ACTIONS.filter((x) => x.id.startsWith('repere-'))) deLaTable(g, a.id);
            deLaTable(g, 'levee');
            tuile(g, { id: 'saut', nom: 'Aller à la ligne', titre: 'Commencer une nouvelle ligne à cette mesure', apercu: dessin('ligne'), allumee: () => ed.mesureCourante().sautAvant, faire: () => ed.basculerSautDeLigne() });
        } },
        morceau: { nom: 'Morceau', large: true, titre: () => ed.partition.meta.titre || 'Le morceau', remplir(corps) {
            const g = grille(corps, 3), ancre = () => g;
            tuile(g, { id: 'signature', nom: 'Signature', valeur: () => { const s = signatureEffective(ed.partition, ed.curseur.mesure); return `${s.battements}/${s.unite}`; }, faire: () => { panneauSignature(app, ancre()); } });
            tuile(g, { id: 'tonalite', nom: 'Tonalité', valeur: () => tonaliteDe(armureEffective(ed.partition, ed.curseur.mesure), modeEffectif(ed.partition, ed.curseur.mesure)).nom, faire: () => { panneauTonalite(app, ancre()); } });
            tuile(g, { id: 'tempo', nom: 'Tempo', valeur: () => String(tempoAffiche(ed.partition.meta)), faire: () => { panneauTempo(app, ancre()); } });
            tuile(g, { id: 'titre', nom: 'Titre, artiste', apercu: dessin('texte'), faire: () => { app.ouvrirEditeurEnTete({ x: 12, y: 60 }); } });
            tuile(g, { id: 'instrument', nom: () => INSTRUMENTS[ed.partition.piste.instrument]?.nom || 'Instrument', titre: 'Instrument, accordage et capo', apercu: dessin('guitare'), faire: () => app.ouvrirReglages('Morceau') });
            deLaTable(g, 'ternaire', { nom: 'Ternaire', apercu: rendreApercu({ apercu: { type: 'texteGras', texte: '♪♪' } }) });
            // Les deux voix sont interdites de palette sur un écran étroit, faute de place : ici elle ne manque pas, d'où `visible` réécrit.
            deLaTable(g, 'deuxVoix', { nom: 'Deux voix', visible: () => !piano() });
            tuile(g, { id: 'basculerVoix', nom: 'Voix écrite', titre: 'Changer de voix', valeur: () => `${ed.curseur.voix + 1} sur ${ed.nbVoixMesure()}`, visible: () => !piano() && ed.nbVoixMesure() > 1, faire: () => ed.basculerVoix() });
            // TRANSPOSER SE LIT EN ENTIER : « +½ » seul passait pour « cette note ».
            const t = el('div', 'tel-transposer'); t.append(el('span', '', 'Transposer tout le morceau'));
            for (const [d, signe, sens] of [[-1, '−½', 'plus bas'], [1, '+½', 'plus haut']]) {
                const b = el('button', 'btn-neutre', signe); b.dataset.action = d < 0 ? 'transposerBas' : 'transposerHaut'; b.setAttribute('aria-label', `Tout le morceau un demi-ton ${sens}`);
                b.addEventListener('click', () => executer(avecRetour((r) => `Tout le morceau est un demi-ton ${sens}${r?.deplacees ? ` (${r.deplacees} note${r.deplacees > 1 ? 's' : ''} changée${r.deplacees > 1 ? 's' : ''} de corde)` : ''}`, () => ed.transposerMorceau(d))));
                t.append(b);
            }
            corps.append(t);
        } },
    };

    // ------------------------------------------------------------------------------------------ les pièces à l'écran
    const bloc = el('div', 'tel-ecriture'), contexte = el('div', 'tel-contexte'), tiroir = el('section', 'tel-tiroir'), outils = el('div', 'tel-outils');
    bloc.id = 'telephone'; contexte.id = 'tel-contexte'; tiroir.id = 'tel-tiroir'; tiroir.hidden = true;
    outils.setAttribute('role', 'toolbar'); outils.setAttribute('aria-label', 'Outils d\'écriture');
    const boutons = {};
    for (const [cle, t] of Object.entries(TIROIRS)) {
        const b = boutons[cle] = el('button', 'tel-outil'); b.dataset.tiroir = cle; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'tel-tiroir');
        const d = el('span', 'tel-dessin'); d.innerHTML = { effets: dessin('hammerOn'), mesure: dessin('mesure'), reperes: dessin('repriseFin'), morceau: dessin('morceau') }[cle] || '';
        b.append(d, el('span', 'tel-nom', t.nom)); b.addEventListener('click', () => basculer(cle)); outils.append(b);
    }
    bloc.append(contexte, tiroir, outils); pave.before(bloc);

    /** LE CLAVIER DU PIANO : une octave, à la place des chiffres qui n'y écrivent rien (« Au piano, clique directement sur la portée »). */
    const octaves = [4, 3], touches = [], clavier = el('div', 'tel-clavier'); clavier.setAttribute('role', 'group'); clavier.setAttribute('aria-label', 'Clavier');
    const main = () => Math.min(1, ed.curseur.voix), midiDe = (k) => 12 * (octaves[main()] + 1) + k;
    [0, 2, 4, 5, 7, 9, 11, 1, 3, 6, 8, 10].forEach((k) => {
        const noire = [1, 3, 6, 8, 10].includes(k), b = el('button', noire ? 'touche-noire' : 'touche-blanche'); b.dataset.note = k;
        if (noire) b.style.left = `calc(${{ 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 }[k]} * 100% / 7)`;
        b.addEventListener('click', () => executer(() => ed.saisirHauteur(midiDe(k)))); touches.push([k, b]); clavier.append(b);
    });
    const touchePiano = (cle, faire) => { const b = el('button', 'btn-pave tel-piano-' + cle); b.addEventListener('click', () => executer(faire)); pave.append(b); return b; };
    pave.append(clavier);
    const octave = (d) => { const m = main(); octaves[m] = Math.max(1, Math.min(7, octaves[m] + d)); };
    const bMoins = touchePiano('moins', () => octave(-1)), bPlus = touchePiano('plus', () => octave(1)), bMain = touchePiano('main', () => {
        if (ed.nbVoixMesure() < 2) ed.ajouterVoix(); else ed.basculerVoix();
    });
    bMoins.innerHTML = '<small>Octave</small>−'; bPlus.innerHTML = '<small>Octave</small>+';
    bMoins.setAttribute('aria-label', 'Une octave plus bas'); bPlus.setAttribute('aria-label', 'Une octave plus haut');

    // La barre du bas : « Vue » et le choix Lire / Écrire. Ils servent aussi quand les outils d'écriture sont rangés, d'où leur place avec la lecture.
    const vue = el('button', 'btn-icone tel-seul'), mode = el('div', 'tel-mode tel-seul'), transport = document.querySelector('.transport');
    vue.id = 'tel-vue'; vue.innerHTML = dessin('loupe'); vue.setAttribute('aria-label', 'Affichage : taille, mesures par ligne'); vue.setAttribute('aria-haspopup', 'dialog');
    vue.addEventListener('click', panneauVue);
    mode.id = 'tel-mode'; mode.setAttribute('role', 'group'); mode.setAttribute('aria-label', 'Lire ou écrire');
    const segments = [['lire', 'Lire', 'livre'], ['ecrire', 'Écrire', 'crayon']].map(([cle, nom, d]) => {
        const b = el('button', 'tel-segment'); b.dataset.mode = cle; b.innerHTML = dessin(d); b.append(el('span', '', nom));
        b.addEventListener('click', () => { if ((cle === 'ecrire') !== app.paveActif) changerDeMode(cle); app.el.zone.focus({ preventScroll: true }); });
        mode.append(b); return [cle, b];
    });
    transport.append(vue, mode);
    const metro = document.getElementById('btn-metronome-options'); metro.insertAdjacentHTML('beforeend', icone('metronome', 'tel-seul'));

    function panneauVue() {
        ouvrirPanneau(vue, { id: 'panneau-vue', titre: 'Affichage', clair: true, retour: () => app.el.zone.focus({ preventScroll: true }), construire(corps) {
            const taille = el('div', 'panneau-rang'), note = el('span', 'tel-taille');
            const montrer = () => { const [cran, sur] = app.cranDeZoom(); note.textContent = `${cran} sur ${sur}`; moins.disabled = cran === 1; plus.disabled = cran === sur; };
            const loupe = (d, t, nom) => { const b = el('button', 'btn-neutre tel-loupe', t); b.setAttribute('aria-label', nom); b.addEventListener('click', () => { app.changerZoom(d); app.suivreLeCurseur(); montrer(); }); return b; };
            const moins = loupe(-1, 'A−', 'Musique plus petite'), plus = loupe(1, 'A+', 'Musique plus grande');
            taille.append(moins, note, plus);
            const mesures = choixMultiples('Mesures par ligne', app.boutonsMesuresLigne.map(({ valeur }) => [valeur, valeur ? String(valeur) : 'Auto']), () => app.mesuresParLigne,
                (v) => app.boutonsMesuresLigne.find((x) => x.valeur === v).el.click());
            corps.append(ligne('Taille de la musique', taille), ligne('Mesures par ligne', mesures));
            if (!piano()) corps.append(interrupteur('Tablature seule, sans la portée', () => app.tabSeule, () => app.appliquerTabSeule(!app.tabSeule)));
            corps.append(interrupteur('Suivre la musique pendant la lecture', () => app.prefs.lire('suivreLecture'), () => app.prefs.ecrire('suivreLecture', !app.prefs.lire('suivreLecture'))));
            const tout = el('button', 'btn-neutre', 'Tous les réglages…'); tout.addEventListener('click', () => app.ouvrirReglages('Affichage')); corps.append(tout);
            montrer();
        } });
    }

    // ------------------------------------------------------------------------------------------ ouvrir, fermer, changer de mode
    /**
     * LE DOIGT TOMBE SOUVENT UNE CORDE À CÔTÉ. Un effet se pose sur une note : quand le curseur est au bon moment mais sur une corde vide, il rejoint
     * la plus proche. Seulement quand on s'occupe d'effets : ailleurs, une corde vide est l'endroit où l'on veut écrire.
     */
    function rejoindreLaNote() {
        const notes = ed.evenementCourant()?.notes || [];
        if (piano() || !notes.length || ed.noteVisee()) return;
        const c = ed.curseur; ed.placerCurseur(c.mesure, c.evenement, [...notes].sort((a, b) => Math.abs(a.corde - c.corde) - Math.abs(b.corde - c.corde))[0].corde, c.voix);
    }
    /** La hauteur de la partition vient de changer : la note en cours doit rester sous les yeux. */
    const recaler = () => requestAnimationFrame(() => { app.dessiner(); app.suivreLeCurseur(); });
    function basculer(cle) { if (ouvert === cle) fermer(); else ouvrir(cle); app.el.zone.focus({ preventScroll: true }); }
    function ouvrir(cle) {
        const t = TIROIRS[cle]; if (!t || !actif) return;
        ouvert = cle; suivis = []; if (cle === 'effets') rejoindreLaNote();
        const tete = el('div', 'panneau-tete'), titre = el('div', 'panneau-titre'), ok = el('button', 'btn-neutre panneau-ok', 'OK'), corps = el('div', 'tel-corps');
        ok.setAttribute('aria-label', `Fermer « ${t.nom} »`); ok.addEventListener('click', () => basculer(cle));
        tete.append(titre, ok); t.remplir(corps); suivre(() => { titre.textContent = t.titre(); });
        tiroir.replaceChildren(tete, corps); tiroir.hidden = false; tiroir.dataset.tiroir = cle; tiroir.setAttribute('aria-label', t.nom); corps.scrollTop = 0;
        document.body.classList.add('tel-tiroir-ouvert'); document.body.classList.toggle('tel-tiroir-large', !!t.large);
        montrerBoutons(); recaler();
    }
    function fermer() {
        if (!ouvert) return;
        ouvert = null; suivis = []; tiroir.hidden = true; tiroir.replaceChildren();
        document.body.classList.remove('tel-tiroir-ouvert', 'tel-tiroir-large'); montrerBoutons(); recaler();
    }
    function montrerBoutons() {
        for (const [cle, b] of Object.entries(boutons)) { b.setAttribute('aria-expanded', String(cle === ouvert)); b.classList.toggle('ouvert', cle === ouvert); }
        const b = boutons[ouvert]; if (!b) return;
        // Mesuré sur l'écran et non par `offsetLeft`, qui part du bord de la PAGE : téléphone couché, la pointe partait à 460 px, hors de l'écran.
        const r = b.getBoundingClientRect(); tiroir.style.setProperty('--fleche', `${r.left + r.width / 2 - tiroir.getBoundingClientRect().left}px`);
    }
    function changerDeMode(cle) {
        fermer(); app.appliquerPave(cle === 'ecrire'); requestAnimationFrame(() => app.suivreLeCurseur());
        app.message(cle === 'ecrire' ? 'Écriture : touche une corde, puis une case.' : 'Lecture : tes notes ne risquent rien.', 2200);
    }

    // ------------------------------------------------------------------------------------------ où l'on en est, en toutes lettres
    const nomSansOctave = (midi) => nomDeHauteur(midi, 0, true).replace(/-?\d+$/, '').toLowerCase();
    function phrase() {
        const c = ed.curseur, m = numero() == null ? 'Levée' : `Mesure ${numero()}`, bouts = [m];
        if (piano()) {
            const l = [...ed.evenementCourant().notes].sort((a, b) => a.frette - b.frette).map((n) => nomDeHauteur(n.frette, armureEffective(ed.partition, c.mesure), true).toLowerCase());
            bouts.push(c.voix ? 'main gauche' : 'main droite', l.length ? l.join(' ') : 'touche une note');
        } else {
            if (ed.nbVoixMesure() > 1) bouts.push(`voix ${c.voix + 1}`);
            bouts.push(`corde ${c.corde + 1} (${nomSansOctave(ed.partition.piste.accordage.cordes[c.corde])})`);
            const note = ed.noteCourante(), d = ed._dernierChiffre;
            if (note) bouts.push(`case ${note.frette}`); else if (d) bouts.push(`écrit : ${d.valeur}`);
        }
        const e = ed.ecartMesure();
        if (Math.abs(e) > 1e-9) return { texte: `${bouts.slice(0, 2).join(' · ')} · ${e > 0 ? 'trop longue' : 'incomplète'}`, alerte: true };
        const vide = !ed.partition.mesures.some((x) => x.voix.some((v) => v.evenements.some((y) => y.notes.length)));
        return { texte: vide && !piano() ? 'Touche une corde, puis le numéro de la case' : bouts.join(' · '), alerte: false };
    }

    function rafraichir() {
        if (!actif) return;
        document.body.classList.toggle('tel-piano', piano());
        for (const [cle, b] of segments) { const a = (cle === 'ecrire') === app.paveActif; b.classList.toggle('actif', a); b.setAttribute('aria-pressed', String(a)); }
        document.getElementById('btn-stop').classList.toggle('au-repos', L().etat !== 'lecture' && L().etat !== 'pause');
        metro.classList.toggle('tel-allume', L().metronomeActif || L().decompteActif);
        if (retour && ed.passe[ed.passe.length - 1] !== retour.jeton) {
            if (app.el.message.textContent.startsWith(retour.dit)) app.el.message.classList.remove('visible');
            retour = null;
        }
        if (!app.paveActif) return;
        const p = phrase(); contexte.textContent = p.texte; contexte.classList.toggle('tel-ecart', p.alerte);
        const d = ed.dureeVisee(), figure = boutons.duree.firstChild, cle = d.valeur + (d.points ? '.' : '');
        if (figure.dataset.figure !== cle) { figure.dataset.figure = cle; figure.innerHTML = rendreApercu(actionDe('duree' + d.valeur)) + (d.points ? '<b>.</b>' : ''); }
        boutons.effets.classList.toggle('allume', ACTIONS.some((a) => a.groupe === 'effet' && a.actif?.(ed)));
        boutons.mesure.classList.toggle('alerte', p.alerte);
        if (piano()) {
            const jouees = new Set(ed.evenementCourant().notes.map((n) => n.frette));
            for (const [k, b] of touches) {
                const nom = nomDeHauteur(midiDe(k), 0, true); b.classList.toggle('actif', jouees.has(midiDe(k))); b.setAttribute('aria-label', nom);
                b.setAttribute('aria-pressed', String(jouees.has(midiDe(k)))); if (b.className.includes('blanche')) b.textContent = k ? nom.replace(/-?\d+$/, '') : nom;
            }
            bMain.innerHTML = `<small>Main</small>${main() ? 'gauche' : 'droite'}`; bMain.setAttribute('aria-label', `Main ${main() ? 'gauche' : 'droite'}, toucher pour changer`);
        }
        for (const fn of suivis) { try { fn(); } catch (err) { console.error('Popover du téléphone :', err); } }
    }

    /** Un téléphone qu'on tourne reste un téléphone ; une fenêtre qu'on élargit cesse de l'être, et tout reprend sa place. */
    function appliquer() {
        const oui = estTelephone(); if (oui === actif) return;
        if (!oui) fermer();
        actif = oui; document.body.classList.toggle('telephone', oui);
        (oui ? pave : maisonDeLaCroix).append(croix);
        if (app.page) { app.remplirReglages(); recaler(); }
    }
    window.matchMedia?.(REQUETE_TELEPHONE).addEventListener?.('change', appliquer);
    window.addEventListener('resize', () => { if (ouvert) requestAnimationFrame(montrerBoutons); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ouvert && !document.querySelector('.panneau')) fermer(); });
    appliquer();
    return { rafraichir, apresToucher: () => { if (ouvert === 'effets') rejoindreLaNote(); }, ouvrir, fermer, ouvert: () => ouvert, actif: () => actif, enLecture: () => actif && !app.paveActif, ecrire: () => changerDeMode('ecrire') };
}
