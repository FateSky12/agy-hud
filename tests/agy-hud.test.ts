import { describe, expect, test } from 'bun:test';
import * as path from 'node:path';

const HUD_SCRIPT = path.resolve(import.meta.dir, '../scripts/agy-hud.ts');

async function runHud(stdinText: string): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const proc = Bun.spawn([process.execPath, HUD_SCRIPT], {
    stdin: new Blob([stdinText]),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { exitCode, stdout, stderr };
}

function stripAnsi(s: string): string {
  return s.replace(/\x1b\[[0-9;]*m/g, '');
}

describe('agy-hud', () => {
  test('renders fallback message cleanly on empty stdin', async () => {
    const res = await runHud('');
    expect(res.exitCode).toBe(0);
    expect(stripAnsi(res.stdout)).toContain('[agy-hud]');
  });

  test('never exits non-zero on malformed JSON', async () => {
    const res = await runHud('{not-valid-json');
    expect(res.exitCode).toBe(0);
    expect(stripAnsi(res.stdout)).toContain('[agy-hud]');
  });

  test('renders full multi-line HUD payload', async () => {
    const payload = {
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
        'weekly': { remaining_fraction: 0.9, reset_in_seconds: 172800 },
      },
      agent_state: 'working',
      cycle_mode: 'auto',
      subagents: [{ name: 'research', role: 'Codebase Researcher', status: 'running' }],
      artifact_count: 1,
      task_count: 2,
      terminal_width: 120,
      cost: { total_usd: 0.12, estimated: true },
    };

    const res = await runHud(JSON.stringify(payload));
    expect(res.exitCode).toBe(0);
    const plain = stripAnsi(res.stdout);
    expect(plain).toContain('[Gemini 4 Neon (Medium)]');
    expect(plain).toContain('auto');
    expect(plain).toContain('上下文');
    expect(plain).toContain('22%');
    expect(plain).toContain('配额');
    expect(plain).toContain('5h');
    expect(plain).toContain('周');
    expect(plain).toContain('缓存 89%');
    expect(plain).toContain('Codebase Researcher');
    expect(plain).toContain('~$0.12');
    expect(plain).toContain('产物×1 任务×2');
  });

  test('wraps cleanly on narrow terminals', async () => {
    const payload = {
      cwd: '/tmp',
      model: { display_name: 'Gemini 4 Neon (Medium)' },
      context_window: { used_percentage: 88 },
      quota: { '5h': { remaining_fraction: 0.2, reset_in_seconds: 1800 } },
      terminal_width: 56,
    };

    const res = await runHud(JSON.stringify(payload));
    expect(res.exitCode).toBe(0);
    const lines = stripAnsi(res.stdout).trim().split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(3);
  });
});
