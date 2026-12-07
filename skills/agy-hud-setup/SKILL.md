---
name: agy-hud-setup
description: >-
  Install and enable the AGY HUD custom status line in Antigravity CLI. Use when
  the user wants to set up, enable, repair, or verify AGY HUD.
---

# AGY HUD Setup

Follow these steps to configure the AGY HUD status line in Antigravity CLI:

1. **Check Bun availability**:
   Verify `bun` is installed (`command -v bun || ls ~/.bun/bin/bun`). If missing, instruct the user to install Bun (`curl -fsSL https://bun.sh/install | bash`) before continuing.

2. **Locate the plugin's `install.sh` script**:
   Check `~/.gemini/config/plugins/agy-hud/scripts/install.sh` (or the current repository's `scripts/install.sh` if running inside the repo).

3. **Run the installer**:
   - If installed as an AGY plugin (`~/.gemini/config/plugins/agy-hud/scripts/install.sh` exists), run:
     ```bash
     bash ~/.gemini/config/plugins/agy-hud/scripts/install.sh --in-place
     ```
   - Otherwise, run `bash scripts/install.sh` to copy `agy-hud.ts` to `~/.gemini/antigravity-cli/agy-hud.ts` and register it in `~/.gemini/antigravity-cli/settings.json`.

4. **Verify**:
   Confirm the preview printed by `install.sh` exited with code `0` and shows the formatted status line. Remind the user that:
   - They can customize sections anytime with `/agy-hud-configure`.
   - They can toggle or revert the status line anytime with `/statusline off` or `/statusline delete`.
