#!/bin/bash
# Lance les LOTS de tests Playwright à la suite (tests/PLAN.md). Un lot rouge n'arrête pas les suivants : on veut la liste complète des défauts.
#   bash tests/lots.sh            → les huit, dans l'ordre (en tâche d'arrière-plan)
#   bash tests/lots.sh 2 3        → ces lots-là
#   bash tests/lots.sh --liste    → ce qui est écrit et ce qui ne l'est pas, sans rien lancer
# Bilan : tests/reports/latest.md. Détail d'un échec (capture, étapes) : test-results/sorties/.
cd "$(dirname "$0")/.." || exit 1
export NODE_PATH=${NODE_PATH:-/opt/node22/lib/node_modules}
lots=(1-ecriture 2-son 3-affichage 4-fichiers 5-morceaux 6-tactile 7-robustesse 8-bancs)

if [ "$1" = --liste ]; then
    for l in "${lots[@]}"; do
        if [ "$l" = 8-bancs ]; then n="$(ls tests/*_test.js | wc -l) bancs"; else n=$(ls tests/lots/"$l"/*.spec.js 2>/dev/null | wc -l); [ "$n" = 0 ] && n="à écrire" || n="$n fichier(s) de tests"; fi
        printf '%-14s %s\n' "$l" "$n"
    done; exit 0
fi

choisis=(); if [ $# -eq 0 ]; then choisis=("${lots[@]}"); else for a in "$@"; do for l in "${lots[@]}"; do [ "${l%%-*}" = "$a" ] && choisis+=("$l"); done; done; fi
[ ${#choisis[@]} -eq 0 ] && { echo "Aucun lot de ce numéro (1 à 8)."; exit 2; }

mkdir -p test-results tests/reports; bilan=tests/reports/latest.md; rouge=0
printf '# Dernier passage des lots — %s\n\nCommit : %s\n' "$(date '+%d/%m/%Y %H:%M')" "$(git rev-parse --short HEAD)" > "$bilan"
for l in "${choisis[@]}"; do
    echo "════════ $l"; printf '\n## %s\n\n' "$l" >> "$bilan"
    if [ "$l" = 8-bancs ]; then
        bash tests/lancer.sh > test-results/8-bancs.log 2>&1 || rouge=1
        { grep -E '^FAIL|FATAL|TOTAL' test-results/8-bancs.log | cut -c1-260 | sed 's/^/- /'; } | tee -a "$bilan"; continue
    fi
    if ! ls tests/lots/"$l"/*.spec.js >/dev/null 2>&1; then echo "- PAS ENCORE ÉCRIT" | tee -a "$bilan"; rouge=1; continue; fi
    # Le son se mesure à la milliseconde : un seul navigateur à la fois, sinon c'est la charge de la machine qu'on mesure.
    ouvriers=3; [ "$l" = 2-son ] && ouvriers=1
    rm -f "test-results/$l.json"
    RESULTATS="test-results/$l.json" OUVRIERS=${OUVRIERS:-$ouvriers} node "$NODE_PATH/playwright/cli.js" test "tests/lots/$l/" --output "test-results/sorties/$l" < /dev/null > "test-results/$l.log" 2>&1 || rouge=1
    node tests/lots/_socle/bilan.js "test-results/$l.json" | tee -a "$bilan"
done
echo "Bilan écrit dans $bilan"; exit $rouge
