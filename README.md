# AGY HUD

A [Claude HUD](https://github.com/jarrodwatts/claude-hud)-inspired multi-line status line plugin for **Antigravity CLI (`agy`)**.

Displays live session context, model & mode badges, quota usage bars, prompt cache hit rate, git branch & file diff stats, active/completed tool counts, subagents, step progress, output speed, cost, and cumulative tokens — in **English or Chinese** (`auto` / `en` / `zh`), with per-segment toggles and automatic terminal-width wrapping.

### Preview

English (`"language": "en"`):

```text
[Gemini 4 Neon (Medium)] │ auto ◐ Thinking │ project-control git:(main* [+42 -8]) │ ⏱ 12m │ ~$0.14
Context ██░░░░░░░░ 18% │ Usage 5h ███░░░░░░░ 28% (resets in 2h) │ Cache 89% (160.0k)
✓ run_command ×12 | ✓ read_file ×6 | ✓ edit_file ×3
Tokens 124.5k (in: 120.0k, out: 4.5k, cache: 838.1k)
```

中文 (`"language": "zh"`):

```text
[Gemini 4 Neon (Medium)] │ auto ◐ 思考中 │ project-control git:(main* [+42 -8]) │ ⏱ 12m │ ~$0.14
上下文 ██░░░░░░░░ 18% │ 配额 5h ███░░░░░░░ 28% (重置于 2h) │ 缓存 89% (160.0k)
✓ run_command ×12 | ✓ read_file ×6 | ✓ edit_file ×3
Tokens 124.5k (输入: 120.0k, 输出: 4.5k, 缓存: 838.1k)
```

## Prerequisites

- [Antigravity CLI (`agy`)](https://antigravity.google/docs/cli/reference)
- [Bun](https://bun.sh) (`>= 1.0`)

## Installation

### Option 1: Install as an Antigravity Plugin (Recommended)

```bash
# From GitHub (after publishing)
agy plugin install https://github.com/FateSky12/agy-hud

# Or from a local clone
agy plugin install ./agy-hud
```

Then inside `agy`, run:

```text
/agy-hud-setup
```

This automatically locates `bun` and configures `statusLine` in `~/.gemini/antigravity-cli/settings.json`.

### Option 2: Direct Script Install (No Plugin Manager)

```bash
bash scripts/install.sh
```

## Configuration

Inside `agy`, run `/agy-hud-configure` (or tell the agent in natural language what to show/hide or which language to use), or edit `~/.gemini/antigravity-cli/agy-hud.config.json`:

```json
{
  "language": "auto",
  "showModel": true,
  "showMode": true,
  "showProject": true,
  "showGitStatus": true,
  "showContext": true,
  "showUsage": true,
  "showPromptCache": true,
  "showTools": true,
  "showAgents": true,
  "showTodos": true,
  "showDuration": true,
  "showSessionName": true,
  "showSpeed": true,
  "showCost": true,
  "showCounters": true,
  "showSessionTokens": true,
  "showGitFileStats": true,
  "showAheadBehind": true,
  "toolsMaxVisible": 4
}
```

- **`language`**: `"auto"` (default — follows `AGY_HUD_LANG` / `LC_ALL` / `LANG`, using Chinese for `zh*` locales and English otherwise), `"en"`, or `"zh"`.
- **Custom config path**: Set `AGY_HUD_CONFIG=/path/to/config.json` to override the default config file location.
- **Every segment is toggleable**: Set any `show*` option to `false` to hide that element or line.

## Uninstall

```bash
bash scripts/uninstall.sh
# And if installed as a plugin:
agy plugin uninstall agy-hud
```

## Development & Validation

```bash
bun test
agy plugin validate --strict .
```

## Credits

Inspired by [jarrodwatts/claude-hud](https://github.com/jarrodwatts/claude-hud) (MIT License) for its multi-line HUD layout, visual hierarchy, and color palette design. AGY HUD is an independent implementation built for Antigravity CLI's native status line protocol.

## License

MIT
