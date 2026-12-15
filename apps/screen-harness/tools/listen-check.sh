#!/bin/sh
# Listens to the running game for a few seconds (default 10) and prints what the classifier hears.
cd "$(dirname "$0")/.." || exit 1
PID=$(./bin/macctl windows | python3 -c "import json,sys; ws=[w for w in json.load(sys.stdin) if w['layer']==0 and 'disco' in w['owner'].lower()]; print(ws[0]['pid'] if ws else '')")
[ -n "$PID" ] || { echo "the game isn't running"; exit 1; }
./bin/listen "$PID" &
L=$!
sleep "${1:-10}"
kill "$L"
