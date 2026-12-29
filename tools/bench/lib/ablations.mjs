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
 *   +method    the working method picked for the request, if any, is added to the context
 *   +verify    the engine's verify stage runs the project's checks and loops back on failures
 *   +profile   the small-model profile
 *   +lite      the Lite strategy: one builder, then the checks decide, instead of Solo
 *
 * Verify, the small-model profile and Lite are engine features. The runner probes the engine modules that provide
 * them (FEATURES below) and passes them as settings, or as the strategy for Lite; a rung whose feature is missing is
 * skipped with a reason, and the later rungs build on the last rung that ran.
 */
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** Fix rounds after a failed verify (settings.verifyRounds): the engine's default, written out so every record shows it. */
export const VERIFY_ROUNDS = 2;

/**
 * Engine features the ladder switches. `module` is the engine file and `exports` the functions it must provide for
 * the feature to count as supported. `settings(on)` gives every setting the feature owns, explicitly on or off, so a
 * default that turns itself on (verify runs unless false, the profile switches on for local engines) cannot leak into
 * the rungs before it. Lite is a strategy rather than a setting.
 */
export const FEATURES = {
  verify: {
    module: 'packages/harness/src/verify/detect.ts', exports: ['resolveVerify', 'detectVerify'], label: 'verify stage',
    settings: (on) => ({ verify: on, verifyRounds: VERIFY_ROUNDS }),
  },
  profile: {
    module: 'packages/harness/src/context/profile.ts', exports: ['smallModel', 'fitTools'], label: 'small-model profile',
    settings: (on) => ({ smallModel: on ? 'on' : 'off', readLineNumbers: on }),
  },
  lite: {
    module: 'packages/harness/src/strategies/lite.ts', exports: ['liteMethods'], label: 'Lite strategy',
    settings: () => ({}),
  },
};

/** Preparation features, which the runner applies itself, as the app does before a run. */
export const PREPARATION = ['enhance', 'graph', 'skills', 'method'];

export const LADDER = [
  { id: 'tools', adds: null, label: 'Tools only' },
  { id: '+enhance', adds: 'enhance', label: '+ prompt enhancement' },
  { id: '+graph', adds: 'graph', label: '+ code graph' },
  { id: '+skills', adds: 'skills', label: '+ skills' },
  { id: '+method', adds: 'method', label: '+ working method' },
  { id: '+verify', adds: 'verify', label: '+ verify stage' },
  { id: '+profile', adds: 'profile', label: '+ small-model profile' },
  { id: '+lite', adds: 'lite', label: '+ Lite strategy' },
];

/** The harness enhancement ids (packages/harness/src/enhance.ts). All of them stay off on every rung. */
export const ENHANCEMENT_IDS = ['receipt', 'gates', 'contractTests', 'risk', 'rules', 'router', 'reask', 'drift', 'stacked', 'trust'];

/** The engine module behind a feature (FEATURES[name].module), loaded once. */
export const featureModule = (name, root = REPO_ROOT) => import(pathToFileURL(path.join(root, FEATURES[name].module)).href);

/** Which engine features this checkout has: { verify: { supported, reason }, profile: {...}, lite: {...} }. */
export async function probeFeatures(root = REPO_ROOT) {
  const out = {};
  for (const [name, feature] of Object.entries(FEATURES)) {
    try {
      await access(path.join(root, feature.module));
    } catch {
      out[name] = { supported: false, reason: `the engine has no ${feature.label} yet (${feature.module} is missing)` };
      continue;
    }
    try {
      const mod = await featureModule(name, root);
      const missing = feature.exports.filter((name) => typeof mod[name] !== 'function' && typeof mod[name] !== 'object');
      out[name] = missing.length
        ? { supported: false, reason: `the engine's ${feature.label} lacks ${missing.join(', ')} (${feature.module})` }
        : { supported: true, reason: null };
    } catch (error) {
      out[name] = { supported: false, reason: `the engine's ${feature.label} did not load (${feature.module}: ${error.message})` };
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
 * Engine settings for one rung. `base` holds the route (provider, model, baseUrl, apiKey) and run limits. Every
 * feature's settings are explicit, and off unless the rung has the feature and it is supported: the engine runs verify
 * unless it is false and turns the small-model profile on by itself for local engines.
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
    Object.assign(settings, feature.settings(!!(support[name]?.supported && features[name])));
  }
  return settings;
}

/** The strategy a rung runs: Lite from the rung that adds it, Solo before. */
export const strategyFor = (features, support) => (support.lite?.supported && features.lite ? 'lite' : 'solo');

/**
 * What the engine's own helpers make of a cell's settings, for its record: whether the small-model profile is on
 * (context/profile.ts smallModel) and, on a rung with verify, the command the verify stage finds in the starting repo
 * (verify/detect.ts resolveVerify; the engine resolves it again after the agent's first edits). `probe` answers
 * whether a file exists, for the project's .venv.
 */
export async function engineView({ ws, settings, features, support, platform = process.platform, probe }) {
  const view = { smallModel: false, verify: null };
  if (support.profile?.supported) view.smallModel = !!(await featureModule('profile')).smallModel(settings);
  if (support.verify?.supported && features.verify) {
    const plan = await (await featureModule('verify')).resolveVerify(ws, settings, platform, probe);
    view.verify = { command: plan.command, source: plan.source };
  }
  return view;
}
