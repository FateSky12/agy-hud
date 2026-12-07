#!/usr/bin/env bun
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { execFileSync } from 'node:child_process';

// ============================================================================
// Types
// ============================================================================

interface AgyStdin {
  cwd?: string;
  session_id?: string;
  conversation_id?: string;
  conversation_title?: string;
  transcript_path?: string;
  model?: {
    id?: string;
    display_name?: string;
    effort?: string;
  } | null;
  workspace?: {
    current_dir?: string;
    project_dir?: string;
  };
  version?: string;
  context_window?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    context_window_size?: number;
    used_percentage?: number | null;
    remaining_percentage?: number | null;
    current_usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    } | null;
  };
  exceeds_200k_tokens?: boolean | null;
  agent?: { name?: string };
  product?: string;
  quota?: Record<
    string,
    {
      remaining_fraction?: number;
      remaining_amount?: number;
      reset_time?: string;
      reset_in_seconds?: number;
      disabled?: boolean;
    }
  >;
  agent_state?: string;
  vcs?: { type?: string };
  cycle_mode?: string;
  sandbox?: { enabled?: boolean };
  subagents?: Array<{
    name?: string;
    role?: string;
    status?: string;
  }>;
  artifact_count?: number;
  plan_tier?: string;
  email?: string;
  pending_input_count?: number;
  tool_confirmation_pending?: boolean;
  task_count?: number;
  terminal_width?: number;
  vim?: { mode?: string };
  cost?: {
    total_usd?: number;
    subagent_usd?: number;
    estimated?: boolean;
  };
}

type HudLanguage = 'auto' | 'en' | 'zh';
type ResolvedLanguage = 'en' | 'zh';

interface HudConfig {
  language: HudLanguage;
  showModel: boolean;
  showMode: boolean;
  showProject: boolean;
  showGitStatus: boolean;
  showContext: boolean;
  showTools: boolean;
  showAgents: boolean;
  showTodos: boolean;
  showDuration: boolean;
  showSessionName: boolean;
  showSpeed: boolean;
  showCost: boolean;
  showCounters: boolean;
  showSessionTokens: boolean;
  showPromptCache: boolean;
  showUsage: boolean;
  showGitFileStats: boolean;
  showAheadBehind: boolean;
  toolsMaxVisible: number;
}

const DEFAULT_CONFIG: HudConfig = {
  language: 'auto',
  showModel: true,
  showMode: true,
  showProject: true,
  showGitStatus: true,
  showContext: true,
  showTools: true,
  showAgents: true,
  showTodos: true,
  showDuration: true,
  showSessionName: true,
  showSpeed: true,
  showCost: true,
  showCounters: true,
  showSessionTokens: true,
  showPromptCache: true,
  showUsage: true,
  showGitFileStats: true,
  showAheadBehind: true,
  toolsMaxVisible: 4,
};

interface Messages {
  waitingData: string;
  stateConfirm: string;
  stateThinking: string;
  stateRunning: string;
  stateReviewing: string;
  stateInit: string;
  stateAuth: string;
  stateError: string;
  sandbox: string;
  outputSpeed: (rate: string) => string;
  artifacts: (n: number) => string;
  tasks: (n: number) => string;
  queued: (n: number) => string;
  context: string;
  inputShort: string;
  outputShort: string;
  cacheShort: string;
  quota: string;
  quotaWeekly: string;
  quotaDaily: string;
  quotaResetIn: (dur: string) => string;
  quotaLimitReached: (dur: string) => string;
  cache: string;
  moreItems: (n: number) => string;
  allStepsDone: string;
  tokensLabel: string;
}

const MESSAGES: Record<ResolvedLanguage, Messages> = {
  en: {
    waitingData: 'waiting for session data...',
    stateConfirm: '⚠ Confirm',
    stateThinking: '◐ Thinking',
    stateRunning: '◐ Running',
    stateReviewing: '◐ Reviewing',
    stateInit: '◐ Init',
    stateAuth: '◐ Auth',
    stateError: '✗ Error',
    sandbox: 'sandbox',
    outputSpeed: (rate) => `out: ${rate} tok/s`,
    artifacts: (n) => `artifacts×${n}`,
    tasks: (n) => `tasks×${n}`,
    queued: (n) => `queued×${n}`,
    context: 'Context',
    inputShort: 'in',
    outputShort: 'out',
    cacheShort: 'cache',
    quota: 'Usage',
    quotaWeekly: '7d',
    quotaDaily: '1d',
    quotaResetIn: (dur) => `resets in ${dur}`,
    quotaLimitReached: (dur) => (dur ? `⚠ Limit reached (${dur})` : '⚠ Limit reached'),
    cache: 'Cache',
    moreItems: (n) => `+${n} more`,
    allStepsDone: 'All steps completed',
    tokensLabel: 'Tokens',
  },
  zh: {
    waitingData: '等待会话数据...',
    stateConfirm: '⚠ 待确认',
    stateThinking: '◐ 思考中',
    stateRunning: '◐ 执行中',
    stateReviewing: '◐ 审阅中',
    stateInit: '◐ 初始化',
    stateAuth: '◐ 认证中',
    stateError: '✗ 异常',
    sandbox: '沙盒',
    outputSpeed: (rate) => `输出: ${rate} tok/s`,
    artifacts: (n) => `产物×${n}`,
    tasks: (n) => `任务×${n}`,
    queued: (n) => `排队×${n}`,
    context: '上下文',
    inputShort: '输入',
    outputShort: '输出',
    cacheShort: '缓存',
    quota: '配额',
    quotaWeekly: '周',
    quotaDaily: '日',
    quotaResetIn: (dur) => `重置于 ${dur}`,
    quotaLimitReached: (dur) => (dur ? `⚠ 已达上限 (${dur})` : '⚠ 已达上限'),
    cache: '缓存',
    moreItems: (n) => `+${n} 项`,
    allStepsDone: '所有步骤已完成',
    tokensLabel: 'Tokens',
  },
};

