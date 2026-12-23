// Sauvegarde et ouverture de fichiers .json.
//
// LE FICHIER EST LE MODÈLE, tel quel. Pas de format d'échange intermédiaire, pas de conversion : ce
// qu'on écrit est la structure décrite dans model/score.js, indentée pour rester lisible et
// modifiable à la main. Un utilisateur qui ouvre son .json dans un éditeur de texte doit reconnaître
// sa partition — c'est ce qui rend le format durable, et ce qui permet de diagnostiquer un fichier
// abîmé sans outil.

import { normaliser } from '../model/score.js';
// LES DEUX BRIQUES DE NOMMAGE ONT DÉMÉNAGÉ dans io/fichiers.js, avec la règle complète qu'elles ne
// portaient qu'à moitié (voir là-bas : la forme « TabHub - Morceau - Type - Date Heure », reprise de
// HarmoHub). Elles sont RÉEXPORTÉES ici parce que quatre modules et trois bancs les importent de
// `json.js` depuis le premier jour — casser ces chemins n'apporterait rien, et le commentaire qui
// disait « le seul endroit qui décide d'un nom de fichier » est simplement devenu vrai ailleurs.
export { nomDeFichierSur, nomDuMorceau } from './fichiers.js';
import { nomPour, enregistrerFichier, TYPES, morceauDe } from './fichiers.js';

/**
 * Déclenche le téléchargement d'un contenu. Un lien `download` synthétique plutôt qu'une nouvelle
 * fenêtre : le navigateur enchaîne directement sur « Enregistrer sous », sans onglet intermédiaire
 * ni fenêtre surgissante à autoriser.
 */
export function telecharger(contenu, nomFichier, typeMime) {
    const blob = contenu instanceof Blob ? contenu : new Blob([contenu], { type: typeMime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nomFichier;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Libéré au tour suivant : révoquer immédiatement annulerait le téléchargement sur certains
    // navigateurs, qui n'ont pas encore lu l'URL au moment où `click()` rend la main.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Exporte la partition. Rangée dans le dossier choisi si possible, téléchargée sinon — voir
 * io/fichiers.js#enregistrerFichier, le point de passage unique. Rend le RÉSULTAT (où le fichier a
 * atterri), pas seulement son nom : c'est ce qui permet d'annoncer la bonne destination. */
export async function enregistrerPartition(partition, racine) {
    const contenu = JSON.stringify({ ...partition, meta: { ...partition.meta, modifieLe: new Date().toISOString() } }, null, 2);
    return enregistrerFichier(contenu, {
        morceau: morceauDe(partition) || 'tablature', type: TYPES.morceau, extension: 'json',
        dossier: 'morceaux', typeMime: 'application/json', racine,
    });
}

/**
 * Lit un fichier choisi par l'utilisateur.
 *
 * Le contenu passe par `normaliser`, qui borne chaque champ : un .json est une entrée non fiable, et
 * une corde 12 sur une guitare à six cordes ferait planter le rendu à la première ligne cherchée.
 * Les erreurs remontent avec un message en clair — « ce n'est pas un fichier TabHub » vaut mieux
 * qu'une exception dans la console.
 */
/**
 * CE JSON EST-IL UN MORCEAU ? `normaliser` répare tout, y compris ce qui n'a rien d'une partition : n'importe quel `.json` (un
 * `package.json`, un tableau vide) devenait un « Sans titre » vierge, ouvert À LA PLACE du morceau. On exige donc ce que tout
 * fichier TabHub porte depuis la première version : au moins une mesure, avec ses voix ou (format 1) ses évènements à plat.
 * Le champ `format` n'est pas exigé : les plus anciens fichiers ne l'ont pas tous.
 */
export function estUnMorceau(brut) {
    return !!brut && typeof brut === 'object' && Array.isArray(brut.mesures)
        && brut.mesures.some(m => m && (Array.isArray(m.voix) || Array.isArray(m.evenements)));
}

export async function lireFichierPartition(fichier) {
    if (!fichier) throw new Error('Aucun fichier sélectionné.');
    if (fichier.size > 12 * 1024 * 1024) throw new Error('Fichier trop volumineux pour une tablature (plus de 12 Mo).');
    const texte = await fichier.text();
    let brut;
    try {
        brut = JSON.parse(texte);
    } catch (err) {
        throw new Error('Fichier illisible : ce n\'est pas du JSON valide.');
    }
    if (brut?.format === 'tabhub-sauvegarde') {
        throw new Error('C\'est une sauvegarde complète : elle s\'importe depuis la fenêtre du nuage. Le morceau en cours n\'a pas changé.');
    }
    if (!estUnMorceau(brut)) throw new Error('Ce n\'est pas un morceau TabHub. Le morceau en cours n\'a pas changé.');
    return normaliser(brut);
}
