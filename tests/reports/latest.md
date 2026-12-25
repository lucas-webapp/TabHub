# Dernier passage des lots — 25/12/2026

Lots 2 et 8, et `recopie.spec.js` : sur `f130984` (« Voix grave de secours réservée à la basse »). Les autres : sur `fac7c64`, juste avant ce seul changement de timbre.

- 1-ecriture : **191 verts, 0 rouge**
- 2-son : **129 verts, 0 rouge**
- 3-affichage : **458 verts, 0 rouge**, 9 sautés
- 4-fichiers : **212 verts, 0 rouge**
- 5-morceaux : **60 verts, 0 rouge**
- 6-tactile : **54 verts, 0 rouge**
- 7-robustesse : **30 verts, 0 rouge**, 6 sautés
- 8-bancs : **100 bancs, aucun rouge**

**Non expliqué, vu une fois le 25/12, pas revu depuis** : « Start time must be strictly greater than previous start time », levée par Tone.js après 1 277 gestes du singe (graine 3).
Ni 12 autres passages (6 sur l'ancienne version), ni des centaines de départs et d'arrêts rapprochés ne l'ont refaite. Piste : `player.js#_voixGlissante`, qui peut rendre une voix dont
le départ est daté APRÈS celui qu'on demande.
