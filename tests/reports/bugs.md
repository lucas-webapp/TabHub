# Défauts trouvés par les lots de tests (tests/PLAN.md)

Pour chaque défaut confirmé : un titre `## E5-1 — …` (numéro du test, puis rang), la **gravité** (bloquant, gênant, mineur), les **étapes**, l'**attendu**, l'**observé**,
les **écrans** concernés, et l'état (ouvert, corrigé, décidé sans changement). Un doute se note « à confirmer ». Vu sur Chromium seulement.

# Lot 1 — écriture

## F1-1 — Au piano, toutes les notes sont perdues au rechargement (vu dès le lot 1)
**BLOQUANT, perte de données.** Ouvert. Tous les écrans.
Étapes : nouvelle tablature, piano, cliquer deux notes (si4, sol4), attendre une seconde, recharger la page. Attendu : si4 et sol4. Observé : deux notes **0**.
Un accord n'en garde qu'une. Passe par `normaliser` (`src/model/score.js`, `normaliserEvenement`) : la case est bornée à `casesMax`, qui vaut 0 au piano, et deux notes sur la
même « corde » sont réduites à une. Tout ce qui rouvre un morceau y passe : rechargement, `.json`, versions, nuage. Le `.json` exporté, lui, contient encore les bonnes notes.

## E8-1 — Une fenêtre ouverte n'arrête pas le clavier : on écrit derrière elle
**Gênant** (modifie le morceau sans qu'on le voie). Ouvert. Clavier.
Étapes : ouvrir Rythme, Réglages ou Aide, taper 7, 3 ou Suppr. Attendu : rien. Observé : notes écrites ou effacées dans la partition cachée.

## E2-1 — Alt+3 ne fait pas de triolet
**Gênant.** Ouvert. Clavier. Le bouton annonce « Triolet (Alt+3) ». Observé : rien. `edit/keyboard.js` prend Alt+chiffre pour changer d'onglet, avant la table des actions.

## E6-1 — Supprimer la première mesure perd la signature et la tonalité
**Gênant.** Ouvert. Étapes : morceau en 3/4 et ré majeur, supprimer la mesure 1. Attendu : la suivante hérite de 3/4 et ré. Observé : 4/4 et do.
Le commentaire de `supprimerMesure` annonce l'héritage, le code écrit 4/4 et 0.

## E6-2 — Une mesure collée garde l'identifiant de l'original : la boucle se déplace
**Gênant.** Ouvert. Étapes : boucler la mesure 1, la copier, la coller en mesure 3. Attendu : la boucle reste sur la 1. Observé : elle saute sur la 3 (`collerMesures` clone les identifiants).

## E3-1 — Au piano, un clic juste sous la clé de fa n'écrit rien
**Gênant.** Ouvert. Souris (à vérifier au doigt). Du mi2 au ré2, le clic tombe dans la piste de boucle, posée trop près de la portée : il manque deux ou trois notes graves au clic.

## E5-1 — Palm mute sur un silence : le signe est dessiné à une hauteur infinie
**Mineur.** Ouvert. Étapes : curseur sur un silence, M. Observé : « P.M. » invisible et erreur dans la console (`y = Infinity`).

## E2-2 — Triple-croche pointée : la mesure déborde ou se creuse
**Mineur** (rare). Ouvert. Étapes : note seule dans une mesure vide, triple-croche, point. Attendu : 4 temps. Observé : 4,94 temps ; retirer un point peut laisser 3,875 temps.
Le silence restant demanderait une quadruple-croche, que l'appli n'a pas.
