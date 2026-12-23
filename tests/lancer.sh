#!/bin/bash
# Lance des bancs, serveur compris. Usage :
#   bash tests/lancer.sh nuage css_equilibre     → ces bancs-là (nom du fichier sans « _test.js »)
#   bash tests/lancer.sh                         → tous, en 3 lots parallèles (~4 min : en tâche d'arrière-plan)
#   LOTS=1 bash tests/lancer.sh                  → tous, un par un : pour trancher si un banc sensible au temps rougit en parallèle
#
# POURQUOI à côté de run_all.sh, qui reste tel quel : run_all.sh suppose un serveur déjà lancé et imprime tout. Ici on démarre le
# serveur sur un port LIBRE et on arrête CE processus-là à la fin (par son PID, jamais `pkill`) : aucun risque de tester par mégarde
# un autre dossier déjà servi sur 8945. On n'affiche que les échecs et les bilans, comme le lancer.sh de TrainHub.
# TABHUB_URL déjà défini → on l'utilise et on ne démarre rien.
cd "$(dirname "$0")/.." || exit 1
export NODE_PATH=${NODE_PATH:-/opt/node22/lib/node_modules}

if [ -z "$TABHUB_URL" ]; then
    port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
    python3 -m http.server "$port" --bind 127.0.0.1 >/dev/null 2>&1 &
    serveur=$!
    trap 'kill "$serveur" 2>/dev/null' EXIT
    export TABHUB_URL="http://localhost:$port"
    for _ in $(seq 50); do curl -sf -o /dev/null "$TABHUB_URL/index.html" && break; sleep 0.1; done
    curl -sf -o /dev/null "$TABHUB_URL/index.html" || { echo "FATAL : le serveur ne répond pas sur $TABHUB_URL"; exit 2; }
fi

noms=("$@")
if [ ${#noms[@]} -eq 0 ]; then
    for f in tests/*_test.js; do n=${f#tests/}; noms+=("${n%_test.js}"); done
    lots=${LOTS:-3}
    if [ "$lots" -gt 1 ]; then
        # Chaque lot est ce même script, avec ses noms, sur le serveur déjà lancé (TABHUB_URL est exporté).
        dossier=$(mktemp -d); pids=()
        for ((i = 0; i < lots; i++)); do
            lot=(); for ((k = i; k < ${#noms[@]}; k += lots)); do lot+=("${noms[k]}"); done
            bash tests/lancer.sh "${lot[@]}" > "$dossier/$i.log" 2>&1 & pids+=($!)
        done
        code=0; for p in "${pids[@]}"; do wait "$p" || code=1; done
        cat "$dossier"/*.log | grep -E "^FAIL|FATAL|^════" | cut -c1-260
        echo "════════ TOTAL : ${#noms[@]} banc(s), $(cat "$dossier"/*.log | grep -c '^=== ') bilan(s) — $([ $code -eq 0 ] && echo 'aucun rouge' || echo 'DES ROUGES, voir ci-dessus')"
        rm -rf "$dossier"; exit $code
    fi
fi

rouges=()
for n in "${noms[@]}"; do
    echo "--- $n"
    if [ ! -f "tests/${n}_test.js" ]; then echo "FATAL : tests/${n}_test.js n'existe pas"; rouges+=("$n"); continue; fi
    sortie=$(timeout 600 node "tests/${n}_test.js" 2>&1); code=$?
    echo "$sortie" | grep -E "^FAIL|^=== |FATAL" | cut -c1-260
    [ $code -eq 124 ] && echo "FATAL : $n, délai de 600 s dépassé"
    [ $code -ne 0 ] && rouges+=("$n")
done
echo "════════ ${#noms[@]} banc(s) · rouges : ${rouges[*]:-aucun}"
[ ${#rouges[@]} -eq 0 ]
