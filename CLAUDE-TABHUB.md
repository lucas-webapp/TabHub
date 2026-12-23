# TabHub — mémoire de travail pour Claude (fichier CLAUDE-TABHUB.md)

Éditeur web de **tablatures et partitions** (guitare, basse, piano), HTML / JS en modules ES, **sans build ni framework**. Compagnon de HarmoHub
(`lucas-webapp/HarmoHub`) et de TrainHub. **Tout se dit et s'écrit en français** : échanges, commentaires, messages de commit, journal.
Lire d'abord `README.md` (choix techniques, nuage, pièges) et `tests/README.md` (bancs) ; ce fichier dit où en est le chantier et comment travailler.

Importé par `CLAUDE.md` quand la session s'ouvre sur ce dépôt. Session ouverte sur HarmoHub (cas courant) : il n'est pas chargé tout seul, `/reprise` le fait lire.

## Suite à faire (lue par `/reprise` — à réécrire à la fin de CHAQUE demande)

- **À FAIRE MAINTENANT, DEMANDÉ PAR L'UTILISATEUR (23/12) : corriger les 35 défauts.** « Fais toutes les modifications. Commence par les 4 graves, puis les autres. »
  L'accord est donné : **commencer sans rien redemander**, dérouler les groupes dans l'ordre, sans s'arrêter entre eux (deux lignes de point après chacun).
  Étapes, attendu et observé de chaque défaut : **`tests/reports/bugs.md`**. Rien n'est encore corrigé. Les pistes ci-dessous sont des lectures du code, **à mesurer avant de corriger**.
  - **Pour chaque groupe** : corriger ; tests du défaut au vert (`bash tests/lots.sh N`, un rouge restant doit être un défaut encore ouvert) ; banc ajouté ou complété + sabotages ;
    les 88 bancs ; état « corrigé » dans `bugs.md` ; case cochée ici ; un commit, un push sur la branche de travail, `ls-remote`. **Pas `main`, pas de pull request.**
  - **À la fin** : tous les lots et tous les bancs d'une traite, documents à jour, puis bilan court : ce qui est corrigé, ce qui ne l'est pas et pourquoi, ce qu'il doit vérifier sur Safari et iPhone.
  - [ ] **1. Les 4 graves**
    - **F1-1** piano remis à 0 : `normaliserEvenement` (`src/model/score.js`) borne la case à `casesMax` (0 au piano) et réduit à une les notes de même « corde ». Au piano, garder la hauteur et
      dédoublonner par hauteur, pas par corde. Puis **retirer le contournement du piano** dans `tests/lots/_socle/corpus.js`. Un morceau déjà abîmé ne se répare pas : le dire.
    - **M4-1** même morceau dans deux fenêtres : `_fusionnerBrouillon` / `_ecrireBrouillon` (`src/main.js`), à clé égale (`_cleMorceau`) la nôtre gagne toujours. Voir qu'une autre fenêtre a écrit depuis
      notre dernière lecture, ne jamais écraser en silence : garder les deux versions et prévenir.
    - **F4-1** `.json` étranger accepté : `lireFichierPartition` (`src/io/json.js`) et `normaliser` ne refusent que si `format` existe et diffère. Refuser aussi ce qui n'a pas de `mesures`, avec un message
      clair, sans toucher au morceau ouvert. **Les anciens fichiers et brouillons TabHub doivent rester lisibles.**
    - **T2-1** appui long au téléphone : `ouvrirMenuContextuel` / `_positionnerPanneau` / `_fermerAuClicAilleurs` (`src/main.js`). Le lever du doigt qui a ouvert le menu ne doit rien choisir ; le geste suivant, si.
      Le banc `tactile` envoie le lever à `window` et ne voit pas le défaut : le compléter.
  - [ ] **2. Clavier et écriture** : E8-1 et A2-1 ensemble (fenêtre ouverte : le clavier n'écrit plus, Échap ferme ; `fermerFenetres` arrête déjà la boucle du rythme) ; E2-1 (`src/edit/keyboard.js` prend
    Alt+1…9 pour les onglets avant la table des actions : Alt+3 doit faire le triolet annoncé, garder un autre moyen d'aller au 3e onglet et accorder les infobulles) ; E6-1 (`supprimerMesure`,
    `src/edit/commands.js` : lire signature et armure **avant** le `splice`) ; E6-2 (`collerMesures` : identifiants neufs) ; E3-1 ; E5-1 ; E2-2.
  - [ ] **3. Enregistrement** : M1-1 (**piège** : écrire sur `visibilitychange` a déjà cassé autre chose, lire le commentaire en bas de `src/main.js`) ; M5-1 (prévenir une fois, pas à chaque frappe) ;
    M5-2 (`_brouillonEnEchec` à remettre à faux après une écriture réussie) ; R3-1 ; R3-2 (mettre le brouillon illisible de côté avant d'écrire).
  - [ ] **4. Affichage** (`src/engine/layout.js`, regarder les captures à l'œil) : A3-1, A5-1, A3-2, A7-1 avec F3-1 (même cause), A7-2, A3-3, A6-1.
  - [ ] **5. Son** (`src/audio/player.js`) : S8-1 (limiteur sans changer le volume des passages calmes ni l'instant des notes) ; S10-1 (tenir compte du `lookAhead` de 0,1 s) ; S7-1.
  - [ ] **6. Fichiers MIDI** (`src/io/midi.js`) : F2-1, F2-2 (garder le nom de la partie quand le titre est coupé), F4-2.
  - [ ] **7. Téléphone** : T1-1, T2-2 (donner un accès à la voix 2), T5-1, T3-1 (élargir sans reprendre de place à la partition).
  - **Les trois points « à décider »** sont compris dans « toutes les modifications ». Choix proposés par Claude et annoncés à l'utilisateur, qui prévalent **sauf contrordre de sa part** :
    S7-1, à 2/2 le métronome bat **2** coups ; T1-1, au doigt « 1 » puis « 0 » enchaînés écrivent **la case 10** (deux notes séparées doivent rester faciles à écrire) ; F2-1, le MIDI **joue les reprises**.
  - T2-1 et la saturation du vrai piano (S8-1) restent **à confirmer sur ses appareils**, même une fois corrigés.
- **FAIT LE 23/12 — les huit lots de tests** (`tests/PLAN.md`) ont été écrits et déroulés sans toucher à l'application : 593 verts, 101 rouges (les 35 défauts), 88 bancs verts.
- **FAIT LE 23/12 — message éphémère `.message`** (« des fois le texte dépasse de l'encadré »), sur la branche de travail **et** sur `main` (accord de l'utilisateur) : le cadre
  prend jusqu'à 480 px (92 % de l'écran au téléphone), texte centré, un nom de fichier sans espace est coupé au lieu de sortir de l'écran. Banc `message` (34), 8 sabotages attrapés.
  **À lui faire valider** sur Safari et iPhone (vérifié sur Chromium seulement). TrainHub et HarmoHub étaient déjà corrigés.
- **Idées et décisions en attente, à ne proposer que si la conversation s'y prête** :
  - tests de bout en bout `@playwright/test` (7 navigateurs, émulateurs Firebase, CI), comme HarmoHub et TrainHub : TabHub n'a que ses bancs. Gros chantier, non demandé ;
    leçons de méthode déjà écrites dans `CLAUDE-TRAINHUB.md` (« Leçons de méthode des tests e2e ») ;
  - porter le verre et la pilule de compte de `main` dans la branche de travail ;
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

## Deux lignes de TabHub, à ne pas mélanger

| | Branche | Ce qu'elle contient |
|---|---|---|
| **Travail** (la version vivante, celle que l'utilisateur utilise : appli du Dock sur Mac / Safari) | **`claude/tabhub-travail-Claude`** | onglets, versions précédentes, nuage **par morceau** (`src/io/nuage.js`), retrouver / restaurer ses morceaux, test de précision de la lecture |
| **`main`** (gardée « pour plus tard ») | `main` | **un seul brouillon** au cloud (`synchro-cloud.js` + `src/io/synchro.js`), pilule de compte commune (`compte-cloud.js`), effet « verre » (`verre.js`, `verre.css`), test de précision |

Les deux écrivent dans **le même document** Firestore `users/{uid}/apps/tabhub` : le brouillon de `main` le *remplace* en entier, l'index de la branche de
travail y met la liste des morceaux (`docs`). Voir « Le nuage » plus bas. **On ne fusionne pas les deux lignes sans décision de l'utilisateur.**
Le verre et la pilule de compte **ne sont pas** dans la branche de travail (décision à prendre : les y porter ou non).

Dépôts dans le conteneur (éphémère, à recloner au besoin) : `/home/user/tabhub`, sur la branche de travail ; pour toucher à `main`, un worktree à part
(`git worktree add <dossier temporaire> origin/main`). HarmoHub : `/home/user/HarmoHub`.

## Où en est le chantier

- **Livré et poussé sur la branche de travail** (dernier commit : *Retrouver ses morceaux depuis le nuage, sans réimporter de JSON*) :
  - nuage par morceau : chaque morceau a son document `tabhub__<id>`, l'index (`tabhub`) ne fait que les lister ;
  - **retrouver ses morceaux** : index vide à la connexion → les morceaux sont retrouvés seuls (une fois par séance) ; bouton « Retrouver mes morceaux » ;
    « Supprimés récemment » + Restaurer ; liste ouverte toute seule sur un appareil vide ; une page blanche n'est jamais envoyée au nuage ;
  - **test de précision de la lecture** (Réglages > « Précision de la lecture », `src/audio/precision.js`) : mesure programmation, rendu, sortie ET ce qui est
    écrit. Sur Safari de l'utilisateur : programmation exacte (0 ms de retard sur 22 notes), attaque médiane du piano 26 ms (écart-type 11,5 ms), et le « décalage » entendu venait de la **partition**
    (silence de triple-croche, mesure de 5 temps), pas du moteur audio.
- **Sur `main`, poussé à la demande de l'utilisateur (`106e495`)** : garde-fou qui empêche le brouillon de `main` d'écraser un document qui porte `docs`
  (`estIndexDeMorceaux` dans `src/io/synchro.js`). Banc `synchro_cloud_test` : 109 vérifications, 6 sabotages tous détectés.
- **`main` a avancé depuis (`0c65b62`, 25/11, depuis la session HarmoHub)** : `compte-cloud.js` v2 et `synchro-cloud.js` v3. La branche de travail n'est pas concernée.
- **Ligne de base du balayage : AUCUN rouge** (23/12, 88 bancs, branche de travail, message éphémère compris). `disque`, `garde_fous_fichiers` et `rangement_fichiers`, longtemps notés
  « rouges d'avant », sont verts dans le conteneur actuel : leur échec venait de l'environnement. S'ils rougissent de nouveau, les rejouer sur le commit d'avant avant de conclure.
  **Sur `main`** (39 bancs, 23/12) : un rouge, `barre_outils` (« à la largeur d'essai, la barre déborde bien »), identique sur `0c65b62` sans le correctif du message. Non traité.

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
ne rien réinstaller. Sans accès à un vrai Firebase : les bancs utilisent des faux (`tests/_firebase_factice.js` pour le moteur et la branche de travail,
`tests/_firebase_faux.js` sur `main`).

## Écrire un banc (dossier `tests/`)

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
- Fichiers partagés, à garder identiques entre dépôts quand on les touche : `compte-cloud.js` (v2), `synchro-cloud.js` (v3), `verre.js`, `verre.css`, `tests/_verre_commun.js`
  (référence : HarmoHub, qui tient `docs/fichiers-partages.md` ; vérifier l'empreinte sha256 après copie). Ils sont sur `main`, pas sur la branche de travail.

## Pièges déjà rencontrés

- **Une page blanche n'est pas un morceau** : sans le filtre, chaque appareil / onglet neuf déposait un « Sans titre » et faisait croire qu'il y avait des morceaux à retrouver.
- **Question de première connexion (`main`)** : quand les deux côtés ont du contenu et que l'appareil n'a jamais été synchronisé, la synchro *demande* laquelle garder avant d'écrire ;
  un banc qui n'y répond pas croit que rien n'a été écrit alors que rien n'a encore été décidé.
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
