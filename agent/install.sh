#!/usr/bin/env bash
# Installe l'agent Screen Time sur ce Mac : lancé par launchd chaque minute ; il envoie toutes les heures,
# ou tout de suite quand le bouton Rafraîchir de l'interface le demande.
# Usage : bash agent/install.sh <adresse-de-screen-time> <jeton>
#         bash agent/install.sh --uninstall
set -euo pipefail

LABEL=fr.aylabs.screen-time-agent
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SUPPORT="$HOME/Library/Application Support/screen-time"
CONF="$HOME/.config/screen-time"
LOG="$HOME/Library/Logs/screen-time-agent.log"
REPO="$(cd "$(dirname "$0")/.." && pwd)"

if [ "${1:-}" = "--uninstall" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Agent désinstallé (configuration conservée dans $CONF)."
  exit 0
fi

URL="${1:?Usage : install.sh <adresse> <jeton>}"; TOKEN="${2:?Usage : install.sh <adresse> <jeton>}"
NODE_SRC="$(command -v node || true)"
[ -n "$NODE_SRC" ] || { echo "Node.js introuvable (brew install node)." >&2; exit 1; }
NODE_SRC="$(python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$NODE_SRC")"

# Copie dédiée de Node : c'est elle qui reçoit l'« Accès complet au disque », et une mise à jour
# de Node par Homebrew ne lui fait pas perdre cette autorisation.
# Node de Homebrew charge libnode depuis ../lib : on recopie la même disposition.
mkdir -p "$SUPPORT/bin" "$SUPPORT/lib" "$CONF" "$(dirname "$PLIST")"
rm -f "$SUPPORT/node" "$SUPPORT"/lib/libnode*.dylib
cp -f "$NODE_SRC" "$SUPPORT/bin/node"
chmod 755 "$SUPPORT/bin/node"
for lib in "$(dirname "$NODE_SRC")"/../lib/libnode*.dylib; do [ -e "$lib" ] && cp -f "$lib" "$SUPPORT/lib/"; done
"$SUPPORT/bin/node" --version >/dev/null || { echo "La copie de Node ne démarre pas." >&2; exit 1; }

umask 077
printf '{\n  "url": "%s",\n  "token": "%s"\n}\n' "$URL" "$TOKEN" > "$CONF/agent.json"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$SUPPORT/bin/node</string>
    <string>--disable-warning=ExperimentalWarning</string>
    <string>$REPO/agent/agent.ts</string>
  </array>
  <key>StartInterval</key><integer>60</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

cat <<EOF

Agent installé : envoi vers $URL toutes les heures, ou sur demande (bouton Rafraîchir).

Dernière étape : donne l'« Accès complet au disque » à ce programme
  $SUPPORT/bin/node
(Réglages Système › Confidentialité et sécurité › Accès complet au disque › + ;
 dans la fenêtre de choix, Cmd+Maj+G puis colle le chemin ci-dessus.)

Ensuite, pour lancer un envoi tout de suite : le bouton Rafraîchir de l'interface, ou
  "$SUPPORT/bin/node" --disable-warning=ExperimentalWarning "$REPO/agent/agent.ts" --now
Journal : $LOG
EOF
open "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles" 2>/dev/null || true
