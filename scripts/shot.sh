#!/bin/bash
# Queue a render on the GPU slot and report peak card memory. SCRIPT=drive.mjs, SIZE=1920x1080
cd "$(dirname "$0")/.."; S=${SCRIPT:-drive.mjs}; Q=$(printf ' %q' "$@")
# other sessions draw on this card too: wait for room rather than crowd them out
for i in $(seq ${TRIES:-200}); do f=$(nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits); [ "$f" -ge ${NEED:-2500} ] && break; sleep 5; done
[ "$f" -ge ${NEED:-2500} ] || { echo "only $f MiB free, gave up"; exit 3; }
rm -f /tmp/chess-peak
(m=0; while sleep 1; do n=$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits); [ "$n" -gt "$m" ] && m=$n && echo $m > /tmp/chess-peak && nvidia-smi --query-compute-apps=pid,name,used_memory --format=csv,noheader | cut -c1-60 > /tmp/chess-who; done) & W=$!
TURN_GPU=1 TURN_LIMIT=9m timeout ${LIM:-170} turn marble-chess "SIZE=$SIZE Q=$Q0 node scripts/$S$Q" 2>&1 | cut -c1-400 | grep -v "^ - \|^    at\|^$\|^warning vk\|Invalid " | head -${LINES_MAX:-40}
kill $W; echo "peak MiB $(cat /tmp/chess-peak)"; [ "$(cat /tmp/chess-peak)" -gt 7400 ] && cat /tmp/chess-who; true
