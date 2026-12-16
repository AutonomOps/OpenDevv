/**
 * extras/syntax.ts
 *
 * A small, fast syntax highlighter shared by every Extras surface that shows code (Markdown answers, Flow IQ's
 * artefact deck, File Compare). One combined regular expression per language family classifies comments, strings,
 * numbers, keywords, types, function calls, attributes and tags; tokens are then split into lines so callers can
 * draw line numbers or merge the colours with diff highlights. Unknown languages fall back to the C-like rules.
 */

export type TokenKind = 'plain' | 'kw' | 'str' | 'num' | 'com' | 'type' | 'fn' | 'attr' | 'tag' | 'op' | 'add' | 'del' | 'head';

export interface Token {
  text: string;
  kind: TokenKind;
}

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

const KW: Record<string, Set<string>> = {
  js: words('const let var function return if else for while do switch case break continue new delete typeof instanceof in of class extends super this import export from default async await yield try catch finally throw null undefined true false void static get set as interface type enum implements private public protected readonly declare namespace module keyof infer satisfies abstract override is unique never unknown any'),
  py: words('def return if elif else for while in not and or is None True False class import from as with try except finally raise lambda yield async await pass break continue global nonlocal assert del match case self print'),
  java: words('public private protected static final abstract class interface enum extends implements new return if else for while do switch case break continue try catch finally throw throws import package this super null true false void int long double float boolean char byte short var record sealed permits yield synchronized volatile transient default instanceof val fun object data when is override suspend companion lateinit namespace using struct readonly async await get set'),
  go: words('package import func return if else for range switch case default break continue go defer select chan map struct interface type var const nil true false make new len cap append error string int int64 float64 bool byte rune any'),
  rust: words('fn let mut pub use mod struct enum impl trait for in if else match loop while return self Self super crate as where async await move ref dyn const static unsafe true false Some None Ok Err type'),
  sql: words('select from where and or not null is in exists between like ilike join left right inner outer full cross on as group by order having limit offset union all distinct insert into values update set delete create table index unique primary key foreign references constraint default check alter add drop column type enum view materialized with recursive returning case when then else end asc desc cascade restrict no action if begin commit rollback transaction grant revoke extension trigger function procedure language plpgsql nulls first last over partition window filter coalesce count sum avg min max now true false varchar text integer int bigint smallint numeric decimal boolean timestamptz timestamp date uuid jsonb json serial bigserial engine charset generated always identity auto_increment fetch next rows only'),
  shell: words('if then else elif fi for in do done while case esac function return export local echo cd ls cat grep sed awk npm npx pnpm yarn git docker curl sudo set unset source exit'),
  yaml: words('true false null yes no on off'),
  gherkin: words('Feature Scenario Given When Then And But Background Examples Outline Rule Scenario Template'),
  prisma: words('model enum generator datasource type view'),
  mermaid: words('flowchart graph subgraph end erDiagram classDiagram sequenceDiagram stateDiagram stateDiagram-v2 participant actor note over left right of loop alt else opt par and critical break rect autonumber activate deactivate class direction TD TB LR RL BT state'),
};

const FAMILY: Record<string, string> = {
  javascript: 'js', js: 'js', jsx: 'js', ts: 'js', tsx: 'js', typescript: 'js', mjs: 'js', cjs: 'js', json5: 'js', vue: 'js', svelte: 'js',
  python: 'py', py: 'py', ruby: 'py', rb: 'py',
  java: 'java', kotlin: 'java', kt: 'java', csharp: 'java', cs: 'java', 'c#': 'java', scala: 'java', swift: 'java', dart: 'java', c: 'java', cpp: 'java', 'c++': 'java', php: 'java', groovy: 'java',
  go: 'go', golang: 'go', rust: 'rust', rs: 'rust',
  sql: 'sql', pgsql: 'sql', postgres: 'sql', mysql: 'sql', plsql: 'sql', tsql: 'sql',
  sh: 'shell', bash: 'shell', shell: 'shell', zsh: 'shell', console: 'shell', dockerfile: 'shell', env: 'shell', ini: 'shell', toml: 'shell',
  yaml: 'yaml', yml: 'yaml', json: 'json', html: 'html', xml: 'html', svg: 'html', css: 'css', scss: 'css', less: 'css',
  gherkin: 'gherkin', feature: 'gherkin', prisma: 'prisma', diff: 'diff', patch: 'diff', mermaid: 'mermaid', mmd: 'mermaid',
  markdown: 'md', md: 'md', text: 'text', plain: 'text', txt: 'text',
};

