# Dernier passage des lots — 23/12/2026 10:31

Commit : 2abe363

## 1-ecriture

- **96 verts, 16 rouges** en 159 s
- ROUGE E5 — chaque bouton, puis Annuler et Rétablir › palette entière sur « rythmes », mesure 4, n° 1 (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 6 / - Array [] / + Array [ / +   "palmMute : 1 dessin(s) à une position impossible ({\"t\":\"texte\",\"x\":938.568,\"y\":null,\"s\":\"P.M.\",\"taille\":9.450000000000001,\"police\":\"serif\",\")",
- ROUGE E6 — les mesures › supprimer la première mesure garde signature et tonalité (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 2 / + Received  + 2 /   Object { / -   "a": 2, / +   "a": 0,
- ROUGE E6 — les mesures › copier puis coller remplace, ou insère, sans toucher au reste (ordinateur) : Error: collée / expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [
- ROUGE E6 — les mesures › coller une mesure à 6/8 dans du 5/4 ne dérègle pas la suite (ordinateur) : Error: signatures mêlées / expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [
- ROUGE E7 — transposer, accorder, capodastre › accordages et capodastre : aucune note perdue, la tablature reste (ordinateur) : TimeoutError: locator.selectOption: Timeout 10000ms exceeded. / Call log: /   - waiting for locator('#champ-capo') /     - locator resolved to <select class="champ" id="champ-capo">…</select> /   - attempting select option action /     2 × waiting for element to be visible and enabled
- ROUGE E2 — la figure choisie est la figure écrite › figure 1/32 pointée (ordinateur) : Error: pointée / expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3 / - Array [] / + Array [
- ROUGE E3 — accords, deux voix, piano › piano, armure 0 : chaque ligne et interligne donne sa hauteur (ordinateur, petite-fenetre) : Error: clé de fa, -2 demi-interlignes au-dessus de la ligne du bas / expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 1 / - Array [ / -   40,
- ROUGE E3 — accords, deux voix, piano › piano, armure 3 : chaque ligne et interligne donne sa hauteur (ordinateur, petite-fenetre) : Error: clé de fa, -2 demi-interlignes au-dessus de la ligne du bas / expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 1 / - Array [ / -   40,
- ROUGE E3 — accords, deux voix, piano › piano, armure -4 : chaque ligne et interligne donne sa hauteur (ordinateur, petite-fenetre) : Error: clé de fa, -2 demi-interlignes au-dessus de la ligne du bas / expect(received).toEqual(expected) // deep equality / - Expected  - 3 / + Received  + 1 / - Array [ / -   39,
- ROUGE E8 — écrire au milieu › fenêtre Rythme ouverte : le clavier n'écrit pas derrière elle (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 57 / + Received  +  1 / @@ -22,67 +22,11 @@ /               "accent": false, /               "accord": null,
- ROUGE E8 — écrire au milieu › fenêtre Réglages ouverte : le clavier n'écrit pas derrière elle (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 57 / + Received  +  1 / @@ -22,67 +22,11 @@ /               "accent": false, /               "accord": null,
- ROUGE E8 — écrire au milieu › fenêtre Aide ouverte : le clavier n'écrit pas derrière elle (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 57 / + Received  +  1 / @@ -22,67 +22,11 @@ /               "accent": false, /               "accord": null,
- ROUGE E2 — Alt+3, le raccourci annoncé par le bouton Triolet, fait un triolet (ordinateur) : Error: expect(received).toEqual(expected) // deep equality / Expected: {"dans": 3, "valent": 2} / Received: null
