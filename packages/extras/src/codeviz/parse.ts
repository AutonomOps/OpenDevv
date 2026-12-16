/**
 * extras/codeviz/parse.ts
 *
 * Per-file facts for CodeViz, extracted locally with fast, language-aware patterns (no model call, no AST library):
 * imports (with the names they bring in), exports, functions with the calls and side effects inside them, classes,
 * React components, hooks, state (useState / useReducer / Zustand / Redux / Context), the components a file renders,
 * HTTP routes it serves, file-level side effects (HTTP, database, file system, storage, environment, LLM calls),
 * lines of code and an approximate cyclomatic complexity.
 * Supported: JavaScript / TypeScript (incl. JSX, Vue and Svelte scripts), Python, Java, Kotlin, C#, Go and Rust.
 */
import type { XFile } from '../files';

export type Effect = 'http' | 'db' | 'fs' | 'storage' | 'env' | 'llm';
export type Lang = 'js' | 'py' | 'java' | 'go' | 'rust' | 'cs' | 'other';

export interface ImportFact {
  spec: string;
  names: string[];
  typeOnly: boolean;
}

export interface FnFact {
  name: string;
  line: number;
  async: boolean;
  exported: boolean;
  calls: string[];
  effects: Effect[];
}

export interface FileFacts {
  path: string;
  lang: Lang;
  loc: number;
  complexity: number;
  imports: ImportFact[];
  exports: string[];
  functions: FnFact[];
  classes: string[];
  components: string[];
  hooks: string[];
  state: { name: string; kind: 'useState' | 'useReducer' | 'store' | 'slice' | 'context' }[];
  renders: string[];
  contexts: { provides: string[]; consumes: string[] };
  stores: { defines: string[]; uses: string[] };
  effects: Effect[];
  routes: string[];
  /** Java / Kotlin / C# package or namespace, Go package name. */
  pkg: string;
  isTest: boolean;
  isCode: boolean;
}

export const langOfPath = (p: string): Lang => {
  const ext = p.slice(p.lastIndexOf('.') + 1).toLowerCase();
  if (/^(m?[jt]sx?|cjs|mts|cts|vue|svelte|astro)$/.test(ext)) return 'js';
  if (ext === 'py') return 'py';
  if (ext === 'java' || ext === 'kt' || ext === 'kts' || ext === 'scala' || ext === 'groovy') return 'java';
  if (ext === 'go') return 'go';
  if (ext === 'rs') return 'rust';
  if (ext === 'cs') return 'cs';
  return 'other';
};

export const isTestPath = (p: string): boolean => /(^|\/)(__tests__|tests?|spec|e2e|cypress|playwright)\/|\.(test|spec|e2e)\.[a-z]+$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$|Tests?\.(java|kt|cs)$/i.test(p);

