#!/bin/bash
# Opens Marble Chess in its own window. The local server runs only while the window is open.
cd "$(dirname "$(readlink -f "$0")")/.." || exit 1
URL=http://127.0.0.1:4390
if ! curl -sf -o /dev/null "$URL"; then
  node scripts/serve.mjs & server=$!
  trap 'kill $server' EXIT
  for _ in $(seq 50); do curl -sf -o /dev/null "$URL" && break; sleep 0.1; done
fi
profile="${XDG_DATA_HOME:-$HOME/.local/share}/marble-chess"
google-chrome-stable --app="$URL" --user-data-dir="$profile" --class=marble-chess --no-first-run --no-default-browser-check \
  --enable-unsafe-webgpu --enable-features=Vulkan --ignore-gpu-blocklist --force-high-performance-gpu "$@"
