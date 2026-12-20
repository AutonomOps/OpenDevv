/**
 * opendevv/app/toolFacts.ts
 *
 * What one tool call did, in a few words: its 3D icon, a verb and a target ("Read results.js"), and the facts worth a
 * glance (exit code, line range, match count, lines added and removed, MCP server and tool, duration). The graph's
 * tool nodes, the inspector and the activity rows all read these facts. Structured `meta` from the tool event wins;
 * sessions recorded before it existed fall back to the output formats the toolbelt writes ("exit N", "[lines a-b of n]",
 * "path:line: text" matches and "(N lines, +a −d)").
 */
import { STATE } from './constants';
import { fmtMs, toolKind } from './graph';
import { noun } from './graphLayout';
import { toolGlyph } from '../classic/blocks';
import { I } from '../classic/icons';

/** The page's glossy engine registry (window.X3G), when there is one: tests and server renders have none. */
const engineDefs = (): Record<string, unknown> | null => {
  const X = typeof window !== 'undefined' ? (window as any).X3G : null;
  return X && X.defs ? X.defs : null;
};

/**
 * A bespoke tool object ('t-*', assets/3d/opendevv-gl-tools.js and opendevv-gl-tools-b.js), or the utility object it
 * replaced when the page's engine has no such object: a page that does not load the tool packs keeps its old icons.
 */
const glossy = (t: string, u: string) => {
  const defs = engineDefs();
  return defs && !defs[t] ? u : t;
};

/** The server tile ('m-*', assets/3d/opendevv-gl-mcp.js) of an 'mcp__<server>__<tool>' call, when the page has it. */
const mcpTile = (n: string) => {
  const A = typeof window !== 'undefined' ? (window as any).OPENDEVV_3D : null;
  const server = n.replace(/^mcp_*/i, '').split('__').filter(Boolean)[0];
  const id = A && typeof A.mcpTile === 'function' && server ? A.mcpTile(server) : null;
  const defs = engineDefs();
  return id && defs && defs[id] ? String(id) : '';
};

/**
 * Glossy object for a tool call: its bespoke tool object, falling back to a utility object where no tool object stands
 * for the call (previews, todos, other tools) or the page lacks it. `background` marks a run_command that started a
 * background job. MCP calls show their server's tile when the page loads the MCP tiles, else the plug.
 */
export function toolIcon(name?: any, background?: boolean) {
  const n = String(name || '');
  const k = toolKind(n);
  if (k === 'mcp') return mcpTile(n) || 'u-mcp-plug';
  if (/^read_file/.test(n)) return glossy('t-read', 'u-document');
  if (/^view_image/.test(n)) return glossy('t-view-image', 'u-browser');
  if (/^(list_files|tree)/.test(n)) return glossy('t-tree', 'u-folder');
  if (/^(glob|find)/.test(n)) return glossy('t-glob', 'u-folder');
  if (/^(search|grep)/.test(n)) return glossy('t-grep', 'u-magnifier');
  if (/^git_diff/.test(n)) return glossy('t-git', 'u-diff');
  if (/^git_log/.test(n)) return glossy('t-git', 'u-commit');
  if (/^git_/.test(n)) return glossy('t-git', 'u-branch');
  if (/^ask_user/.test(n)) return glossy('t-ask-user', 'u-chat');
  if (/^subagent/.test(n)) return glossy('t-subagent', 'u-handoff');
  if (/^notebook_edit/.test(n)) return glossy('t-notebook', 'u-snippet');
  if (/^(multi_edit|apply_patch)/.test(n)) return glossy('t-patch', 'u-diff');
  if (/^(write_file|create_file|move_file)/.test(n)) return glossy('t-write', 'u-diff');
  if (/^delete_file/.test(n)) return glossy('t-delete', 'u-diff');
  if (k === 'edit') return glossy('t-edit', 'u-diff');
  if (/^job_read/.test(n)) return glossy('t-job', 'u-logs');
  if (/^job_kill/.test(n)) return glossy('t-kill', 'u-terminal');
  if (background || /^job_/.test(n)) return glossy('t-job', 'u-terminal');
  if (k === 'cmd') return /test/.test(n) ? glossy('t-test', 'u-test-tube') : glossy('t-shell', 'u-terminal');
  if (k === 'preview') return 'u-browser';
  if (/^web_search/.test(n)) return glossy('t-web-search', 'u-browser');
  if (/fetch|web|http|url/.test(n)) return glossy('t-web-fetch', 'u-browser');
  if (k === 'graph') return glossy('t-graph', 'u-radar');
  if (k === 'todo') return 'u-todo-list';
  return 'u-tool-call';
}

