/**
 * tools/bench/lib/ablations.mjs
 *
 * The ablation ladder. The first rung is the agent loop with its tools and nothing else; each later rung adds one
 * feature to the rung before it:
 *
 *   tools      Solo agent loop with the tool belt (no preparation, no harness enhancements)
 *   +enhance   the request is rewritten into a brief with acceptance checks first
 *   +graph     OpenDevv-Graph indexes the repo, adds its lookup to the context and gives the agent graph tools
 *   +skills    matching skill playbooks from the bundled catalog are added to the context
 *   +verify    the engine's verify stage runs the project's checks and loops back on failures
 *   +profile   the small-model profile
 *
 * Verify and the small-model profile are engine features that may not exist yet. The runner passes them as settings
 * flags (FEATURES below) and probes for the engine module first; a rung whose feature is missing is skipped with a
 * reason, and the later rungs build on the last rung that ran.
 */
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/**
 * Engine features that arrive as settings flags. `flag` is the settings key the runner sets (true on the rung that adds
 * the feature and every later one, false before it), `module` the engine file whose presence means it is supported.
 */
export const FEATURES = {
  verify: { flag: 'verify', module: 'packages/harness/src/verify.ts', label: 'verify stage' },
  profile: { flag: 'smallModel', module: 'packages/harness/src/profile.ts', label: 'small-model profile' },
};

/** Preparation features, which the runner applies itself, as the app does before a run. */
export const PREPARATION = ['enhance', 'graph', 'skills'];

export const LADDER = [
  { id: 'tools', adds: null, label: 'Tools only' },
  { id: '+enhance', adds: 'enhance', label: '+ prompt enhancement' },
  { id: '+graph', adds: 'graph', label: '+ code graph' },
  { id: '+skills', adds: 'skills', label: '+ skills' },
  { id: '+verify', adds: 'verify', label: '+ verify stage' },
  { id: '+profile', adds: 'profile', label: '+ small-model profile' },
];

/** The harness enhancement ids (packages/harness/src/enhance.ts). All of them stay off on every rung. */
export const ENHANCEMENT_IDS = ['receipt', 'gates', 'contractTests', 'risk', 'rules', 'router', 'reask', 'drift', 'stacked', 'trust'];

/** Which flagged engine features exist in this checkout: { verify: { supported, reason }, profile: {...} }. */
export async function probeFeatures(root = REPO_ROOT) {
  const out = {};
  for (const [name, feature] of Object.entries(FEATURES)) {
    try {
      await access(path.join(root, feature.module));
      out[name] = { supported: true, reason: null };
    } catch {
      out[name] = { supported: false, reason: `the engine has no ${feature.label} yet (${feature.module} is missing)` };
    }
  }
  return out;
}

/**
 * The rungs to run, in ladder order. Each has `features` (every switch, true or false) and `skip` (null, or why the
 * rung cannot run). `selected` limits the rungs that run; unselected rungs still shape the ones after them.
 */
export function planAblations(support, selected = LADDER.map((r) => r.id)) {
  const unknown = selected.filter((id) => !LADDER.some((r) => r.id === id));
  if (unknown.length) throw new Error(`Unknown ablations: ${unknown.join(', ')}. Use ${LADDER.map((r) => r.id).join(', ')}.`);
  const on = Object.fromEntries([...PREPARATION, ...Object.keys(FEATURES)].map((k) => [k, false]));
  const plan = [];
  for (const rung of LADDER) {
    const flagged = rung.adds && FEATURES[rung.adds];
    const skip = flagged && !support[rung.adds]?.supported ? support[rung.adds]?.reason || `${flagged.label} is not supported` : null;
    if (rung.adds && !skip) on[rung.adds] = true;
    if (selected.includes(rung.id)) plan.push({ id: rung.id, label: rung.label, adds: rung.adds, features: { ...on }, skip });
  }
  return plan;
}

/**
 * Engine settings for one rung. `base` holds the route (provider, model, baseUrl, apiKey) and run limits. Every flag is
 * explicit, and off unless the rung has the feature and it is supported: the engine runs verify unless it is false and
 * turns the small-model profile on by itself for local engines, so a missing flag would switch them on.
 */
export function settingsFor(base, features, support) {
  const settings = {
    maxRounds: 3,
    threshold: 7,
    stepBudget: 80,
    ...base,
    enh: Object.fromEntries(ENHANCEMENT_IDS.map((id) => [id, false])),
  };
  for (const [name, feature] of Object.entries(FEATURES)) {
    settings[feature.flag] = !!(support[name]?.supported && features[name]);
  }
  return settings;
}