function resolveLanguage(lang: HudLanguage | string | undefined): ResolvedLanguage {
  if (lang === 'en' || lang === 'zh') return lang;
  const envLocale = (
    process.env.AGY_HUD_LANG ||
    process.env.LC_ALL ||
    process.env.LC_MESSAGES ||
    process.env.LANG ||
    ''
  ).toLowerCase();
  if (envLocale.startsWith('zh') || envLocale.includes('zh_')) return 'zh';
  return 'en';
}

interface GitFileEntry {
  type: 'added' | 'modified' | 'deleted';
  basename: string;
  fullPath: string;
  added: number;
  deleted: number;
}

interface GitStatus {
  kind: 'git' | 'jj';
  branch: string;
  dirty: boolean;
  ahead: number;
  behind: number;
  totalAdded: number;
  totalDeleted: number;
  trackedFiles: GitFileEntry[];
  untracked: number;
}

interface StepItem {
  title: string;
  status: string;
}

interface TranscriptSummary {
  sessionStart: Date | null;
  completedToolCounts: Map<string, number>;
  runningTools: Array<{ name: string; target?: string }>;
  steps: StepItem[];
  totalCacheRead: number;
}

// ============================================================================
// ANSI Colors & Visual Width (aligned with claude-hud)
// ============================================================================

const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const MAGENTA = '\x1b[35m';
const CYAN = '\x1b[36m';
const BRIGHT_BLUE = '\x1b[94m';
const BRIGHT_MAGENTA = '\x1b[95m';

const c = {
  dim: (s: string) => `${DIM}${s}${RESET}`,
  red: (s: string) => `${RED}${s}${RESET}`,
  green: (s: string) => `${GREEN}${s}${RESET}`,
  yellow: (s: string) => `${YELLOW}${s}${RESET}`,
  magenta: (s: string) => `${MAGENTA}${s}${RESET}`,
  cyan: (s: string) => `${CYAN}${s}${RESET}`,
  brightBlue: (s: string) => `${BRIGHT_BLUE}${s}${RESET}`,
  brightMagenta: (s: string) => `${BRIGHT_MAGENTA}${s}${RESET}`,
};

function getContextAnsi(percent: number): string {
  if (percent >= 85) return RED;
  if (percent >= 70) return YELLOW;
  return GREEN;
}

function getQuotaAnsi(usedPercent: number): string {
  if (usedPercent >= 90) return RED;
  if (usedPercent >= 75) return BRIGHT_MAGENTA;
  return BRIGHT_BLUE;
}

function renderBar(percent: number, width: number, fillAnsi: string): string {
  const safe = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const filled = Math.round((safe / 100) * width);
  const empty = Math.max(0, width - filled);
  return `${fillAnsi}${'█'.repeat(filled)}${DIM}${'░'.repeat(empty)}${RESET}`;
}

const ANSI_GLOBAL = /\x1b\[[0-9;]*m/g;
const ANSI_START = /^\x1b\[[0-9;]*m/;

function stripAnsi(s: string): string {
  return s.replace(ANSI_GLOBAL, '');
}

function charWidth(cp: number): number {
  if (cp === 0) return 0;
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return 0;
  // CJK & Fullwidth & common emoji blocks
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3040 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) ||
    (cp >= 0x20000 && cp <= 0x2fffd)
  ) {
    return 2;
  }
  return 1;
}

function visualLength(str: string): number {
  const plain = stripAnsi(str);
  let width = 0;
  for (const ch of plain) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined) {
      if (cp === 0xfe0f || cp === 0xfe0e || cp === 0x200d) continue;
      width += charWidth(cp);
    }
  }
  return width;
}

function truncateAnsi(str: string, maxWidth: number): string {
  if (maxWidth <= 0 || visualLength(str) <= maxWidth) return str;
  const keep = Math.max(0, maxWidth - 3);
  let out = '';
  let vis = 0;
  let i = 0;
  while (i < str.length) {
    const m = ANSI_START.exec(str.slice(i));
    if (m) {
      out += m[0];
      i += m[0].length;
      continue;
    }
    const cp = str.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const w = cp === 0xfe0f || cp === 0xfe0e || cp === 0x200d ? 0 : charWidth(cp);
    if (vis + w > keep) break;
    out += ch;
    vis += w;
    i += ch.length;
  }
  return `${out}...${RESET}`;
}

