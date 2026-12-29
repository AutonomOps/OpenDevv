/**
 * tools/bench/lib/prepare.mjs
 *
 * The preparation the app runs before the agents start (OpenDevvStore.startRun in
 * packages/renderer/src/app/OpenDevvStore.ts), reproduced headless for the rungs that switch it on:
 *   enhance  one model call turns the request into a brief; the prompt becomes request + brief
 *   graph    OpenDevv-Graph indexes the sandbox (25 s cap, as in the app) and its lookup joins the context
 *   skills   up to four playbooks from the bundled catalog join the context
 *   method   the working method picked for the request, if any, joins the context
 * Memory and workflow guidance are off in every rung: each task starts from a fresh project.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { composePrompt, enhancePrompt, loadSkillBody, matchSkills, pickMethod, prepareContext } from '../../../packages/harness/src/context/index.ts';
import { contextLimit, modelProfile } from '../../../packages/harness/src/context/profile.ts';
import { ensureGraph, graphLookup } from '../../../packages/graph/src/index.ts';
import { makeClient } from '../../../packages/providers/src/clients/makeClient.ts';
import { nativeProject } from '../../../packages/workspaces/src/sources.ts';
import { setKvBackend } from '../../../packages/workspaces/src/kv.ts';
import { REPO_ROOT } from './ablations.mjs';

/** The graph lookup's own cap in the app (graphStore.ts graphStep). */
const GRAPH_CAP_MS = 25_000;

/**
 * Process-wide state the engine expects from a page: a `window` with the skills catalog (the app loads
 * assets/data/skills.js) and a key-value store for the graph cache (in memory, so runs never share a cache on disk).
 * Returns the window object; the cell runner sets `window.opendevvNative` per run.
 */
export async function installGlobals({ skills = true } = {}) {
  const win = (globalThis.window ||= {});
  if (skills && !win.OPENDEVV_SKILLS) {
    win.OPENDEVV_SKILLS = JSON.parse(await readFile(path.join(REPO_ROOT, 'packages/skills/data/skills.json'), 'utf8'));
  }
  const store = new Map();
  setKvBackend({
    get: async (key) => store.get(key),
    set: async (key, value) => void store.set(key, value),
    del: async (key) => void store.delete(key),
  });
  return win;
}

const waitFor = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error('stopped'));
    }, { once: true });
  });

/**
 * Builds the prompt and prepared context for one run. Never throws for a feature that fails (the app continues with
 * what it has); only an abort propagates. `steps` records what each feature did and how long it took.
 */
export async function prepareRun({ ws, settings, prompt, features, signal }) {
  const steps = {};
  const usage = { in: 0, out: 0, estimated: false };
  let final = prompt;
  let brief = null;
  if (features.enhance) {
    const t0 = Date.now();
    const client = makeClient(settings, nativeProject(ws));
    // The app passes the files changed so far (none at the start of a run), not the whole tree.
    const r = await enhancePrompt(client, prompt, { wsKind: ws.kind, files: [...ws.snapshot().keys()], memories: [], signal });
    brief = r.brief;
    usage.in += r.usage.in;
    usage.out += r.usage.out;
    usage.estimated ||= !!r.usage.estimated;
    final = composePrompt(prompt, brief);
    steps.enhance = { ms: Date.now() - t0, fallback: !!brief.fallback, ...(brief.error ? { error: String(brief.error).slice(0, 160) } : {}) };
  }
  let graph = '';
  if (features.graph) {
    const t0 = Date.now();
    try {
      const g = await Promise.race([ensureGraph(ws, { signal }), waitFor(GRAPH_CAP_MS, signal).then(() => null)]);
      if (!g || g.status !== 'ready') throw new Error(g?.error || 'the index is not ready yet (still building)');
      const r = graphLookup(g, prompt, { keywords: brief?.keywords || [] });
      graph = r.context || '';
      steps.graph = { ms: Date.now() - t0, files: r.files.length, symbols: r.symbols.length, chars: graph.length };
    } catch (error) {
      if (signal?.aborted) throw error;
      steps.graph = { ms: Date.now() - t0, error: String(error?.message || error).slice(0, 160) };
    }
  }
  let picks = [];
  const bodies = {};
  if (features.skills) {
    const t0 = Date.now();
    picks = matchSkills([prompt, (brief?.keywords || []).join(' ')].filter(Boolean).join(' '), 4, { soft: brief?.stack || '', prefer: [] });
    for (const pick of picks) {
      const body = await loadSkillBody(pick.skill);
      if (body) bodies[pick.skill.id] = body;
    }
    steps.skills = { ms: Date.now() - t0, picked: picks.map((p) => p.skill.name) };
  }
  const method = features.method ? pickMethod(prompt) : undefined;
  if (features.method) steps.method = { picked: method?.id ?? null };
  signal?.throwIfAborted();
  const context = prepareContext({ skills: picks, bodies, memories: [], graph, method, limit: contextLimit(modelProfile(settings)) });
  return { prompt: final, context: context.text, steps, usage, brief };
}
