#!/usr/bin/env bash
set -euo pipefail

AGY_DIR="$HOME/.gemini/antigravity-cli"
SETTINGS_FILE="$AGY_DIR/settings.json"
REMOVE_CONFIG=0

for arg in "$@"; do
  case "$arg" in
    --purge-config) REMOVE_CONFIG=1 ;;
    -h|--help)
      echo "Usage: $(basename "$0") [--purge-config]"
      echo "  --purge-config  Also remove ~/.gemini/antigravity-cli/agy-hud.config.json"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

BUN_BIN="$(command -v bun 2>/dev/null || true)"
if [ -z "$BUN_BIN" ] && [ -x "$HOME/.bun/bin/bun" ]; then
  BUN_BIN="$HOME/.bun/bin/bun"
fi

if [ -f "$SETTINGS_FILE" ]; then
  if [ -n "$BUN_BIN" ]; then
    "$BUN_BIN" -e '
const fs = require("node:fs");
const settingsPath = process.argv[1];
const data = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
if (data.statusLine && typeof data.statusLine.command === "string" && data.statusLine.command.includes("agy-hud")) {
  fs.copyFileSync(settingsPath, `${settingsPath}.bak`);
  delete data.statusLine;
  fs.writeFileSync(settingsPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log("Removed agy-hud statusLine from " + settingsPath);
} else {
  console.log("statusLine in " + settingsPath + " does not reference agy-hud; left unchanged.");
}
' "$SETTINGS_FILE"
  else
    echo "Warning: bun not found; please run /statusline delete inside agy or remove statusLine from $SETTINGS_FILE manually." >&2
  fi
fi

rm -f "$AGY_DIR/agy-hud.ts" "$AGY_DIR/cache/agy-hud-speed.json"
if [ "$REMOVE_CONFIG" -eq 1 ]; then
  rm -f "$AGY_DIR/agy-hud.config.json"
fi

echo "AGY HUD uninstalled."
