import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const HUD_SCRIPT = path.resolve(import.meta.dir, '../scripts/agy-hud.ts');

async function runHud(
  stdinText: string,
  options?: { config?: Record<string, unknown>; env?: Record<string, string> },
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  let tmpDir: string | null = null;
  const env: Record<string, string> = {
    ...process.env,
    LC_ALL: '',
    LC_MESSAGES: '',
    LANG: 'en_US.UTF-8',
    AGY_HUD_LANG: '',
    AGY_HUD_CONFIG: path.join(os.tmpdir(), 'agy-hud-nonexistent-config.json'),
    ...(options?.env ?? {}),
  };

  if (options?.config) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-hud-test-'));
    const cfgPath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(cfgPath, JSON.stringify(options.config), 'utf8');
    env.AGY_HUD_CONFIG = cfgPath;
  }

  try {
    const proc = Bun.spawn([process.execPath, HUD_SCRIPT], {
      stdin: new Blob([stdinText]),
      stdout: 'pipe',
      stderr: 'pipe',
      env,
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { exitCode, stdout, stderr };
  } finally {
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

function stripAnsi(s: string): string {
  return s.replace(/\x1b\[[0-9;]*m/g, '');
}

const SAMPLE_PAYLOAD = {
  cwd: '/tmp',
  conversation_title: 'Plugin Smoke Test',
  model: { id: 'gemini-4-neon-medium', display_name: 'Gemini 4 Neon (Medium)' },
  workspace: { current_dir: '/tmp' },
  context_window: {
    total_input_tokens: 90000,
    total_output_tokens: 3200,
    context_window_size: 1000000,
    used_percentage: 22,
    current_usage: {
      input_tokens: 10000,
      cache_read_input_tokens: 80000,
    },
  },
  quota: {
    '5h_session': { remaining_fraction: 0.65, reset_in_seconds: 3600 },
    weekly: { remaining_fraction: 0.9, reset_in_seconds: 172800 },
  },
  agent_state: 'working',
  cycle_mode: 'auto',
  sandbox: { enabled: true },
  subagents: [{ name: 'research', role: 'Codebase Researcher', status: 'running' }],
  artifact_count: 1,
  task_count: 2,
  terminal_width: 140,
  cost: { total_usd: 0.12, estimated: true },
};

describe('agy-hud', () => {
  test('renders fallback message cleanly on empty stdin', async () => {
    const res = await runHud('');
    expect(res.exitCode).toBe(0);
    expect(stripAnsi(res.stdout)).toContain('[agy-hud] waiting for session data...');
  });

  test('never exits non-zero on malformed JSON', async () => {
    const res = await runHud('{not-valid-json');
    expect(res.exitCode).toBe(0);
    expect(stripAnsi(res.stdout)).toContain('[agy-hud]');
  });

  test('renders full multi-line HUD payload in English', async () => {
    const res = await runHud(JSON.stringify(SAMPLE_PAYLOAD), {
      config: { language: 'en' },
    });
    expect(res.exitCode).toBe(0);
    const plain = stripAnsi(res.stdout);
    expect(plain).toContain('[Gemini 4 Neon (Medium)]');
    expect(plain).toContain('auto');
    expect(plain).toContain('sandbox');
    expect(plain).toContain('Thinking');
    expect(plain).toContain('Context');
    expect(plain).toContain('22%');
    expect(plain).toContain('Usage');
    expect(plain).toContain('5h');
    expect(plain).toContain('7d');
    expect(plain).toContain('resets in');
    expect(plain).toContain('Cache 89%');
    expect(plain).toContain('Codebase Researcher');
    expect(plain).toContain('~$0.12');
    expect(plain).toContain('artifacts×1 tasks×2');
    expect(plain).toContain('Tokens 93.2k (in: 90.0k, out: 3.2k, cache: 80.0k)');
  });

  test('renders full multi-line HUD payload in Chinese', async () => {
    const res = await runHud(JSON.stringify(SAMPLE_PAYLOAD), {
      config: { language: 'zh' },
    });
    expect(res.exitCode).toBe(0);
    const plain = stripAnsi(res.stdout);
    expect(plain).toContain('[Gemini 4 Neon (Medium)]');
    expect(plain).toContain('沙盒');
    expect(plain).toContain('思考中');
    expect(plain).toContain('上下文');
    expect(plain).toContain('配额');
    expect(plain).toContain('周');
    expect(plain).toContain('重置于');
    expect(plain).toContain('缓存 89%');
    expect(plain).toContain('产物×1 任务×2');
    expect(plain).toContain('Tokens 93.2k (输入: 90.0k, 输出: 3.2k, 缓存: 80.0k)');
  });

  test('auto language detects Chinese from LANG locale', async () => {
    const res = await runHud(JSON.stringify(SAMPLE_PAYLOAD), {
      config: { language: 'auto' },
      env: { LANG: 'zh_CN.UTF-8' },
    });
    expect(res.exitCode).toBe(0);
    const plain = stripAnsi(res.stdout);
    expect(plain).toContain('上下文');
    expect(plain).toContain('配额');
  });

  test('respects per-segment visibility toggles in config', async () => {
    const res = await runHud(JSON.stringify(SAMPLE_PAYLOAD), {
      config: {
        language: 'en',
        showModel: false,
        showMode: false,
        showSessionName: false,
        showCost: false,
        showCounters: false,
        showContext: false,
        showUsage: true,
        showPromptCache: false,
        showAgents: false,
        showSessionTokens: false,
      },
    });
    expect(res.exitCode).toBe(0);
    const plain = stripAnsi(res.stdout);
    expect(plain).not.toContain('Gemini 4 Neon');
    expect(plain).not.toContain('Thinking');
    expect(plain).not.toContain('Plugin Smoke Test');
    expect(plain).not.toContain('~$0.12');
    expect(plain).not.toContain('artifacts×1');
    expect(plain).not.toContain('Context');
    expect(plain).not.toContain('Cache');
    expect(plain).not.toContain('Codebase Researcher');
    expect(plain).not.toContain('Tokens ');
    // Kept enabled segments still render
    expect(plain).toContain('tmp');
    expect(plain).toContain('Usage');
  });

  test('wraps cleanly on narrow terminals', async () => {
    const payload = {
      cwd: '/tmp',
      model: { display_name: 'Gemini 4 Neon (Medium)' },
      context_window: { used_percentage: 88 },
      quota: { '5h': { remaining_fraction: 0.2, reset_in_seconds: 1800 } },
      terminal_width: 56,
    };

    const res = await runHud(JSON.stringify(payload), {
      config: { language: 'en' },
    });
    expect(res.exitCode).toBe(0);
    const lines = stripAnsi(res.stdout).trim().split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(3);
  });
});
