/**
 * OpenDevv-v0/store/constants.ts
 *
 * Ids, default settings, slash commands and the example prompts on the empty state.
 */
import type { Settings } from '../../../protocol/src/domain';
export const uid = (p = '') => p + Math.random().toString(36).slice(2, 9);

export const CLASSIC_GITHUB_TOKEN = 'opendevv.classic.github';

export const slug = (s?: any) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'change';

export const DEFAULT_SETTINGS: Settings = {
  provider: 'anthropic',
  apiKey: '',
  model: 'claude-haiku-4-5',
  customModel: '',
  maxRounds: 2,
  threshold: 7,
  stepBudget: 80,
  ghToken: '',
  accent: 'aqua',
  themePref: 'light',
  motion: 'full',
};

export const COMMANDS = [
  { cmd: 'plan', desc: 'Plan first (read-only), then approve to build' },
  { cmd: 'build', desc: 'Approve the latest plan and build it' },
  { cmd: 'review', desc: 'Skeptical code review of the workspace' },
  { cmd: 'undo', desc: 'Restore files to before the last request' },
  { cmd: 'redo', desc: 'Re-apply what /undo rolled back' },
  { cmd: 'fork', desc: 'Branch a new session from the last request' },
  { cmd: 'compact', desc: 'Summarise this session to free context' },
  { cmd: 'init', desc: 'Write AGENTS.md for this project' },
  { cmd: 'diff', desc: 'Show all changes' },
  { cmd: 'export', desc: 'Download the workspace as a zip' },
  { cmd: 'new', desc: 'Start a new session' },
  { cmd: 'model', desc: 'Model, API key and harness settings' },
  { cmd: 'mcp', desc: 'Manage MCP servers' },
  { cmd: 'theme', desc: 'Toggle light / dark' },
  { cmd: 'help', desc: 'Shortcuts and commands' },
];

export const EXAMPLES = [
  {
    title: 'Focus timer',
    desc: 'A pomodoro timer with session history, a daily focus chart and keyboard shortcuts.',
    strategy: 'solo',
  },
  {
    title: 'Markdown notes',
    desc: 'A notes app with live markdown preview, tags, search and localStorage persistence.',
    strategy: 'solo',
  },
  {
    title: 'Retro snake',
    desc: 'A snake game with levels, speed-ups, a pause menu and a high-score table.',
    strategy: 'harness',
  },
  {
    title: 'Kanban board',
    desc: 'A kanban board with drag and drop, WIP limits, filters and card details.',
    strategy: 'swarm',
  },
];

export function summarizeInput(name?: any, input: Record<string, any> = {}) {
  if (!input) return '';
  if (name === 'list_files') return input.path || 'all files';
  if (input.path) return input.path;
  if (name === 'search') return `/${input.pattern}/`;
  if (name === 'run_in_preview')
    return String(input.script || '')
      .replace(/\s+/g, ' ')
      .slice(0, 80);
  if (name === 'run_command') return input.command;
  if (name === 'update_todos') return `${(input.todos || []).length} items`;
  if (name === 'check_preview') return input.entry || 'index.html';
  return JSON.stringify(input).slice(0, 80);
}
