/**
 * extras/studio/docHealth.ts
 *
 * DocForge's "Doc health": how much of the public surface of the attached files carries a doc comment, worked out
 * locally before any model call. Like interrogate (Python), the number is the share of documented symbols; unlike a
 * full parser it reads declarations line by line, so it is fast on any project and never fails on syntax it does not
 * know. Scope (shown on the panel): exported or public declarations only.
 *
 *   JS / TS        export function|class|const|let|var|interface|type|enum …   documented by /** … *\/ or // right above
 *   Python         top-level def / class and methods without a leading underscore; documented by a docstring
 *   Go             capitalised func / type; documented by a // comment right above
 *   Java/Kotlin/C# public (Java, C#) or non-private (Kotlin) members; documented by /** … *\/ or /// right above
 *   Rust           pub fn / struct / enum / trait / type / const / mod; documented by /// or #[doc]
 *   Ruby, PHP      def / class / module, function / class; documented by # or /** … *\/ right above
 *
 * The 80% target line matches interrogate's default bar (docs/research-studio-tools.md).
 */

export interface DocSymbol {
  name: string;
  kind: string;
  /** 1-based line of the declaration. */
  line: number;
  documented: boolean;
}

export interface DocFile {
  path: string;
  lang: string;
  symbols: DocSymbol[];
  documented: number;
  total: number;
  /** 0..100 */
  pct: number;
  /** Names re-exported from other modules (export { a } from, export * from); documented where they are defined. */
  reexports?: number;
}

export interface DocPresence {
  id: string;
  label: string;
  present: boolean;
  path: string;
}

export interface DocHealth {
  /** Share of documented public symbols, 0..100 (100 when there is nothing public to document). */
  score: number;
  total: number;
  documented: number;
  /** Code files with at least one public symbol, least documented first. */
  files: DocFile[];
  /** Project-level documents that were found among the attached files. */
  docs: DocPresence[];
  /** Target share used for the bar and the verdict. */
  target: number;
  scope: string;
}

export const DOC_TARGET = 80;

type Lang = 'js' | 'py' | 'go' | 'java' | 'kotlin' | 'csharp' | 'rust' | 'ruby' | 'php';

const LANG_BY_EXT: Record<string, Lang> = {
  js: 'js', jsx: 'js', ts: 'js', tsx: 'js', mjs: 'js', cjs: 'js', mts: 'js', cts: 'js', vue: 'js', svelte: 'js',
  py: 'py', go: 'go', java: 'java', kt: 'kotlin', kts: 'kotlin', cs: 'csharp', rs: 'rust', rb: 'ruby', php: 'php',
};

const extOf = (p: string) => (p.split('/').pop() || '').split('.').pop()!.toLowerCase();
const isTest = (p: string) => /(^|\/)(__tests__|tests?|spec)\/|\.(test|spec)\.[a-z]+$|_test\.go$|(^|\/)test_[^/]+\.py$/i.test(p);

/** Index of the nearest line above `i` that is not blank and not an annotation/decorator; -1 when none. */
function above(lines: string[], i: number, skip: RegExp = /^\s*@[\w.]+(\(.*\))?\s*$/): number {
  let j = i - 1;
  while (j >= 0 && (!lines[j].trim() || skip.test(lines[j]))) j--;
  return j;
}

/** True when a /** … *\/ block (or a run of // / /// / # comment lines) ends right above line `i`. */
function commentAbove(lines: string[], i: number, styles: { block?: boolean; slash?: boolean; triple?: boolean; hash?: boolean }): boolean {
  const j = above(lines, i);
  if (j < 0) return false;
  const t = lines[j].trim();
  if (styles.block && t.endsWith('*/')) {
    // Walk up to the start of the block and require the doc form /**.
    for (let k = j; k >= 0 && k >= j - 400; k--) {
      const s = lines[k].trim();
      if (s.includes('/*')) return s.includes('/**');
    }
    return false;
  }
  if (styles.triple && t.startsWith('///')) return true;
  if (styles.slash && t.startsWith('//') && !t.startsWith('///')) return true;
  if (styles.hash && t.startsWith('#') && !t.startsWith('#!') && !t.startsWith('#[')) return true;
  return false;
}

