#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_HUD="$SCRIPT_DIR/agy-hud.ts"
AGY_DIR="$HOME/.gemini/antigravity-cli"
SETTINGS_FILE="$AGY_DIR/settings.json"
IN_PLACE=0

for arg in "$@"; do
  case "$arg" in
    --in-place) IN_PLACE=1 ;;
    -h|--help)
      echo "Usage: $(basename "$0") [--in-place]"
      echo "  --in-place  Point settings.json directly at this plugin's scripts/agy-hud.ts instead of copying to ~/.gemini/antigravity-cli/agy-hud.ts"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

if [ ! -f "$SRC_HUD" ]; then
  echo "Error: agy-hud.ts not found at $SRC_HUD" >&2
  exit 1
fi

# Locate bun (non-login sh -c used by agy may not include ~/.bun/bin in PATH)
BUN_BIN="$(command -v bun 2>/dev/null || true)"
if [ -z "$BUN_BIN" ] && [ -x "$HOME/.bun/bin/bun" ]; then
  BUN_BIN="$HOME/.bun/bin/bun"
fi
if [ -z "$BUN_BIN" ]; then
  echo "Error: bun is required to run agy-hud. Install it from https://bun.sh" >&2
  exit 1
fi

mkdir -p "$AGY_DIR"

if [ "$IN_PLACE" -eq 1 ]; then
  TARGET_HUD="$SRC_HUD"
else
  TARGET_HUD="$AGY_DIR/agy-hud.ts"
  cp "$SRC_HUD" "$TARGET_HUD"
fi
chmod 755 "$TARGET_HUD"

# Build the statusLine command using ~ when inside $HOME for portability
DISPLAY_HUD="$TARGET_HUD"
if [[ "$TARGET_HUD" == "$HOME/"* ]]; then
  DISPLAY_HUD="~/${TARGET_HUD#"$HOME/"}"
fi
STATUS_CMD="$BUN_BIN $DISPLAY_HUD"

# Backup and update settings.json safely via bun
"$BUN_BIN" -e '
const fs = require("node:fs");
const settingsPath = process.argv[1];
const command = process.argv[2];

let data = {};
if (fs.existsSync(settingsPath)) {
  const raw = fs.readFileSync(settingsPath, "utf8").trim();
  if (raw) {
    data = JSON.parse(raw);
    fs.copyFileSync(settingsPath, `${settingsPath}.bak`);
  }
}

data.statusLine = {
  type: "command",
  command,
};

fs.writeFileSync(settingsPath, JSON.stringify(data, null, 2) + "\n", "utf8");
' "$SETTINGS_FILE" "$STATUS_CMD"

# Smoke test
echo "Installed AGY HUD -> $TARGET_HUD"
echo "Updated $SETTINGS_FILE (statusLine.command = $STATUS_CMD)"
echo "--- Preview ---"
printf '{"cwd":"%s","model":{"display_name":"Gemini 4 Neon (Medium)"},"context_window":{"used_percentage":24},"agent_state":"idle","cycle_mode":"auto"}\n' "$PWD" \
  | sh -c "$STATUS_CMD"
