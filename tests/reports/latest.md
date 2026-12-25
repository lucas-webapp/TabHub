# Dernier passage des lots — 25/12/2026

Tous sur la version livrée (« Place pour les altérations »), sauf la dernière ligne de documentation.

- 1-ecriture : **176 verts, 0 rouge**
- 2-son : @SON@
- 3-affichage : **453 verts, 0 rouge**, 9 sautés
- 4-fichiers : **206 verts, 0 rouge**
- 5-morceaux : **59 verts, 0 rouge**
- 6-tactile : **51 verts, 0 rouge**
- 7-robustesse : **29 verts, 1 rouge**, 6 sautés : une exception du son chez le singe, jamais revue en 12 passages (voir ci-dessous)
- 8-bancs : **100 bancs, aucun rouge**

**Non expliqué** : « Start time must be strictly greater than previous start time », levée une fois par Tone.js après 1 277 gestes (graine 3). Ni 12 autres passages du singe (6 sur l'ancienne
version), ni des centaines de départs et d'arrêts rapprochés ne l'ont refaite. Piste : `player.js#_voixGlissante`, qui peut rendre une voix dont le départ est daté APRÈS celui qu'on demande.
