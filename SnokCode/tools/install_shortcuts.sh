#!/usr/bin/env bash
# Installs SnokCode AI application menu and desktop shortcuts on Linux.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SNOK_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_ROOT="$(cd "$SNOK_DIR/.." && pwd)"
ICON="$SNOK_DIR/dashboard/assets/SnokOS.png"
DESKTOP_DIR="${XDG_DESKTOP_DIR:-$(xdg-user-dir DESKTOP 2>/dev/null || true)}"
if [ -z "$DESKTOP_DIR" ] || [ "$DESKTOP_DIR" = "$HOME" ]; then DESKTOP_DIR="$HOME/Desktop"; fi
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$APPS_DIR" "$DESKTOP_DIR"
quote_desktop() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
write_shortcut() {
  local file="$1" name="$2" comment="$3" args="$4"
  cat > "$file" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=$name
Comment=$comment
Exec=bash "$(quote_desktop "$APP_ROOT/start.sh")" $args
Path=$APP_ROOT
Icon=$ICON
Terminal=true
Categories=Development;Utility;
StartupNotify=true
EOF
  chmod +x "$file"
}
write_shortcut "$APPS_DIR/snokcode-ai.desktop" "SnokCode AI" "Open SnokCode AI Studio" "dashboard"
write_shortcut "$APPS_DIR/snokcode-ai-terminal.desktop" "SnokCode AI Terminal" "Launch Snok Code AI terminal (Claude Code)" "cli"
write_shortcut "$DESKTOP_DIR/SnokCode AI.desktop" "SnokCode AI" "Open SnokCode AI Studio" "dashboard"
write_shortcut "$DESKTOP_DIR/SnokCode AI Terminal.desktop" "SnokCode AI Terminal" "Launch Snok Code AI terminal (Claude Code)" "cli"
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true; fi
if command -v gio >/dev/null 2>&1; then
  for file in "$DESKTOP_DIR/SnokCode AI.desktop" "$DESKTOP_DIR/SnokCode AI Terminal.desktop"; do gio set "$file" metadata::trusted true >/dev/null 2>&1 || true; done
fi
echo "SnokCode AI shortcuts installed:"
echo "  $APPS_DIR/snokcode-ai.desktop"
echo "  $APPS_DIR/snokcode-ai-terminal.desktop"
echo "  $DESKTOP_DIR/SnokCode AI.desktop"
echo "  $DESKTOP_DIR/SnokCode AI Terminal.desktop"