/** The highlighter family for a fence language or a file path. */
export function familyOf(langOrPath: string): string {
  const s = String(langOrPath || '').toLowerCase().trim();
  const ext = s.includes('.') ? s.slice(s.lastIndexOf('.') + 1) : s;
  if (/(^|\/)dockerfile$/.test(s)) return 'shell';
  return FAMILY[ext] || FAMILY[s] || (s ? 'js' : 'text');
}

const STR = `"(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'`;
const RULES: Record<string, RegExp> = {
  js: new RegExp(`(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|(${STR}|\`(?:[^\`\\\\]|\\\\.)*\`)|(\\b\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?n?\\b|\\b0x[\\da-f]+\\b)|(@[\\w.]+)|(<\\/?[A-Za-z][\\w.-]*)|([A-Za-z_$][\\w$]*)`, 'gi'),
  py: new RegExp(`(#[^\\n]*)|("""[\\s\\S]*?"""|'''[\\s\\S]*?'''|[rbfu]?${STR})|(\\b\\d[\\d_]*(?:\\.\\d+)?\\b)|(@[\\w.]+)|(\\0)|([A-Za-z_][\\w]*)`, 'gi'),
  java: new RegExp(`(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|(${STR})|(\\b\\d[\\d_]*(?:\\.\\d+)?[lfdLFD]?\\b)|(@[\\w.]+)|(\\0)|([A-Za-z_$][\\w$]*)`, 'g'),
  go: new RegExp(`(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|(${STR}|\`[^\`]*\`)|(\\b\\d[\\d_]*(?:\\.\\d+)?\\b)|(\\0)|(\\0)|([A-Za-z_][\\w]*)`, 'g'),
  rust: new RegExp(`(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|(${STR})|(\\b\\d[\\d_]*(?:\\.\\d+)?\\b)|(#!?\\[[^\\]]*\\])|(\\0)|([A-Za-z_][\\w]*!?)`, 'g'),
  sql: new RegExp(`(--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/)|('(?:[^']|'')*')|(\\b\\d+(?:\\.\\d+)?\\b)|(\\$\\d+|@p\\d+|:\\d+|\\?)|("[^"]*"|\`[^\`]*\`|\\[[^\\]]+\\])|([A-Za-z_][\\w]*)`, 'gi'),
  shell: new RegExp(`(#[^\\n]*)|(${STR})|(\\b\\d+\\b)|(\\$\\{?[\\w]+\\}?|--?[\\w-]+)|(\\0)|([A-Za-z_][\\w-]*)`, 'g'),
  yaml: new RegExp(`(#[^\\n]*)|(${STR})|(\\b\\d+(?:\\.\\d+)?\\b)|(^[ \\t-]*[\\w.$/{}-]+(?=\\s*:))|(\\0)|([A-Za-z_][\\w]*)`, 'gm'),
  json: new RegExp(`(\\0)|("(?:[^"\\\\]|\\\\.)*"(?=\\s*:))|(-?\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b)|("(?:[^"\\\\]|\\\\.)*")|(\\0)|(\\btrue\\b|\\bfalse\\b|\\bnull\\b)`, 'g'),
  html: new RegExp(`(<!--[\\s\\S]*?-->)|(${STR})|(\\0)|(\\s[\\w:-]+(?==))|(<\\/?[\\w:-]+|\\/?>)|(\\0)`, 'g'),
  css: new RegExp(`(\\/\\*[\\s\\S]*?\\*\\/)|(${STR})|(#[\\da-f]{3,8}\\b|\\b\\d+(?:\\.\\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?\\b)|([\\w-]+(?=\\s*:))|(@[\\w-]+|::?[\\w-]+)|([A-Za-z_-][\\w-]*)`, 'gi'),
  gherkin: new RegExp(`(#[^\\n]*)|(${STR}|<[^>\\n]+>)|(\\b\\d+\\b)|(@[\\w-]+)|(\\|)|([A-Za-z_][\\w]*)`, 'g'),
  prisma: new RegExp(`(\\/\\/[^\\n]*)|(${STR})|(\\b\\d+\\b)|(@@?[\\w.]+)|(\\0)|([A-Za-z_][\\w]*)`, 'g'),
  mermaid: new RegExp(`(%%[^\\n]*)|(${STR}|\\|[^|\\n]*\\|)|(\\b\\d+\\b)|(-{2,3}>?|={2,3}>|-\\.->|\\|\\|--o\\{|\\}o--\\|\\||<\\|--|\\*--|o--|:::?)|(\\0)|([A-Za-z_][\\w-]*)`, 'g'),
};