const EFFECTS: [Effect, RegExp][] = [
  ['http', /\bfetch\s*\(|\baxios\b|\bhttp\.(get|post|request)\b|\bgot\s*\(|\bky\.|XMLHttpRequest|\brequests\.(get|post|put|delete)|\bhttpx\.|RestTemplate|WebClient|HttpClient|http\.NewRequest|reqwest::/],
  ['db', /\b(pool|client|db|knex|prisma|sequelize|mongoose|repository|repo|em|entityManager|jdbcTemplate|cursor|tx|conn)\.(query|execute|find\w*|create|update\w*|delete\w*|insert\w*|save|select|raw|aggregate|transaction)\s*\(|\bquery\s*\(\s*[`'"]\s*(SELECT|INSERT|UPDATE|DELETE|WITH)\b|@Query\b|\.objects\.(filter|get|create|all)\b|\bsession\.(query|add|commit|execute)\b|sql\.Open|sqlx::|diesel::/i],
  ['fs', /\bfs\.(read|write|unlink|mkdir|stat|createReadStream|createWriteStream|promises)|\breadFile(Sync)?\(|\bwriteFile(Sync)?\(|\bopen\([^)]*['"][rwa]b?['"]|Files\.(read|write|lines|newBuffered)|\bos\.(remove|makedirs)|shutil\.|std::fs::|os\.ReadFile|os\.WriteFile/],
  ['storage', /\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|document\.cookie/],
  ['env', /process\.env\b|import\.meta\.env\b|os\.environ|os\.getenv|System\.getenv|@Value\s*\(|os\.Getenv|std::env::var/],
  ['llm', /@anthropic-ai|\banthropic\b|\bopenai\b|messages\.create\s*\(|chat\.completions|generateText\s*\(|streamText\s*\(|ChatOpenAI|ChatAnthropic|langchain/i],
];

export const effectsOf = (text: string): Effect[] => EFFECTS.filter(([, re]) => re.test(text)).map(([e]) => e);

const NOT_CALLS = new Set('if for while switch catch return function typeof sizeof new await yield super this import require export case do else try finally throw delete void in of with elif except def class lambda print len range str int float list dict set tuple isinstance super func go defer make append panic len cap fn match loop Some None Ok Err vec println format assert'.split(' '));

/** Strips comments (keeps line count) so patterns do not match inside them. Strings are kept; they rarely matter. */
function stripComments(text: string, lang: Lang): string {
  if (lang === 'py') return text.replace(/^\s*#[^\n]*/gm, '').replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, (m) => m.replace(/[^\n]/g, ' '));
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, '$1');
}

const lineAt = (text: string, idx: number) => text.slice(0, idx).split('\n').length;

function jsImports(code: string): ImportFact[] {
  const out: ImportFact[] = [];
  const re = /(?:^|[;\n])\s*import\s+(type\s+)?([^'"`;]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|[;\n])\s*import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|[;\n])\s*export\s+(type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s*)?from\s*['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    if (m[3]) {
      const clause = m[2] || '';
      const names: string[] = [];
      const def = /^([A-Za-z_$][\w$]*)/.exec(clause.replace(/^type\s+/, ''));
      if (def && !clause.trim().startsWith('{') && !clause.trim().startsWith('*')) names.push(def[1]);
      const ns = /\*\s*as\s+([A-Za-z_$][\w$]*)/.exec(clause);
      if (ns) names.push(ns[1]);
      const named = /\{([^}]*)\}/.exec(clause);
      if (named) named[1].split(',').map((s) => s.trim().replace(/^type\s+/, '')).filter(Boolean).forEach((s) => names.push((s.split(/\s+as\s+/)[1] || s.split(/\s+as\s+/)[0]).trim()));
      out.push({ spec: m[3], names, typeOnly: !!m[1] });
    } else if (m[4] || m[5] || m[6]) out.push({ spec: (m[4] || m[5] || m[6]) as string, names: [], typeOnly: false });
    else if (m[8]) out.push({ spec: m[8], names: [], typeOnly: !!m[7] });
  }
  return out;
}

function otherImports(code: string, lang: Lang): ImportFact[] {
  const out: ImportFact[] = [];
  let m: RegExpExecArray | null;
  if (lang === 'py') {
    const re = /^\s*from\s+([.\w]+)\s+import\s+\(?([^)\n]+)\)?|^\s*import\s+([\w., ]+)/gm;
    while ((m = re.exec(code))) {
      if (m[1]) out.push({ spec: m[1], names: m[2].split(',').map((s) => s.trim().split(/\s+as\s+/).pop() || '').filter(Boolean), typeOnly: false });
      else m[3].split(',').forEach((s) => { const [mod, alias] = s.trim().split(/\s+as\s+/); if (mod) out.push({ spec: mod, names: [alias || mod.split('.')[0]], typeOnly: false }); });
    }
  } else if (lang === 'java' || lang === 'cs') {
    const re = lang === 'cs' ? /^\s*using\s+(?:static\s+)?([\w.]+)\s*;/gm : /^\s*import\s+(?:static\s+)?([\w.]+(?:\.\*)?)\s*;?/gm;
    while ((m = re.exec(code))) out.push({ spec: m[1], names: [m[1].split('.').pop() || ''], typeOnly: false });
  } else if (lang === 'go') {
    const block = /import\s*\(([\s\S]*?)\)/g;
    while ((m = block.exec(code))) for (const l of m[1].split('\n')) { const q = /(\w+\s+)?"([^"]+)"/.exec(l); if (q) out.push({ spec: q[2], names: [q[1] ? q[1].trim() : q[2].split('/').pop() || ''], typeOnly: false }); }
    const single = /^\s*import\s+(\w+\s+)?"([^"]+)"/gm;
    while ((m = single.exec(code))) out.push({ spec: m[2], names: [m[1] ? m[1].trim() : m[2].split('/').pop() || ''], typeOnly: false });
  } else if (lang === 'rust') {
    const re = /^\s*(?:pub\s+)?use\s+([\w:]+)(?:::\{([^}]*)\})?/gm;
    while ((m = re.exec(code))) out.push({ spec: m[1], names: m[2] ? m[2].split(',').map((s) => s.trim()) : [m[1].split('::').pop() || ''], typeOnly: false });
    const mods = /^\s*(?:pub\s+)?mod\s+(\w+)\s*;/gm;
    while ((m = mods.exec(code))) out.push({ spec: 'self::' + m[1], names: [m[1]], typeOnly: false });
  }
  return out;
}