/** A failed call: 'failed' (protocol); sessions saved before the engine said 'failed' hold 'error'. */
export const toolFailed = (state?: any) => state === 'error' || state === 'failed';

/** One display state for a tool call: running, done, failed or rejected. */
export const toolState = (b?: any) =>
  toolFailed(b.state) ? 'failed' : b.state === 'rejected' ? 'rejected' : b.state === 'running' ? 'running' : 'done';

const base = (p?: any) => String(p || '').split('/').filter(Boolean).pop() || String(p || '');
const firstArg = (input?: any) => {
  if (!input || typeof input !== 'object') return '';
  const v = input.path || input.command || input.query || input.pattern || input.url || input.symbol || input.name;
  if (v) return String(v);
  const s = Object.values(input).find((x) => typeof x === 'string');
  return s ? String(s) : '';
};
const num = (v?: any) => (v == null || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

const VERB: Record<string, string> = {
  read_file: 'Read',
  list_files: 'List',
  search: 'Search',
  grep: 'Search',
  glob: 'Find',
  tree: 'Tree',
  git_status: 'Git status',
  git_diff: 'Git diff',
  git_log: 'Git log',
  view_image: 'View',
  multi_edit: 'Edit',
  notebook_edit: 'Edit notebook',
  job_read: 'Read job',
  job_kill: 'Stop job',
  web_fetch: 'Fetch',
  write_file: 'Write',
  edit_file: 'Edit',
  apply_patch: 'Patch',
  delete_file: 'Delete',
  move_file: 'Move',
  run_command: 'Run',
  check_preview: 'Check preview',
  run_in_preview: 'Drive preview',
  graph_rename: 'Rename',
  update_todos: 'Update todos',
  ask_user: 'Ask',
  subagent: 'Delegate',
};

/** The first file a unified diff touches, from its +++ (else ---) header. */
const patchFile = (patch?: any) => {
  const text = String(patch || '');
  const m = /^\+\+\+ (?:b\/)?(\S+)/m.exec(text) || /^--- (?:a\/)?(\S+)/m.exec(text);
  return m && m[1] !== '/dev/null' ? m[1] : '';
};

/** What a call works on: a pattern, a folder, a file, a URL, a job id or a command. */
function targetOf(name: string, kind: string, input: any, meta: any) {
  if (/^(search|grep|glob)$/.test(name)) return String(input.query || input.pattern || '');
  if (name === 'tree' || name === 'list_files') return String(input.path || '.');
  if (name === 'git_status') return String(input.path || '');
  if (name === 'git_diff') return String(input.path || (input.staged ? 'staged' : 'working tree'));
  if (name === 'git_log') return String(input.path || '');
  if (name === 'apply_patch') return base(input.path || patchFile(input.patch)) || 'patch';
  if (/^job_/.test(name)) return String(input.id || input.job_id || '');
  if (name === 'web_fetch') return String(input.url || '').replace(/^https?:\/\//, '');
  if (kind === 'read' || kind === 'edit') return base(input.path || meta.path) || firstArg(input);
  return firstArg(input);
}

export interface ToolFacts {
  icon: string;
  /** The call's transcript-row icon (SVG path), the flat stand-in for its glossy object where WebGL cannot draw it. */
  glyph: string;
  kind: string;
  verb: string;
  target: string;
  state: string;
  exit?: number;
  range?: string;
  matches?: number;
  add?: number;
  del?: number;
  server?: string;
  tool?: string;
  ms: string;
  /** The single most telling fact, for the second line of a tool node. */
  detail: string;
}

/** Added and removed lines of a unified diff, headers excluded. */
const diffCount = (text: string): [number, number] => {
  let a = 0,
    d = 0;
  for (const line of text.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) a++;
    else if (line.startsWith('-') && !line.startsWith('---')) d++;
  }
  return [a, d];
};

/** Everything a glance needs about one tool block. */
export function toolFacts(b?: any): ToolFacts {
  const name = String(b.name || '');
  const kind = toolKind(name);
  const meta = (b.meta && typeof b.meta === 'object' ? b.meta : {}) as Record<string, any>;
  const out = String(b.output || '');
  const input = b.input || {};
  let verb = VERB[name] || '';
  let target = '';
  let server: string | undefined;
  let tool: string | undefined;
  if (kind === 'mcp') {
    // mcp__<server>__<tool>
    const parts = name.replace(/^mcp_*/, '').split('__').filter(Boolean);
    server = meta.server || parts[0] || 'MCP';
    tool = meta.tool || parts.slice(1).join('.') || name;
    verb = 'MCP';
    target = `${server} · ${tool}`;
  } else target = targetOf(name, kind, input, meta);
  if (name === 'write_file' && /^Created/.test(out)) verb = 'Create';
  // run_command with background: true starts a job and answers "Started <id> in the background: <command>"
  const bgM = name === 'run_command' ? /^Started (\S+) in the background/.exec(out) : null;
  const background = !!bgM || (name === 'run_command' && (input.background === true || input.background === 'true'));
  if (background) verb = 'Start';
  if (!verb) verb = name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) || 'Tool';
  // job_read answers "<id> · running|stopped|exit N|ended by … · N bytes of output"
  const jobM = name === 'job_read' ? /^\S+ · ([^·\n]+?) ·/.exec(out) : null;
  const jobExit = jobM && /^exit (-?\d+)$/.exec(jobM[1]);
  const exitM = /^exit (-?\d+)/.exec(out);
  const exit =
    num(meta.exit ?? meta.exitCode) ?? (kind === 'cmd' && exitM ? Number(exitM[1]) : jobExit ? Number(jobExit[1]) : undefined);
  const lines = Array.isArray(meta.lines) ? meta.lines : null;
  const rangeM = /\[lines (\d+)-(\d+) of (\d+)\]/.exec(out);
  const range = lines ? `${lines[0]}–${lines[1]}` : meta.range ? String(meta.range) : rangeM ? `${rangeM[1]}–${rangeM[2]}` : undefined;
  const matches =
    num(meta.matches) ??
    (name === 'search' || name === 'grep' ? (b.state === 'done' ? (out.match(/^[^\s:][^:\n]*:\d+:/gm) || []).length : undefined) : undefined);
  // "(+a −d)" or ", +a −d)" as edits, patches, notebook edits and writes report it; a git diff is counted line by line
  const statM = /[(,]\s?\+(\d+) [−-](\d+)\)/.exec(out);
  const diffN = name === 'git_diff' && b.state === 'done' ? diffCount(out) : null;
  const add = num(meta.add) ?? (statM && kind === 'edit' ? Number(statM[1]) : diffN ? diffN[0] : undefined);
  const del = num(meta.del) ?? (statM && kind === 'edit' ? Number(statM[2]) : diffN ? diffN[1] : undefined);
  // a finished subagent call names the subagent and the calls it made
  const subN = num(meta.calls) ?? 0;
  const subM = name === 'subagent' && meta.agent ? `${meta.agent} · ${subN} ${noun('other', subN)}` : '';
  const note = subM || (bgM
    ? 'background · ' + bgM[1]
    : jobM
      ? jobM[1]
      : name === 'git_status'
        ? (/^(\d+ changed files?)/.exec(out) || [])[1] || ''
        : name === 'job_kill' && b.state === 'done'
          ? /already ended/.test(out)
            ? 'already ended'
            : 'stopping'
          : '');
  const state = toolState(b);
  const detail =
    state === 'rejected'
      ? 'rejected'
      : exit != null
        ? 'exit ' + exit
        : range
          ? 'lines ' + range
          : matches != null
            ? matches + (matches === 1 ? ' match' : ' matches')
            : add != null
              ? `+${add} −${del || 0}`
              : note
                ? note
                : kind === 'mcp'
                ? 'MCP tool'
                : state === 'failed'
                  ? 'failed'
                  : state === 'running'
                    ? 'running'
                    : '';
  return { icon: toolIcon(name, background), glyph: toolGlyph(name), kind, verb, target, state, exit, range, matches, add, del, server, tool, ms: fmtMs(b.ms), detail };
}