function truncatePlain(str: string, maxChars: number): string {
  const clean = str.replace(/[\r\n\t]+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

function wrapBySeparator(line: string, maxWidth: number): string[] {
  if (maxWidth <= 0 || visualLength(line) <= maxWidth) return [line];

  const segments: string[] = [];
  const seps: string[] = [];
  let start = 0;
  let i = 0;
  while (i < line.length) {
    const m = ANSI_START.exec(line.slice(i));
    if (m) {
      i += m[0].length;
      continue;
    }
    const sep = line.startsWith(' │ ', i)
      ? ' │ '
      : line.startsWith(' | ', i)
        ? ' | '
        : null;
    if (sep) {
      segments.push(line.slice(start, i));
      seps.push(sep);
      i += sep.length;
      start = i;
      continue;
    }
    i += 1;
  }
  segments.push(line.slice(start));

  if (segments.length <= 1) return [truncateAnsi(line, maxWidth)];

  const result: string[] = [];
  let current = segments[0];
  for (let idx = 1; idx < segments.length; idx++) {
    const candidate = `${current}${seps[idx - 1]}${segments[idx]}`;
    if (visualLength(candidate) <= maxWidth) {
      current = candidate;
    } else {
      result.push(truncateAnsi(current, maxWidth));
      current = segments[idx];
    }
  }
  if (current) result.push(truncateAnsi(current, maxWidth));
  return result;
}

// ============================================================================
// Formatting Helpers
// ============================================================================

function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function formatDuration(start: Date | null): string {
  if (!start) return '';
  const ms = Math.max(0, Date.now() - start.getTime());
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

function formatResetSeconds(secs?: number): string {
  if (typeof secs !== 'number' || !Number.isFinite(secs) || secs <= 0) return '';
  const totalMins = Math.floor(secs / 60);
  if (totalMins < 1) return '<1m';
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

function formatCost(cost: AgyStdin['cost']): string | null {
  if (!cost || typeof cost.total_usd !== 'number' || !Number.isFinite(cost.total_usd)) {
    return null;
  }
  if (cost.total_usd <= 0) return null;
  const prefix = cost.estimated ? '~$' : '$';
  if (cost.total_usd < 0.01) return `${prefix}${cost.total_usd.toFixed(4)}`;
  return `${prefix}${cost.total_usd.toFixed(2)}`;
}

// ============================================================================
// Config Loader
// ============================================================================

function loadConfig(): HudConfig {
  const cfgPath =
    process.env.AGY_HUD_CONFIG ||
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'agy-hud.config.json');
  try {
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<HudConfig>;
      return { ...DEFAULT_CONFIG, ...raw };
    }
  } catch {
    // ignore malformed user config
  }
  return DEFAULT_CONFIG;
}

// ============================================================================
// Speed Tracker (per-session output tok/s)
// ============================================================================

interface SpeedState {
  sessionId: string;
  lastTokens: number;
  lastTime: number;
  speed: number | null;
}

function computeOutputSpeed(stdin: AgyStdin): number | null {
  const totalOut = stdin.context_window?.total_output_tokens;
  const sessionId = stdin.conversation_id || stdin.session_id;
  if (!sessionId || typeof totalOut !== 'number' || totalOut <= 0) return null;

  const cacheDir = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'cache');
  const cacheFile = path.join(cacheDir, 'agy-hud-speed.json');
  const now = Date.now();

  let prev: SpeedState | null = null;
  try {
    if (fs.existsSync(cacheFile)) {
      prev = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as SpeedState;
    }
  } catch {
    prev = null;
  }

  let speed: number | null = prev?.sessionId === sessionId ? prev.speed : null;

  if (prev && prev.sessionId === sessionId && totalOut > prev.lastTokens) {
    const dtSec = (now - prev.lastTime) / 1000;
    if (dtSec >= 0.25 && dtSec <= 60) {
      const instant = (totalOut - prev.lastTokens) / dtSec;
      speed = speed !== null ? speed * 0.4 + instant * 0.6 : instant;
    }
  }

  // Only persist when session changes or output tokens advance
  if (!prev || prev.sessionId !== sessionId || totalOut !== prev.lastTokens) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const next: SpeedState = {
        sessionId,
        lastTokens: totalOut,
        lastTime: now,
        speed,
      };
      fs.writeFileSync(cacheFile, JSON.stringify(next), 'utf8');
    } catch {
      // ignore cache write failure
    }
  }

  return speed !== null && speed > 0.1 ? speed : null;
}

// ============================================================================
// Git Status Reader (fast, bounded timeout)
// ============================================================================