/** Function definitions with their approximate body (up to the next definition). */
function functionsOf(code: string, lang: Lang): FnFact[] {
  const defs: { name: string; idx: number; async: boolean; exported: boolean }[] = [];
  const push = (name: string, idx: number, isAsync: boolean, exported: boolean) => { if (name && !NOT_CALLS.has(name)) defs.push({ name, idx, async: isAsync, exported }); };
  let m: RegExpExecArray | null;
  if (lang === 'js') {
    const re = /(^|\n)\s*(export\s+(?:default\s+)?)?(async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[<(]|(^|\n)\s*(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=\n]+)?=>|[A-Za-z_$][\w$]*\s*=>)|\n\s+(?:public\s+|private\s+|protected\s+|static\s+|readonly\s+)*(async\s+)?([A-Za-z_$][\w$]*)\s*\([^)\n]*\)\s*(?::\s*[^{\n]+)?\{/g;
    while ((m = re.exec(code))) {
      if (m[4]) push(m[4], m.index, !!m[3], !!m[2]);
      else if (m[7]) push(m[7], m.index, !!m[8], !!m[6]);
      else if (m[10]) push(m[10], m.index, !!m[9], false);
    }
  } else if (lang === 'py') {
    const re = /^([ \t]*)(async\s+)?def\s+([A-Za-z_]\w*)\s*\(/gm;
    while ((m = re.exec(code))) push(m[3], m.index, !!m[2], !m[1] && !m[3].startsWith('_'));
  } else if (lang === 'java' || lang === 'cs') {
    const re = /\n\s*((?:public|private|protected|internal|static|final|abstract|synchronized|override|suspend|async|virtual|open)\s+)*(?:<[^>]+>\s*)?(?:[\w<>[\],.?]+\s+)?(fun\s+)?([A-Za-z_]\w*)\s*\([^)]*\)\s*(?::\s*[\w<>?,. ]+)?\s*(?:throws\s+[\w., ]+)?\s*\{/g;
    while ((m = re.exec(code))) push(m[3], m.index, /async|suspend/.test(m[1] || ''), /public/.test(m[1] || ''));
  } else if (lang === 'go') {
    const re = /\nfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/g;
    while ((m = re.exec('\n' + code))) push(m[1], Math.max(0, m.index - 1), false, /^[A-Z]/.test(m[1]));
  } else if (lang === 'rust') {
    const re = /\n\s*(pub(?:\([^)]*\))?\s+)?(async\s+)?fn\s+([A-Za-z_]\w*)/g;
    while ((m = re.exec('\n' + code))) push(m[3], Math.max(0, m.index - 1), !!m[2], !!m[1]);
  }
  defs.sort((a, b) => a.idx - b.idx);
  return defs.map((d, i) => {
    const body = code.slice(d.idx, i + 1 < defs.length ? defs[i + 1].idx : code.length);
    const calls = new Set<string>();
    const cre = /(?:\.|\b)([A-Za-z_$][\w$]*)\s*\(/g;
    let c: RegExpExecArray | null;
    // Skip the definition's own name at the start of the body.
    const start = body.indexOf('(') + 1;
    const inner = body.slice(start);
    while ((c = cre.exec(inner))) if (!NOT_CALLS.has(c[1]) && c[1] !== d.name && !/^[A-Z][A-Z0-9_]+$/.test(c[1])) calls.add(c[1]);
    return { name: d.name, line: lineAt(code, d.idx + (code[d.idx] === '\n' ? 1 : 0)), async: d.async || /\bawait\b/.test(body.slice(0, 400)), exported: d.exported, calls: [...calls].slice(0, 40), effects: effectsOf(body) };
  });
}

function exportsOf(code: string, lang: Lang, fns: FnFact[]): string[] {
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  if (lang === 'js') {
    const re = /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)|\bexport\s*\{([^}]*)\}|\bexport\s+default\s+([A-Za-z_$][\w$]*)/g;
    while ((m = re.exec(code))) {
      if (m[1]) out.add(m[1]);
      if (m[2]) m[2].split(',').map((s) => s.trim().split(/\s+as\s+/).pop() || '').filter(Boolean).forEach((s) => out.add(s));
      if (m[3]) out.add(m[3]);
    }
    if (/module\.exports\s*=/.test(code)) out.add('module.exports');
  } else fns.filter((f) => f.exported).forEach((f) => out.add(f.name));
  return [...out];
}