/** Python: is the first statement after the def/class header (which may span lines) a string literal? */
function pyDocstring(lines: string[], i: number): boolean {
  let k = i;
  // The header ends on the first line whose code (comments removed) ends with ':'.
  while (k < lines.length && !/:\s*(#.*)?$/.test(lines[k])) k++;
  k++;
  while (k < lines.length && !lines[k].trim()) k++;
  return k < lines.length && /^\s*[rubfRUBF]{0,2}("""|'''|"|')/.test(lines[k]);
}

function scanFile(path: string, text: string): DocFile | null {
  const lang = LANG_BY_EXT[extOf(path)];
  if (!lang || isTest(path)) return null;
  let src = String(text || '');
  const sfc = /\.(vue|svelte)$/i.test(path);
  // Vue and Svelte single-file components: only the <script> blocks are code; other lines are blanked (line numbers stay).
  if (sfc) src = src.split('\n').reduce((acc: { out: string[]; inScript: boolean }, l) => { const open = /<script\b/i.test(l), close = /<\/script>/i.test(l); acc.out.push(acc.inScript && !close ? l : ''); if (open && !close) acc.inScript = true; if (close) acc.inScript = false; return acc; }, { out: [], inScript: false }).out.join('\n');
  const lines = src.split('\n');
  const symbols: DocSymbol[] = [];
  const add = (name: string, kind: string, i: number, documented: boolean) => symbols.push({ name, kind, line: i + 1, documented });
  lines.forEach((line, i) => {
    let m: RegExpMatchArray | null;
    switch (lang) {
      case 'js':
        if ((m = line.match(/^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:abstract\s+)?(function\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/)))
          add(m[2], m[1].replace('*', ''), i, commentAbove(lines, i, { block: true, slash: true }));
        else if ((m = line.match(/^\s*export\s+default\s+(?:async\s+)?(function|class)\b/))) add('default', m[1], i, commentAbove(lines, i, { block: true, slash: true }));
        break;
      case 'py':
        if ((m = line.match(/^(\s*)(?:async\s+)?(def|class)\s+([A-Za-z]\w*)/)) && !m[3].startsWith('_')) add(m[3], m[2] === 'def' ? (m[1] ? 'method' : 'function') : 'class', i, pyDocstring(lines, i));
        break;
      case 'go':
        if ((m = line.match(/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)/)) || (m = line.match(/^type\s+([A-Z]\w*)/))) add(m[1], line.startsWith('func') ? 'func' : 'type', i, commentAbove(lines, i, { slash: true }));
        break;
      case 'java':
      case 'csharp':
        if ((m = line.match(/^\s*public\s+(?:static\s+|final\s+|abstract\s+|sealed\s+|partial\s+|readonly\s+|async\s+|override\s+|virtual\s+)*(class|interface|enum|record|struct)\s+(\w+)/)))
          add(m[2], m[1], i, commentAbove(lines, i, { block: true, triple: true }));
        else if ((m = line.match(/^\s*public\s+(?:static\s+|final\s+|abstract\s+|synchronized\s+|async\s+|override\s+|virtual\s+)*[\w<>[\],.?\s]+?\s+(\w+)\s*\(/)) && !/\b(new|return)\b/.test(line.split('(')[0]))
          add(m[1], 'method', i, commentAbove(lines, i, { block: true, triple: true }));
        break;
      case 'kotlin':
        if ((m = line.match(/^\s*(?:(?:public|open|abstract|data|sealed|suspend|inline|override|enum|annotation)\s+)*(fun|class|interface|object)\s+(?:<[^>]*>\s*)?(?:[\w.]+\.)?(\w+)/)) && !/\b(private|internal|protected)\b/.test(line))
          add(m[2], m[1], i, commentAbove(lines, i, { block: true }));
        break;
      case 'rust':
        if ((m = line.match(/^\s*pub(?:\([^)]*\))?\s+(?:async\s+|const\s+|unsafe\s+)*(fn|struct|enum|trait|type|const|mod|static)\s+(\w+)/)))
          add(m[2], m[1], i, commentAbove(lines, i, { triple: true }) || /^\s*#\[doc/.test(lines[Math.max(0, above(lines, i, /^\s*#\[(?!doc)[^\]]*\]\s*$/))] || ''));
        break;
      case 'ruby':
        if ((m = line.match(/^\s*(def)\s+(?:self\.)?([a-z_]\w*[?!=]?)/)) && !m[2].startsWith('_')) add(m[2], 'method', i, commentAbove(lines, i, { hash: true }));
        else if ((m = line.match(/^\s*(class|module)\s+([A-Z][\w:]*)/))) add(m[2], m[1], i, commentAbove(lines, i, { hash: true }));
        break;
      case 'php':
        if ((m = line.match(/^\s*(?:abstract\s+|final\s+)?(class|interface|trait)\s+(\w+)/))) add(m[2], m[1], i, commentAbove(lines, i, { block: true }));
        else if ((m = line.match(/^\s*(?:public\s+)?(?:static\s+)?function\s+(\w+)/)) && !/\b(private|protected)\b/.test(line) && !m[1].startsWith('__'))
          add(m[1], 'function', i, commentAbove(lines, i, { block: true }));
        break;
    }
  });
  let reexports = 0;
  if (lang === 'js') {
    // Export lists, single- or multi-line: export { a, b as c } (local names: their declarations need the doc comment)
    // and re-exports: export { a } from './x', export * from './y' (counted apart; documented at their source).
    for (const m of src.matchAll(/(^|\n)\s*export\s*(type\s*)?\{([\s\S]*?)\}\s*(from\s*['"][^'"]+['"])?/g)) {
      const names = m[3].split(',').map((x) => x.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '').trim()).filter((x) => /^[A-Za-z_$][\w$]*$/.test(x));
      if (m[4]) { reexports += names.length; continue; }
      names.forEach((name) => {
        if (symbols.some((s) => s.name === name)) return;
        const esc = name.split('$').join('\\$');
        const decl = new RegExp('^\\s*(?:declare\\s+)?(?:async\\s+)?(?:abstract\\s+)?(function\\*?|class|const|let|var|interface|type|enum)\\s+' + esc + '\\b');
        const i = lines.findIndex((l) => decl.test(l));
        if (i >= 0) add(name, (lines[i].match(/(function|class|const|let|var|interface|type|enum)/) || ['', 'const'])[1], i, commentAbove(lines, i, { block: true, slash: true }));
      });
    }
    reexports += (src.match(/(^|\n)\s*export\s*\*\s*(as\s+\w+\s*)?from\s*['"]/g) || []).length;
    if (sfc && !symbols.length) {
      // A component without exported helpers is one symbol: documented by a /** … */ at the top of its script or an HTML comment first.
      const firstCode = lines.findIndex((l) => l.trim());
      add((path.split('/').pop() || 'component').replace(/\.\w+$/, ''), 'component', Math.max(0, firstCode), /^\s*(\/\*\*|\/\/)/.test(lines[firstCode] || '') || /^\s*<!--/.test(String(text || '')));
    }
  }
  if (!symbols.length) return reexports ? { path, lang, symbols, documented: 0, total: 0, pct: 100, reexports } : null;
  const documented = symbols.filter((s) => s.documented).length;
  return { path, lang, symbols, documented, total: symbols.length, pct: Math.round((documented / symbols.length) * 100), reexports };
}

const PROJECT_DOCS: { id: string; label: string; re: RegExp }[] = [
  { id: 'readme', label: 'README', re: /(^|\/)readme(\.[a-z]+)?$/i },
  { id: 'changelog', label: 'CHANGELOG', re: /(^|\/)(changelog|changes|history)(\.[a-z]+)?$/i },
  { id: 'contributing', label: 'CONTRIBUTING', re: /(^|\/)contributing(\.[a-z]+)?$/i },
  { id: 'license', label: 'LICENSE', re: /(^|\/)(license|licence|copying)(\.[a-z]+)?$/i },
  { id: 'docs', label: 'docs/ folder', re: /(^|\/)docs?\/[^/]+/i },
];

/** Doc health of a set of files (the attached files, or a whole project). */
export function docHealth(files: { path: string; text: string }[]): DocHealth {
  const scanned = files.map((f) => scanFile(f.path, f.text)).filter((f): f is DocFile => !!f && f.total > 0);
  scanned.sort((a, b) => a.pct - b.pct || b.total - a.total || a.path.localeCompare(b.path));
  const total = scanned.reduce((n, f) => n + f.total, 0);
  const documented = scanned.reduce((n, f) => n + f.documented, 0);
  const docs = PROJECT_DOCS.map((d) => {
    const hit = files.find((f) => d.re.test(f.path));
    return { id: d.id, label: d.label, present: !!hit, path: hit ? hit.path : '' };
  });
  return {
    score: total ? Math.round((documented / total) * 100) : 100,
    total,
    documented,
    files: scanned,
    docs,
    target: DOC_TARGET,
    scope: 'Exported or public declarations in source files (tests skipped; re-exports count where they are defined). A doc comment or docstring right at the declaration counts.',
  };
}

/**
 * Source of this module as one script, for running doc health in a Web Worker (docTools.docHealthAsync). Built from
 * the compiled functions themselves, so the worker scans with exactly the same rules.
 */
export function docHealthSource(): string {
  const docsSrc = '[' + PROJECT_DOCS.map((x) => `{ id: ${JSON.stringify(x.id)}, label: ${JSON.stringify(x.label)}, re: ${x.re.toString()} }`).join(', ') + ']';
  return [`const DOC_TARGET = ${DOC_TARGET};`, `const LANG_BY_EXT = ${JSON.stringify(LANG_BY_EXT)};`, `const PROJECT_DOCS = ${docsSrc};`, `const extOf = ${extOf.toString()};`, `const isTest = ${isTest.toString()};`, above.toString(), commentAbove.toString(), pyDocstring.toString(), scanFile.toString(), docHealth.toString()].join('\n');
}

/** The undocumented symbols of a file as "name (kind, line n)" strings, for prompts and tooltips. */
export function missingOf(f: DocFile, max = 12): string[] {
  return f.symbols.filter((s) => !s.documented).slice(0, max).map((s) => `${s.name} (${s.kind}, line ${s.line})`);
}
