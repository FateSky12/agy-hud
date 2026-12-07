---
name: agy-hud-configure
description: >-
  Customize which segments and options AGY HUD displays in the Antigravity CLI
  status line by reading or updating ~/.gemini/antigravity-cli/agy-hud.config.json.
---

# AGY HUD Configure

AGY HUD reads optional overrides from `~/.gemini/antigravity-cli/agy-hud.config.json`. Any omitted key uses its default value.

## Available Options

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `showTools` | boolean | `true` | Show running & completed tool counts from transcript |
| `showAgents` | boolean | `true` | Show active & recent subagents |
| `showTodos` | boolean | `true` | Show current `update_steps` progress checklist |
| `showDuration` | boolean | `true` | Show elapsed session duration (`⏱`) |
| `showSessionName` | boolean | `true` | Show truncated conversation title |
| `showSpeed` | boolean | `true` | Show estimated output speed (`tok/s`) |
| `showCost` | boolean | `true` | Show estimated session cost (`$`) |
| `showSessionTokens` | boolean | `true` | Show cumulative session input/output/cache tokens line |
| `showPromptCache` | boolean | `true` | Show prompt cache hit percentage |
| `showUsage` | boolean | `true` | Show quota usage bars (5h / weekly) |
| `showGitFileStats` | boolean | `true` | Show per-file git diff stats line |
| `showAheadBehind` | boolean | `true` | Show git upstream ahead/behind counts (`↑`/`↓`) |
| `toolsMaxVisible` | number | `4` | Max distinct completed tools shown before `+N more` |

## Presets

- **Full (default)**: All options `true`, `toolsMaxVisible: 4`.
- **Compact**: Set `showGitFileStats: false`, `showSessionTokens: false`, `showSessionName: false`, `toolsMaxVisible: 3`.
- **Minimal (2 lines)**: Set `showTools: false`, `showAgents: false`, `showTodos: false`, `showGitFileStats: false`, `showSessionTokens: false`, `showSpeed: false`.

## Workflow

1. Read `~/.gemini/antigravity-cli/agy-hud.config.json` if it exists.
2. Apply the user's requested preset or individual field toggles and write valid formatted JSON back to `~/.gemini/antigravity-cli/agy-hud.config.json`.
3. Run a quick preview via `bun` with sample stdin JSON so the user can immediately see the updated layout.
