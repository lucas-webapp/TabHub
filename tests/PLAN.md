# Plan des lots de tests Playwright — TabHub

Demande de l'utilisateur (23/12/2026) : « Organise des tests cohérents pour détecter les erreurs. Il y a des problèmes de sons, d'écriture, d'affichage, etc. »,
d'abord l'organisation, « puis tout lancer à la suite » à la reprise. **Ce fichier est la mémoire de ce chantier** : après un `/clear`, c'est ici qu'on reprend.

## État

| Lot | Ce qu'il traque | Écrans | Tests écrits | Lancé | Défauts |
|---|---|---|---|---|---|
| 1 `1-ecriture` | ce qu'on tape n'est pas ce qui s'écrit | souris et clavier | ☑ | ☑ 23/12 | 8 |
| 2 `2-son` | ce qu'on entend n'est pas ce qui est écrit | un seul (le son ne dépend pas de l'écran) | ☑ | ☑ 23/12 | 3 |
| 3 `3-affichage` | déborde, se chevauche, est coupé, ne suit pas | les cinq | ☑ | ☑ 23/12 | 8 |
| 4 `4-fichiers` | un export ou un import perd ou change la musique | un seul | ☑ | ☑ 23/12 | 5 |
| 5 `5-morceaux` | un morceau perdu, écrasé ou mélangé (onglets, versions, nuage) | un seul | ☑ | ☑ 23/12 | 4 |
| 6 `6-tactile` | ne marche pas au doigt | tablette, Android, taille iPhone | ☑ | ☑ 23/12 | 5 |
| 7 `7-robustesse` | casse après une suite de gestes imprévue | un seul + Android | ☑ | ☑ 23/12 | 2 |
| 8 bancs | régression sur ce qui est déjà protégé (92 bancs) | — | ☑ | ☑ 23/12, tous verts | 0 |

**Premier passage complet du 23/12, avant correction** : 593 tests verts, 101 rouges, 15 sautés, et les 88 bancs tous verts. Chaque rouge correspond à un des 35 défauts de `tests/reports/bugs.md` (un défaut peut rougir
plusieurs tests et plusieurs écrans). Durée : environ 21 min pour les lots 1 à 7, plus les bancs. Les lots sont prouvés par sabotage, une à six lignes cassées par lot dans une copie.

**Après correction des 35 défauts (23/12)** : 694 tests verts, 0 rouge, 15 sautés, et les 92 bancs verts. Deux tests ont été corrigés parce qu'ils se trompaient, sans rien cacher : le défilement au
doigt partait de la bande de boucle (T2), et la tête de lecture était comparée à une image d'avant le saut d'une reprise (S10 ; l'ancien défaut remis exprès le fait toujours rougir).

## Déroulé à la reprise

Les lots s'enchaînent **dans l'ordre, sans s'arrêter entre deux** ni redemander l'accord. Pour chacun :
1. écrire les tests du lot (liste plus bas), les lancer : `bash tests/lots.sh 1` ;
2. trier chaque rouge : **défaut de l'appli** ou **erreur du test** ? Rejouer seul, puis refaire le geste à la main dans un script. Ne jamais adoucir une attente pour verdir ;
3. noter chaque défaut confirmé dans `tests/reports/bugs.md` (gravité, étapes, attendu, observé) ; son test reste rouge, c'est lui qui prouvera la correction ;
4. prouver que le lot voit quelque chose : casser une ligne de l'appli **dans une copie**, le lot doit rougir ;
5. cocher le tableau ci-dessus, commit et push. Le conteneur est jetable.

Quand les huit sont passés : tout relancer d'une traite (`bash tests/lots.sh`), puis donner à l'utilisateur la liste des défauts, du plus grave au plus léger, avec un avis.
**On détecte d'abord, on corrige ensuite** : une correction faite en route change ce que les lots suivants mesurent.

## Principes

- **Un même corpus partout** (`_socle/corpus.js`, 14 morceaux courts : mélodie, rythmes, accords, basse, piano, deux voix, ternaire, effets, reprises, signatures, levée,
  extrêmes grave et aigu, piano extrême, long de 48 mesures). Chaque morceau est écrit, joué, affiché et exporté : un défaut trouvé d'un côté se rejoue des autres.
- **L'attendu ne vient jamais de l'appli.** Ce qu'on doit entendre est recalculé dans le corpus, avec des accordages recopiés.
- **Le son est réellement enregistré** à la sortie (`_socle/son.js`), puis analysé : quand, quelle hauteur, rien en trop, pas de saturation.
- **De vrais gestes** : clavier, souris, doigt, vrais boutons. `window.app` ne sert qu'à relire l'état.
- **`controler(page)` après chaque geste** : mesures justes, durées et cases possibles, curseur valide, dessin = morceau, aucun NaN. Et toute erreur JavaScript fait échouer le test.
- **Aucune reprise automatique** (`retries: 0`) : un test qui passe au second essai est un défaut intermittent, on veut le voir.

## Les lots en détail

### 1. Écriture
- **E1** Cases 0 à 24 sur chaque corde (guitare, basse 4 et 5) : la case tapée est la case écrite, y compris à deux chiffres.
- **E2** Chaque figure, nue, pointée, en triolet : la mesure reste juste et la durée écrite est la durée choisie.
- **E3** Accords au clavier (Maj + flèches), deux voix, piano (clic sur la portée → la bonne hauteur, altérations selon la tonalité).
- **E4** Cliquer sur chaque évènement et chaque corde du corpus place le curseur exactement là.
- **E5** Tous les boutons de la palette, un par un : l'état reste sain, puis **Annuler rend exactement le morceau d'avant** et Rétablir exactement celui d'après.
- **E6** Mesures : ajouter, supprimer, copier, coller, insérer ; changer de signature et de tonalité au milieu d'un morceau (la tonalité ne change aucune hauteur).
- **E7** Transposer de +12 puis −12 rend le morceau de départ ; changer d'accordage ou de capodastre ne perd aucune note.
- **E8** Écrire au milieu : dans un silence, dans une mesure pleine, en fin de morceau, sans rien effacer d'autre que ce qui est annoncé.
- **Recopie** (`recopie.spec.js`, 25/12) : la partition de basse envoyée par l'utilisateur, refaite au clavier (trois façons de passer un silence), à la souris dans le désordre et au doigt ; le lot 2 la joue ensuite.
- **R1 à R4** (`reprise.spec.js`, 27/12) : reprendre d'ici, effacer et retirer, changer de corde, lasso ; mesure toujours juste, un seul Ctrl+Z.
- **TEL** (lot 6, `telephone.spec.js`, 27/12) : robots de touchers sur la partition, en « Lire » et sur tous les outils (tout doit s'annuler) ; chaque case de chaque popover ; douze tailles
  de 320 à 430 px, debout et couché ; rotation ; un morceau entier écrit au doigt.
- **M** (`effets.spec.js`, 27/12) : les quatorze effets, posés et retirés à la touche, au bouton et au clic droit, puis enregistrés et relus (.json et MusicXML).
- **E9 à E14** (`signatures.spec.js`, 24/12) : un vrai morceau par famille de mesure (`PAR_SIGNATURE` dans le corpus : 2/4, 3/4, 5/4, 7/4, 2/2, 3/2, 3/8, 6/8, 9/8, 12/8,
  5/8, 7/8, 8/8, 11/8) tapé au clavier ; ligatures par paquets dans 20 signatures ; « Autre… » ; n-olets posés et défaits ; unité du tempo ; mesure répétée ;
  numéro de mesure lisible ; mesures neuves à la bonne taille. Ces morceaux passent aussi tout seuls dans les lots 2, 3, 4 et 5.

### 2. Son
- **S1** Tout le corpus, avec le son de secours puis avec le piano : chaque note à l'heure (±30 ms), à la bonne hauteur, ni manquante ni en trop.
- **S2** Rythme : croches, triolets, pointées, ternaire et silences, à 60, 120 et 200 à la noire ; le décalage ne s'accumule pas sur le morceau long.
- **S3** Liaison = une seule attaque ; hammer et pull plus doux ; bend et slide arrivent à la bonne hauteur ; note fantôme étouffée.
- **S4** Reprises et maisons : jouées dans le bon ordre.
- **S5** Arrêter et Pause : silence en moins d'une seconde, aucune note qui traîne ; reprendre ne répète ni ne saute rien ; dix Lecture / Arrêter rapides n'abîment pas le son.
- **S6** Vitesse 75, 50 et 25 %, tempo changé pendant la lecture ; boucle sur un passage : ni trou ni note doublée au retour.
- **S7** Métronome et décompte : bon nombre de clics, sur les temps, premier temps accentué, dans toutes les signatures.
- **S8** Volumes à 0 = silence, à 100 = pas de saturation, y compris sur les accords pleins.
- **S9** Écrire pendant la lecture ; taper une note fait entendre cette note ; le son revient après une mise en veille du navigateur (« plus de son »).
- **S10** La tête de lecture est sur la note qu'on entend (écart image et son).
- **S18** (`effets.spec.js`, 27/12) : chaque effet contre la même note sans effet : force, tenue, clarté, hauteur, extinction ; mélanges ; piano et secours.
- **S11 à S17** (`pieges.spec.js`, 23/12) : trait orange posé SUR la note à l'attaque, jamais dans la mesure d'avant une boucle, en attente du casque sans fil ;
  départs à froid, double clic, arrêt pendant le décompte ; boucle à contretemps en ternaire, boucle posée au second passage d'une reprise ; glissé et bend au
  bout d'une liaison, glissé final non coupé ; accords rapides sur le son de secours ; écriture continue pendant la lecture ; tempo tapé chiffre par chiffre.

### 3. Affichage
- **A1** Chaque écran : la page ne déborde pas, aucun bouton hors de l'écran ou caché sous un autre, aucun texte coupé.
- **A2** Chaque fenêtre et chaque menu s'ouvre en entier dans l'écran, défile si besoin, se ferme par la croix, Échap et le clic à côté.
- **A3** Tout le corpus : aucune note, chiffre ou nom d'accord qui en recouvre un autre ; rien hors de sa mesure ni de la feuille ; deux lignes ne se touchent pas.
- **A4** Autant de chiffres et de têtes dessinés que de notes écrites.
- **A5** Tous les zooms, toutes les « mesures par ligne », outils en haut et à gauche, tablature seule : mêmes vérifications.
- **A6** Redimensionner et tourner l'écran : le dessin suit, sans rester sur l'ancienne largeur.
- **A7** Titre, artiste, section et accord très longs ; titre vide ; accents et emoji.
- **A8** Le curseur reste visible quand on écrit loin, et la lecture fait défiler la partition.
- **A9** Messages, aperçu PDF et barre du haut lisibles sur les cinq écrans.
- **A10, A11** (`reglages.spec.js`) : Réglages > Nouveau, unité du tempo, boutons du téléphone, de 320 à 430 px.
- **N** (`effets.spec.js`, 27/12) : la planche des effets (guitare et basse) : chaque signe à sa place, une seule fois, jamais barré, à 2, 3, 4 et 8 mesures par ligne.
- **A13** (`panneaux.spec.js`, 27/12) : la tonalité : trente cases rangées par note, relative, changement en cours de morceau et son retrait.
- **A12** (`panneaux.spec.js`) : les panneaux tiennent dans l'écran, se ferment de trois façons sans rien changer ; tempo tapé, découpages, effets du clic droit.

### 4. Fichiers
- **F1** Tout le corpus : `.json` exporté puis rouvert = le même morceau, exactement.
- **F2** MIDI exporté puis importé : mêmes hauteurs, mêmes instants. MusicXML : bien formé, mesures justes, mêmes hauteurs.
- **F3** PDF : ouvert, bon nombre de pages, titre présent, rien hors de la page, quels que soient le format et les marges.
- **F4** Fichiers abîmés (vide, coupé, autre `.json`, MIDI tronqué) : message clair et **le morceau en cours est intact**.
- **F5** Noms de fichiers : accents, caractères interdits, morceau sans titre.
- **F7, F8** (`ranger.spec.js`) : fichiers lâchés sur la fenêtre ; dossier ou sélection exportés ; les dossiers reviennent sur un ordinateur vide.

### 5. Morceaux et nuage
- **M1** Écrire, recharger : tout est là, pour chaque morceau du corpus. Recharger juste après la dernière frappe aussi.
- **M2** Onglets : passer de l'un à l'autre ne mélange ni notes, ni annulation, ni boucle ; fermer un onglet non enregistré prévient.
- **M3** Versions précédentes : restaurer rend l'état voulu, et l'état quitté n'est pas perdu.
- **M4** Deux fenêtres ouvertes sur le même morceau : aucune n'écrase l'autre en silence.
- **M5** « Enregistré » ne s'affiche que si c'est vrai.
- **M6** Nuage (Firebase simulé) : envoyer, recevoir d'un autre appareil, hors ligne puis retour, conflit, supprimer et restaurer, réseau lent. Rien ne disparaît.

### 6. Tactile
- **T1** Chaque touche du pavé écrit ce qu'elle annonce ; flèches du pavé ; deux chiffres à la suite.
- **T2** Toucher une corde place le curseur au bon endroit ; faire défiler n'écrit rien ; l'appui long ouvre le menu.
- **T3** Boutons assez grands et pas trop serrés (44 px ; les flèches du pavé, 30 px, sont connues : à signaler, pas à compter comme une panne).
- **T4** Écrire, écouter, enregistrer et exporter un morceau entier au doigt, sans clavier.
- **T5** Clavier de l'écran ouvert (titre, tempo) et rotation : rien d'utile n'est caché.

### 7. Robustesse
- **R1** Marches au hasard rejouables (graine affichée) : 200 gestes au clavier et aux boutons, `controler` après chacun, puis tout annuler rend le départ.
- **R2** Écrire, jouer, changer d'onglet et zoomer en même temps.
- **R3** Mémoire du navigateur pleine, brouillon abîmé, ancien format de fichier : l'appli s'ouvre et le dit.
- **R4** Morceau de 48 puis 200 mesures : la frappe reste fluide, l'annulation aussi.

### 8. Bancs
Les 100 bancs existants (`bash tests/lancer.sh`), en dernier : ils disent si le terrain connu a bougé.

## Ce que ces lots ne verront pas
- **Safari et l'iPhone** : tout tourne sur le moteur de Chromium ; « iphone » est la taille et le tactile, pas le navigateur. À vérifier par l'utilisateur.
- **Les vrais échantillons de piano** : le réseau est coupé ici, un piano factice prend leur place. La justesse et le rythme se mesurent, pas le timbre.
- **Le vrai Firebase** : règles et connexion Google.
- **Le goût** : un écran correct mais laid passe.
