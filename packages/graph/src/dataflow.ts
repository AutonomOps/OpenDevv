/**
 * opendevv-graph/dataflow.ts
 *
 * Statement-level data flow: follows untrusted input from where it enters (a source) to where it can do harm (a
 * sink), statement by statement and across function calls, and keeps every step as file:line for the reader.
 *
 * How it reads code (no parser, so it is fast on any language the graph indexes):
 *   1. code(): each line with string contents blanked and comments removed, but interpolations kept, because they
 *      are code: `${x}` (JS templates, Kotlin, Dart, PHP), f"{x}" (Python), $"{x}" (C#), "#{x}" (Ruby), "\(x)"
 *      (Swift) and "$x" (Kotlin, Dart). Names inside plain strings never count as reads.
 *   2. statements(): logical statements. A statement continues while parentheses, brackets or an object literal
 *      are open, while a line ends with an operator, or while the next line starts with `.`, `?.`, `+`, `&&`, `||`,
 *      `??`, `?` or `:` (Prettier-wrapped calls and chains). `;` ends a statement, and a block `{ … }` (function
 *      bodies, callbacks, if / for bodies) starts a new level, so inline route handlers are read statement by
 *      statement too.
 *   3. A def-use table per function: an assignment taints its targets when the right-hand side reads a source or a
 *      tainted variable (including fields: body.user.email); `obj.field = tainted` taints obj; compound assignment
 *      keeps taint; a sanitizer clears it, and so does reassignment from clean data.
 *   4. Calls pass taint into the callee's parameter at the same position (up to `depth` hops, each callee and
 *      parameter once); a function that returns a source taints whatever its callers assign it to (computed once,
 *      without calling context, so one tainted call never taints every caller).
 *   5. Sinks look at the argument that matters: the query text of a SQL call (parameterised values in later
 *      arguments are safe), the command of exec / os.system, the URL of fetch / requests, the path of file
 *      calls, the target of a redirect, the right-hand side of innerHTML.
 *   6. Route handlers (Route → HANDLES in the graph) get their parameters seeded as untrusted, except response
 *      objects and numeric parameters; so do parameters typed as a request (Request, http.Request, Query<…>).
 *   7. A module pass reads each file's top level too, for inline handlers and scripts.
 *
 * traceVariable() follows one variable forward from a statement. dataFlowAsTaint() adapts flows to the
 * TaintFinding shape the security widgets use. Limits: values kept in containers and aliases through objects are
 * followed only by name, and dynamic calls are not resolved.
 */
import type { CodeGraph } from './indexer';
import type { Knowledge } from './knowledge';
import type { GraphNode } from './types';
import type { TaintFinding } from './security';

export interface FlowStep {
  file: string;
  line: number;
  text: string;
  note: string;
}
export interface DataFlow {
  id: string;
  rule: string;
  severity: 'high' | 'medium';
  symbol: string;
  symbolName: string;
  file: string;
  steps: FlowStep[];
}

/* ───────────── languages ───────────── */