/** Small toned chips for a row or a card: exit code, line range, match count and the MCP server and tool. */
export function factChips(f: ToolFacts) {
  const chips: { key: string; text: string; fg: string; bg: string }[] = [];
  const chip = (key: string, text: string, tone: 'red' | 'grey' | 'violet' | 'green') =>
    chips.push({
      key,
      text,
      fg: { red: 'var(--crit-ink)', grey: 'var(--text-2)', violet: 'var(--e-violet-ink, var(--text-2))', green: 'var(--ok-ink)' }[tone],
      bg: { red: 'var(--crit-soft, var(--surface-control))', grey: 'var(--surface-control)', violet: 'var(--e-violet-soft, var(--surface-control))', green: 'var(--ok-soft, var(--surface-control))' }[tone],
    });
  if (f.exit != null) chip('exit', 'exit ' + f.exit, f.exit ? 'red' : 'green');
  if (f.range) chip('range', 'lines ' + f.range, 'grey');
  if (f.matches != null) chip('matches', f.matches + (f.matches === 1 ? ' match' : ' matches'), 'grey');
  if (f.server) chip('mcp', `${f.server} · ${f.tool}`, 'violet');
  return chips;
}

/** Opens a tool call's activity row and scrolls it into view (graph → thread). */
export function revealRow(st?: any, blockId?: string) {
  if (!blockId) return;
  st.ui.expanded[blockId] = true;
  requestAnimationFrame(() => {
    const root = st.streamRef && st.streamRef.current;
    const row = root && root.querySelector('[data-block="' + String(blockId).replace(/["\\]/g, '') + '"]');
    if (row) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

/** Enter or Space runs a card's click handler, so the graph works from the keyboard. */
const keyActivate = (fn: (ev?: any) => void) => (ev?: any) => {
  if (ev && (ev.key === 'Enter' || ev.key === ' ')) {
    if (ev.preventDefault) ev.preventDefault();
    fn(ev);
  }
};

/**
 * View values for a tool node (a 208×56 card with a 36 px glossy icon, verb and target, status dot and duration) or a
 * fold capsule. Icons loop only while the call runs or the card is hovered; finished calls hold a still pose.
 */
function toolNodeValues(st?: any, n?: any): any {
  const hovered = st.eui.hover === n.key;
  const sel = st.eui.sel === n.key || st.eui.flash === n.key;
  const dim = st.eui.gFilter === 'context';
  const common = {
    key: n.key,
    isPill: false,
    isNode: false,
    onEnter: () => st.hoverNode(n.key),
    onLeave: () => st.hoverNode(null),
    left: n.x + 'px',
    top: n.y + 'px',
    width: n.w + 'px',
    height: n.h + 'px',
    opacity: dim ? 0.35 : 1,
  };
  if (n.kind === 'fold') {
    const c = n.blocks.length;
    return {
      ...common,
      isTool: false,
      isFold: true,
      blockId: '',
      foldText: n.open ? `Fold ${c} ${noun(n.tk, c)}` : `+${c} ${noun(n.tk, c)}`,
      foldIcon: n.open ? 'M6 15l6-6 6 6' : 'M12 5v14M5 12h14',
      foldLabel: n.open ? `Fold ${c} finished ${noun(n.tk, c)}` : `Show ${c} more finished ${noun(n.tk, c)}`,
      onClick: (ev?: any) => {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        const xg = (st.eui.expandedGroups = st.eui.expandedGroups || {});
        xg[n.key] = !xg[n.key];
        st.changed();
      },
    };
  }
  if (n.kind === 'lane') {
    const S = (STATE as any)[n.state] || STATE.idle;
    const run = n.state === 'running';
    return {
      ...common,
      isTool: true,
      isFold: false,
      blockId: '',
      onClick: (ev?: any) => {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        st.selectNode(n.key);
      },
      title: n.title,
      sub: n.sub,
      obj: 'bot-worker',
      glyph: I.person, // a worker's lane card: an agent, as the graph's agent nodes fall back to
      mstate: S.m,
      mplay: run || hovered,
      stateLabel: S.label,
      dot: run ? 'var(--e-accent)' : n.state === 'failed' ? 'var(--e-red)' : 'var(--e-green)',
      time: n.calls.length + ' ' + noun('other', n.calls.length),
      running: run,
      border: sel || run ? 'var(--e-accent)' : n.state === 'failed' ? 'var(--e-red)' : 'var(--e-node-line)',
      shadow: n.state === 'failed' ? '0 0 0 2px var(--e-red), var(--e-node-shadow)' : 'var(--e-node-shadow)',
      tileBg: 'var(--e-violet-soft)',
    };
  }
  const b = n.block;
  const f = toolFacts(b);
  const state = n.state || f.state; // 'stopped' when a turn that is no longer live left the call running
  const S = (STATE as any)[state === 'rejected' ? 'skipped' : state] || STATE.idle;
  const run = state === 'running';
  const bad = state === 'failed';
  const warn = !bad && f.exit != null && f.exit !== 0;
  return {
    ...common,
    isTool: true,
    isFold: false,
    blockId: b.id || '',
    onClick: (ev?: any) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      revealRow(st, b.id);
      st.selectNode(n.key);
    },
    title: (f.verb + ' ' + f.target).trim(),
    sub: state === 'stopped' ? 'stopped' : f.detail || noun(f.kind, 1),
    obj: f.icon,
    glyph: f.glyph,
    mstate: S.m,
    mplay: run || hovered,
    stateLabel: warn ? 'Exit ' + f.exit : S.label,
    dot: run ? 'var(--e-accent)' : bad ? 'var(--e-red)' : warn ? 'var(--e-amber)' : state === 'rejected' || state === 'stopped' ? 'var(--e-text-4)' : 'var(--e-green)',
    time: f.ms,
    running: run,
    border: sel || run ? 'var(--e-accent)' : bad ? 'var(--e-red)' : 'var(--e-node-line)',
    shadow: bad
      ? '0 0 0 2px var(--e-red), var(--e-node-shadow)'
      : run
        ? '0 0 0 3px var(--e-blue-soft), var(--e-node-shadow)'
        : sel
          ? '0 0 0 3px var(--e-blue-soft), var(--e-node-shadow)'
          : 'var(--e-node-shadow)',
    tileBg: bad ? 'var(--e-red-soft)' : 'radial-gradient(circle at 50% 32%, var(--e-card) 0%, var(--e-blue-soft) 74%)',
  };
}

/** toolNodeValues plus keyboard activation and an accessible name for the card or fold. */
export function toolNodeView(st?: any, n?: any) {
  const v = toolNodeValues(st, n);
  return {
    ...v,
    onKey: keyActivate(v.onClick),
    ariaLabel: v.isFold ? v.foldLabel : `${v.title}, ${v.stateLabel}`,
    foldOpen: !!(v.isFold && n.open),
  };
}

/**
 * Highlights a graph node and scrolls the canvas to it (thread → graph); follow-live pauses so it stays put. A node
 * outside the rendered window is not in the DOM, so its canvas `y` places it the way follow-live does.
 */
export function locateNode(st?: any, key?: string, y?: number) {
  if (!key) return;
  st.eui.flash = key;
  st.eui.follow = false;
  st.changed();
  // the highlight is a pointer, not a selection: it fades after a moment (selecting a node clears it at once)
  clearTimeout(st._flashT);
  st._flashT = setTimeout(() => {
    if (st.eui.flash !== key) return;
    st.eui.flash = null;
    st.changed();
  }, 1500);
  requestAnimationFrame(() => {
    const g = st.liveGraphEl();
    const el = g && g.querySelector('[data-gnode="' + String(key).replace(/["\\]/g, '') + '"]');
    if (el) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    else if (g && y != null)
      g.scrollTo({ top: Math.max(0, y * (st.eui.zoom || 1) + (st.eui.gY0 || 0) - g.clientHeight * 0.38), behavior: 'smooth' });
  });
}

/**
 * Richer activity rows for tool calls, added on top of the classic row values (classic/blocks.ts also serves the
 * legacy pages, so it stays as it is): the glossy tool object, fact chips, a failed call under either state name, line
 * counts from `meta`, the row's `data-block` id and a link to the call's graph node (its fold while the call is folded).
 */
export function toolRows(st?: any, s?: any, vblocks?: any[], gm?: any) {
  const nodeOf = new Map<string, any>();
  (gm.nodes || []).forEach((n: any) => {
    if (n.kind === 'tool') nodeOf.set(n.block.id, n);
    else if (n.kind === 'fold' && !n.open) n.blocks.forEach((b: any) => nodeOf.set(b.id, n));
  });
  s.blocks.forEach((b: any, i: number) => {
    const vb = vblocks && vblocks[i];
    if (b.type !== 'tool' || !vb) return;
    const f = toolFacts(b);
    // the verb already names the MCP server and tool
    const facts = factChips(f).filter((c) => c.key !== 'mcp');
    const node = nodeOf.get(b.id);
    Object.assign(vb, {
      dataBlock: b.id,
      // the call's glossy tool object, held at its rest pose: the mascot scheduler bakes each still once into a bitmap
      obj: f.icon,
      mstate: ((STATE as any)[f.state === 'rejected' ? 'skipped' : f.state] || STATE.idle).m,
      facts,
      hasFacts: facts.length > 0,
      hasLocate: !!node,
      onLocate: () => node && locateNode(st, node.key, node.y),
    });
    if (!vb.hasStats && f.add != null) Object.assign(vb, { hasStats: true, add: '+' + f.add, del: '−' + (f.del || 0) });
    if (b.state === 'failed') Object.assign(vb, { failed: true, hasNote: true, note: 'failed', noteColor: 'var(--crit-ink)', stateColor: 'var(--crit)' });
  });
}
