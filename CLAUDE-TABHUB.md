# TabHub — mémoire de travail pour Claude (fichier CLAUDE-TABHUB.md)

Éditeur web de **tablatures et partitions** (guitare, basse, piano), HTML / JS en modules ES, **sans build ni framework**. Compagnon de HarmoHub
(`lucas-webapp/HarmoHub`) et de TrainHub. **Tout se dit et s'écrit en français** : échanges, commentaires, messages de commit, journal.
Lire d'abord `README.md` (choix techniques, nuage, pièges) et `tests/README.md` (bancs) ; ce fichier dit où en est le chantier et comment travailler.

Importé par `CLAUDE.md` quand la session s'ouvre sur ce dépôt. Session ouverte sur HarmoHub (cas courant) : il n'est pas chargé tout seul, `/reprise` le fait lire.

## Suite à faire (lue par `/reprise` — à réécrire à la fin de CHAQUE demande)

- **À FAIRE EN PREMIER (demandé le 27/12, « Après /clear et /reprise ») : les Réglages.** Rien n'est commencé, sauf la lecture ci-dessous. Ses mots :
  « 1. Ajouter des paramètres très utiles pour tabhub (par exemple distance interligne, paramètres exports PDF comme sur harmohub, etc...). Je pense qu'on peut en
  mettre d'autres, je te laisse choisir. 2. Travaille le design des paramètres, ça n'est pas parfait (regarde sur trainhub c'est un peu mieux rangé). 3. Enlève les
  paramètres inutiles. 4. range mieux les paramètres, au plus logique. »
  - **Aujourd'hui** : `index.html` `#fenetre-reglages` (vers l. 371), `src/ui/reglages.js`, `style.css` vers l. 1023, `main.js#remplirReglages`. Sept onglets : Instrument, Son, Affichage,
    Nouveau, Fichiers, Apparence, Avancé (précision). Mal rangés : « Avancer après chaque case » et le pavé tactile dans Affichage ; Apparence, une page pour deux lignes.
  - **TrainHub** (`/home/user/trainhub`, lecture seule ; `style.css` l. 3257 à 3300, `script.js` l. 18600 à 18995) : dans une page, plusieurs CARTES avec petit titre en capitales et note ;
    chaque ligne a un nom ET une explication dessous ; choix courts en boutons côte à côte (`settings-seg`), pastilles de couleur. C'est ce rangement en cartes qui manque ici.
  - **HarmoHub** (`git show origin/claude/harmohub-travail-Claude:index.html`, l. 363 à 620, lecture seule) : la fenêtre d'export choisit CE QUI FIGURE sur le PDF, puis les tailles, puis la
    page (orientation, saut par partie). L'export d'ici (`#fenetre-pdf`, `src/io/pdf.js` : `BORNES_PDF`, `JEUX_MARGES`, `FORMATS` ; `tabhub.pdf`) n'a que six réglages de taille, en portrait seulement.
  - **Pistes, à trancher en travaillant** : à l'écran, espacement entre les lignes (`ecartSystemes`, 3,2) et entre portée et tablature, taille des chiffres, numéros de mesure ;
    au PDF, paysage, portée + tablature ou l'une des deux, diagrammes, titre, tempo, numéros de mesure et de page ; écran qui reste allumé pendant la lecture ; aperçu sonore à la frappe.
  - **Garder** : les réglages de taille du PDF vivent dans l'aperçu, là où on les VOIT (un renvoi depuis les Réglages suffit) ; la mise en page par défaut ne bouge pas ; un réglage retiré
    ne perd pas la valeur déjà retenue sur l'appareil. Lui dire ce qui a été retiré, et pourquoi. Bancs à suivre : `grep -l "reglages" tests/*.js tests/lots/*/*.js`.
  - Commiter en local, puis DEMANDER avant de pousser : pousser sur la branche de travail met en ligne.
- **FAIT (25/12, à sa demande « Je veux 2, 4 et 5 »)** : effets de guitare, diagrammes d'accords, hors connexion, accords de piano note par note, et **import Guitar Pro et MusicXML**
  (`README.md`, deux dernières sections ; bancs `effets`, `diagrammes`, `hors_connexion`, `import_fichiers`). **À lui faire vérifier** : un vrai fichier de Guitar Pro (rien de tel ici),
  et l'ouverture sans réseau sur iPhone. Non demandés, donc non faits : (1) boucle qui accélère, écran qui ne s'éteint pas ; (3) vrai son de guitare et de basse.
- **FAIT (25/12, « Corriger le triolet »)** : place après la barre et devant les altérations (`README.md`, « La place des altérations » ; banc `place_alterations`). Pas fait : deux altérations
  sur des notes voisines d'un même accord se recouvrent encore.
  Vu une fois, jamais reproduit : une exception de Tone.js pendant le singe (`tests/reports/latest.md`).
- **FAIT (23/12) — refonte de l'interface**, proposée à l'utilisateur après sa demande (« on peut faire bien mieux pour l'interface, par exemple la gestion des fichiers
  comme sur HarmoHub »). Quatre points, dans l'ordre :
  1. **FAIT : fenêtre « Mes morceaux »** (`src/io/bibliotheque.js`, `src/ui/morceaux.js`, `README.md` « Mes morceaux »), banc `morceaux`.
  2. **FAIT : menu Fichiers en cinq entrées**, `importer()` (un seul sélecteur, plusieurs fichiers), `#fenetre-exporter`. La liste et la corbeille de la fenêtre du
     nuage ont disparu : il n'y a plus qu'une liste, « Mes morceaux ». Fichiers du disque : au pied de « Mes morceaux », là où le navigateur sait lire un dossier.
  3. **FAIT : titre modifiable sur l'onglet** (double-clic ou F2, `ui/onglets.js#saisirTitre`).
  4. **FAIT (24/12, à sa demande) : Réglages par onglets** comme TrainHub (`ui/reglages.js` ; une page = une `.rubrique[data-onglet]`). Un test qui touche un réglage
     doit d'abord cliquer `.reglages-onglet[data-page="…"]`.
  5. **FAIT (24/12) : « Annuler » dans le message d'une suppression** (`message(texte, durée, {libelle, faire})`) et **clic droit** sur onglets, dossiers, vide de la
     liste, partition (« Lire à partir d'ici », boucle). Menus communs : `ui/menu.js`. Tenus par `tests/menus_onglets_test.js`.
- **FAIT (24/12, à sa demande) : toutes les signatures.** `signature.groupes` (`[3,2,2]`, absent = usage : 5=3+2, 7=2+2+3, 8=3+3+2, 11=3+3+3+2) commande ligatures,
  silences, métronome, décompte et boucle (`model/duration.js#departsDeGroupes`). `meta.tempo` reste **à la noire** ; `meta.uniteTempo` ne change que l'affichage.
  Grille en trois familles + « Autre » (« 3+2+2/8 »). N-olets 5, 6, 7 et duolet. Clics hors tête de paquet : discrets.
  Défauts trouvés en écrivant de vrais morceaux au clavier : « 2 », flèche, « 4 » faisait une case 24 (`_chiffreClos`) ; toute mesure ajoutée naissait en 4/4
  (`_ajouterVides`, seul chemin désormais) ; raccourcir une note laissait la mesure déborder ; numéro de mesure caché derrière une note aiguë (`degagerNumero`).
  Un MIDI en 6/8 était pris pour du swing et ses doubles perdaient leur place : temps pointés divisés en 3, 6 ou 12 (`subdivisionPour`), jamais swingués.
- **FAIT (24/12) : boutons, réglages, fichiers.** Réglages > Nouveau (`tabhub.nouveau`), décompte de 1 ou 2 mesures, « −½ / +½ » au lieu de ♭/♯, « Ternaire » masqué là où il ne
  fait rien, Ctrl+D répète la mesure ; au téléphone « Mes morceaux » remplace « Enregistrer » (passé dans Fichiers) ; fichiers lâchés sur la fenêtre ; export d'une
  sélection ou d'un dossier ; la sauvegarde complète garde les dossiers.
  Idée non faite : un seul bouton pour « mesures par ligne ».
- **FAIT (25/12, sa plainte : « impossible de recopier une tablature ») : la saisie réparée**, sur `main` depuis le 25/12 (`12479ed`, avec le triolet). Règles : `README.md`
  « Recopier une partition… » ; tests `recopie.spec.js` (lot 1) et « la partition recopiée s'entend » (lot 2). Leçon : les tests d'avant écrivaient des mesures pleines de notes, jamais une
  ligne avec des silences pointés. **À lui faire vérifier** : la même recopie sur son appareil, et le son de la basse sur son téléphone.
- **FAIT (27/12, ses trois remarques) : reprendre après une erreur, panneau de la tonalité, quatorze effets vérifiés** (geste, notation, son). Règles et défauts corrigés : `README.md`,
  dernière section. Tests : `reprise.spec.js` et `effets.spec.js` (lots 1, 2, 3), « A13 » de `panneaux.spec.js` ; la planche de tous les effets est dans `_socle/gravure.js`.
  Campagne sur `2a1c8ea` : lots 1 à 7 (1 231 verts, aucun rouge) et 100 bancs (un rouge, la liste attendue du clic droit, mise à jour). Mis en ligne et sur `main` le 27/12 (accord « Mettre en ligne », valable pour cette livraison seulement).
  Reste connu : `R` sur un silence trop court suivi de notes garde ce silence ; un clic droit abandonne le lasso ; le MIDI n'écrit pas les mouvements de hauteur (à proposer).
- **27/12, vidéo de l'utilisateur** : il tapait sur une version d'avant le 25/12, restée ouverte. Corrigé d'après ses gestes : flèche, silences choisis, repère de corde, pause d'une mesure
  vide, annonce de nouvelle version (`README.md`, « Recopier une partition… »). **GitHub Pages publie la branche `claude/tabhub-travail-Claude`, PAS `main`** (déploiements vus par l'API) :
  un push sur la branche de travail est donc une mise en ligne. À trancher avec lui.
  Mis en ligne et sur `main` le 27/12 (accord « Mettre en ligne si vert », valable pour cette livraison seulement). Campagne : lots 1 à 7 et 100 bancs. Trois rouges expliqués : `precision_lecture`
  et `performance` sous la charge des lots en parallèle (3 verts sur 3 au calme), et S1 du son, qui prenait l'aperçu de la dernière frappe pour une attaque (déjà vrai avant ; le test attend).
- **FAIT (24/12, à sa demande) : cinq popovers** à la manière de TrainHub : tempo (et tempo tapé), métronome, signature et découpage, questions sur place, effets en tête
  du clic droit. `ui/panneau.js` (mécanique), `ui/panneaux-musique.js` (contenus), `README.md` « Les panneaux posés à côté de leur bouton ». Tests : lot 3,
  `panneaux.spec.js`. Trouvé en passant : la première note pouvait resonner après la fin (`arreter` déprogramme maintenant l'horloge). `saisir` (fenêtre) ne sert plus qu'aux noms de dossiers et de morceaux. **À lui faire vérifier** : la feuille du bas sur iPhone, clavier ouvert.
- **Audit du son du 23/12** : 15 défauts corrigés, tenus par `tests/lots/2-son/pieges.spec.js`. À retenir : la tête va de NOTE en NOTE (`surLesNotes`), la bande de
  boucle garde les bords de case ; tout instant donné au transport est en temps SONNÉ ; `_retardDeSortie` lit `outputLatency` sur le contexte NATIF (Tone le cache).
  Non vérifié ici : le vrai retard d'un casque Bluetooth, et tout Safari.
- **Exploration du 23/12** (robot, clavier seul, petits écrans) : défauts corrigés et tenus par `tests/exploration_test.js` ; robot rejouable dans le lot 7.
  Constaté et laissé tel quel : Entrée et Tab servent à écrire, donc les boutons des barres ne s'atteignent pas au clavier. `Ctrl+O` ouvre « Mes morceaux ».
- **FAIT LE 23/12 — les 35 défauts des lots de tests sont corrigés** (`tests/reports/bugs.md`, un banc pour chacun ; règles à ne pas défaire : `README.md`, « Ce que les lots de tests
  ont fait corriger »). Choix **validés par l'utilisateur** : à 2/2 le métronome bat **2** coups ; « 1 » puis « 0 » en moins d'une demi-seconde = **case 10**, au doigt **et au clavier** (0,3 s après un « 2 » depuis le 25/12 : « 2 4 » faisait 24) ;
  le MIDI joue les reprises. Pour le reste, il laisse trancher « en fonction de ce que font les logiciels habituellement ».
  - **À lui faire vérifier** (Chromium seulement ici) : sur iPhone, l'appui long puis le lever du doigt (T2-1), le pavé sur deux lignes, le téléphone couché ; sur Safari, les accords forts avec
    le vrai piano (S8-1, essayé ici avec le son de remplacement) et la tête de lecture ; sur Mac, `Alt`+`3` et les autres `Alt`+lettre (non vérifiés).
  - Un morceau de piano **déjà** remis à 0 ne se répare pas. Sur un écran de 320 px, la barre du haut garde des boutons de 35 px.
- **FAIT LE 23/12 — les huit lots de tests** (`tests/PLAN.md`) ont été écrits et déroulés sans toucher à l'application : 593 verts, 101 rouges (les 35 défauts, corrigés depuis), 88 bancs verts.
- **FAIT LE 23/12 — message éphémère `.message`** (« des fois le texte dépasse de l'encadré »), sur la branche de travail **et** sur `main` (accord de l'utilisateur) : le cadre
  prend jusqu'à 480 px (92 % de l'écran au téléphone), texte centré, un nom de fichier sans espace est coupé au lieu de sortir de l'écran. Banc `message` (34), 8 sabotages attrapés.
  **À lui faire valider** sur Safari et iPhone (vérifié sur Chromium seulement). TrainHub et HarmoHub étaient déjà corrigés.
- **Idées et décisions en attente, à ne proposer que si la conversation s'y prête** :
  - tests de bout en bout `@playwright/test` (7 navigateurs, émulateurs Firebase, CI), comme HarmoHub et TrainHub : TabHub n'a que ses bancs. Gros chantier, non demandé ;
    leçons de méthode déjà écrites dans `CLAUDE-TRAINHUB.md` (« Leçons de méthode des tests e2e ») ;
  - importer plusieurs `.json` d'un coup dans le nuage (`deposer`) ; nettoyer les « Sans titre » vides laissés par les anciennes versions ;
  - avancer le début des notes de leur délai d'attaque (≈ ±5 ms).
- **À faire par l'utilisateur dans GitHub** : supprimer `claude/verre-tabhub`, `claude/compte-cloud-tabhub`, `claude/verre-et-compte-tabhub` (il ne veut voir que
  les branches sur lesquelles on travaille).

## Comment travailler avec l'utilisateur

- Répondre en **français**, court, sans jargon. Dire ce qui est vérifié et ce qui ne l'est pas : les bancs tournent **sur Chromium seulement**, lui utilise Safari
  (appli du Dock) et l'iPhone. Ne jamais écrire « vérifié sur Safari ».
- Demande claire : la faire, la tester, la pousser. Nouveauté importante : en discuter d'abord. « Fais au mieux » : trancher, puis l'expliquer.
- **« Organiser » n'est pas « lancer »** (23/12) : quand il demande de préparer, préparer et s'arrêter là ; il lance ensuite.
- **Mesurer avant de corriger.** Une remarque venue d'une autre appli peut avoir ici une autre cause (ou aucune).

## Une seule ligne de TabHub depuis le 23/12

`main` et la branche de travail ont été **réunies** (demande de l'utilisateur : « Tu peux pousser sur main »). On travaille sur
**`claude/tabhub-travail-Claude`** ; `main` la suit en avance rapide, sur demande. Ce qui a été tranché :
- **gardé de l'ancienne `main`** : l'effet verre (`verre.js`, `verre.css`, `verre-surfaces.css`, Réglages > Apparence, éteint par défaut) ;
- **remplacé** : son brouillon unique au nuage et sa pilule de compte (`synchro-cloud.js`, `src/io/synchro.js`, `compte-cloud.js`), au profit du nuage par
  morceau et de son bouton. L'ancien code reste lisible au commit `a121907` ;
- **repris tout seuls** : l'ancien brouillon du nuage devient un morceau (`ancienBrouillon` dans `nuage.js`), les « sauvegardes de secours » de l'appareil rejoignent
  les versions précédentes (`reprendreSecours` dans `versions.js`).

Dépôts dans le conteneur (éphémère, à recloner au besoin) : `/home/user/tabhub`, sur la branche de travail . HarmoHub : `/home/user/HarmoHub`.

## Où en est le chantier

- **Livré et poussé sur la branche de travail** (dernier commit : *Retrouver ses morceaux depuis le nuage, sans réimporter de JSON*) :
  - nuage par morceau : chaque morceau a son document `tabhub__<id>`, l'index (`tabhub`) ne fait que les lister ;
  - **retrouver ses morceaux** : index vide à la connexion → les morceaux sont retrouvés seuls (une fois par séance) ; bouton « Retrouver mes morceaux » ;
    « Supprimés récemment » + Restaurer ; liste ouverte toute seule sur un appareil vide ; une page blanche n'est jamais envoyée au nuage ;
  - **test de précision de la lecture** (Réglages > « Précision de la lecture », `src/audio/precision.js`) : mesure programmation, rendu, sortie ET ce qui est
    écrit. Sur Safari de l'utilisateur : programmation exacte (0 ms de retard sur 22 notes), attaque médiane du piano 26 ms (écart-type 11,5 ms), et le « décalage » entendu venait de la **partition**
    (silence de triple-croche, mesure de 5 temps), pas du moteur audio.
- **Ligne de base du balayage : AUCUN rouge** (25/12, 100 bancs, branche de travail, les 35 corrections comprises). `disque`, `garde_fous_fichiers` et `rangement_fichiers`, longtemps notés
  « rouges d'avant », sont verts dans le conteneur actuel : leur échec venait de l'environnement. S'ils rougissent de nouveau, les rejouer sur le commit d'avant avant de conclure.

## Git

- Branche de travail : **`claude/tabhub-travail-Claude`** ; l'utilisateur a donné son accord pour y pousser (23/12). La session s'ouvre souvent sur HarmoHub, branche
  `claude/tabhub-app-setup-0plidk` : c'est une ancienne ligne de HarmoHub qui ne sert plus qu'à porter la commande `/reprise` de TabHub. On n'y développe rien.
- **Pousser dès qu'une demande est finie et testée.** Le conteneur est jetable : un commit non poussé a déjà été perdu ainsi.
- **Pousser sur `main` uniquement quand l'utilisateur le demande**, une pièce à la fois. Pas de branche en plus, pas de pull request sans demande.
- Un commit par sujet, message en français qui dit ce que ça change, terminé par les lignes d'attribution demandées par l'environnement. **Aucun nom de
  modèle ailleurs que dans ces lignes** (ni dans le code, ni dans les commentaires, ni dans les commits).
- Pas de `gh` : GitHub passe par `git` et par les outils MCP `mcp__github__*`. Push qui échoue sur une erreur réseau : réessayer 4 fois (2, 4, 8, 16 s).

## Cycle de chaque demande (toujours dans cet ordre)

1. Lire `README.md` / `tests/README.md` et le code concerné **par plages** (`src/main.js` est très long).
2. Coder, avec des commentaires en français qui disent **POURQUOI** (et citent l'utilisateur quand c'est lui qui l'a demandé).
3. Écrire le banc, puis des **sabotages** : casser UNE ligne de la source, vérifier que le banc rougit, restaurer. Un banc qui exécute **0** vérification
   est *invalide* (pas « rouge »). Un sabotage qui survit est un contrôle manquant : le combler, puis rejouer. Le coureur est `outils/sabotage.py`
   (`python3 outils/sabotage.py config.json [préfixe…]`, config JSON : `racine`, `banc`, `minimum`, `delai`, `env`, `mutations: [[nom, fichier, ancre, remplacement]]`
   — l'ancre doit apparaître **une seule fois**).
4. **Bancs (Playwright)** : `bash tests/lancer.sh <nom> <nom>…` joue les bancs du sujet, serveur compris, et n'affiche que les échecs et les bilans.
   Le lancer dès qu'on touche au code, avec tous les bancs qui citent les noms modifiés (`grep -l`). **Avant un push qui modifie l'appli** : tous les bancs
   (`bash tests/lancer.sh` sans nom, ~4 min, en tâche d'arrière-plan). Un changement de documentation seul n'en demande pas.
   Les **lots** (`bash tests/lots.sh`, `tests/PLAN.md`) sont une autre famille : ils cherchent des défauts inconnus, les bancs gardent ce qui est acquis.
   Un rouge : le rejouer seul, puis sur le commit d'avant (worktree), avant de conclure à une régression.
5. Mettre à jour `README.md` / `tests/README.md` (ce que le banc protège, nombre de vérifications) **et réécrire « Suite à faire »**, dans le même commit ; puis push,
   puis `git ls-remote origin claude/tabhub-travail-Claude` pour vérifier.

Serveur : `tests/lancer.sh` démarre et arrête le sien, sur un port libre. À la main (sabotages, `run_all.sh`) : `python3 -m http.server 8945` depuis la racine (les bancs lisent `TABHUB_URL`, `http://localhost:8945` par défaut) ; `NODE_PATH=/opt/node22/lib/node_modules`.
Le serveur **meurt quand le conteneur redémarre** : le relancer (par son PID, jamais `pkill -f`, qui tue aussi le shell). Playwright et Chromium sont préinstallés,
ne rien réinstaller. Sans accès à un vrai Firebase : les bancs utilisent des faux (`tests/_firebase_factice.js`).

## Écrire un banc (dossier `tests/`)

- **Un banc neuf n'est cru qu'après un sabotage attrapé** (25/12) : `import_fichiers` affichait 51 PASS sans rien vérifier, intitulé et condition inversés dans `check(condition, intitulé)`.
  Quand les effets ou les menus changent, rejouer AUSSI `barre_haut_largeur`, `tactile`, `midi` et le lot 3 : ils comptent les boutons.
- Squelette : `require('./_harness')('nom')` → `check`, `exiger`, `plan`, `bilan`. **`plan(n)` doit égaler le nombre exact de vérifications exécutées** : un banc qui
  s'arrête en route est signalé « couverture incomplète » (et c'est parfois la seule chose qui rougit : ajouter une vérification explicite).
- Navigateur : `ouvrirApp({ avant: [...] })`, `avecFauxFirebase({ uid, nom, dejaConnecte })`, `taper` (donne le focus par programme, pas par clic) dans `tests/_page.js`.
  Moteur sans navigateur : `creerBackend` / `creerFirebase` (`tests/_firebase_factice.js` : `retardInstantane`, `sansEcho`, `listages`, `echec`, `horsLigne`).
- De vrais gestes pour ce que fait l'utilisateur ; `window.app` sert à relire l'état. Un banc qui cliquait sur un élément disparu est **réécrit**, jamais supprimé.
- Ne pas écrire de vérification conditionnelle (`if (x) { check(...) }` sans `else`) : une vérification qui disparaît en silence compte comme une couverture qu'on n'a pas.
- Un banc sensible au temps dérive quand plusieurs navigateurs tournent en parallèle : les sabotages et la mesure d'un banc douteux se jouent **un par un** (`LOTS=1`). En trois lots, tous sont passés sans dérive (4 cœurs).

## Le nuage de la branche de travail (`src/io/nuage.js`)

- Index `users/{uid}/apps/tabhub` = `{ docs: { <idSur(id)>: { t, u, i, d } }, maj, meta }` ; morceau = document `users/{uid}/apps/tabhub__<idSur(id)>` = `{ id, t, u, json }`.
  `idSur` remplace tout ce qui n'est pas `[A-Za-z0-9_-]` par `-` : **l'identité d'un morceau est `data.id` / `entree.i`, jamais le nom du document**. L'id est `meta.creeLe`.
- Un morceau supprimé n'est **jamais effacé** : l'index porte `d: true`, le contenu reste. `restaurer` remet `d: false` **explicite** (une fusion Firestore ne retire pas un champ).
- Le moteur attend le **premier instantané venu du serveur** avant de décider (`indexPret`) : sans ce verrou, un démarrage lent faisait envoyer tout par-dessus des versions plus récentes.
- `retrouverVraiment` ne **lit** que les documents de morceaux et n'ajoute que les entrées **absentes** (jamais rajeunir, remplacer, ressusciter). Il coûte la lecture de *tous*
  les morceaux : d'où « une fois par séance, index vide » + bouton. Il refuse avant la réponse du nuage.
- `src/io/nuage.js` **diverge** de la copie de HarmoHub (`retrouver`, `restaurer`, `surRetrouves`) : ne pas la recopier d'un côté à l'autre sans reporter ces ajouts.
- Côté `main.js` : `partitionVierge` / `nuageConnait` filtrent ce qu'on envoie ; `surCatalogueNuage` décide d'ouvrir la liste (une fois par séance, jamais si on a écrit, jamais
  si le seul morceau du nuage est la page blanche courante).
- Fichiers partagés, à garder identiques entre dépôts quand on les touche : `verre.js`, `verre.css`, `tests/_verre_commun.js`
  (référence : HarmoHub, qui tient `docs/fichiers-partages.md` ; vérifier l'empreinte sha256 après copie).

## Pièges déjà rencontrés

- **Une page blanche n'est pas un morceau** : sans le filtre, chaque appareil / onglet neuf déposait un « Sans titre » et faisait croire qu'il y avait des morceaux à retrouver.
- **Lecture de la musique** : Tone.js programme en tics sur l'horloge audio ; mesuré exact sur Safari. Avant de soupçonner le moteur, lancer le test de précision : le coupable
  était dans la partition. L'attaque des échantillons de piano est intrinsèquement de 14 à 27 ms.
- `normaliser` régénère les identifiants internes à chaque appel (l'empreinte du contenu les exclut) ; une accolade `}` en trop dans `style.css` avale en silence la règle suivante
  (`css_equilibre_test` la garde).

## Ce qui n'est PAS vérifié

- Le **vrai Firestore** : règles de sécurité, domaines autorisés, fenêtre Google sur Safari — les faux reproduisent les refus de *format*, pas d'*autorisation*.
- Que l'utilisateur est **connecté** dans son appli du Dock, et ce que son nuage contient réellement (il a peut-être des « Sans titre » hérités).
- Le verre sur un vrai Safari / iPhone (rendu vu seulement dans Chromium) et sa performance sur un vieux téléphone.
- Après une mise à jour poussée, l'appli du Dock peut montrer l'ancienne version : la fermer et la rouvrir (le `?v=` de `style.css` n'est pas incrémenté dans ce dépôt).

## Économie de contexte

Fichiers très longs : lire par plages (`sed -n`, `offset` / `limit`), filtrer les sorties de bancs (`grep -E "^FAIL|FATAL|^==="`), ne jamais afficher un balayage entier.
Une session par sujet, `/clear` entre deux sujets.