function execGit(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      timeout: 700,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

function getGitStatus(cwd: string, config: HudConfig): GitStatus | null {
  const branchRaw = execGit(cwd, ['symbolic-ref', '--short', 'HEAD'])
    ?? execGit(cwd, ['rev-parse', '--short', 'HEAD']);
  if (!branchRaw) return null;
  const branch = branchRaw.trim();
  if (!branch) return null;

  let ahead = 0;
  let behind = 0;
  if (config.showAheadBehind) {
    const ab = execGit(cwd, ['rev-list', '--left-right', '--count', '@{u}...HEAD']);
    if (ab) {
      const [b, a] = ab.trim().split(/\s+/).map((n) => parseInt(n, 10) || 0);
      behind = b ?? 0;
      ahead = a ?? 0;
    }
  }

  const porcelain = execGit(cwd, ['status', '--porcelain=v1', '-uall']) ?? '';
  const trackedMap = new Map<string, GitFileEntry>();
  let untracked = 0;

  for (const line of porcelain.split('\n')) {
    if (!line || line.length < 4) continue;
    const xy = line.slice(0, 2);
    let filePath = line.slice(3).trim();
    if (filePath.includes(' -> ')) {
      filePath = filePath.split(' -> ').pop()!.trim();
    }
    filePath = filePath.replace(/^"|"$/g, '');

    if (xy === '??') {
      untracked += 1;
      continue;
    }

    let type: GitFileEntry['type'] = 'modified';
    if (xy.includes('A')) type = 'added';
    else if (xy.includes('D')) type = 'deleted';

    trackedMap.set(filePath, {
      type,
      basename: path.basename(filePath),
      fullPath: filePath,
      added: 0,
      deleted: 0,
    });
  }

  let totalAdded = 0;
  let totalDeleted = 0;

  if (trackedMap.size > 0) {
    const numstat = execGit(cwd, ['diff', 'HEAD', '--numstat'])
      ?? execGit(cwd, ['diff', '--numstat'])
      ?? '';
    for (const line of numstat.split('\n')) {
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const add = parts[0] === '-' ? 0 : parseInt(parts[0], 10) || 0;
      const del = parts[1] === '-' ? 0 : parseInt(parts[1], 10) || 0;
      const filePath = parts.slice(2).join('\t').trim();
      totalAdded += add;
      totalDeleted += del;
      const entry = trackedMap.get(filePath);
      if (entry) {
        entry.added += add;
        entry.deleted += del;
      }
    }
  }

  const dirty = trackedMap.size > 0 || untracked > 0;

  return {
    kind: 'git',
    branch,
    dirty,
    ahead,
    behind,
    totalAdded,
    totalDeleted,
    trackedFiles: Array.from(trackedMap.values()),
    untracked,
  };
}

// ============================================================================
// AGY Transcript Parser
// ============================================================================

function extractToolTarget(name: string, args?: Record<string, unknown>): string | undefined {
  if (!args) return undefined;
  const raw =
    args.Path ??
    args.path ??
    args.CommandLine ??
    args.toolSummary ??
    args.query ??
    args.Role ??
    args.Description;
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/^"|"$/g, '').trim();
  if (!cleaned) return undefined;
  if (cleaned.includes('/')) {
    const parts = cleaned.split('/');
    const base = parts.pop() || cleaned;
    return base.length > 22 ? `${base.slice(0, 19)}...` : base;
  }
  return truncatePlain(cleaned, 22);
}

