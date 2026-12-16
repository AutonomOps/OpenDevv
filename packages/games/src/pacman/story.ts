/**
 * beat-boredom/pacman/story.ts
 *
 * The story, the chapters and the difficulty curve of Pacman (OpenDevv theme).
 *
 * Story. It is merge day. You are Pac, OpenDevv's shipping core: a glossy blue orb that eats tokens. Every token in
 * the repository has to be collected before the build can ship, and each chapter's crew of OpenDevv robots patrols
 * the maze. A green CI orb turns the crew amber ("waiting"): for a few seconds you can catch them, which approves
 * them and sends them back to their house.
 *
 * Chapters follow OpenDevv's eleven robot collections (assets/3d/opendevv-gl-robots.js), five levels each; the fifth
 * is the chapter's review (a harder board). After all eleven (level 55) a new season starts with the same chapters
 * and tighter tuning. Levels never end: level n is always playable and always a little harder than n - 1.
 *
 * The four crew members play the four classic roles: the lead chases you head-on, the second aims four tiles ahead
 * of you, the third flanks with the lead, the fourth chases from afar and backs off up close.
 */

export interface Chapter {
  id: string;
  title: string;
  /** One line under the chapter title. */
  line: string;
  /** Robot ids (assets/3d/opendevv-gl-robots.js) in role order: lead, ambusher, flanker, shy. */
  crew: [string, string, string, string];
  /** Accent of the collection (also the maze's edge light). */
  accent: string;
  /** Utility object (assets/3d/opendevv-gl-utility.js) that appears as the bonus, and its name. */
  bonus: [string, string];
  /** Level names, the fifth is the chapter review. */
  levels: [string, string, string, string, string];
}

export const CHAPTERS: Chapter[] = [
  { id: 'plan', title: 'Sprint Zero', line: 'Planning poker got out of hand. Every estimate is chasing you.', accent: '#F5A524',
    crew: ['bot-planner', 'bot-estimator', 'bot-prioritizer', 'bot-scoper'], bonus: ['u-todo-list', 'Todo list'],
    levels: ['Kickoff', 'Backlog grooming', 'Story points', 'Scope creep', 'Sprint review'] },
  { id: 'arch', title: 'Blueprint Maze', line: 'The architects drew the maze. They know every shortcut.', accent: '#7C5CFF',
    crew: ['bot-architect', 'bot-api-designer', 'bot-data-modeler', 'bot-contract-keeper'], bonus: ['u-braces', 'Braces'],
    levels: ['Whiteboard', 'Bounded contexts', 'API first', 'Schema drift', 'Design review'] },
  { id: 'code', title: 'Feature Branch', line: 'Fresh branch, fresh bots. Collect it all before the rebase.', accent: '#2F6BFF',
    crew: ['bot-builder', 'bot-refactorer', 'bot-ts-dev', 'bot-shell-runner'], bonus: ['u-terminal', 'Terminal'],
    levels: ['git checkout -b', 'Hot path', 'Refactor Friday', 'Merge conflict', 'Green build'] },
  { id: 'qa', title: 'Test Gauntlet', line: 'The test crew hunts anything that moves. Including you.', accent: '#18A957',
    crew: ['bot-bug-hunter', 'bot-fuzzer', 'bot-linter', 'bot-coverage-bot'], bonus: ['u-test-tube', 'Test tube'],
    levels: ['Flaky test', 'Edge cases', 'Fuzz storm', 'Coverage gap', 'Regression run'] },
  { id: 'sec', title: 'Pen Test', line: 'Security is sweeping the repo. Move fast, leak nothing.', accent: '#E5484D',
    crew: ['bot-pen-tester', 'bot-secret-scanner', 'bot-auth-guard', 'bot-firewall-keeper'], bonus: ['u-key', 'Key'],
    levels: ['Leaked secret', 'Auth bypass', 'Injection', 'Zero day', 'Audit day'] },
  { id: 'rev', title: 'Review Queue', line: 'Forty comments and counting. The reviewers want a word.', accent: '#0EA5E9',
    crew: ['bot-reviewer', 'bot-naming-critic', 'bot-style-keeper', 'bot-quality-gate'], bonus: ['u-approval-coin', 'Approval'],
    levels: ['Nit: naming', 'Style guide', 'Request changes', 'LGTM?', 'Quality gate'] },
  { id: 'ops', title: 'Night Shift', line: 'Three in the morning, the pager is loud and the pods are restless.', accent: '#12B5A5',
    crew: ['bot-k8s-pilot', 'bot-monitor-bot', 'bot-cost-watcher', 'bot-ci-runner'], bonus: ['u-gpu', 'GPU'],
    levels: ['Pager duty', 'Pod eviction', 'Cost spike', 'Rolling update', 'Five nines'] },
  { id: 'doc', title: 'Docs Day', line: 'Nobody updated the README. The librarians are not amused.', accent: '#E45FA8',
    crew: ['bot-librarian', 'bot-researcher', 'bot-memory-keeper', 'bot-doc-writer'], bonus: ['u-document', 'Document'],
    levels: ['README', 'Changelog', 'Tribal knowledge', 'Stale docs', 'Docs freeze'] },
  { id: 'rel', title: 'Release Train', line: 'The train leaves at five. Every token aboard.', accent: '#F2711C',
    crew: ['bot-release-manager', 'bot-shipper', 'bot-rollback-bot', 'bot-deployer'], bonus: ['u-rocket', 'Rocket'],
    levels: ['Release branch', 'Canary', 'Feature flags', 'Rollback', 'Ship it'] },
  { id: 'orch', title: 'Swarm Mode', line: 'The orchestrator split the work four ways. All four are after you.', accent: '#5B5BF0',
    crew: ['bot-orchestrator', 'bot-swarm-lead', 'bot-scheduler', 'bot-router'], bonus: ['u-brain-chip', 'Brain chip'],
    levels: ['Fan out', 'Rate limits', 'Model routing', 'Deadlock', 'Consensus'] },
  { id: 'rec', title: 'Incident Bridge', line: 'SEV-1. The bridge is open and everyone is looking for you.', accent: '#E8A10C',
    crew: ['bot-incident-responder', 'bot-debugger', 'bot-watchdog', 'bot-retry-bot'], bonus: ['u-heartbeat', 'Heartbeat'],
    levels: ['SEV-2', 'Root cause', 'Retry storm', 'Hotfix', 'Postmortem'] },
];

