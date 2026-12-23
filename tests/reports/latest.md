# Dernier passage des lots — 23/12/2026 11:46

Commit : e8c31f0

## 1-ecriture

- **97 verts, 15 rouges** en 154 s
- ROUGE E5 — chaque bouton, puis Annuler et Rétablir › palette entière sur « rythmes », mesure 4, n° 1 (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 6 / - Array [] / + Array [ / +   "palmMute : 1 dessin(s) à une position impossible ({\"t\":\"texte\",\"x\":938.568,\"y\":null,\"s\":\"P.M.\",\"taille\":9.450000000000001,\"police\":\"serif\",\")",
- ROUGE E6 — les mesures › supprimer la première mesure garde signature et tonalité (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 2 / + Received  + 2 /   Object { / -   "a": 2, / +   "a": 0,
- ROUGE E6 — les mesures › copier puis coller remplace, ou insère, sans toucher au reste (ordinateur) : Error: collée / expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [
- ROUGE E6 — les mesures › coller une mesure à 6/8 dans du 5/4 ne dérègle pas la suite (ordinateur) : Error: signatures mêlées / expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [
- ROUGE E2 — la figure choisie est la figure écrite › figure 1/32 pointée (ordinateur) : Error: pointée / expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [
- ROUGE E3 — accords, deux voix, piano › piano, armure 0 : chaque ligne et interligne donne sa hauteur (ordinateur, petite-fenetre) : Error: clé de fa, -2 demi-interlignes au-dessus de la ligne du bas / expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 1 / - Array [ / -   40,
- ROUGE E3 — accords, deux voix, piano › piano, armure 3 : chaque ligne et interligne donne sa hauteur (ordinateur, petite-fenetre) : Error: clé de fa, -2 demi-interlignes au-dessus de la ligne du bas / expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 1 / - Array [ / -   40,
- ROUGE E3 — accords, deux voix, piano › piano, armure -4 : chaque ligne et interligne donne sa hauteur (ordinateur, petite-fenetre) : Error: clé de fa, -2 demi-interlignes au-dessus de la ligne du bas / expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 1 / - Array [ / -   39,
- ROUGE E8 — écrire au milieu › fenêtre Rythme ouverte : le clavier n'écrit pas derrière elle (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 57 / + Received  +  1 / @@ -22,67 +22,11 @@ /               "accent": false, /               "accord": null,
- ROUGE E8 — écrire au milieu › fenêtre Réglages ouverte : le clavier n'écrit pas derrière elle (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 57 / + Received  +  1 / @@ -22,67 +22,11 @@ /               "accent": false, /               "accord": null,
- ROUGE E8 — écrire au milieu › fenêtre Aide ouverte : le clavier n'écrit pas derrière elle (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 57 / + Received  +  1 / @@ -22,67 +22,11 @@ /               "accent": false, /               "accord": null,
- ROUGE E2 — Alt+3, le raccourci annoncé par le bouton Triolet, fait un triolet (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / Expected: {"dans": 3, "valent": 2} / Received: null

## 2-son

- **63 verts, 4 rouges** en 741 s
- ROUGE S2 — le rythme à tous les tempos › 48 mesures : le décalage ne s'accumule pas (ordinateur) : Error: le son ne sature pas / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    1.0533875226974487
- ROUGE S7 — métronome et décompte › métronome à 2/2 (ordinateur) : Error: 0 0.5 1 1.5 2 2.5 3 3.5 pour 0 1 2 3 / expect(received).toBe(expected) // Object.is equality / Expected: 4 / Received: 8
- ROUGE S8 — volumes › volumes au maximum, accords pleins et métronome : pas de saturation (ordinateur) : Error: crête du signal / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    1.2349783182144165
- ROUGE S10 — la tête de lecture est sur la note qu'on entend (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 11 / - Array [] / + Array [ / +   "rythmes, coup 1 : la tête est 81 ms en avance",

## 3-affichage

- **241 verts, 48 rouges**, 9 sautés en 213 s
- ROUGE A2 — fenêtre Réglages › se ferme par Échap (ordinateur, petite-fenetre) : Error: expect(locator).toBeHidden() failed / Locator:  locator('#fenetre-reglages') / Expected: hidden / Received: visible / Timeout:  1500ms / Call log:
- ROUGE A2 — fenêtre Aide › se ferme par Échap (ordinateur, petite-fenetre) : Error: expect(locator).toBeHidden() failed / Locator:  locator('#fenetre-aide') / Expected: hidden / Received: visible / Timeout:  1500ms / Call log:
- ROUGE A2 — fenêtre Rythme › se ferme par Échap (ordinateur, petite-fenetre) : Error: expect(locator).toBeHidden() failed / Locator:  locator('#fenetre-rythme') / Expected: hidden / Received: visible / Timeout:  1500ms / Call log:
- ROUGE A2 — fenêtre PDF › se ferme par Échap (ordinateur, petite-fenetre) : Error: expect(locator).toBeHidden() failed / Locator:  locator('#fenetre-pdf') / Expected: hidden / Received: visible / Timeout:  1500ms / Call log:
- ROUGE A2 — fenêtre Versions › se ferme par Échap (ordinateur, petite-fenetre) : Error: expect(locator).toBeHidden() failed / Locator:  locator('#fenetre-versions') / Expected: hidden / Received: visible / Timeout:  1500ms / Call log:
- ROUGE A2 — fenêtre Sauvegarde › se ferme par Échap (ordinateur, petite-fenetre) : Error: expect(locator).toBeHidden() failed / Locator:  locator('#fenetre-nuage') / Expected: hidden / Received: visible / Timeout:  1500ms / Call log:
- ROUGE A6 — redimensionner et tourner : le dessin suit (android, iphone) : Error: 320×839 : {"zone":320,"feuille":318,"debord":14} / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 2 / Received:    14
- ROUGE A5 — zooms et réglages d'affichage › toutes les mesures par ligne (ordinateur, petite-fenetre, tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 17 / - Array [] / + Array [ / +   "extremes, auto par ligne : « 12 » et « 13 » se recouvrent (851,205)",
- ROUGE A5 — zooms et réglages d'affichage › tablature seule, et barre d'outils à gauche (ordinateur, petite-fenetre, tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 17 / - Array [] / + Array [ / +   "tab seule, rythmes : un tracé <line> sort de la feuille (446,254,446,284 pour 1392×280)",
- ROUGE A5 — zooms et réglages d'affichage › tous les zooms (petite-fenetre, tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 9 / - Array [] / + Array [ / +   "long, interligne 14 : « Un titre volontairement très long pour voir où il passe à la ligne » sort de la feuille",
- ROUGE A7 — textes difficiles › titre et artiste longs (ordinateur, petite-fenetre, tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [ / +   "« Une très longue chanson dont le titre ne finit jamais, même sur un grand écran d'ordinateur, et qui continue encore un peu » sort de la feuille",
- ROUGE A7 — textes difficiles › sections et accords longs, sur chaque note (ordinateur, petite-fenetre, tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 12 / - Array [] / + Array [ / +   "« Refrain instrumental avec solo n° 0 » et « Refrain instrumental avec solo n° 1 » se recouvrent (347,99)",
- ROUGE A3, A4 — « extremes » : rien ne se recouvre, rien ne manque, rien ne sort (ordinateur, petite-fenetre, tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 12 / - Array [] / + Array [ / +   "« 12 » et « 13 » se recouvrent (851,205)",
- ROUGE A3, A4 — « piano_extremes » : rien ne se recouvre, rien ne manque, rien ne sort (ordinateur, petite-fenetre, tablette) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 7 / - Array [] / + Array [ / +   "un tracé <line> sort de la feuille (570,303,585,303 pour 1392×298)",
- ROUGE A3, A4 — « long » : rien ne se recouvre, rien ne manque, rien ne sort (android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [ / +   "« Un titre volontairement très long pour voir où il passe à la ligne » sort de la feuille",

## 4-fichiers

- **91 verts, 14 rouges** en 65 s
- ROUGE F1 — .json : l'aller-retour › « piano » : rouvert, c'est exactement le même morceau (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 45 / + Received  + 24 / @@ -30,12 +30,12 @@ /                 }, /                 "lienSuivant": false,
- ROUGE F1 — .json : l'aller-retour › « piano_extremes » : rouvert, c'est exactement le même morceau (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 50 / + Received  + 36 / @@ -30,12 +30,12 @@ /                 }, /                 "lienSuivant": false,
- ROUGE F2 — MIDI et MusicXML › MIDI de « reprises » : hauteurs, instants et durées (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 6 / + Received  + 2 / @@ -2,12 +2,8 @@ /     "0.00:64", /     "1.00:65",
- ROUGE F2 — MIDI et MusicXML › MIDI de « reprises » réimporté : la même musique (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 6 / + Received  + 2 / @@ -2,12 +2,8 @@ /     "0.00:64", /     "1.00:65",
- ROUGE F2 — MIDI et MusicXML › MIDI réimporté au piano : la même musique (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 17 / + Received  +  1 / - Array [ / -   "0.00:48", / -   "0.00:60",
- ROUGE F2 — MIDI et MusicXML › MIDI par partie, titre long : un fichier par section, rien de perdu (ordinateur) : Error: trois noms différents / expect(received).toBe(expected) // Object.is equality / Expected: 3 / Received: 1
- ROUGE F3 — PDF › tous les formats et marges, et les réglages extrêmes, sur le morceau long (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 5 / - Array [] / + Array [ / +   "curseurs au max, page 1 : encre au bord du papier",
- ROUGE F3 — PDF › titre et artiste très longs : entiers sur la page (ordinateur) : Error: encre au bord du papier / expect(received).toBe(expected) // Object.is equality / Expected: 0 / Received: 15
- ROUGE F4 — fichiers abîmés : un message clair, et le morceau en cours intact › json d'une autre appli (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 408 / + Received  +   4 / @@ -24,421 +24,17 @@ /                 "accent": false, /                 "accord": null,
- ROUGE F4 — fichiers abîmés : un message clair, et le morceau en cours intact › json tableau (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 408 / + Received  +   4 / @@ -24,421 +24,17 @@ /                 "accent": false, /                 "accord": null,
- ROUGE F4 — fichiers abîmés : un message clair, et le morceau en cours intact › json sans mesures (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 408 / + Received  +   4 / @@ -24,421 +24,17 @@ /                 "accent": false, /                 "accord": null,
- ROUGE F4 — fichiers abîmés : un message clair, et le morceau en cours intact › midi tronqué (ordinateur) : Error: aucune question posée sur un fichier inutilisable / expect(received).toBe(expected) // Object.is equality / Expected: 0 / Received: 1
- ROUGE F4 — fichiers abîmés : un message clair, et le morceau en cours intact › midi en-tête seul (ordinateur) : Error: aucune question posée sur un fichier inutilisable / expect(received).toBe(expected) // Object.is equality / Expected: 0 / Received: 1
- ROUGE F4 — fichiers abîmés : un message clair, et le morceau en cours intact › midi sans aucune note (ordinateur) : Error: aucune question posée sur un fichier inutilisable / expect(received).toBe(expected) // Object.is equality / Expected: 0 / Received: 1

## 5-morceaux

- **36 verts, 7 rouges** en 50 s
- ROUGE M1 — recharger › « piano » : tout est là (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 45 / + Received  + 24 / @@ -30,12 +30,12 @@ /                 }, /                 "lienSuivant": false,
- ROUGE M1 — recharger › « piano_extremes » : tout est là (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 50 / + Received  + 36 / @@ -30,12 +30,12 @@ /                 }, /                 "lienSuivant": false,
- ROUGE M1 — recharger › juste après la dernière frappe (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 0 /   Array [ /     "0/5", /     "_",
- ROUGE M1 — recharger › fermer la fenêtre juste après la dernière frappe (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 0 /   Array [ / -   "0/5", / -   "_",
- ROUGE M4 — deux fenêtres › le même morceau modifié dans les deux : rien n'est écrasé en silence (ordinateur) : Error: note de A gardée : false, note de B gardée : true, message : «  » / expect(received).toBe(expected) // Object.is equality / Expected: true / Received: false
- ROUGE M5 — « Enregistré » ne s'affiche que si c'est vrai › la place revient : l'état affiché revient aussi (ordinateur) : Error: expect(locator).toContainText(expected) failed / Locator: locator('#etat-brouillon') / Expected substring: "activé" / Received string:    "indisponible" / Timeout: 5000ms / Call log:
- ROUGE M5 — « Enregistré » ne s'affiche que si c'est vrai › frappe pendant que la place manque, sans Enregistrer : on prévient sans attendre (ordinateur) : Error: un message visible, pas seulement dans Réglages / expect(received).toBeGreaterThan(expected) / Expected: > 8 / Received:   0

## 6-tactile

- **40 verts, 11 rouges** en 38 s
- ROUGE T1 — deux chiffres à la suite : 10 à 24, et deux touches lentes n'en font pas une (tablette, android, iphone) : Error: case 10 / expect(received).toContain(expected) // indexOf / Expected substring: "0/10" / Received string:    "0/1 0/0 _ _"
- ROUGE T3 — boutons assez grands pour le doigt (44 px, flèches du pavé à part) (tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 9 / - Array [] / + Array [ / +   "Défiler la barre d'outils vers la droite : 26×32",
- ROUGE T2 — l'appui long ouvre le menu, et lever le doigt ne déclenche rien (android, iphone) : Error: le morceau a changé au lever du doigt / expect(received).toEqual(expected) // deep equality / - Expected  -  0 / + Received  + 36 / @@ -1,10 +1,46 @@ /   Object {
- ROUGE T2 — deux voix : on peut passer à la voix 2 au doigt (android, iphone) : Error: expect(received).toBe(expected) // Object.is equality / Expected: 1 / Received: 0
- ROUGE T5 — tempo au doigt, clavier ouvert puis rotation : la lecture reste accessible (iphone) : Error: hauteur laissée à la partition, écran tourné / expect(received).toBeGreaterThan(expected) / Expected: > 110 / Received:   69

## 7-robustesse

- **25 verts, 2 rouges**, 6 sautés en 74 s
- ROUGE R3 — mémoire et brouillons abîmés › brouillon coupé : l'application s'ouvre et reste utilisable (ordinateur) : Error: le brouillon illisible est mis de côté, pas effacé / expect(received).toBe(expected) // Object.is equality / Expected: true / Received: false
- ROUGE R3 — mémoire et brouillons abîmés › stockage interdit par le navigateur : l'application s'ouvre (ordinateur) : TimeoutError: page.waitForFunction: Timeout 20000ms exceeded.

## 8-bancs

- ════════ TOTAL : 88 banc(s), 88 bilan(s) — aucun rouge
