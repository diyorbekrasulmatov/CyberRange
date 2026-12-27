#!/bin/sh
# Starts CyberRange on this computer only. Usage: ./start.sh [port]
cd "$(dirname "$0")" || exit 1
PORT="${1:-4320}"
if command -v node >/dev/null 2>&1; then exec node serve.mjs "$PORT"; fi
if command -v python3 >/dev/null 2>&1; then
  echo "CyberRange is running at http://127.0.0.1:$PORT  (press Ctrl+C to stop)"
  exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory app
fi
echo "CyberRange needs Node.js or Python 3 to serve its files." >&2
exit 1