/** The classic roles, in crew order. */
export const ROLES = ['Chases you head-on', 'Cuts you off ahead', 'Flanks with the lead', 'Keeps its distance'];

/** Display names of robot ids ('bot-bug-hunter' → 'Bug Hunter'), for the intro card and the floating texts. */
const NAMES: Record<string, string> = {
  'bot-planner': 'Planner', 'bot-estimator': 'Estimator', 'bot-prioritizer': 'Prioritizer', 'bot-scoper': 'Scope Analyst',
  'bot-architect': 'Architect', 'bot-api-designer': 'API Designer', 'bot-data-modeler': 'Data Modeler', 'bot-contract-keeper': 'Contract Keeper',
  'bot-builder': 'Builder', 'bot-refactorer': 'Refactor Bot', 'bot-ts-dev': 'TypeScript Dev', 'bot-shell-runner': 'Shell Runner',
  'bot-bug-hunter': 'Bug Hunter', 'bot-fuzzer': 'Fuzzer', 'bot-linter': 'Linter', 'bot-coverage-bot': 'Coverage Bot',
  'bot-pen-tester': 'Pen Tester', 'bot-secret-scanner': 'Secret Scanner', 'bot-auth-guard': 'Auth Guard', 'bot-firewall-keeper': 'Firewall Keeper',
  'bot-reviewer': 'Code Reviewer', 'bot-naming-critic': 'Naming Critic', 'bot-style-keeper': 'Style Keeper', 'bot-quality-gate': 'Quality Gate',
  'bot-k8s-pilot': 'Kubernetes Pilot', 'bot-monitor-bot': 'Monitor Bot', 'bot-cost-watcher': 'Cost Watcher', 'bot-ci-runner': 'CI Runner',
  'bot-librarian': 'Librarian', 'bot-researcher': 'Researcher', 'bot-memory-keeper': 'Memory Keeper', 'bot-doc-writer': 'Docs Writer',
  'bot-release-manager': 'Release Manager', 'bot-shipper': 'Shipper', 'bot-rollback-bot': 'Rollback Bot', 'bot-deployer': 'Deployer',
  'bot-orchestrator': 'Orchestrator', 'bot-swarm-lead': 'Swarm Lead', 'bot-scheduler': 'Scheduler', 'bot-router': 'Model Router',
  'bot-incident-responder': 'Incident Responder', 'bot-debugger': 'Debugger', 'bot-watchdog': 'Watchdog', 'bot-retry-bot': 'Retry Bot',
};
export const botName = (id: string): string => NAMES[id] || id.replace(/^bot-/, '').replace(/-/g, ' ');

