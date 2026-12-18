/**
 * OpenDevv-v0/engine/tools/validate.ts
 *
 * Checks around a tool call, used by runTool (toolbelt.ts).
 *   Input validation, before the tool runs. A small, dependency-free subset of JSON Schema covers what tool schemas
 *   use: object properties and required fields, primitive types, enum and const, and array items. Keywords outside
 *   that subset are ignored, so a schema this checker does not understand never blocks a call. A failure goes back to
 *   the model as `Error [E_ARGS]: <what>. Expected: <fields>`, which is enough to correct the call in one step.
 *   The repeat guard, which stops a model from asking for the same thing over and over (RepeatGuard below).
 *   A call limit for a set of tools, such as the evaluator's (capTools below).
 */

type Schema = Record<string, any>;

/** At most this many problems are reported for one call; the first few are enough to fix it. */
const MAX_PROBLEMS = 5;
/** The "Expected" list stays readable even for servers with very wide schemas. */
const MAX_FIELDS_TEXT = 600;

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const has = (o: Record<string, any>, key: string) => Object.hasOwn(o, key) && o[key] !== undefined;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const article = (type: string) => (/^[aeiou]/.test(type) ? 'an ' : 'a ') + type;

/** A short JSON rendering of a value for messages. */
const show = (v: unknown): string => {
  const s = JSON.stringify(v);
  if (s === undefined) return String(v);
  return s.length > 40 ? s.slice(0, 39) + '…' : s;
};

/** The JSON type of a value, as messages name it. */
export function jsonType(v: unknown): string {
  return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
}

/** The type names a schema allows ("type" may be one name or a list). */
const typesOf = (schema: Schema): string[] =>
  (Array.isArray(schema.type) ? schema.type : [schema.type]).filter((t: unknown): t is string => typeof t === 'string');

const fits = (type: string, v: unknown): boolean => {
  switch (type) {
    case 'string':
      return typeof v === 'string';
    case 'number':
      return typeof v === 'number' && Number.isFinite(v);
    case 'integer':
      return Number.isInteger(v);
    case 'boolean':
      return typeof v === 'boolean';
    case 'array':
      return Array.isArray(v);
    case 'object':
      return isObject(v);
    case 'null':
      return v === null;
    default:
      // A type name outside JSON Schema is not ours to enforce.
      return true;
  }
};