const isType = (w: string) => /^[A-Z][a-z0-9]+[A-Za-z0-9]*$/.test(w) || /^(string|number|boolean|object|bigint|symbol|String|Integer|Long|Boolean|List|Map|Set|Optional|Promise|Record|Array|void)$/.test(w);

function classify(family: string, word: string, next: string): TokenKind {
  const set = KW[family];
  if (set && (family === 'sql' ? set.has(word.toLowerCase()) : set.has(word))) return 'kw';
  if (next === '(' && family !== 'sql') return 'fn';
  if (family !== 'sql' && family !== 'yaml' && isType(word)) return 'type';
  return 'plain';
}

/** Tokens per line. Lines beyond `maxLines` are returned as plain text to keep huge files responsive. */
export function highlight(code: string, langOrPath: string, maxLines = 4000): Token[][] {
  const text = String(code || '');
  const family = familyOf(langOrPath);
  const lines = text.split('\n');
  if (family === 'text' || lines.length > maxLines) return lines.map((l) => [{ text: l, kind: 'plain' as TokenKind }]);
  if (family === 'diff' || family === 'md') {
    return lines.map((l) => [{ text: l, kind: (family === 'diff' ? (/^\+(?!\+\+)/.test(l) ? 'add' : /^-(?!--)/.test(l) ? 'del' : /^@@/.test(l) ? 'head' : 'plain') : /^#{1,6}\s/.test(l) ? 'head' : /^\s*([-*]|\d+\.)\s/.test(l) ? 'kw' : /^\s*```/.test(l) ? 'com' : 'plain') as TokenKind }]);
  }
  const re = new RegExp(RULES[family] || RULES.js);
  const kinds: TokenKind[] = family === 'json' ? ['plain', 'attr', 'num', 'str', 'plain', 'kw']
    : family === 'html' ? ['com', 'str', 'plain', 'attr', 'tag', 'plain']
    : family === 'css' ? ['com', 'str', 'num', 'attr', 'kw', 'plain']
    : family === 'yaml' ? ['com', 'str', 'num', 'attr', 'plain', 'plain']
    : family === 'mermaid' ? ['com', 'str', 'num', 'op', 'plain', 'plain']
    : family === 'sql' ? ['com', 'str', 'num', 'attr', 'type', 'plain']
    : ['com', 'str', 'num', 'attr', 'tag', 'plain'];
  const flat: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[0] === '') { re.lastIndex++; continue; }
    if (m.index > last) flat.push({ text: text.slice(last, m.index), kind: 'plain' });
    const g = m.slice(1, 7).findIndex((x) => x != null);
    let kind = kinds[g] || 'plain';
    if (g === 5 && family !== 'json') kind = classify(family, m[0], text.charAt(re.lastIndex));
    if (family === 'css' && g === 5) kind = 'plain';
    flat.push({ text: m[0], kind });
    last = re.lastIndex;
  }
  if (last < text.length) flat.push({ text: text.slice(last), kind: 'plain' });
  // Split multi-line tokens (block comments, template strings) into lines.
  const out: Token[][] = [[]];
  for (const t of flat) {
    const parts = t.text.split('\n');
    parts.forEach((p, i) => {
      if (i > 0) out.push([]);
      if (p) out[out.length - 1].push({ text: p, kind: t.kind });
    });
  }
  return out;
}

/** Token colours for a dark code panel and for light surfaces (diffs in the light theme). */
const DARK: Record<TokenKind, string> = { plain: '', kw: '#C9A7FF', str: '#9DDB7A', num: '#F5B971', com: '#6F7E9C', type: '#7FD1FF', fn: '#8CB4FF', attr: '#FFA07A', tag: '#FF8FB1', op: '#7FD1FF', add: '#7EE2A8', del: '#FF9A9A', head: '#8CB4FF' };
const LIGHT: Record<TokenKind, string> = { plain: '', kw: '#7C3AED', str: '#15803D', num: '#B45309', com: '#8A94A6', type: '#0369A1', fn: '#1D4ED8', attr: '#C2410C', tag: '#BE185D', op: '#0369A1', add: '#15803D', del: '#B91C1C', head: '#1D4ED8' };

export const tokenColor = (kind: TokenKind, dark: boolean): string => (dark ? DARK : LIGHT)[kind] || '';
