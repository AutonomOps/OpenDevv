/**
 * Read-only workflow matching for AI Coding. Never call Apply, expand variables,
 * select files, or carry triggers, branches or follow-up actions into a run.
 */
import type { WorkflowMatch } from '../../../protocol/src/domain';
import { KEY, WHERE_KEY, TEMPLATES, loadWorkflowsIdb, parseStore, type Workflow } from './workflows';

type Guide = Pick<Workflow, 'name' | 'category' | 'description' | 'instructions'> & { tags?: string[] };

// The workspace instance is the boundary. A display name or a folder grant can
// be reused, while a freshly opened workspace always starts without approvals.
const approvals = new WeakMap<object, Map<string, string>>();

function fingerprint(w: Workflow): string {
  // Legacy storage synthesizes dates on each read. Only the definition, never
  // clocks, usage counters or previous runs, determines what was reviewed.
  const { uses, lastUsed, runs, versions, createdAt, updatedAt, ...definition } = w;
  return JSON.stringify(definition);
}

export function setWorkflowTrust(workspace: object, workflow: Workflow, trusted: boolean) {
  const approved = approvals.get(workspace) ?? new Map<string, string>();
  if (trusted) approved.set(workflow.id, fingerprint(workflow));
  else approved.delete(workflow.id);
  approvals.set(workspace, approved);
}

export function isWorkflowTrusted(workspace: object, workflow: Workflow) {
  return approvals.get(workspace)?.get(workflow.id) === fingerprint(workflow);
}

/** Avoid partially quoted instructions and unresolved variables in automatic prompts. */
function eligible(guide: Guide) {
  return guide.instructions.length <= 1000 && !/\[[^\]\n]+\]/.test(guide.instructions);
}

export async function reviewableWorkflows(workspace: object, storage: Storage = localStorage) {
  // loadWorkflows seeds and migrates the library. A lookup must never do either.
  const idb = storage.getItem(WHERE_KEY) === 'idb';
  const raw = idb ? null : storage.getItem(KEY);
  const list = idb ? await loadWorkflowsIdb() : raw ? parseStore(raw).list : [];
  if (!list || idb !== (storage.getItem(WHERE_KEY) === 'idb')) throw new Error('Workflow library unavailable');
  const counts = new Map<string, number>();
  for (const guide of list) counts.set(guide.id, (counts.get(guide.id) ?? 0) + 1);
  const valid = list.filter(w => counts.get(w.id) === 1 && eligible(w));
  const approved = approvals.get(workspace);
  if (approved) {
    const current = new Map(valid.map(w => [w.id, w]));
    for (const [id, definition] of approved) {
      const guide = current.get(id);
      if (!guide || fingerprint(guide) !== definition) approved.delete(id);
    }
  }
  return valid;
}

const stop = new Set('the to and on with for from use this that write make new my an fix review'.split(' '));
function words(text: string) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(token => token.length >= 2 && !stop.has(token)));
}

function rank(guide: Guide, terms: Set<string>) {
  const title = words(guide.name);
  const tags = words([guide.category, ...guide.tags || []].join(' '));
  const description = words(guide.description);
  const why: string[] = [];
  let score = 0;
  for (const term of terms) {
    const weight = title.has(term) ? 3 : tags.has(term) ? 2 : description.has(term) ? 1 : 0;
    if (weight) {
      score += weight;
      why.push(term);
    }
  }
  // A single generic hit such as "api" is ambiguous. Only an explicit
  // topic or multiple relevant terms justify automatic attachment.
  const specific = why.some(t => title.has(t) && tags.has(t) && t.length > 3);
  return { score: specific || (why.length > 1 && score >= 4) ? score : 0, why };
}

export async function lookupWorkflow(
  workspace: object, prompt: string, keywords: string[], signal: AbortSignal, storage?: Storage,
): Promise<WorkflowMatch | undefined> {
  signal.throwIfAborted();
  const saved = approvals.get(workspace)?.size ? await reviewableWorkflows(workspace, storage) : [];
  signal.throwIfAborted();
  const terms = words([prompt, ...keywords].join(' '));
  if (/\b(slow|latency|bottleneck|perf|optimi[sz]e)\b/i.test(prompt)) terms.add('performance');
  let best = 0;
  let match: WorkflowMatch | undefined;
  function consider(guide: Guide, source: WorkflowMatch['source']) {
    if (!eligible(guide)) return;
    const { score, why } = rank(guide, terms);
    if (score <= best) return;
    best = score;
    match = { name: guide.name, source, why: why.slice(0, 6), instructions: guide.instructions };
  }
  // Only bare strings from a reviewed definition enter the prompt. Approval
  // metadata in an imported document is deliberately never consulted.
  for (const guide of saved) if (isWorkflowTrusted(workspace, guide)) consider(guide, 'saved');
  for (const guide of TEMPLATES) consider(guide, 'built-in');
  return match;
}