/** Everything the rules and the screens need to know about one level. */
export interface LevelPlan {
  n: number;
  season: number;
  chapter: Chapter;
  chapterNo: number;
  /** 1..5 inside the chapter; 5 is the review. */
  stage: number;
  boss: boolean;
  name: string;
  /** Tiles per second. */
  pacSpeed: number;
  botSpeed: number;
  frightSpeed: number;
  eyesSpeed: number;
  /** Seconds the crew stays amber after a green CI orb. */
  fright: number;
  /** Scatter / chase durations in seconds, alternating, starting with scatter; chase forever after the last. */
  schedule: number[];
  /** Tokens to eat before crew members 1, 2, 3 leave the house (lead starts outside). */
  release: [number, number, number];
  /** Seconds without eating after which the next crew member leaves anyway. */
  idleRelease: number;
  /** Tokens left at which the lead speeds up by 5 % and by 10 %. */
  elroy: [number, number];
  /** Maze: 'monorepo' or a seed for the generator, and its openness. */
  maze: { kind: 'monorepo' | 'gen'; seed: number; open: number };
  bonusPoints: number;
}

/** The plan of level n (1, 2, 3 … without an end). */
export function plan(n: number): LevelPlan {
  n = Math.max(1, Math.floor(n) || 1);
  const season = Math.floor((n - 1) / 55);
  const ci = Math.floor((n - 1) / 5) % CHAPTERS.length;
  const stage = ((n - 1) % 5) + 1;
  const boss = stage === 5;
  const ch = CHAPTERS[ci];
  // ramp 0 → 1 over the first 30 levels; every season adds a little on top, capped so the game stays fair
  const ramp = Math.min(1, (n - 1) / 30);
  const s = Math.min(4, season);
  const pacSpeed = 6.0 + 1.5 * ramp + 0.15 * s;
  const botRatio = Math.min(1.04, 0.84 + 0.13 * ramp + 0.02 * s + (boss ? 0.02 : 0));
  const botSpeed = pacSpeed * botRatio;
  const fright = season === 0 ? Math.max(1.6, 6.5 - 0.22 * (n - 1)) : Math.max(1.2, 3.2 - 0.4 * s);
  const schedule = n <= 2 ? [7, 20, 7, 20, 5, 20, 5] : n <= 8 ? [6, 20, 6, 24, 5, 32, 3] : boss ? [3, 26, 3, 30, 2, 50, 1] : [5, 22, 5, 26, 4, 44, 2];
  const release: [number, number, number] = n === 1 ? [0, 24, 50] : n === 2 ? [0, 0, 36] : [0, 0, 0];
  const idleRelease = n < 5 ? 4 : 3;
  const e1 = 12 + Math.min(28, n);
  const useClassic = n === 1 || (n - 1) % 25 === 0;
  const open = Math.max(0.42, 0.66 - 0.14 * ramp - (boss ? 0.04 : 0));
  return {
    n, season, chapter: ch, chapterNo: ci + 1, stage, boss, name: ch.levels[stage - 1],
    pacSpeed, botSpeed, frightSpeed: pacSpeed * 0.55, eyesSpeed: pacSpeed * 2.1, fright, schedule, release, idleRelease,
    elroy: [e1, Math.round(e1 / 2)],
    maze: useClassic ? { kind: 'monorepo', seed: n, open } : { kind: 'gen', seed: n * 97 + ci * 13 + season * 1009, open },
    bonusPoints: [100, 300, 500, 700, 1000, 2000, 3000, 5000, 5000, 5000, 5000][ci] + 1000 * s,
  };
}

/** One line for the goal under the title (also BURP.games.goal). */
export function goalLine(p: LevelPlan): string {
  return `${p.chapter.title} · ${p.name}${p.boss ? ' (review)' : ''}`;
}

/** Stars for a cleared level: no lives lost = 3, one lost = 2, more = 1. */
export function starsFor(livesLost: number): number {
  return livesLost <= 0 ? 3 : livesLost === 1 ? 2 : 1;
}
