// LES PRÉFÉRENCES DE L'APPAREIL ajoutées le 27/12 (« ajouter des paramètres très utiles pour tabhub, par exemple distance interligne ») : une
// table, une ligne par réglage. Rien ici ne va dans le morceau ni au nuage. Ajouter un réglage = une ligne ci-dessous et une commande
// `data-pref="nom"` dans index.html ; ui/reglages.js la câble, `surChange` dit à l'application ce qu'il faut refaire.
//
// LES VALEURS D'ORIGINE REDONNENT EXACTEMENT L'APPLICATION D'AVANT, l'écran qui reste allumé excepté (il ne change rien à la musique).
import { GEO_DEFAUT } from '../engine/layout.js';

export const PREFERENCES = {
    // En interlignes de portée. Sous 1,6, les notes graves d'une ligne mordent sur la suivante (même borne qu'au PDF).
    ecartLignes: { cle: 'tabhub.ecartLignes', defaut: GEO_DEFAUT.ecartSystemes, min: 1.6, max: 9, pas: 0.2 },
    // Jamais MOINS que l'origine : les hampes, « P.M. » et vibratos occupent déjà cette place.
    ecartTab: { cle: 'tabhub.ecartTab', defaut: GEO_DEFAUT.ecartPorteeTab, min: GEO_DEFAUT.ecartPorteeTab, max: 9.6, pas: 0.2 },
    chiffres: { cle: 'tabhub.chiffres', defaut: 'normale', choix: [['petite', 'Petits'], ['normale', 'Normaux'], ['grande', 'Grands']] },
    numeros: { cle: 'tabhub.numeros', defaut: 'toutes', choix: [['toutes', 'Tous'], ['lignes', 'Un par ligne'], ['non', 'Aucun']] },
    apercuSaisie: { cle: 'tabhub.apercuSaisie', defaut: true },
    suivreLecture: { cle: 'tabhub.suivreLecture', defaut: true },
    ecranAllume: { cle: 'tabhub.ecranAllume', defaut: true },
};

/** Une valeur relue ou saisie, ramenée dans ce que le réglage accepte : rien de retenu sur l'appareil ne doit pouvoir abîmer la partition. */
export function valeurSure(nom, brut) {
    const p = PREFERENCES[nom];
    if (typeof p.defaut === 'boolean') return brut === true || brut === '1' ? true : brut === false || brut === '0' ? false : p.defaut;
    if (p.choix) return p.choix.some(([v]) => v === brut) ? brut : p.defaut;
    const n = typeof brut === 'number' ? brut : parseFloat(brut);
    return Number.isFinite(n) ? Math.min(p.max, Math.max(p.min, Math.round(n * 100) / 100)) : p.defaut;
}

export function creerPreferences(surChange) {
    const valeurs = {};
    for (const nom of Object.keys(PREFERENCES)) {
        let brut = null; try { brut = localStorage.getItem(PREFERENCES[nom].cle); } catch (e) { /* celles d'origine */ }
        valeurs[nom] = valeurSure(nom, brut);
    }
    return {
        lire: (nom) => valeurs[nom],
        ecrire(nom, brut) {
            const v = valeurSure(nom, brut);
            if (v === valeurs[nom]) return;
            valeurs[nom] = v;
            try { localStorage.setItem(PREFERENCES[nom].cle, typeof v === 'boolean' ? (v ? '1' : '0') : String(v)); } catch (e) { /* vaut pour cette séance */ }
            surChange(nom, v);
        },
    };
}
