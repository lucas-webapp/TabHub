#!/bin/bash
# LE LOT VOIT-IL QUELQUE CHOSE ? Casse UNE ligne de l'appli dans une COPIE jetable, puis y joue les tests choisis : ils doivent rougir.
#   bash tests/lots/_socle/sabotage.sh <lot> <motif des tests> <fichier> <texte exact, présent une fois> <remplacement>
cd "$(dirname "$0")/../../.." || exit 1
lot=$1 motif=$2 fichier=$3; copie=$(mktemp -d); trap 'rm -rf "$copie"' EXIT
tar cf - --exclude=.git --exclude=test-results . | tar xf - -C "$copie"
python3 - "$copie/$fichier" "$4" "$5" <<'P' || exit 2
import sys; f,a,b=sys.argv[1:]; s=open(f).read()
if s.count(a)!=1: print("ancre trouvée",s.count(a),"fois"); sys.exit(1)
open(f,'w').write(s.replace(a,b))
P
cd "$copie" || exit 2
PORT_LOTS=${PORT_LOTS:-8965} RESULTATS=r.json OUVRIERS=2 node "${NODE_PATH:-/opt/node22/lib/node_modules}/playwright/cli.js" test "tests/lots/$lot" -g "$motif" --project=${PROJET:-ordinateur} < /dev/null > sortie.log 2>&1
r=$(node tests/lots/_socle/bilan.js r.json | grep verts)
case "$r" in *"0 verts, 0 rouges"*|"") echo "SANS VALEUR : aucun test joué (motif « $motif »)";; *" 0 rouges"*) echo "SURVIT : $4 → $5 ($r)";; *) echo "attrapé : $5 $r";; esac