type Lang = 'js' | 'py' | 'go' | 'java' | 'cs' | 'php' | 'rb' | 'rs' | 'kt' | 'swift' | 'other';
function langOf(path: string): Lang {
  const e = (path.match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || '';
  if (/^(m?[jt]sx?|cjs|mts|cts|vue|svelte|astro)$/.test(e)) return 'js';
  if (/^(py|pyi)$/.test(e)) return 'py';
  if (e === 'go') return 'go';
  if (/^(java|scala|groovy)$/.test(e)) return 'java';
  if (e === 'cs') return 'cs';
  if (e === 'php') return 'php';
  if (/^(rb|cr)$/.test(e)) return 'rb';
  if (e === 'rs') return 'rs';
  if (/^(kt|kts|dart)$/.test(e)) return 'kt';
  if (e === 'swift') return 'swift';
  return 'other';
}

/* ───────────── rules ───────────── */

/** Where untrusted data enters (matched on code with strings blanked). */
const SOURCES: [RegExp, string][] = [
  [/\b(req|request|ctx\.request)\.(body|query|params|headers|cookies|files?|ip|hostname|originalUrl|url)\b/, 'HTTP request'],
  [/\b(req|request)\.(get|header|param|cookie)\s*\(/, 'HTTP request'],
  [/\bctx\.(query|params|cookies\.get|headers|request\.(body|query|headers))\b/, 'HTTP request'],
  [/\bc\.req\.(query|param|json|header|parseBody|formData|text)\s*\(/, 'HTTP request'],
  [/\b(req|request)\.(json|formData|text|arrayBuffer)\s*\(/, 'HTTP request body'],
  [/\b(event|evt)\.(body|queryStringParameters|pathParameters|headers|multiValueQueryStringParameters)\b|\bevent\[\s*['"]/, 'serverless event'],
  [/\brequest\.(input|qs|all|only|except|query|post|cookie|header)\s*\(/, 'HTTP request'],
  [/\brequest\.(args|form|json|values|data|files|cookies|headers|GET|POST|FILES|COOKIES|body|query_params|path_params|META)\b/, 'HTTP request'],
  [/\b(r|req)\.(FormValue|PostFormValue|URL\.Query|Header\.Get|Cookie)\s*\(|\b(r|req)\.(Form|PostForm|Body|URL\.RawQuery)\b|\bmux\.Vars\s*\(/, 'HTTP request'],
  [/\bc\.(Param|Query|DefaultQuery|PostForm|GetHeader|Cookie|FormValue|QueryParam)\s*\(/, 'HTTP request'],
  [/\brequest\.(getParameter|getHeader|getQueryString|getInputStream|getReader|getCookies|getPathInfo|getRequestURI)\s*\(/, 'HTTP request'],
  [/\$_(GET|POST|REQUEST|COOKIE|FILES|SERVER)\b|\$request->(input|get|query|post|all|json|cookie|header)\s*\(|php:\/\/input/, 'HTTP request'],
  [/\bparams\[|\bparams\.(require|permit|fetch)\b|\bcookies\[|\brequest\.(raw_post_data|query_string)\b/, 'HTTP request'],
  [/\bRequest\.(Query|Form|Headers|Cookies|Body|RouteValues)\b/, 'HTTP request'],
  [/\bprocess\.argv\b|\bsys\.argv\b|\bos\.Args\b|\bARGV\b|\bstd::env::args\s*\(/, 'command line'],
  [/\b(location\.(search|hash|href|pathname)|document\.(cookie|referrer|URL|location)|window\.name)\b/, 'URL / cookie'],
  [/\bURLSearchParams\b|\bsearchParams\.get\s*\(|\buse(SearchParams|Params)\s*\(|\brouter\.query\b/, 'URL query'],
  [/(^|[^.\w])input\s*\(|\braw_input\s*\(|\bgets\b|\bScanner\s*\(\s*System\.in|\breadline\s*\(/, 'user input'],
  [/\b(event|e|evt)\.(data|target\.value|currentTarget\.value)\b/, 'DOM event'],
];

interface Sink {
  re: RegExp;
  label: string;
  sev: 'high' | 'medium';
  /** Which argument carries the danger: an index, 'last', 'rhs' (assignment), or 'any'. */
  arg: number | 'last' | 'rhs' | 'any';
  only?: Lang[];
}
const SQL_RECV = '(?:db|conn|connection|cursor|cur|pool|client|knex|sequelize|prisma|tx|trx|session|em|entityManager|manager|stmt|statement|database|sql|pg|mysql|sqlite|repo|repository|queryRunner|dataSource|\\$pdo|\\$db|\\$conn|\\$wpdb|DB|Db)';
const SINKS: Sink[] = [
  { re: /(^|[^\w.])(eval|execScript)\s*\(|\bnew\s+Function\s*\(|\bvm\.runIn\w*Context\s*\(|\bsetTimeout\s*\(\s*(?=[^\s(])/, label: 'code execution', sev: 'high', arg: 0 },
  { re: /\b(child_process\.)?(exec|execSync)\s*\((?!\s*\))/, label: 'command execution', sev: 'high', arg: 0, only: ['js', 'other'] },
  { re: /\b(spawn|spawnSync|execFile|execFileSync)\s*\(/, label: 'command execution', sev: 'high', arg: 'any', only: ['js'] },
  { re: /\bos\.(system|popen)\s*\(|\bsubprocess\.\w+\s*\((?=.*shell\s*=\s*True)|\bcommands\.getoutput\s*\(/, label: 'command execution', sev: 'high', arg: 0, only: ['py'] },
  { re: /\bexec\.Command(Context)?\s*\(/, label: 'command execution', sev: 'high', arg: 'any', only: ['go'] },
  { re: /\bRuntime\.getRuntime\(\)\.exec\s*\(|\bnew\s+ProcessBuilder\s*\(/, label: 'command execution', sev: 'high', arg: 'any', only: ['java', 'kt'] },
  { re: /\b(shell_exec|system|passthru|proc_open|popen|exec)\s*\(/, label: 'command execution', sev: 'high', arg: 0, only: ['php'] },
  { re: /`[^`]*#\{|\b(system|exec|spawn|%x)\s*\(|\bOpen3\.\w+\s*\(/, label: 'command execution', sev: 'high', arg: 'any', only: ['rb'] },
  { re: /\bProcess\.Start\s*\(/, label: 'command execution', sev: 'high', arg: 'any', only: ['cs'] },
  { re: /\bCommand::new\s*\(/, label: 'command execution', sev: 'high', arg: 'any', only: ['rs'] },
  { re: new RegExp(`\\b${SQL_RECV}\\b[\\w.$>-]*?(\\.|->)(query|raw|rawQuery|execute|executemany|executescript|exec|unsafe|queryRaw|executeRaw|\\$queryRawUnsafe|\\$executeRawUnsafe|executeQuery|executeUpdate|prepareStatement|prepare|createQuery|createNativeQuery|Query|QueryRow|QueryContext|QueryRowContext|Exec|ExecContext|Raw|get_results|get_row|get_var)\\s*\\(`), label: 'SQL built from strings', sev: 'high', arg: 0 },
  { re: /(\.|\b)(query|execute|raw|rawQuery|sql|find_by_sql|where|order|from_sql|extra)\s*\(\s*(f["']|["'`][^"'`]*(\$\{|#\{|\{\w))/, label: 'SQL built from strings', sev: 'high', arg: 0 },
  { re: /\b(mysqli_query|pg_query|sqlsrv_query|mysql_query)\s*\(/, label: 'SQL built from strings', sev: 'high', arg: 'last', only: ['php'] },
  { re: /\.(innerHTML|outerHTML)\s*\+?=(?!=)/, label: 'HTML injection (XSS)', sev: 'high', arg: 'rhs' },
  { re: /\bdangerouslySetInnerHTML\b|\bv-html\s*=/, label: 'HTML injection (XSS)', sev: 'high', arg: 'any' },
  { re: /\bdocument\.(write|writeln)\s*\(|\$\([^)]*\)\.(html|append|prepend)\s*\(/, label: 'HTML injection (XSS)', sev: 'high', arg: 0 },
  { re: /\binsertAdjacentHTML\s*\(/, label: 'HTML injection (XSS)', sev: 'high', arg: 1 },
  { re: /\b(mark_safe|Markup|render_template_string|template\.HTML|raw|html_safe)\s*\(/, label: 'HTML / template injection', sev: 'high', arg: 0 },
  { re: /\b(pickle|cPickle|marshal)\.loads?\s*\(|\byaml\.(load|unsafe_load)\s*\((?!.*SafeLoader)|\bunserialize\s*\(|\bMarshal\.load\s*\(|\bObjectInputStream\s*\(/, label: 'unsafe deserialization', sev: 'high', arg: 0 },
  { re: /\b(fs\.)?(readFile|readFileSync|createReadStream|createWriteStream|writeFile|writeFileSync|appendFile|unlink|unlinkSync|rm|rmSync|readdir|readdirSync)\s*\(|\bres\.(sendFile|download)\s*\(|\bos\.(remove|unlink|Open|ReadFile|WriteFile)\s*\(|\bioutil\.(ReadFile|WriteFile)\s*\(|\bFile\.(open|read|write|delete)\s*\(|\bnew\s+File\s*\(|\bPaths\.get\s*\(|\bsend_file\s*\(|\bfile_get_contents\s*\(|\bfopen\s*\(|(^|[^.\w])open\s*\(/, label: 'file path', sev: 'medium', arg: 0 },
  { re: /(^|[^.\w])(fetch|axios|got|ky|superagent|\$fetch)\s*\(|\baxios\.(get|post|put|patch|delete|head|request)\s*\(|\bhttps?\.(get|request)\s*\(|\brequests\.(get|post|put|patch|delete|head|request)\s*\(|\bhttpx\.(get|post|put|patch|delete|request)\s*\(|\burllib\.request\.urlopen\s*\(|\bhttp\.(Get|Post|NewRequest)\s*\(|\bcurl_init\s*\(|\bHttpClient\b.*\.(GetAsync|PostAsync|SendAsync)\s*\(/, label: 'outbound request (SSRF)', sev: 'medium', arg: 0 },
  { re: /\bres\.redirect\s*\(|\bredirect\s*\(|\bRedirect(Result|ToAction)?\s*\(|\bhttp\.Redirect\s*\(/, label: 'open redirect', sev: 'medium', arg: 'any' },
  { re: /\b(window\.)?location(\.href)?\s*=(?!=)/, label: 'open redirect', sev: 'medium', arg: 'rhs', only: ['js'] },
  { re: /\blocation\.(assign|replace)\s*\(|\bwindow\.open\s*\(/, label: 'open redirect', sev: 'medium', arg: 0, only: ['js'] },
  { re: /\bnew\s+RegExp\s*\(|\bre\.compile\s*\(|\bregexp\.(Compile|MustCompile)\s*\(/, label: 'regular expression from input (ReDoS)', sev: 'medium', arg: 0 },
];

/** Calls that make data safe for the sink it is about to reach. */
const SANITIZE = [
  /\b(parseInt|parseFloat|Number|Boolean|BigInt|encodeURIComponent|encodeURI|escapeHtml|escapeHTML|escape|sanitize\w*|purify|xss|int|float|bool|uuid\.validate|isUUID|isEmail|isNumeric|isInt)\s*\(/,
  /\bDOMPurify\.sanitize\s*\(|\bvalidator\.\w+\s*\(|\bpath\.basename\s*\(|\bshlex\.quote\s*\(|\bshellescape\b|\bescapeshellarg\s*\(|\bhtml\.escape\s*\(|\bbleach\.clean\s*\(|\bmarkupsafe\.escape\s*\(|\bhtmlspecialchars\s*\(|\bhtmlentities\s*\(|\bstrip_tags\s*\(|\bintval\s*\(|\bfilter_var\s*\(|\bmysqli_real_escape_string\s*\(|\bInteger\.parseInt\s*\(|\bLong\.parseLong\s*\(|\bstrconv\.(Atoi|ParseInt|ParseFloat|ParseBool)\s*\(|\bCGI\.escapeHTML\s*\(|\bERB::Util\.\w+\s*\(|\bsecure_filename\s*\(/,
  /\b\w*(schema|Schema|validator|Validator|dto|Dto|serializer|Serializer|form|Form)\w*\.(parse|safeParse|validate|validateSync|cast|is_valid|validated_data|cleaned_data)\b/,
];
const sanitized = (s: string): boolean => SANITIZE.some((r) => r.test(s));
const source = (s: string): [RegExp, string] | null => SOURCES.find((r) => r[0].test(s)) || null;

/* ───────────── text helpers ───────────── */

/** Interpolation openers inside a string, by language. */
function interp(lang: Lang, quote: string, prefix: string): { open: string; close: string }[] {
  const out: { open: string; close: string }[] = [];
  if (lang === 'js' && quote === '`') out.push({ open: '${', close: '}' });
  if (lang === 'py' && /[fF]/.test(prefix)) out.push({ open: '{', close: '}' });
  if (lang === 'cs' && prefix.includes('$')) out.push({ open: '{', close: '}' });
  if (lang === 'rb' && quote === '"') out.push({ open: '#{', close: '}' });
  if ((lang === 'kt' || lang === 'php') && quote === '"') out.push({ open: '${', close: '}' }, { open: '{$', close: '}' });
  if (lang === 'swift' && quote === '"') out.push({ open: '\\(', close: ')' });
  return out;
}

/** One line as code: string contents blanked (interpolations kept), comments removed. `st.block`: inside /* … *\/. */
export function codeOf(line: string, lang: Lang, st: { block: boolean } = { block: false }): string {
  const hash = lang === 'py' || lang === 'rb' || lang === 'php';
  const slash = lang !== 'py' && lang !== 'rb';
  let out = '';
  let i = 0;
  const n = line.length;
  while (i < n) {
    if (st.block) {
      const end = line.indexOf('*/', i);
      if (end < 0) return out;
      out += ' '.repeat(end + 2 - i);
      i = end + 2;
      st.block = false;
      continue;
    }
    const ch = line[i];
    if (slash && ch === '/' && line[i + 1] === '/') return out;
    if (slash && ch === '/' && line[i + 1] === '*') {
      st.block = true;
      i += 2;
      out += '  ';
      continue;
    }
    if (hash && ch === '#' && !(lang === 'rb' && line[i + 1] === '{') && !(lang === 'php' && line[i + 1] === '[')) return out;
    if (ch === "'" && (lang === 'rs' || lang === 'go' || lang === 'java' || lang === 'cs' || lang === 'kt' || lang === 'swift')) {
      const lit = /^'(\\.|[^\\'])'/.exec(line.slice(i));
      out += lit ? "' '".padEnd(lit[0].length, ' ') : ch;
      i += lit ? lit[0].length : 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const triple = ch !== '`' && line.startsWith(ch.repeat(3), i);
      const q = triple ? ch.repeat(3) : ch;
      const prefix = (/[A-Za-z$@]{1,2}$/.exec(line.slice(Math.max(0, i - 2), i)) || [''])[0];
      const holes = interp(lang, ch, prefix);
      out += q;
      i += q.length;
      while (i < n) {
        if (line[i] === '\\' && !(lang === 'swift' && line[i + 1] === '(')) {
          out += '  ';
          i += 2;
          continue;
        }
        if (line.startsWith(q, i)) {
          out += q;
          i += q.length;
          break;
        }
        const h = holes.find((x) => line.startsWith(x.open, i) && !(x.open === '{' && line[i + 1] === '{'));
        if (h) {
          // keep the interpolated expression (nested brackets counted)
          let depth = 1;
          let j = i + h.open.length;
          out += h.open;
          while (j < n && depth) {
            const c = line[j];
            if (c === h.open[h.open.length - 1] && h.open !== '{$') depth++;
            else if (c === h.close) depth--;
            out += c;
            j++;
          }
          i = j;
          continue;
        }
        if ((lang === 'kt' || lang === 'php') && ch === '"' && line[i] === '$' && /[A-Za-z_]/.test(line[i + 1] || '')) {
          const m = /^\$[A-Za-z_]\w*/.exec(line.slice(i))!;
          out += (lang === 'php' ? m[0] : ' ' + m[0].slice(1));
          i += m[0].length;
          continue;
        }
        out += ' ';
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

interface Stmt {
  line: number;
  code: string;
  raw: string;
}

/**
 * Logical statements of lines[from..to) (0-based), as described at the top. Line numbers are 1-based.
 */
function statements(lines: string[], from: number, to: number, lang: Lang): Stmt[] {
  const out: Stmt[] = [];
  const st = { block: false };
  const stack: { lit: boolean; depth: number }[] = [];
  let depth = 0;
  let cur: { line: number; code: string; first: number; last: number } | null = null;
  const flush = (): void => {
    if (cur && cur.code.trim()) out.push({ line: cur.line, code: cur.code.trim(), raw: lines.slice(cur.first, cur.last + 1).map((l) => l.trim()).join(' ').slice(0, 220) });
    cur = null;
  };
  const CONT_END = lang === 'py' ? /(\\|,)\s*$/ : /(\+|-|\*|\/|%|=|&&|\|\||\?\?|\?|\.|,|=>|\\)\s*$/;
  const CONT_START = /^\s*(\.(?!\.\.)|\?\.|\+|&&|\|\||\?\?|\?(?!\?)|:(?!:))/;
  for (let i = from; i < to; i++) {
    const c = codeOf(lines[i] || '', lang, st);
    if (!c.trim()) {
      if (cur && depth === 0) flush();
      continue;
    }
    let k = 0;
    while (k < c.length) {
      if (!cur) cur = { line: i + 1, code: '', first: i, last: i };
      cur.last = i;
      const ch = c[k];
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      else if (ch === '{') {
        const before = cur.code.trimEnd();
        const lit = depth > 0 && !/=>\s*$/.test(before) ? !/\)\s*$/.test(before) : /(=|\(|,|:|\[|\?|\breturn|\byield|\bexport\s+default)\s*$/.test(before) && !/=>\s*$/.test(before);
        if (lit) {
          stack.push({ lit: true, depth });
          depth++;
        } else {
          // a block: the header is one statement, the body starts a new level
          cur.code += '{';
          flush();
          stack.push({ lit: false, depth });
          depth = 0;
          k++;
          continue;
        }
      } else if (ch === '}') {
        const top = stack.pop();
        if (top && !top.lit) {
          flush();
          depth = top.depth;
          k++;
          continue;
        }
        depth = Math.max(0, depth - 1);
      } else if (ch === ';' && depth === 0) {
        flush();
        k++;
        continue;
      }
      cur.code += ch;
      k++;
    }
    if (cur && depth === 0) {
      const next = (() => {
        for (let j = i + 1; j < Math.min(to, i + 4); j++) if ((lines[j] || '').trim()) return codeOf(lines[j], lang, { block: st.block });
        return '';
      })();
      const joined = cur.last - cur.first;
      if (joined >= 14 || (!CONT_END.test(cur.code) && !CONT_START.test(next))) flush();
      else cur.code += ' ';
    } else if (cur) cur.code += ' ';
  }
  flush();
  return out;
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RE = new Map<string, RegExp>();
/** Does the text read variable `v` (v, v.field, v[...]) and not another object's member named v? */
function reads(text: string, v: string): boolean {
  let r = RE.get(v);
  if (!r) RE.set(v, (r = new RegExp(`(^|[^\\w$.])${esc(v)}(?![\\w$])`)));
  return r.test(text);
}

const TYPEPRE = '(?:[A-Za-z_][\\w.]*(?:<[^=;]*?>)?(?:\\[\\])?\\??\\s+)?';
const DECL = new RegExp(`^\\s*(?:export\\s+)?(?:(?:const|let|var|final|val|auto|my|mut|readonly|static|private|public|protected)\\s+)*${TYPEPRE}(\\{[^}]*\\}|\\[[^\\]]*\\]|\\(?[A-Za-z_$][\\w$]*(?:\\s*,\\s*[A-Za-z_$][\\w$]*)*\\)?)\\s*(?::\\s*[\\w<>[\\]|.?, ]+)?\\s*(\\+=|-=|\\|\\|=|\\?\\?=|\\.=|:=|=)(?!=)\\s*(.+)$`);
const FIELD = /^\s*(?:this\.|self\.|\$this->)?([A-Za-z_$][\w$]*)(?:\.|->|\[)[\w$.[\]'"\->]*\s*=(?!=)\s*(.+)$/;
const KEYWORD = /^\s*(if|else|for|foreach|while|switch|case|return|throw|catch|function|func|fn|def|class|struct|impl|import|from|export\s+(default|function|class)|elif|with|try|when|match)\b/;

/** Variables an assignment defines, its right-hand side, and whether it keeps earlier taint. */
function assignment(code: string): { names: string[]; rhs: string; compound: boolean } | null {
  if (KEYWORD.test(code)) return null;
  const f = code.match(FIELD);
  if (f && !/^\s*(const|let|var|val)\b/.test(code)) return { names: [f[1]], rhs: f[2], compound: true };
  const m = code.match(DECL);
  if (!m) return null;
  const names = m[1]
    .replace(/^[{[(]|[}\])]$/g, '')
    .split(',')
    .map((p) => p.trim().replace(/^\.\.\./, ''))
    .map((p) => (p.includes(':') ? p.split(':').pop()! : p).replace(/=.*$/, '').trim())
    .filter((p) => /^[A-Za-z_$][\w$]*$/.test(p));
  return names.length ? { names, rhs: m[3], compound: m[2] !== '=' && m[2] !== ':=' } : null;
}

/** Top-level comma-separated arguments of the call whose "(" is at index `at`. */
function args(code: string, at: number): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = at; i < code.length; i++) {
    const ch = code[i];
    if (ch === '(' || ch === '[' || ch === '{') {
      if (depth++ === 0 && ch === '(') continue;
    } else if (ch === ')' || ch === ']' || ch === '}') {
      if (--depth === 0) {
        out.push(cur);
        return out.map((s) => s.trim()).filter((s, k, a) => s || k < a.length - 1);
      }
    } else if (ch === ',' && depth === 1) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim());
}

/** Parameters of a signature as { name, type }; `name` is the function's own name (to skip a Go receiver). */
function paramsOf(sig: string, name: string, lang: Lang): { name: string; type: string }[] {
  let at = sig.indexOf(name + '(');
  at = at >= 0 ? at + name.length : sig.indexOf('(');
  if (at < 0) return [];
  return args(sig, at)
    .map((chunk) => {
      const c = chunk.replace(/@\w+(\([^)]*\))?\s*/g, (a) => (/Request(Param|Body|Header)|PathVariable|From(Query|Body|Route|Form)/.test(a) ? '§' : '')).trim();
      const flagged = c.includes('§');
      const s = c.replace(/§/g, '').replace(/=.*$/, '').trim();
      let nm = '';
      let ty = '';
      if (s.includes(':') && lang !== 'go') {
        nm = s.split(':')[0];
        ty = s.slice(s.indexOf(':') + 1);
      } else {
        const toks = s.split(/\s+/).filter(Boolean);
        if (lang === 'go') {
          nm = toks[0] || '';
          ty = toks.slice(1).join(' ');
        } else {
          nm = toks[toks.length - 1] || '';
          ty = toks.slice(0, -1).join(' ');
        }
      }
      nm = nm.replace(/^(\.\.\.|\*+|&+|mut\s+)/, '').replace(/[?!]$/, '').trim();
      return { name: nm, type: (flagged ? 'RequestParam ' : '') + ty.trim() };
    })
    .filter((p) => /^[A-Za-z_$][\w$]*$/.test(p.name) && p.name !== 'self' && p.name !== 'cls' && p.name !== 'this');
}
const NOT_INPUT = /^(res|resp|response|next|reply|h|w|rw|writer|ctx|context|_|done|cb|callback|logger|log|db|app|server|io|socket)$/;
const NUMERIC = /\b(int|i8|i16|i32|i64|u8|u16|u32|u64|usize|isize|long|Long|Integer|short|float|double|Double|Float|number|bool|boolean|Boolean|uuid|UUID|Uuid|ObjectId|Date|datetime)\b/;
const REQUEST_TYPE = /\b(Request|HttpRequest|HttpServletRequest|IncomingMessage|NextRequest|FastifyRequest|ServerRequest|ServerRequestInterface|http\.Request|Query<|Json<|Path<|Form<|Multipart|UploadFile|FormData|RequestParam)\b/;

const isFn = (n: GraphNode): boolean => !!n.line && !!n.end && n.kind !== 'File' && n.kind !== 'Folder' && n.kind !== 'Class' && n.kind !== 'Interface' && n.kind !== 'Route';

/* ───────────── analysis ───────────── */

interface Unit {
  id: string;
  name: string;
  file: string;
  line: number;
  end: number;
  sig: string;
}
interface Ctx {
  g: CodeGraph;
  k: Knowledge;
  flows: DataFlow[];
  ids: Set<string>;
  seen: Set<string>;
  /** Functions that return a source, whatever their arguments (computed without calling context). */
  ret: Map<string, FlowStep[]>;
  record: boolean;
  trace: FlowStep[] | null;
  max: number;
  stmts: Map<string, Stmt[]>;
}

/** Statements of a unit (cached per unit). */
function stmtsOf(c: Ctx, u: Unit): Stmt[] {
  let s = c.stmts.get(u.id);
  if (!s) {
    const t = c.k.texts.get(u.file);
    s = t ? statements(t.split('\n'), u.line - 1, u.end, langOf(u.file)) : [];
    c.stmts.set(u.id, s);
  }
  return s;
}

/** The sink a statement reaches with tainted data, if any. */
function sinkHit(stmt: string, lang: Lang, tainted: (s: string) => string | null): { sink: Sink; via: string } | null {
  for (const s of SINKS) {
    if (s.only && !s.only.includes(lang)) continue;
    const m = s.re.exec(stmt);
    if (!m) continue;
    let part = stmt;
    if (s.arg === 'rhs') part = stmt.slice(m.index + m[0].length);
    else if (s.arg !== 'any') {
      const open = stmt.indexOf('(', m.index + Math.max(0, m[0].length - 1));
      const a = open >= 0 ? args(stmt, open) : [];
      part = s.arg === 'last' ? a[a.length - 1] || '' : a[s.arg] || '';
    }
    if (!part || sanitized(part)) continue;
    const via = tainted(part);
    if (via) return { sink: s, via };
  }
  return null;
}

/** Reads one unit with the given tainted variables (callers' arguments, seeded parameters or a traced variable). */
function analyse(c: Ctx, u: Unit, seeds: Map<string, FlowStep[]>, depth: number, fromLine = 0): void {
  const lang = langOf(u.file);
  const t = new Map(seeds);
  const callees = (c.g.out.get(u.id) || []).filter((e) => e.type === 'CALLS').map((e) => c.g.nodes.get(e.to)).filter((x): x is GraphNode => !!x && isFn(x));
  for (const s of stmtsOf(c, u)) {
    if (c.flows.length >= c.max) return;
    if (s.line < fromLine) continue;
    const step = (note: string): FlowStep => ({ file: u.file, line: s.line, text: s.raw.slice(0, 160), note });
    const code = s.code;
    const asg = assignment(code);
    const rhs = asg ? asg.rhs : code;
    const src = source(rhs);
    // the most recently tainted variable the statement reads (its chain is the most specific)
    const readOf = (part: string, skip: string[] = []): string | null => [...t.keys()].reverse().find((v) => !skip.includes(v) && reads(part, v)) || null;
    const used = readOf(rhs);
    let viaRet: FlowStep[] | null = null;
    for (const cal of callees) {
      const tail = cal.name.split('.').pop() as string;
      if (c.ret.has(cal.id) && new RegExp(`(^|[^\\w$])${esc(tail)}\\s*\\(`).test(rhs)) viaRet = [...c.ret.get(cal.id)!, step(`value returned by ${cal.name}()`)];
    }
    if (asg) {
      if ((src || used || viaRet) && !sanitized(rhs)) {
        const chain = src ? [step(`source: ${src[1]}`)] : used ? [...t.get(used)!, step(`${asg.names.join(', ')} ← ${used}`)] : viaRet!;
        for (const v of asg.names) t.set(v, chain);
        if (c.trace && (used || viaRet)) c.trace.push(step(`copied into ${asg.names.join(', ')}`));
      } else if (!asg.compound) {
        for (const v of asg.names) {
          if (t.has(v) && c.trace) c.trace.push(step(sanitized(rhs) ? `${v} sanitized here` : `${v} overwritten with clean data`));
          t.delete(v);
        }
      }
    }
    // returns: in the context-free pass only, a function whose return value is a source taints its callers
    if (!c.record && /^\s*return\b/.test(code) && src && !sanitized(code) && !c.ret.has(u.id)) c.ret.set(u.id, [step(`returns ${src[1]}`)]);
    if (c.trace && /^\s*return\b/.test(code) && readOf(code)) c.trace.push(step('returned to the caller'));
    // sinks: the argument that matters carries a tainted variable or reads a source directly
    const skip = asg && !asg.compound ? asg.names : [];
    const hit = sinkHit(code, lang, (part) => {
      const v = readOf(part, skip);
      if (v) return v;
      const s2 = source(part);
      return s2 ? `#${s2[1]}` : null;
    });
    if (hit) {
      const direct = hit.via.startsWith('#');
      const chain = [...(direct ? [step(`source: ${hit.via.slice(1)}`)] : t.get(hit.via) || []), step(`sink: ${hit.sink.label}`)];
      if (c.trace) c.trace.push(step(`reaches ${hit.sink.label}`));
      if (c.record) {
        const id = `${chain[0].file}:${chain[0].line}>${u.file}:${s.line}`;
        if (!c.ids.has(id)) {
          c.ids.add(id);
          const origin = chain[0].note.replace(/^source: /, '').replace(/^value returned by .*/, 'returned value').replace(/^route parameter .*/, 'route parameter');
          c.flows.push({ id, rule: `${origin} → ${hit.sink.label}`, severity: hit.sink.sev, symbol: u.id, symbolName: u.name, file: u.file, steps: chain });
        }
      }
    }
    // calls: taint flows into the callee's parameter at the same position
    if (depth > 0 && t.size + (src ? 1 : 0) > 0)
      for (const cal of callees) {
        const tail = cal.name.split('.').pop() as string;
        const m = new RegExp(`(^|[^\\w$])${esc(tail)}\\s*\\(`).exec(code);
        if (!m) continue;
        const ps = paramsOf(cal.sig || '', tail, langOf(cal.file));
        args(code, m.index + m[0].length - 1).forEach((a, k) => {
          const v = readOf(a);
          const s2 = !v ? source(a) : null;
          if ((!v && !s2) || !ps[k] || sanitized(a)) return;
          const key = `${cal.id}#${k}`;
          if (c.seen.has(key)) return;
          c.seen.add(key);
          const chain = [...(v ? t.get(v)! : [step(`source: ${s2![1]}`)]), step(`passed as ${ps[k].name} to ${cal.name}()`)];
          if (c.trace) c.trace.push(step(`passed as ${ps[k].name} to ${cal.name}() (${cal.file}:${cal.line})`));
          analyse(c, unitOf(cal), new Map([[ps[k].name, chain]]), depth - 1);
        });
      }
  }
}

const unitOf = (n: GraphNode): Unit => ({ id: n.id, name: n.name, file: n.file, line: n.line, end: n.end || n.line, sig: n.sig || '' });

/** Parameters that carry untrusted data on entry: route handlers' inputs and request-typed parameters. */
function entrySeeds(g: CodeGraph, n: GraphNode): Map<string, FlowStep[]> {
  const seeds = new Map<string, FlowStep[]>();
  const tail = n.name.split('.').pop() as string;
  const route = (g.inc.get(n.id) || []).map((e) => (e.type === 'HANDLES' ? g.nodes.get(e.from) : null)).find((r) => r && r.kind === 'Route') || null;
  for (const p of paramsOf(n.sig || '', tail, langOf(n.file))) {
    if (NOT_INPUT.test(p.name) || NUMERIC.test(p.type)) continue;
    const typed = REQUEST_TYPE.test(p.type);
    if (!route && !typed) continue;
    const step: FlowStep = { file: n.file, line: n.line, text: (n.sig || '').slice(0, 160), note: route ? `route parameter ${p.name} of ${route.name}` : `request parameter ${p.name} (${p.type.trim().slice(0, 40)})` };
    seeds.set(p.name, [step]);
  }
  return seeds;
}

/** Every source → sink flow, statement by statement. `files` limits where flows start (a review: changed files). */
export function dataFlow(g: CodeGraph, k: Knowledge, o: { files?: string[]; max?: number; depth?: number } = {}): DataFlow[] {
  const only = o.files ? new Set(o.files) : null;
  const fns = [...g.nodes.values()].filter((n) => isFn(n) && !g.facts.get(n.file)?.isTest && k.texts.has(n.file));
  const c: Ctx = { g, k, flows: [], ids: new Set(), seen: new Set(), ret: new Map(), record: false, trace: null, max: o.max || 120, stmts: new Map() };
  // pass 1: functions that return a source (context-free; nothing recorded)
  for (const n of fns) analyse(c, unitOf(n), new Map(), 0);
  // pass 2: flows from each function, following calls
  c.record = true;
  for (const n of fns) {
    if (only && !only.has(n.file)) continue;
    c.seen.clear();
    analyse(c, unitOf(n), entrySeeds(g, n), o.depth ?? 2);
    if (c.flows.length >= c.max) break;
  }
  // pass 3: each file's top level (inline handlers, scripts); flows already found keep their function's name
  for (const [file, text] of k.texts) {
    if (c.flows.length >= c.max) break;
    if ((only && !only.has(file)) || !g.facts.has(file) || g.facts.get(file)?.isTest) continue;
    c.seen.clear();
    analyse(c, { id: file, name: `${file.split('/').pop()} (top level)`, file, line: 1, end: text.split('\n').length, sig: '' }, new Map(), o.depth ?? 2);
  }
  return c.flows.sort((a, b) => (a.severity === b.severity ? b.steps.length - a.steps.length : a.severity === 'high' ? -1 : 1));
}

/** Follows one variable forward from a statement (inside its function, and into the functions it is passed to). */
export function traceVariable(g: CodeGraph, k: Knowledge, file: string, line: number, name: string): { steps: FlowStep[]; flows: DataFlow[]; fn: string } {
  const fn = [...g.nodes.values()].filter((n) => isFn(n) && n.file === file && n.line <= line && n.end! >= line).sort((a, b) => a.end! - a.line - (b.end! - b.line))[0];
  const text = k.texts.get(file);
  if (!text) return { steps: [], flows: [], fn: '' };
  const u: Unit = fn ? unitOf(fn) : { id: file, name: `${file.split('/').pop()} (top level)`, file, line: 1, end: text.split('\n').length, sig: '' };
  const trace: FlowStep[] = [];
  const c: Ctx = { g, k, flows: [], ids: new Set(), seen: new Set(), ret: new Map(), record: true, trace, max: 40, stmts: new Map() };
  const origin: FlowStep = { file, line, text: (text.split('\n')[line - 1] || '').trim().slice(0, 160), note: `${name} starts here` };
  trace.push(origin);
  analyse(c, u, new Map([[name, [origin]]]), 2, line + 1);
  return { steps: trace, flows: c.flows, fn: u.name };
}

export function dataFlowText(flows: DataFlow[], limit = 12): string {
  if (!flows.length) return 'Data flow: no source reaches a sink in the statements read. Values kept in containers and dynamic calls are not followed, so this is not a proof of safety.';
  return [
    `Data flow: ${flows.length} source → sink flow${flows.length === 1 ? '' : 's'} (statement by statement)`,
    ...flows.slice(0, limit).map((f) => [`[${f.severity}] ${f.rule} in ${f.symbolName} (${f.file})`, ...f.steps.map((s, i) => `   ${i + 1}. ${s.file}:${s.line} ${s.note}: ${s.text}`)].join('\n')),
  ].join('\n');
}

/** Flows in the TaintFinding shape the security widgets and older callers use (cached per graph version). */
const CACHE = new WeakMap<CodeGraph, { v: number; key: string; out: TaintFinding[] }>();
export function dataFlowAsTaint(g: CodeGraph, k: Knowledge, o: { files?: string[] } = {}): TaintFinding[] {
  const key = (o.files || []).join('|');
  const hit = CACHE.get(g);
  if (hit && hit.v === g.version && hit.key === key) return hit.out;
  const out = dataFlow(g, k, { files: o.files, max: 60 }).map((f) => {
    const a = f.steps[0];
    const z = f.steps[f.steps.length - 1];
    return {
      id: f.id,
      file: z.file,
      symbol: f.symbol,
      symbolName: f.symbolName,
      source: { line: a.line, text: a.text },
      sink: { line: z.line, text: z.text, kind: f.rule.split(' → ').pop() || 'sink' },
      via: f.steps.length > 2 ? f.steps.slice(1, -1).map((s) => s.note).join(' → ') : 'same statement',
      severity: f.severity,
      rule: f.rule,
    } as TaintFinding;
  });
  CACHE.set(g, { v: g.version, key, out });
  return out;
}
