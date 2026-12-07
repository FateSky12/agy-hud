---
name: agy-hud-configure
description: >-
  Customize AGY HUD language (en/zh/auto) and which segments and options are
  displayed in the Antigravity CLI status line by reading or updating
  ~/.gemini/antigravity-cli/agy-hud.config.json.
---

# AGY HUD Configure

AGY HUD reads optional overrides from `~/.gemini/antigravity-cli/agy-hud.config.json` (or the path in `AGY_HUD_CONFIG`). Any omitted key uses its default value.

## Available Options

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `language` | `'auto' \| 'en' \| 'zh'` | `'auto'` | UI language (`auto` follows `AGY_HUD_LANG` / `LC_ALL` / `LANG`; defaults to English for non-Chinese locales) |
| `showModel` | boolean | `true` | Show model & plan tier badge (`[Gemini 4 Neon]`) |
| `showMode` | boolean | `true` | Show cycle mode, sandbox, Vim mode, and agent state badges |
| `showProject` | boolean | `true` | Show current workspace directory name |
| `showGitStatus` | boolean | `true` | Show git branch, dirty flag, ahead/behind, and line diff summary |
| `showContext` | boolean | `true` | Show context window progress bar & percentage |
| `showTools` | boolean | `true` | Show running & completed tool counts from transcript |
| `showAgents` | boolean | `true` | Show active & recent subagents |
| `showTodos` | boolean | `true` | Show current `update_steps` progress checklist |
| `showDuration` | boolean | `true` | Show elapsed session duration (`⏱`) |
| `showSessionName` | boolean | `true` | Show truncated conversation title |
| `showSpeed` | boolean | `true` | Show estimated output speed (`tok/s`) |
| `showCost` | boolean | `true` | Show estimated session cost (`$`) |
| `showCounters` | boolean | `true` | Show AGY native counters (artifacts, background tasks, queued inputs) |
| `showSessionTokens` | boolean | `true` | Show cumulative session input/output/cache tokens line |
| `showPromptCache` | boolean | `true` | Show prompt cache hit percentage |
| `showUsage` | boolean | `true` | Show quota usage bars (5h / 7d) |
| `showGitFileStats` | boolean | `true` | Show per-file git diff stats line |
| `showAheadBehind` | boolean | `true` | Show git upstream ahead/behind counts (`↑`/`↓`) |
| `toolsMaxVisible` | number | `4` | Max distinct completed tools shown before `+N more` |

## Presets

- **Full (default)**: All toggles `true`, `language: "auto"`, `toolsMaxVisible: 4`.
- **Compact**: Set `showGitFileStats: false`, `showSessionTokens: false`, `showSessionName: false`, `showCounters: false`, `toolsMaxVisible: 3`.
- **Minimal (2 lines)**: Set `showTools: false`, `showAgents: false`, `showTodos: false`, `showGitFileStats: false`, `showSessionTokens: false`, `showSpeed: false`, `showCounters: false`.

## Workflow

1. Read `~/.gemini/antigravity-cli/agy-hud.config.json` if it exists.
2. Apply the user's requested language, preset, or individual field toggles and write valid formatted JSON back to `~/.gemini/antigravity-cli/agy-hud.config.json`.
3. Run a quick preview via `bun` with sample stdin JSON so the user can immediately see the updated layout.
