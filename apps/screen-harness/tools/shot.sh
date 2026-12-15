#!/bin/sh
# Saves a screenshot of the game window to the given file (default /tmp/disco-shot.png) and prints the window's bounds.
cd "$(dirname "$0")/.." || exit 1
OUT="${1:-/tmp/disco-shot.png}"
./bin/macctl windows | python3 -c "
import json,sys
ws=[w for w in json.load(sys.stdin) if w['layer']==0 and 'disco' in w['owner'].lower() and w['w']>200]
ws.sort(key=lambda w:-w['w']*w['h'])
print(ws[0]['id'], ws[0]['x'], ws[0]['y'], ws[0]['w'], ws[0]['h']) if ws else print('none')
" > /tmp/disco-win.txt
read ID X Y W H < /tmp/disco-win.txt
[ "$ID" = "none" ] && { echo "no game window"; exit 1; }
screencapture -x -o -l "$ID" "$OUT" && sips -Z 1568 "$OUT" >/dev/null && echo "window at $X,$Y size ${W}x${H} -> $OUT"
