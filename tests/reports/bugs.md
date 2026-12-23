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

# Lot 2 — son

Le rythme et les hauteurs sont justes sur tout le corpus, son de secours et piano (factice). Quatre points :

## S8-1 — Le son sature quand beaucoup de notes sonnent ensemble
**Gênant.** Ouvert. Étapes : volumes à 100, accords pleins, métronome. Attendu : crête sous 1. Observé : 1,26 (son de secours) ; 1,05 sur le morceau de 48 mesures aux volumes d'origine.
Aucun limiteur dans `src/audio/player.js`. Avec les vrais échantillons de piano : **à confirmer** (réseau coupé ici).

## S10-1 — La tête de lecture est en avance sur le son
**Gênant** à l'œil. Ouvert. Observé : environ 80 à 100 ms d'avance, constante. Cause probable : elle lit la position programmée, alors que le son part 0,1 s plus tard (`lookAhead` de Tone.js).

## S7-1 — À 2/2, le métronome bat les noires
**À décider.** 4 clics par mesure au lieu de 2. L'usage est de battre la blanche ; battre la noire peut être un choix.

# Lot 3 — affichage

## A3-1 — Au piano, les notes très graves sont coupées en bas de la feuille
**Gênant** (on ne voit pas ce qu'on a écrit). Ouvert. Écrans larges, quand la dernière ligne porte des notes très graves (do1, mi1, si♭1). Observé : lignes supplémentaires et têtes hors du cadre,
invisibles. La hauteur de la feuille ne compte pas ce qui descend sous la clé de fa. Vu à l'œil.

## A5-1 — En « tablature seule », les ligatures du bas sont coupées
**Gênant.** Ouvert. Tous les écrans. Observé : 4 px de hampes et la barre des croches sortent du bas de la feuille, sur la dernière ligne. Vu à l'œil.

## A3-2 — Doubles-croches sur des cases à deux chiffres : illisibles
**Gênant.** Ouvert. Tous les écrans. Étapes : mesure de seize doubles-croches, cases 12, 13, 14, 15. Observé : « 1:1:1‹15 », les chiffres se recouvrent. La mesure ne s'élargit pas assez. Vu à l'œil.

## A2-1 — Échap ne ferme pas les fenêtres
**Gênant.** Ouvert. Clavier. Réglages, Aide, Rythme, PDF, Versions et Sauvegarde restent ouvertes ; la croix et le clic à côté marchent. Même famille que E8-1.

## A7-1 — Un titre long est coupé des deux côtés au lieu de passer à la ligne
**Gênant.** Ouvert. Dès environ 65 lettres sur téléphone, 120 sur ordinateur ; l'artiste et le sous-titre aussi.

## A7-2 — Noms d'accords longs ou sections longues : ils se recouvrent
**Mineur.** Ouvert. « C#m7b5/G# » sur deux croches voisines, « Refrain instrumental avec solo » sur deux mesures de suite.

## A3-3 — Une note très aiguë passe sur le texte de la tonalité
**Mineur.** Ouvert. Vu à l'œil (« A♭ majeur » barré par un do7 en mesure 1) ; aucun test ne le mesure.

## A6-1 — Écran de 320 px : la feuille dépasse de 14 px
**Mineur** (très petits téléphones). Ouvert. La partition glisse un peu de gauche à droite.
