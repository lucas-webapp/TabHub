# Dernier passage des lots — 23/12/2026 11:41

Commit : eef6ea6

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

- **36 verts, 12 rouges** en 37 s
- ROUGE T1 — deux chiffres à la suite : 10 à 24, et deux touches lentes n'en font pas une (tablette, android, iphone) : Error: case 10 / expect(received).toContain(expected) // indexOf / Expected substring: "0/10" / Received string:    "0/1 0/0 _ _"
- ROUGE T2 — toucher chaque note de « deux_voix » place le curseur dessus, sans rien écrire (tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 5 / - Array [] / + Array [ / +   "mesure 1, voix 2, n° 1, corde 5 → {\"mesure\":0,\"voix\":0,\"evenement\":0,\"corde\":4}",
- ROUGE T3 — boutons assez grands pour le doigt (44 px, flèches du pavé à part) (tablette, android, iphone) : Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 9 / - Array [] / + Array [ / +   "Défiler la barre d'outils vers la droite : 26×32",
- ROUGE T2 — l'appui long ouvre le menu, et lever le doigt ne déclenche rien (android, iphone) : Error: le morceau a changé au lever du doigt / expect(received).toEqual(expected) // deep equality / - Expected  -  0 / + Received  + 36 / @@ -1,10 +1,46 @@ /   Object {
- ROUGE T5 — tempo au doigt, clavier ouvert puis rotation : la lecture reste accessible (iphone) : Error: hauteur laissée à la partition, écran tourné / expect(received).toBeGreaterThan(expected) / Expected: > 110 / Received:   69

## 7-robustesse

- **26 verts, 1 rouges**, 6 sautés en 71 s
- ROUGE R3 — mémoire et brouillons abîmés › stockage interdit par le navigateur : l'application s'ouvre (ordinateur) : TimeoutError: page.waitForFunction: Timeout 20000ms exceeded.
