/**
 * opendevv/app/constants.ts
 *
 * Static tables for the OpenDevv shell: robots per role, node states, dock tools and pages.
 */
export const ESET_KEY = 'opendevv.settings';

export const EDEF = { testMode: false, provider: '', keys: {}, models: {}, enhance: true, skills: true, methods: true, method: '', memory: true, workflow: false, graph: true, graphOverlay: true, graphTools: true, graphImpact: true, bases: {}, toolModes: {}, connectView: 'graph' as 'graph' | 'classic' };

export const PREPARATION_STEPS = ['memory', 'enhance', 'graph', 'method', 'skills', 'workflow'] as const;

/** Robot mascot per graph node id (assets/3d/opendevv-gl-robots.js), utility prop per harness step. */
export const ROBOT = {
  enhance: 'bot-prompt-enhancer',
  method: 'bot-planner',
  skills: 'bot-skill-scout',
  workflow: 'bot-orchestrator',
  memory: 'bot-memory-keeper',
  graph: 'bot-context-curator',
  impact: 'bot-arch-validator',
  explore: 'bot-researcher',
  plan: 'bot-planner',
  approval: 'bot-approver',
  agent: 'bot-builder',
  verify: 'bot-qa-engineer',
  contract: 'bot-contract-keeper',
  build: 'bot-builder',
  qa: 'bot-evaluator',
  ship: 'bot-shipper',
  lead: 'bot-swarm-lead',
  workers: 'bot-worker',
  integrate: 'bot-integrator',
  start: 'bot-orchestrator',
  end: 'bot-completion',
};

export const PROP = { enhance: 'u-wand', skills: 'u-skill-card', memory: 'u-memory-crystal', graph: 'u-radar', method: 'u-todo-list', workflow: 'u-trace', impact: 'u-trace' };

export const ROLE_SUB = {
  enhance: 'Prompt enhancer',
  method: 'Working method',
  skills: 'Skill scout',
  workflow: 'Workflow lookup',
  memory: 'Memory keeper',
  graph: 'OpenDevv-Graph',
  impact: 'Graph impact check',
  explore: 'Researcher',
  plan: 'Planner',
  approval: 'Human approval',
  agent: 'Builder',
  verify: 'QA engineer',
  contract: 'Contract keeper',
  build: 'Generator',
  qa: 'Evaluator',
  ship: 'Shipper',
  lead: 'Swarm lead',
  workers: 'Parallel workers',
  integrate: 'Integrator',
};

export const STATE = {
  idle: { label: 'Queued', fg: 'var(--e-text-3)', bg: 'var(--e-chip)', m: 'idle' },
  running: { label: 'Running', fg: 'var(--e-blue-ink)', bg: 'var(--e-blue-soft)', m: 'running' },
  waiting: { label: 'Waiting for you', fg: 'var(--e-amber-ink)', bg: 'var(--e-amber-soft)', m: 'waiting' },
  done: { label: 'Done', fg: 'var(--e-green-ink)', bg: 'var(--e-green-soft)', m: 'done' },
  failed: { label: 'Failed', fg: 'var(--e-red-ink)', bg: 'var(--e-red-soft)', m: 'failed' },
  skipped: { label: 'Skipped', fg: 'var(--e-text-3)', bg: 'var(--e-chip)', m: 'sleep' },
  warn: { label: 'Fallback', fg: 'var(--e-amber-ink)', bg: 'var(--e-amber-soft)', m: 'done' },
  stopped: { label: 'Stopped', fg: 'var(--e-text-3)', bg: 'var(--e-chip)', m: 'sleep' },
};

