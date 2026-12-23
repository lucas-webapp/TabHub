---
description: Reprendre le travail TabHub après /clear ou /compact — relit CLAUDE-TABHUB.md, vérifie le dépôt, annonce la suite et la commence
argument-hint: "[précision facultative : un autre sujet, une question à traiter d'abord…]"
---

Reprise du travail sur TabHub après un `/clear` ou un `/compact`. Tout se dit et s'écrit en français, court. Le travail se fait dans le dépôt
**`tabhub`** (d'habitude `/home/user/tabhub`), sur la branche **`claude/tabhub-travail-Claude`**. HarmoHub et TrainHub sont d'autres applis : on n'y touche pas.

1. **Dépôt**, sans rien écrire : `git fetch origin`, `git status -sb`, `git log --oneline -3`, comparaison avec `origin/claude/tabhub-travail-Claude`.
   Signale d'abord tout travail non commité ou non poussé. Le conteneur est jetable : ce qui n'est pas poussé peut disparaître (déjà arrivé, le 23/12).
2. **Mémoire** : lis **en entier** `CLAUDE-TABHUB.md` s'il n'est pas déjà dans ton contexte. Rien d'autre que ce que la suite exige :
   `src/main.js` et `style.css` sont très longs, lecture par plages (`grep -n` puis `sed -n`).
3. **Ce qui tourne** : `pgrep -fa "lancer.sh|lots.sh|run_all|_test.js|playwright"`. Si une passe de bancs travaille encore, ne modifie aucun fichier servi avant sa fin.
4. **Annonce**, en cinq lignes au plus : où on en est, la suite prévue, les questions en attente pour l'utilisateur.
5. **Suite** — section **« Suite à faire »** de `CLAUDE-TABHUB.md` :
   - si l'utilisateur a précisé quelque chose en lançant la commande, cela prime : $ARGUMENTS
   - **une suite est prévue**, demandée ou validée par l'utilisateur : annonce-la en deux ou trois lignes, puis fais-la en suivant le « Cycle de chaque demande ».
     Ne lui demande pas de te la réexpliquer. Si c'est la série de **lots de tests** : lis `tests/PLAN.md`, `bash tests/lots.sh --liste` dit où on en est, reprends au
     premier lot non coché et enchaîne-les tous, avec un point de deux lignes après chacun ;
   - **la suite attend une décision** : pose cette seule question, avec ton avis, et arrête-toi là ;
   - **« Rien de prévu »** : dis-le en une ligne, rappelle en deux ou trois puces les idées déjà proposées, demande ce qui vient ensuite. Ne commence rien.
6. **Pas d'écriture inutile en reprenant** : `CLAUDE-TABHUB.md` se réécrit à la FIN de chaque demande, dans le même commit qu'elle.