/** Facts for one file. */
export function parseFile(f: XFile): FileFacts {
  const lang = langOfPath(f.path);
  const isTest = isTestPath(f.path);
  const raw = f.text || '';
  const isCode = lang !== 'other';
  const code = isCode ? stripComments(raw, lang) : raw;
  const lines = raw.split('\n');
  const loc = lines.filter((l) => l.trim() && !/^\s*(\/\/|#|\*|\/\*)/.test(l)).length;
  const facts: FileFacts = { path: f.path, lang, loc, complexity: 1, imports: [], exports: [], functions: [], classes: [], components: [], hooks: [], state: [], renders: [], contexts: { provides: [], consumes: [] }, stores: { defines: [], uses: [] }, effects: [], routes: [], pkg: '', isTest, isCode };
  if (!isCode) return facts;
  facts.complexity = 1 + (code.match(/\b(if|for|while|case|catch|elif|except|when)\b|&&|\|\||\?\?|\?\s*[^.:\s]/g) || []).length;
  facts.imports = lang === 'js' ? jsImports(code) : otherImports(code, lang);
  facts.functions = functionsOf(code, lang);
  facts.exports = exportsOf(code, lang, facts.functions);
  facts.effects = effectsOf(code);
  let m: RegExpExecArray | null;
  const cls = /\b(?:class|interface|struct|record|enum|trait|object)\s+([A-Z]\w*)/g;
  while ((m = cls.exec(code))) if (!facts.classes.includes(m[1])) facts.classes.push(m[1]);
  const pkg = lang === 'java' ? /^\s*package\s+([\w.]+)/m.exec(code) : lang === 'cs' ? /^\s*namespace\s+([\w.]+)/m.exec(code) : lang === 'go' ? /^\s*package\s+(\w+)/m.exec(code) : null;
  if (pkg) facts.pkg = pkg[1];
  // Routes served by this file.
  const routeRes = [
    /\b(?:app|router|r|server|fastify|api|route)\.(get|post|put|patch|delete|all)\s*\(\s*['"`]([^'"`]+)['"`]/gi,
    /@(Get|Post|Put|Delete|Patch|Request)Mapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?["']([^"']*)["']/g,
    /@(?:app|router|bp|blueprint)\.(get|post|put|delete|patch|route)\s*\(\s*['"]([^'"]+)['"]/g,
    /\.(HandleFunc|GET|POST|PUT|DELETE|Handle)\s*\(\s*"([^"]+)"/g,
  ];
  for (const re of routeRes) while ((m = re.exec(code))) facts.routes.push(`${m[1].toUpperCase().replace(/MAPPING|HANDLEFUNC|HANDLE|ROUTE|REQUEST/, 'ANY')} ${m[2] || '/'}`);
  const next = /(^|\/)app\/(.*)\/route\.[jt]sx?$/.exec(f.path);
  if (next) for (const mm of code.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) facts.routes.push(`${mm[1]} /${next[2].replace(/\([^)]*\)\/?/g, '')}`);
  if (lang === 'js') {
    const jsxFile = /\.(jsx|tsx|vue|svelte|astro)$/.test(f.path) || /<[A-Za-z][\w.]*[\s/>]/.test(code) && /return\s*\(?\s*</.test(code);
    if (jsxFile) {
      for (const fn of facts.functions) if (/^[A-Z]/.test(fn.name)) facts.components.push(fn.name);
      const tags = new Set<string>();
      const tre = /<([A-Z][\w]*(?:\.[A-Z]?\w+)?)[\s/>]/g;
      while ((m = tre.exec(code))) tags.add(m[1]);
      facts.renders = [...tags].filter((t) => !facts.components.includes(t));
      for (const t of tags) if (/\.Provider$/.test(t)) facts.contexts.provides.push(t.replace(/\.Provider$/, ''));
    }
    const hooks = new Set<string>();
    const hre = /\b(use[A-Z]\w*)\s*\(/g;
    while ((m = hre.exec(code))) hooks.add(m[1]);
    facts.hooks = [...hooks];
    const st = /\bconst\s*\[\s*([A-Za-z_$][\w$]*)\s*,\s*set\w*\s*\]\s*=\s*(?:React\.)?useState\b/g;
    while ((m = st.exec(code))) facts.state.push({ name: m[1], kind: 'useState' });
    const red = /\bconst\s*\[\s*([A-Za-z_$][\w$]*)\s*,\s*\w+\s*\]\s*=\s*(?:React\.)?useReducer\b/g;
    while ((m = red.exec(code))) facts.state.push({ name: m[1], kind: 'useReducer' });
    const store = /\b(?:export\s+)?const\s+(use[A-Z]\w*)\s*=\s*create\s*(?:<[^>]*>)?\s*\(/g;
    while ((m = store.exec(code))) { facts.stores.defines.push(m[1]); facts.state.push({ name: m[1], kind: 'store' }); }
    const slice = /createSlice\s*\(\s*\{\s*name\s*:\s*['"]([^'"]+)['"]/g;
    while ((m = slice.exec(code))) { facts.stores.defines.push(m[1] + 'Slice'); facts.state.push({ name: m[1], kind: 'slice' }); }
    const ctx = /\b(?:export\s+)?const\s+([A-Z]\w*)\s*=\s*(?:React\.)?createContext\b/g;
    while ((m = ctx.exec(code))) { facts.contexts.provides.push(m[1]); facts.state.push({ name: m[1], kind: 'context' }); }
    const use = /\buseContext\s*\(\s*([A-Z]\w*)\s*\)/g;
    while ((m = use.exec(code))) facts.contexts.consumes.push(m[1]);
    facts.stores.uses = facts.hooks.filter((h) => /Store$|^useSelector$|^useAppSelector$|^useAtom$|^useRecoil/.test(h) && !facts.stores.defines.includes(h));
  }
  return facts;
}
