# Défauts trouvés par les lots de tests (tests/PLAN.md)

Pour chaque défaut confirmé : un titre `## E5-1 — …` (numéro du test, puis rang), la **gravité** (bloquant, gênant, mineur), les **étapes**, l'**attendu**, l'**observé**,
les **écrans** concernés, et l'état (ouvert, corrigé, décidé sans changement). Un doute se note « à confirmer ». Vu sur Chromium seulement.

**Les 35 défauts ci-dessous ont tous été corrigés le 23/12** (demande de l'utilisateur). Chacun a son banc ; les étapes sont gardées pour pouvoir le rejouer. À confirmer sur Safari et iPhone : T2-1, S8-1.

# Lot 1 — écriture

## F1-1 — Au piano, toutes les notes sont perdues au rechargement (vu dès le lot 1)
**BLOQUANT, perte de données.** **Corrigé le 23/12.** Tous les écrans.
Étapes : nouvelle tablature, piano, cliquer deux notes (si4, sol4), attendre une seconde, recharger la page. Attendu : si4 et sol4. Observé : deux notes **0**.
Un accord n'en garde qu'une. Passe par `normaliser` (`src/model/score.js`, `normaliserEvenement`) : la case est bornée à `casesMax`, qui vaut 0 au piano, et deux notes sur la
même « corde » sont réduites à une. Tout ce qui rouvre un morceau y passe : rechargement, `.json`, versions, nuage. Le `.json` exporté, lui, contient encore les bonnes notes (vérifié au lot 4), mais le rouvrir les perd aussi. Un MIDI importé au piano de même.
Un morceau **déjà** abîmé avant la correction ne se répare pas : ses hauteurs ne sont plus écrites nulle part.

## E8-1 — Une fenêtre ouverte n'arrête pas le clavier : on écrit derrière elle
**Gênant** (modifie le morceau sans qu'on le voie). **Corrigé le 23/12.** Clavier.
Étapes : ouvrir Rythme, Réglages ou Aide, taper 7, 3 ou Suppr. Attendu : rien. Observé : notes écrites ou effacées dans la partition cachée.

## E2-1 — Alt+3 ne fait pas de triolet
**Gênant.** **Corrigé le 23/12.** Clavier. Le bouton annonce « Triolet (Alt+3) ». Observé : rien. `edit/keyboard.js` prend Alt+chiffre pour changer d'onglet, avant la table des actions.

## E6-1 — Supprimer la première mesure perd la signature et la tonalité
**Gênant.** **Corrigé le 23/12.** Étapes : morceau en 3/4 et ré majeur, supprimer la mesure 1. Attendu : la suivante hérite de 3/4 et ré. Observé : 4/4 et do.
Le commentaire de `supprimerMesure` annonce l'héritage, le code écrit 4/4 et 0.

## E6-2 — Une mesure collée garde l'identifiant de l'original : la boucle se déplace
**Gênant.** **Corrigé le 23/12.** Étapes : boucler la mesure 1, la copier, la coller en mesure 3. Attendu : la boucle reste sur la 1. Observé : elle saute sur la 3 (`collerMesures` clone les identifiants).

## E3-1 — Au piano, un clic juste sous la clé de fa n'écrit rien
**Gênant.** **Corrigé le 23/12.** Souris (à vérifier au doigt). Du mi2 au ré2, le clic tombe dans la piste de boucle, posée trop près de la portée : il manque deux ou trois notes graves au clic.

## E5-1 — Palm mute sur un silence : le signe est dessiné à une hauteur infinie
**Mineur.** **Corrigé le 23/12.** Étapes : curseur sur un silence, M. Observé : « P.M. » invisible et erreur dans la console (`y = Infinity`).

## E2-2 — Triple-croche pointée : la mesure déborde ou se creuse
**Mineur** (rare). **Corrigé le 23/12.** Étapes : note seule dans une mesure vide, triple-croche, point. Attendu : 4 temps. Observé : 4,94 temps ; retirer un point peut laisser 3,875 temps.
Le silence restant demanderait une quadruple-croche, que l'appli n'a pas.

# Lot 2 — son

Le rythme et les hauteurs sont justes sur tout le corpus, son de secours et piano (factice). Quatre points :

## S8-1 — Le son sature quand beaucoup de notes sonnent ensemble
**Gênant.** **Corrigé le 23/12.** Étapes : volumes à 100, accords pleins, métronome. Attendu : crête sous 1. Observé : 1,26 (son de secours) ; 1,05 sur le morceau de 48 mesures aux volumes d'origine.
Aucun limiteur dans `src/audio/player.js`. Avec les vrais échantillons de piano : **à confirmer** (réseau coupé ici).

## S10-1 — La tête de lecture est en avance sur le son
**Gênant** à l'œil. **Corrigé le 23/12.** Observé : environ 80 à 100 ms d'avance, constante. Cause probable : elle lit la position programmée, alors que le son part 0,1 s plus tard (`lookAhead` de Tone.js).

## S7-1 — À 2/2, le métronome bat les noires
**Corrigé le 23/12.** **À décider.** 4 clics par mesure au lieu de 2. L'usage est de battre la blanche ; battre la noire peut être un choix.
Choix : à 2/2 il bat 2 coups.

# Lot 3 — affichage

## A3-1 — Au piano, les notes très graves sont coupées en bas de la feuille
**Gênant** (on ne voit pas ce qu'on a écrit). **Corrigé le 23/12.** Écrans larges, quand la dernière ligne porte des notes très graves (do1, mi1, si♭1). Observé : lignes supplémentaires et têtes hors du cadre,
invisibles. La hauteur de la feuille ne compte pas ce qui descend sous la clé de fa. Vu à l'œil.

## A5-1 — En « tablature seule », les ligatures du bas sont coupées
**Gênant.** **Corrigé le 23/12.** Tous les écrans. Observé : 4 px de hampes et la barre des croches sortent du bas de la feuille, sur la dernière ligne. Vu à l'œil.

## A3-2 — Doubles-croches sur des cases à deux chiffres : illisibles
**Gênant.** **Corrigé le 23/12.** Tous les écrans. Étapes : mesure de seize doubles-croches, cases 12, 13, 14, 15. Observé : « 1:1:1‹15 », les chiffres se recouvrent. La mesure ne s'élargit pas assez. Vu à l'œil.
Choix : les chiffres rapetissent un peu, puis la mesure s'élargit. Au téléphone, une telle mesure peut dépasser l'écran et défiler de côté.

## A2-1 — Échap ne ferme pas les fenêtres
**Gênant.** **Corrigé le 23/12.** Clavier. Réglages, Aide, Rythme, PDF, Versions et Sauvegarde restent ouvertes ; la croix et le clic à côté marchent. Même famille que E8-1.

## A7-1 — Un titre long est coupé des deux côtés au lieu de passer à la ligne
**Gênant.** **Corrigé le 23/12.** Dès environ 65 lettres sur téléphone, 120 sur ordinateur ; l'artiste et le sous-titre aussi.

## A7-2 — Noms d'accords longs ou sections longues : ils se recouvrent
**Mineur.** **Corrigé le 23/12.** « C#m7b5/G# » sur deux croches voisines, « Refrain instrumental avec solo » sur deux mesures de suite.

## A3-3 — Une note très aiguë passe sur le texte de la tonalité
**Mineur.** **Corrigé le 23/12.** Vu à l'œil (« A♭ majeur » barré par un do7 en mesure 1) ; aucun test ne le mesure.

## A6-1 — Écran de 320 px : la feuille dépasse de 14 px
**Mineur** (très petits téléphones). **Corrigé le 23/12.** La partition glisse un peu de gauche à droite.

# Lot 4 — fichiers

`.json`, MIDI, MusicXML et PDF sont fidèles pour tout le corpus de guitare et de basse. Au piano, voir F1-1.

## F4-1 — Ouvrir un `.json` qui n'est pas de TabHub remplace le morceau par une page vide
**GRAVE.** **Corrigé le 23/12.** Étapes : morceau ouvert, Fichiers, Ouvrir, choisir n'importe quel autre `.json` (ou `[]`). Attendu : « ce n'est pas un fichier TabHub ». Observé : accepté comme un morceau neuf,
« Sans titre », à la place du morceau. La question d'avertissement ne vient que s'il y a des changements non exportés. L'ancien reste dans « Versions précédentes ».

## F2-1 — Le MIDI exporté ne joue pas les reprises
**Gênant.** **Corrigé le 23/12.** À l'écoute, `1 2 1 3` ; dans le fichier, `1 2 3 4` : la première et la seconde maison s'enchaînent. Rien ne le dit. Le MusicXML, lui, porte bien les reprises.
Choix : le MIDI joue les reprises.

## F2-2 — MIDI « un fichier par partie » : tous les fichiers ont le même nom si le titre est long
**Gênant.** **Corrigé le 23/12.** Le nom de la partie est coupé avec le titre (66 lettres). En téléchargement, le navigateur ajoute (1), (2). Avec un dossier choisi, ils **s'écraseraient** : lu dans le code, pas essayé.

## F3-1 — PDF : un titre ou un artiste long est coupé par le bord du papier
**Gênant.** **Corrigé le 23/12.** Même cause que A7-1.
Trouvé en corrigeant, et corrigé aussi : « 8 mesures par ligne » dépassait du papier.

## F4-2 — MIDI abîmé ou sans aucune note : importé sans un mot
**Mineur.** **Corrigé le 23/12.** Coupé à 60 % : ce qui reste est importé, « Importé », sans dire qu'il manque la suite. Sans aucune note : on propose quand même de remplacer le morceau.

# Lot 5 — morceaux et nuage

Le nuage (simulé) a tout passé : hors ligne, conflit, réception pendant la frappe, réseau lent, corbeille, sauvegarde complète.

## M4-1 — Le même morceau ouvert dans deux fenêtres : la dernière qui écrit efface l'autre, en silence
**GRAVE, perte de données.** **Corrigé le 23/12.** Étapes : ouvrir TabHub deux fois sur le même morceau, écrire une note dans A, puis une dans B, recharger. Observé : la note de A a disparu, aucun message.
Deux morceaux différents, eux, survivent.

## M1-1 — La dernière frappe se perd si on recharge ou ferme dans les 0,7 seconde
**Gênant.** **Corrigé le 23/12.** Le brouillon s'écrit 700 ms après la frappe et rien ne le force au départ. Attention : l'écrire sur `visibilitychange` a déjà cassé autre chose (voir le commentaire en bas de `src/main.js`).

## M5-1 — Mémoire du navigateur pleine : rien ne le dit pendant qu'on écrit
**Gênant.** **Corrigé le 23/12.** L'enregistrement automatique échoue sans message ; seul Réglages affiche « indisponible ». Ctrl+S, lui, le dit.

## M5-2 — Une fois la place revenue, Réglages affiche toujours « indisponible »
**Mineur.** **Corrigé le 23/12.** `_brouillonEnEchec` n'est jamais remis à faux.

# Lot 6 — tactile

## T2-1 — Téléphone : lever le doigt après un appui long déclenche une action du menu
**GRAVE** (le morceau change sans qu'on l'ait demandé). **Corrigé le 23/12.** Android et taille iPhone, pas la tablette. Étapes : appui long sur une note, lever le doigt sans bouger. Attendu : le menu reste ouvert.
Observé : l'entrée placée sous le doigt est choisie, « Ajouter une mesure avant » dans nos essais ; selon l'endroit, ce serait une autre. Le menu, trop grand pour s'ouvrir à côté du doigt, est poussé dessous.
Toucher simulé sur Chromium : **à confirmer sur un vrai téléphone**. Le banc tactile ne le voit pas : il envoie le lever du doigt à la fenêtre, pas à ce qui est dessous.

## T1-1 — Au doigt, « 1 » puis « 0 » écrit deux notes, pas la case 10
**Gênant, à décider.** **Corrigé le 23/12.** Avec l'avance automatique (réglage d'origine), il faut 1, ←, 0. Mais la touche annonce « deux chiffres à la suite pour 10-24 ».
Choix : enchaînés en moins d'une demi-seconde, case 10 ; plus lentement, deux notes.

## T2-2 — Au téléphone, la voix 2 est inaccessible quand elle commence avec la voix 1
**Gênant.** **Corrigé le 23/12.** Le bouton « Voix suivante » est caché sur écran étroit, le menu ne l'a pas, et toucher garde la voix active. On peut créer deux voix, pas écrire dans la seconde. Tablette : bouton présent.

## T5-1 — Téléphone couché : il ne reste que 69 px pour la partition
**Gênant.** **Corrigé le 23/12.** Taille iPhone. Les barres et le pavé prennent tout, les flèches flottantes débordent. Vu à l'œil : on ne voit que le titre.

## T3-1 — Boutons étroits au doigt
**Corrigé le 23/12.** **Mineur, à signaler seulement.** « 2, 3, 4, 6, 8 » par ligne : 26 px de large sur tablette ; chiffres du pavé : 30 à 32 px sur téléphone ; flèche de défilement des outils : 26×32.
Touches d'au moins 40 px. Reste plus étroit, sur un écran de 320 px seulement : la barre du haut (35 px), faute de place.

# Lot 7 — robustesse

Dix marches au hasard de 200 gestes : rien d'autre que E5-1 et E6-2, déjà notés. Frappe : 60 ms sur 200 mesures, fluide.

## R3-1 — Stockage interdit par le navigateur : l'application ne démarre pas
**Mineur** (rare : cookies bloqués). **Corrigé le 23/12.** Écran noir, barre vide, aucun message.

## R3-2 — Un brouillon illisible est effacé par le suivant
**Mineur** (rare). **Corrigé le 23/12.** L'application s'ouvre bien, mais n'en dit rien et écrit par-dessus : plus aucune chance de le récupérer.