export const DOCK = [
  {
    id: 'preview',
    tab: 'preview',
    label: 'Preview',
    icon: 'M2 5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM8 22h8M12 18v4',
  },
  {
    id: 'files',
    tab: 'code',
    label: 'Files',
    icon: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
  },
  {
    id: 'changes',
    tab: 'changes',
    label: 'Changes',
    icon: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  },
  {
    id: 'tests',
    tab: 'tests',
    label: 'Tests',
    icon: 'M9 3h6M10 3v6L4.5 18.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3M7 15h10',
  },
  // the legacy OpenDevv-v0 "Harness" tab (sprint contract, evaluator scorecards, agent timeline), unchanged
  {
    id: 'harness',
    tab: 'harness',
    label: 'Harness',
    icon: 'M5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 7v4a2 2 0 0 0 2 2h10a2 2 0 0 1 2 2v2M19 7v4',
  },
  { id: 'terminal', tab: 'trace', label: 'Terminal', icon: 'M4 17l6-5-6-5M12 19h8' },
];

/** The workbench's tabs, in order (views/layout.ts). The dock strip opens the first six by their DOCK labels; Tools and
 * Trace live in the tab bar only. Terminal shows the command line above the append-only trace. */
export const WB_TABS: { id: string; tab: string; label: string }[] = [
  { id: 'files', tab: 'code', label: 'Files' },
  { id: 'changes', tab: 'changes', label: 'Changes' },
  { id: 'terminal', tab: 'trace', label: 'Terminal' },
  { id: 'preview', tab: 'preview', label: 'Preview' },
  { id: 'tests', tab: 'tests', label: 'Tests' },
  { id: 'tools', tab: 'tools', label: 'Tools' },
  { id: 'harness', tab: 'harness', label: 'Agents' },
  { id: 'trace', tab: 'trace', label: 'Trace' },
];

export const PAGES = [
  { id: 'home', label: 'Home', icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { id: 'code', label: 'AI Coding', icon: 'M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 5l-3 14' },
  // Ask Code: grounded chat over the repository graph (src/askcode, views/askcode.ts)
  { id: 'ask', label: 'Ask Code', icon: 'M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12zM9.5 10l-2 2 2 2M14.5 10l2 2-2 2' },
  // Extras tools promoted to the rail; they open in the Extras frame (extras.ts maps the click)
  { id: 'codehawk', label: 'CodeHawk AI', icon: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5M8 11l2 2 4-4' },
  { id: 'experts', label: 'Experts Chat', icon: 'M8 10h8M8 14h5M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z' },
  { id: 'insights', label: 'CodeInsights AI', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { id: 'skills', label: 'Skills', icon: 'M12 3l2.4 5.6L20 9.3l-4.4 3.9 1.3 5.8L12 16l-4.9 3 1.3-5.8L4 9.3l5.6-.7z' },
  {
    id: 'memory',
    label: 'Memory',
    icon: 'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  },
  { id: 'mcp', label: 'MCP', icon: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4' },
  // Extras opens a flyout with the OpenDevv toolset (src/opendevv/app/extras.ts).
  { id: 'extras', label: 'Extras', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7' },
  { id: 'settings', label: 'Settings', icon: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4' },
];

/** The main navigation's groups, in order (views/layout.ts). Settings sits at the foot of the sidebar. */
export const NAV_GROUPS: { id: string; label: string; items: string[] }[] = [
  { id: 'build', label: 'Build', items: ['home', 'code', 'ask'] },
  { id: 'review', label: 'Review', items: ['codehawk', 'experts', 'insights'] },
  { id: 'library', label: 'Library', items: ['skills', 'memory', 'mcp', 'extras'] },
];

export const truncate = (s?: any, n?: any) => {
  const t = String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

export const usd = (n?: any) => (n == null ? '—' : n < 0.01 ? (n === 0 ? '$0' : '<$0.01') : '$' + n.toFixed(n < 1 ? 3 : 2));

export const ensureSkills = () =>
  window.OPENDEVV_SKILLS
    ? Promise.resolve()
    : (window.__opendevvSkillsP =
        window.__opendevvSkillsP ||
        new Promise((res) => {
          const sc = document.createElement('script');
          sc.src = new URL('assets/data/skills.js', document.baseURI).href;
          sc.onload = res;
          sc.onerror = res;
          document.head.appendChild(sc);
        }));
