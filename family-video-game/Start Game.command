#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin"
for d in "$HOME"/.nvm/versions/node/*/bin; do [ -x "$d/node" ] && export PATH="$PATH:$d"; done
if ! command -v node >/dev/null; then
  echo; echo "  One thing is missing: Node.js, a free program that runs the game."
  echo "  Opening nodejs.org. Install it, then open this file again."; echo
  open "https://nodejs.org/en/download"; read -r -p "  Press Return to close. "; exit 1
fi
exec node server.js