function walk(schema: unknown, value: unknown, at: string, out: string[]): void {
  if (!isObject(schema) || out.length >= MAX_PROBLEMS) return;
  const name = at || 'input';
  const types = typesOf(schema);
  if (types.length && !types.some((t) => fits(t, value))) {
    out.push(`${name} must be ${types.map(article).join(' or ')}, got ${jsonType(value)}`);
    return;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((e: unknown) => same(e, value))) {
    out.push(`${name} must be one of ${schema.enum.map(show).join(', ')}, got ${show(value)}`);
    return;
  }
  if (Object.hasOwn(schema, 'const') && !same(schema.const, value)) {
    out.push(`${name} must be ${show(schema.const)}, got ${show(value)}`);
    return;
  }
  if (Array.isArray(value) && isObject(schema.items)) value.forEach((item, i) => walk(schema.items, item, `${name}[${i}]`, out));
  if (!isObject(value)) return;
  const props: Schema = isObject(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required.filter((k: unknown): k is string => typeof k === 'string') : [];
  const path = (key: string) => (at ? `${at}.${key}` : key);
  for (const key of required) if (!has(value, key) && out.length < MAX_PROBLEMS) out.push(`${path(key)} is required`);
  for (const key of Object.keys(props)) {
    // An optional field sent as null counts as left out: many models fill unused parameters with null.
    if (!has(value, key) || (value[key] === null && !required.includes(key))) continue;
    walk(props[key], value[key], path(key), out);
  }
  if (schema.additionalProperties === false)
    for (const key of Object.keys(value))
      if (!Object.hasOwn(props, key) && out.length < MAX_PROBLEMS) out.push(`${path(key)} is not a known field`);
}

/** Every problem with `value` against `schema`, as short phrases: "path is required", "limit must be a number, got string". */
export function inputProblems(schema: unknown, value: unknown): string[] {
  const out: string[] = [];
  walk(schema, value, '', out);
  return out.slice(0, MAX_PROBLEMS);
}

/** The top-level fields of a schema for hints, for example "path (string, required), offset (number)". */
export function describeFields(schema: unknown): string {
  const props = isObject(schema) && isObject(schema.properties) ? Object.entries(schema.properties) : [];
  if (!props.length) return 'a JSON object';
  const required: unknown[] = isObject(schema) && Array.isArray(schema.required) ? schema.required : [];
  const text = props
    .map(([key, sub]) => {
      const kind = !isObject(sub)
        ? 'any'
        : Array.isArray(sub.enum)
          ? 'one of ' + sub.enum.map(show).join(' | ')
          : typesOf(sub).join(' or ') || 'any';
      return `${key} (${kind}${required.includes(key) ? ', required' : ''})`;
    })
    .join(', ');
  return text.length > MAX_FIELDS_TEXT ? text.slice(0, MAX_FIELDS_TEXT - 1) + '…' : text;
}

/** The text a model gets back for input that does not fit a tool: what is wrong, then the fields the tool takes. */
export function argsError(problem: string, schema: unknown): string {
  return `Error [E_ARGS]: ${problem}. Expected: ${describeFields(schema)}`;
}

/** Checks tool input against the tool's input_schema: '' when it fits, otherwise the E_ARGS text to send back. */
export function checkInput(schema: unknown, input: unknown): string {
  const problems = inputProblems(schema, input);
  return problems.length ? argsError(problems.join('; '), schema) : '';
}

const NUMERIC = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A string turned into the schema type it was meant as, or undefined when it does not read as one. */
function fromString(type: string, text: string, schema: Schema): unknown {
  const t = text.trim();
  switch (type) {
    case 'number':
    case 'integer': {
      const n = NUMERIC.test(t) ? Number(t) : NaN;
      return fits(type, n) ? n : undefined;
    }
    case 'array': {
      if (t.startsWith('[')) {
        const list = parsed(t);
        return Array.isArray(list) ? list : undefined;
      }
      // One path where a list of paths is expected.
      const item = isObject(schema.items) ? typesOf(schema.items) : [];
      return !item.length || item.includes('string') ? [text] : undefined;
    }
    case 'object': {
      const object = t.startsWith('{') ? parsed(t) : undefined;
      return isObject(object) ? object : undefined;
    }
    default:
      return undefined;
  }
}

function repair(schema: unknown, value: unknown): unknown {
  if (!isObject(schema)) return value;
  const types = typesOf(schema);
  let v = value;
  if (typeof v === 'string' && types.length && !types.some((t) => fits(t, v)))
    for (const type of types) {
      const fixed = fromString(type, v, schema);
      if (fixed !== undefined) {
        v = fixed;
        break;
      }
    }
  if (typeof v === 'string' && Array.isArray(schema.enum) && !schema.enum.includes(v)) {
    const want = v.trim().toLowerCase();
    const match = schema.enum.find((e: unknown) => typeof e === 'string' && e.toLowerCase() === want);
    if (match !== undefined) v = match;
  }
  if (Array.isArray(v) && isObject(schema.items)) {
    const items = v.map((item) => repair(schema.items, item));
    if (items.some((item, i) => item !== (v as unknown[])[i])) v = items;
  } else if (isObject(v) && isObject(schema.properties)) {
    let out: Record<string, any> | null = null;
    for (const [key, sub] of Object.entries(schema.properties)) {
      if (!has(v, key) || v[key] === null) continue;
      const fixed = repair(sub, v[key]);
      if (fixed !== v[key]) (out ||= { ...v })[key] = fixed;
    }
    if (out) v = out;
  }
  return v;
}

/**
 * Input with the near misses that smaller models send repaired before it is checked: a number, array or object
 * written as a string ("5", "[…]", "{…}"), one string where a list of strings is expected, and an enum value in
 * another letter case. Only a value that does not fit is touched, and only into one that does, so a valid call reaches
 * the tool unchanged (the same object). Booleans are never guessed from text: a switch such as graph_rename's `apply`
 * must be sent as true or false. Anything else is left for checkInput to report.
 */
export function coerceInput(schema: unknown, input: unknown): unknown {
  return repair(schema, input);
}

/** The same result this many times in a row gets a nudge appended. */
export const REPEAT_NUDGE = 3;
/** The call after this many identical results is refused with E_LOOP. */
export const REPEAT_STOP = 5;

/** A short fingerprint (FNV-1a and the length), so the guard keeps no copies of large inputs or outputs. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + ':' + text.length;
}

/**
 * Loop guard for one run. A repeat is the same call (key: agent, tool, input and workspace revision) returning the same
 * result again: a model that keeps asking for what it already has. The third identical result gets a nudge, and the
 * call after the fourth does not run. A different result starts the count again, so a page snapshot after a click
 * elsewhere is not a repeat; a workspace change gives a new key, so re-reading a file after an edit is not one either.
 */
export class RepeatGuard {
  private seen = new Map<string, { n: number; last: string }>();

  /**
   * Before a call runs: the E_LOOP text when it must not run again, otherwise ''. A refusal clears the count, so the
   * same call runs again later: state outside the workspace (a CI status, a polled server) may have changed by then.
   */
  before(key: string, name: string): string {
    const id = fingerprint(key);
    const entry = this.seen.get(id);
    if (!entry || entry.n < REPEAT_STOP - 1) return '';
    this.seen.delete(id);
    return `Error [E_LOOP]: ${name} was called ${entry.n + 1} times with these exact arguments and kept returning the same result, so this call did not run. Change your approach: use the results you already have, try other arguments or another tool, or finish with a summary.`;
  }

  /** Returns a function that puts the count for `key` back as it is now: a retried model call discards the calls
   * made since, and the model makes them again as new ones (loop.ts). */
  keep(key: string): () => void {
    const id = fingerprint(key);
    const entry = this.seen.get(id);
    return () => (entry ? this.seen.set(id, entry) : this.seen.delete(id));
  }

  /** After a call: records its result (output or error text) and returns the nudge to append, or ''. */
  after(key: string, result: string): string {
    const id = fingerprint(key);
    const last = fingerprint(result);
    const entry = this.seen.get(id);
    const n = entry && entry.last === last ? entry.n + 1 : 1;
    this.seen.set(id, { n, last });
    return n >= REPEAT_NUDGE
      ? `\n\n[Repeated call: these exact arguments returned the same result ${n} times. Use it, or change the arguments or your approach.]`
      : '';
  }
}

/**
 * The same tools with a shared limit of `max` calls: later calls do not run and return E_LIMIT, which tells the model
 * to answer from what it has. A limit stated only in a prompt is one a small model can ignore. runTool asks `refuse`
 * before a call counts toward the run's step budget, so a call past the limit costs no step; `run` checks the limit
 * too, for callers that run a tool directly. A call is counted when it runs, in the same synchronous step as runTool's
 * `refuse` check, so calls from one response that run side by side cannot slip past the limit together.
 */
export function capTools<T extends { run: (input: any, agent?: any, call?: any) => any; refuse?: () => string }>(tools: T[], max: number): T[] {
  let calls = 0;
  const limit = `Error [E_LIMIT]: The limit of ${max} tool calls is used up, so this call did not run. Answer now from the evidence you have.`;
  return tools.map((tool) => ({
    ...tool,
    refuse: () => (calls >= max ? limit : tool.refuse?.() || ''),
    // The call (its event id) goes through: a subagent the evaluator starts hangs its calls under it. A retried model
    // call gives the calls it discards back (call.undo, loop.ts).
    run: async (input: any, agent?: any, call?: any) => {
      if (++calls > max) throw new Error(limit);
      call?.undo?.(() => calls--);
      return tool.run(input, agent, call);
    },
  }));
}