function resolveTranscriptPath(stdin: AgyStdin): string | null {
  const candidates: string[] = [];
  if (stdin.transcript_path) {
    candidates.push(stdin.transcript_path);
    if (stdin.transcript_path.includes('/.gemini/antigravity/brain/')) {
      candidates.push(
        stdin.transcript_path.replace('/.gemini/antigravity/brain/', '/.gemini/antigravity-cli/brain/'),
      );
    }
  }
  const convId = stdin.conversation_id || stdin.session_id;
  if (convId) {
    const home = os.homedir();
    candidates.push(
      path.join(home, '.gemini', 'antigravity-cli', 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl'),
      path.join(home, '.gemini', 'antigravity', 'brain', convId, '.system_generated', 'logs', 'transcript.jsonl'),
    );
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function parseAgyTranscript(
  stdin: AgyStdin,
): TranscriptSummary {
  const transcriptPath = resolveTranscriptPath(stdin);
  const agentState = stdin.agent_state;
  const summary: TranscriptSummary = {
    sessionStart: null,
    completedToolCounts: new Map(),
    runningTools: [],
    steps: [],
    totalCacheRead: 0,
  };

  if (!transcriptPath) {
    return summary;
  }

  try {
    const content = fs.readFileSync(transcriptPath, 'utf8');
    const lines = content.split('\n');
    let lastPlannerToolCalls: Array<{ name: string; target?: string }> = [];
    let lastStepType = '';

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      let entry: Record<string, unknown>;
      try {
        entry = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (!summary.sessionStart && typeof entry.created_at === 'string') {
        const d = new Date(entry.created_at);
        if (!Number.isNaN(d.getTime())) {
          summary.sessionStart = d;
        }
      }

      if (typeof entry.cache_read_tokens === 'number' && entry.cache_read_tokens > 0) {
        summary.totalCacheRead += entry.cache_read_tokens;
      }

      const stepType = typeof entry.type === 'string' ? entry.type : '';
      lastStepType = stepType;

      if (stepType === 'PLANNER_RESPONSE' && Array.isArray(entry.tool_calls)) {
        const currentBatch: Array<{ name: string; target?: string }> = [];
        for (const call of entry.tool_calls as Array<{ name?: string; args?: Record<string, unknown> }>) {
          if (!call?.name) continue;
          const toolName = call.name;

          // Capture latest update_steps checklist as todos
          if (toolName === 'update_steps' && call.args?.steps) {
            let parsedSteps: unknown = call.args.steps;
            if (typeof parsedSteps === 'string') {
              try {
                parsedSteps = JSON.parse(parsedSteps);
              } catch {
                parsedSteps = null;
              }
            }
            if (Array.isArray(parsedSteps)) {
              summary.steps = parsedSteps
                .filter((s): s is StepItem => typeof s?.title === 'string' && typeof s?.status === 'string')
                .map((s) => ({ title: s.title, status: s.status }));
            }
            continue;
          }

          summary.completedToolCounts.set(
            toolName,
            (summary.completedToolCounts.get(toolName) ?? 0) + 1,
          );
          currentBatch.push({
            name: toolName,
            target: extractToolTarget(toolName, call.args),
          });
        }
        lastPlannerToolCalls = currentBatch;
      }
    }

    // If agent is currently in tool_use and the last transcript entry was PLANNER_RESPONSE,
    // treat that batch as currently running tools.
    if (agentState === 'tool_use' && lastStepType === 'PLANNER_RESPONSE' && lastPlannerToolCalls.length > 0) {
      summary.runningTools = lastPlannerToolCalls.slice(-2);
      for (const rt of summary.runningTools) {
        const prev = summary.completedToolCounts.get(rt.name) ?? 0;
        if (prev <= 1) summary.completedToolCounts.delete(rt.name);
        else summary.completedToolCounts.set(rt.name, prev - 1);
      }
    }
  } catch {
    // ignore read errors
  }

  return summary;
}

// ============================================================================
// Line Renderers
// ============================================================================

function formatAgentStateBadge(stdin: AgyStdin, msg: Messages): string | null {
  if (stdin.tool_confirmation_pending) {
    return c.yellow(msg.stateConfirm);
  }
  switch (stdin.agent_state) {
    case 'working':
      return c.cyan(msg.stateThinking);
    case 'tool_use':
      return c.yellow(msg.stateRunning);
    case 'reviewing':
      return c.magenta(msg.stateReviewing);
    case 'initializing':
      return c.dim(msg.stateInit);
    case 'authenticating':
      return c.yellow(msg.stateAuth);
    case 'error':
      return c.red(msg.stateError);
    default:
      return null;
  }
}

function renderProjectLine(
  stdin: AgyStdin,
  gitStatus: GitStatus | null,
  transcript: TranscriptSummary,
  speed: number | null,
  config: HudConfig,
  msg: Messages,
): string | null {
  const parts: string[] = [];

  // 1. Model badge: [Gemini 4 Neon (Medium)]
  if (config.showModel) {
    const modelName = stdin.model?.display_name || stdin.model?.id;
    if (modelName) {
      let badge = modelName;
      if (stdin.plan_tier) {
        badge += ` | ${stdin.plan_tier}`;
      }
      parts.push(c.cyan(`[${badge}]`));
    }
  }

  // 2. Cycle mode / Vim / Sandbox / Agent state badges
  if (config.showMode) {
    const metaBadges: string[] = [];
    if (stdin.cycle_mode) {
      const modeColor = stdin.cycle_mode === 'plan' ? c.magenta : stdin.cycle_mode === 'auto' ? c.green : c.yellow;
      metaBadges.push(modeColor(stdin.cycle_mode));
    }
    if (stdin.sandbox?.enabled) {
      metaBadges.push(c.green(msg.sandbox));
    }
    if (stdin.vim?.mode) {
      metaBadges.push(c.dim(`VIM:${stdin.vim.mode}`));
    }
    const stateBadge = formatAgentStateBadge(stdin, msg);
    if (stateBadge) {
      metaBadges.push(stateBadge);
    }
    if (metaBadges.length > 0) {
      parts.push(metaBadges.join(' '));
    }
  }

  // 3. Project directory + Git status
  const cwd = stdin.workspace?.current_dir || stdin.cwd;
  const projectPart = config.showProject && cwd ? c.yellow(path.basename(cwd) || cwd) : '';

  let gitPart = '';
  if (config.showGitStatus) {
    if (gitStatus) {
      const branchText = gitStatus.branch + (gitStatus.dirty ? '*' : '');
      const inner: string[] = [c.cyan(branchText)];
      if (gitStatus.ahead > 0) inner.push(c.cyan(`↑${gitStatus.ahead}`));
      if (gitStatus.behind > 0) inner.push(c.cyan(`↓${gitStatus.behind}`));
      const diffParts: string[] = [];
      if (gitStatus.totalAdded > 0) diffParts.push(c.green(`+${gitStatus.totalAdded}`));
      if (gitStatus.totalDeleted > 0) diffParts.push(c.red(`-${gitStatus.totalDeleted}`));
      if (diffParts.length > 0) inner.push(`[${diffParts.join(' ')}]`);
      gitPart = `${c.magenta('git:(')}${inner.join(' ')}${c.magenta(')')}`;
    } else if (stdin.vcs?.type) {
      gitPart = c.magenta(`${stdin.vcs.type}`);
    }
  }

  if (projectPart && gitPart) {
    parts.push(`${projectPart} ${gitPart}`);
  } else if (projectPart) {
    parts.push(projectPart);
  } else if (gitPart) {
    parts.push(gitPart);
  }

  // 4. Session title
  if (config.showSessionName && stdin.conversation_title) {
    parts.push(c.dim(truncatePlain(stdin.conversation_title, 26)));
  }

  // 5. Duration
  if (config.showDuration && transcript.sessionStart) {
    const dur = formatDuration(transcript.sessionStart);
    if (dur) parts.push(c.dim(`⏱ ${dur}`));
  }

  // 6. Cost
  if (config.showCost) {
    const costStr = formatCost(stdin.cost);
    if (costStr) parts.push(c.dim(costStr));
  }

  // 7. Output speed
  if (config.showSpeed && speed !== null) {
    parts.push(c.dim(msg.outputSpeed(speed.toFixed(1))));
  }

  // 8. AGY native counters (artifacts, background tasks, queued messages)
  if (config.showCounters) {
    const counters: string[] = [];
    if (stdin.artifact_count && stdin.artifact_count > 0) {
      counters.push(msg.artifacts(stdin.artifact_count));
    }
    if (stdin.task_count && stdin.task_count > 0) {
      counters.push(msg.tasks(stdin.task_count));
    }
    if (stdin.pending_input_count && stdin.pending_input_count > 0) {
      counters.push(msg.queued(stdin.pending_input_count));
    }
    if (counters.length > 0) {
      parts.push(c.dim(counters.join(' ')));
    }
  }

  return parts.length > 0 ? parts.join(' │ ') : null;
}

function renderContextSegment(
  stdin: AgyStdin,
  barWidth: number,
  config: HudConfig,
  msg: Messages,
): string | null {
  if (!config.showContext) return null;
  const cw = stdin.context_window;
  if (!cw) return null;

  let percent = 0;
  if (typeof cw.used_percentage === 'number' && Number.isFinite(cw.used_percentage)) {
    percent = Math.min(100, Math.max(0, Math.round(cw.used_percentage)));
  } else if (cw.context_window_size && cw.context_window_size > 0 && cw.current_usage) {
    const used =
      (cw.current_usage.input_tokens ?? 0) +
      (cw.current_usage.cache_creation_input_tokens ?? 0) +
      (cw.current_usage.cache_read_input_tokens ?? 0);
    percent = Math.min(100, Math.round((used / cw.context_window_size) * 100));
  }

  const color = getContextAnsi(percent);
  let line = `${c.dim(msg.context)} ${renderBar(percent, barWidth, color)} ${color}${percent}%${RESET}`;

  if (percent >= 85 && cw.current_usage) {
    const inp = formatTokens(cw.current_usage.input_tokens ?? 0);
    const cache = formatTokens(
      (cw.current_usage.cache_creation_input_tokens ?? 0) +
        (cw.current_usage.cache_read_input_tokens ?? 0),
    );
    line += c.dim(` (${msg.inputShort}: ${inp}, ${msg.cacheShort}: ${cache})`);
  }

  return line;
}

type QuotaBucket = NonNullable<AgyStdin['quota']>[string];

function classifyQuotaBucket(
  key: string,
  bucket: QuotaBucket,
  msg: Messages,
): { label: string; order: number; group: string } {
  const lower = key.toLowerCase();
  const secs = bucket.reset_in_seconds;

  if (/(?:^|[-_])(5h|5hr|5_hour|five_hour|hourly|session|short)(?:$|[-_])/.test(lower)) {
    return { label: '5h', order: 1, group: '5h' };
  }
  if (/(?:^|[-_])(7d|week|weekly|seven_day)(?:$|[-_])/.test(lower)) {
    return { label: msg.quotaWeekly, order: 2, group: 'weekly' };
  }
  if (/(?:^|[-_])(1d|24h|day|daily)(?:$|[-_])/.test(lower)) {
    return { label: msg.quotaDaily, order: 1.5, group: 'daily' };
  }

  // Fallback heuristic by reset_in_seconds when bucket ID is opaque
  if (typeof secs === 'number' && secs > 0) {
    if (secs <= 6 * 3600) return { label: '5h', order: 1, group: '5h' };
    if (secs > 24 * 3600) return { label: msg.quotaWeekly, order: 2, group: 'weekly' };
  }

  const shortKey = key.replace(/^(gemini|claude|antigravity)[-_]/i, '');
  return { label: truncatePlain(shortKey || key, 12), order: 3, group: `other:${lower}` };
}

function formatSingleQuotaBucket(
  label: string,
  bucket: QuotaBucket,
  barWidth: number,
  msg: Messages,
): string {
  const rem = Math.min(1, Math.max(0, bucket.remaining_fraction ?? 1));
  const usedPercent = Math.round((1 - rem) * 100);
  const resetStr = formatResetSeconds(bucket.reset_in_seconds);
  const resetSuffix = resetStr ? c.dim(` (${msg.quotaResetIn(resetStr)})`) : '';

  if (usedPercent >= 100) {
    return `${c.dim(label)} ${c.red(msg.quotaLimitReached(resetStr))}`;
  }

  const color = getQuotaAnsi(usedPercent);
  return `${c.dim(label)} ${renderBar(usedPercent, barWidth, color)} ${color}${usedPercent}%${RESET}${resetSuffix}`;
}

function renderQuotaSegment(
  stdin: AgyStdin,
  barWidth: number,
  config: HudConfig,
  msg: Messages,
): string | null {
  if (!config.showUsage || !stdin.quota) return null;

  const entries = Object.entries(stdin.quota).filter(
    ([, v]) => v && !v.disabled && typeof v.remaining_fraction === 'number',
  );
  if (entries.length === 0) return null;

  // Deduplicate by window group (e.g. 5h, weekly), keeping the most constrained bucket per group
  const byGroup = new Map<string, { label: string; order: number; bucket: QuotaBucket }>();
  for (const [key, bucket] of entries) {
    const info = classifyQuotaBucket(key, bucket, msg);
    const existing = byGroup.get(info.group);
    if (!existing || (bucket.remaining_fraction ?? 1) < (existing.bucket.remaining_fraction ?? 1)) {
      byGroup.set(info.group, { label: info.label, order: info.order, bucket });
    }
  }

  const ordered = Array.from(byGroup.values()).sort((a, b) => a.order - b.order);
  const parts = ordered.map((item) => formatSingleQuotaBucket(item.label, item.bucket, barWidth, msg));

  return `${c.dim(msg.quota)} ${parts.join(' | ')}`;
}

function renderCacheSegment(stdin: AgyStdin, config: HudConfig, msg: Messages): string | null {
  if (!config.showPromptCache) return null;
  const cur = stdin.context_window?.current_usage;
  if (!cur) return null;

  const cacheRead = cur.cache_read_input_tokens ?? 0;
  const inputTotal =
    (cur.input_tokens ?? 0) +
    (cur.cache_creation_input_tokens ?? 0) +
    cacheRead;

  if (cacheRead <= 0 || inputTotal <= 0) return null;

  const hitPct = Math.round((cacheRead / inputTotal) * 100);
  const valColor = hitPct >= 50 ? c.green : hitPct >= 20 ? c.yellow : c.dim;
  return `${c.dim(msg.cache)} ${valColor(`${hitPct}%`)} ${c.dim(`(${formatTokens(cacheRead)})`)}`;
}

function renderToolsLine(transcript: TranscriptSummary, config: HudConfig, msg: Messages): string | null {
  if (!config.showTools) return null;
  const parts: string[] = [];

  for (const rt of transcript.runningTools) {
    const target = rt.target ? c.dim(`: ${rt.target}`) : '';
    parts.push(`${c.yellow('◐')} ${c.cyan(rt.name)}${target}`);
  }

  const sorted = Array.from(transcript.completedToolCounts.entries()).sort((a, b) => b[1] - a[1]);
  const visible = sorted.slice(0, config.toolsMaxVisible);
  for (const [name, count] of visible) {
    parts.push(`${c.green('✓')} ${name} ${c.dim(`×${count}`)}`);
  }

  const hidden = sorted.length - visible.length;
  if (hidden > 0) {
    parts.push(c.dim(msg.moreItems(hidden)));
  }

  return parts.length > 0 ? parts.join(' | ') : null;
}

function renderSubagentsLine(stdin: AgyStdin, config: HudConfig): string | null {
  if (!config.showAgents || !stdin.subagents || stdin.subagents.length === 0) return null;

  const running = stdin.subagents.filter((a) => a.status === 'running');
  const completed = stdin.subagents.filter((a) => a.status !== 'running');
  const shown = [...running.slice(-3), ...completed.slice(-Math.max(0, 3 - running.length))];

  if (shown.length === 0) return null;

  const items = shown.map((a) => {
    const icon = a.status === 'running' ? c.yellow('◐') : c.green('✓');
    const role = c.magenta(truncatePlain(a.role || a.name || 'subagent', 24));
    const name = a.name && a.role && a.name !== a.role ? c.dim(` (${truncatePlain(a.name, 16)})`) : '';
    return `${icon} ${role}${name}`;
  });

  return items.join(' | ');
}

function renderTodosLine(transcript: TranscriptSummary, config: HudConfig, msg: Messages): string | null {
  if (!config.showTodos || transcript.steps.length === 0) return null;

  const total = transcript.steps.length;
  const done = transcript.steps.filter((s) => s.status === 'done').length;
  const inProgress = transcript.steps.find((s) => s.status === 'in_progress');

  if (!inProgress) {
    if (done === total && total > 0) {
      return `${c.green('✓')} ${msg.allStepsDone} ${c.dim(`(${done}/${total})`)}`;
    }
    return null;
  }

  return `${c.yellow('▸')} ${truncatePlain(inProgress.title, 48)} ${c.dim(`(${done}/${total})`)}`;
}

function renderGitFilesLine(
  gitStatus: GitStatus | null,
  terminalWidth: number,
  config: HudConfig,
  msg: Messages,
): string | null {
  if (!config.showGitFileStats || !gitStatus) return null;
  if (terminalWidth < 60) return null;
  if (gitStatus.trackedFiles.length === 0 && gitStatus.untracked === 0) return null;

  const shown = gitStatus.trackedFiles.slice(0, 6);
  const overflow = gitStatus.trackedFiles.length - shown.length;
  const parts: string[] = [];

  for (const f of shown) {
    const prefix = f.type === 'added' ? c.green('+') : f.type === 'deleted' ? c.red('-') : c.yellow('~');
    const name =
      f.type === 'added'
        ? c.green(f.basename)
        : f.type === 'deleted'
          ? c.red(f.basename)
          : c.yellow(f.basename);
    let entry = `${prefix}${name}`;
    const diffs: string[] = [];
    if (f.added > 0) diffs.push(c.green(`+${f.added}`));
    if (f.deleted > 0) diffs.push(c.red(`-${f.deleted}`));
    if (diffs.length > 0) {
      entry += c.dim(`(${diffs.join(' ')})`);
    }
    parts.push(entry);
  }

  if (overflow > 0) parts.push(c.dim(msg.moreItems(overflow)));
  if (gitStatus.untracked > 0) parts.push(c.dim(`?${gitStatus.untracked}`));

  return parts.join('  ');
}

function renderSessionTokensLine(
  stdin: AgyStdin,
  transcript: TranscriptSummary,
  config: HudConfig,
  msg: Messages,
): string | null {
  if (!config.showSessionTokens) return null;
  const cw = stdin.context_window;
  if (!cw) return null;

  const inp = cw.total_input_tokens ?? 0;
  const out = cw.total_output_tokens ?? 0;
  const cache = Math.max(
    transcript.totalCacheRead,
    (cw.current_usage?.cache_read_input_tokens ?? 0) +
      (cw.current_usage?.cache_creation_input_tokens ?? 0),
  );
  const total = inp + out;
  if (total <= 0) return null;

  const detail = [`${msg.inputShort}: ${formatTokens(inp)}`, `${msg.outputShort}: ${formatTokens(out)}`];
  if (cache > 0) detail.push(`${msg.cacheShort}: ${formatTokens(cache)}`);

  return c.dim(`${msg.tokensLabel} ${formatTokens(total)} (${detail.join(', ')})`);
}

// ============================================================================
// Main
// ============================================================================

async function readStdin(): Promise<AgyStdin | null> {
  if (process.stdin.isTTY) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return null;
  return JSON.parse(raw) as AgyStdin;
}

async function main(): Promise<void> {
  try {
    const config = loadConfig();
    const lang = resolveLanguage(config.language);
    const msg = MESSAGES[lang];

    const stdin = await readStdin();
    if (!stdin) {
      console.log(c.dim(`[agy-hud] ${msg.waitingData}`));
      return;
    }

    const termWidth =
      (typeof stdin.terminal_width === 'number' && stdin.terminal_width > 20
        ? stdin.terminal_width
        : parseInt(process.env.COLUMNS || '', 10)) || 120;
    const maxWidth = Math.max(40, termWidth - 2);
    const barWidth = maxWidth < 80 ? 8 : 10;

    const cwd = stdin.workspace?.current_dir || stdin.cwd;
    const needsGit = config.showGitStatus || config.showGitFileStats;
    const gitStatus = cwd && needsGit ? getGitStatus(cwd, config) : null;
    const transcript = parseAgyTranscript(stdin);
    const speed = config.showSpeed ? computeOutputSpeed(stdin) : null;

    const lines: string[] = [];

    // Line 1: Model │ State │ Project git:(branch) │ Title │ Duration │ Cost │ Speed
    const projectLine = renderProjectLine(stdin, gitStatus, transcript, speed, config, msg);
    if (projectLine) lines.push(projectLine);

    // Line 2: Context │ Quota │ Cache (merged like claude-hud mergeGroups, auto-stacks if narrow)
    const meterSegments = [
      renderContextSegment(stdin, barWidth, config, msg),
      renderQuotaSegment(stdin, barWidth, config, msg),
      renderCacheSegment(stdin, config, msg),
    ].filter((s): s is string => Boolean(s));

    if (meterSegments.length > 0) {
      const merged = meterSegments.join(' │ ');
      if (visualLength(merged) <= maxWidth) {
        lines.push(merged);
      } else {
        for (const seg of meterSegments) lines.push(seg);
      }
    }

    // Activity lines: Tools, Subagents, Steps/Todos
    const toolsLine = renderToolsLine(transcript, config, msg);
    if (toolsLine) lines.push(toolsLine);

    const agentsLine = renderSubagentsLine(stdin, config);
    if (agentsLine) lines.push(agentsLine);

    const todosLine = renderTodosLine(transcript, config, msg);
    if (todosLine) lines.push(todosLine);

    // Git file stats line
    const gitFilesLine = renderGitFilesLine(gitStatus, maxWidth, config, msg);
    if (gitFilesLine) lines.push(gitFilesLine);

    // Cumulative session tokens line
    const tokensLine = renderSessionTokensLine(stdin, transcript, config, msg);
    if (tokensLine) lines.push(tokensLine);

    const outputLines = lines.flatMap((line) => wrapBySeparator(line, maxWidth));
    for (const line of outputLines) {
      console.log(`${RESET}${line}`);
    }
  } catch (err) {
    // Graceful fallback so AGY never hits consecutive-failure disable threshold
    const msg = err instanceof Error ? err.message : 'unknown error';
    console.log(c.dim(`[agy-hud] ${msg}`));
  }
}

void main();
