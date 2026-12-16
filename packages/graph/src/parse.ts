/**
 * opendevv-graph/parse.ts
 *
 * One entry point for every language: picks the parser by extension, adds the language-independent fields (hash,
 * size, lines of code, test flag, comment words for search) and never throws; a file that cannot be parsed is
 * indexed as a plain file.
 */
import type { FileFacts, Lang } from './types';
import { emptyFacts, parseJs, type LangFacts } from './parseJs';
import { parseGo, parseJvm, parsePy, parseRust } from './parseOther';
import { parseCpp, parseDart, parsePhp, parseRuby, parseSwift } from './parseMore';
import { parseCobol, parseObjc, parseR, parseZig } from './parseExtra';
import { hashText, splitIdent, STOP } from './scan';
import { isTestPath } from '../../extras/src/codeviz/parse';

export function langOf(path: string): Lang {
  const dot = path.lastIndexOf('.');
  if (dot < 0) return 'other';
  const ext = path.slice(dot + 1).toLowerCase();
  if (/^(m?[jt]sx?|cjs|mts|cts|vue|svelte)$/.test(ext)) return 'js';
  if (ext === 'py') return 'py';
  if (ext === 'go') return 'go';
  if (ext === 'java' || ext === 'kt' || ext === 'kts' || ext === 'scala') return 'java';
  if (ext === 'cs') return 'cs';
  if (ext === 'rs') return 'rust';
  if (ext === 'php') return 'php';
  if (ext === 'rb' || ext === 'rake') return 'ruby';
  if (/^(c|cc|cpp|cxx|h|hh|hpp|hxx|ino)$/.test(ext)) return 'cpp';
  if (ext === 'swift') return 'swift';
  if (ext === 'dart') return 'dart';
  if (ext === 'm' || ext === 'mm') return 'objc';
  if (ext === 'zig') return 'zig';
  if (ext === 'r') return 'r';
  if (ext === 'cbl' || ext === 'cob' || ext === 'cpy' || ext === 'cobol') return 'cobol';
  return 'other';
}

/** Text files worth indexing as graph nodes (code, markup, config, docs). Binaries and lockfiles are left out. */
export const INDEXABLE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|py|go|java|kt|kts|scala|cs|rs|html?|css|scss|sass|less|md|mdx|json|ya?ml|toml|sql|prisma|graphql|gql|sh|rb|rake|php|swift|m|mm|zig|r|cbl|cob|cpy|cobol|c|cc|cpp|cxx|h|hh|hpp|hxx|ino|dart|ex|exs|lua)$/i;
export const LOCKFILE = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|go\.sum|poetry\.lock|composer\.lock)$/;

/** Vue / Svelte: keep only the <script> blocks, blanking the rest so line numbers stay true. */
const scriptOnly = (src: string): string => {
  let out = src.replace(/[^\n]/g, ' ');
  for (const m of src.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const a = (m.index ?? 0) + m[0].indexOf('>') + 1;
    out = out.slice(0, a) + m[1] + out.slice(a + m[1].length);
  }
  return out;
};

export function parseFile(path: string, text: string): FileFacts {
  const lang = langOf(path);
  let lf: LangFacts = emptyFacts();
  try {
    if (lang === 'js') lf = parseJs(path, /\.(vue|svelte)$/i.test(path) ? scriptOnly(text) : text);
    else if (lang === 'py') lf = parsePy(path, text);
    else if (lang === 'go') lf = parseGo(path, text);
    else if (lang === 'java' || lang === 'cs') lf = parseJvm(path, text);
    else if (lang === 'rust') lf = parseRust(path, text);
    else if (lang === 'php') lf = parsePhp(path, text);
    else if (lang === 'ruby') lf = parseRuby(path, text);
    else if (lang === 'cpp') lf = /^\s*@(interface|protocol|implementation)\b/m.test(text) ? parseObjc(path, text) : parseCpp(path, text);
    else if (lang === 'objc') lf = parseObjc(path, text);
    else if (lang === 'zig') lf = parseZig(path, text);
    else if (lang === 'r') lf = parseR(path, text);
    else if (lang === 'cobol') lf = parseCobol(path, text);
    else if (lang === 'swift') lf = parseSwift(path, text);
    else if (lang === 'dart') lf = parseDart(path, text);
  } catch (e) {
    console.warn('[opendevv-graph] could not parse', path, e);
    lf = emptyFacts();
  }
  // exported names declared separately (`export { a }`, module.exports) mark their symbols
  if (lf.exportNames.length) {
    const ex = new Set(lf.exportNames);
    for (const s of lf.symbols) if (ex.has(s.name)) s.exported = true;
  }
  if (lf.defaultName) for (const s of lf.symbols) if (s.name === lf.defaultName) s.exported = true;
  // words for search: the file's leading comment and every symbol's doc line
  const head = (/^\s*(?:\/\*[\s\S]*?\*\/|(?:\s*(?:\/\/|#)[^\n]*\n)+)/.exec(text) || [''])[0].slice(0, 1600);
  const words = new Set<string>();
  for (const w of [head, ...lf.symbols.map((s) => s.doc || '')].join(' ').match(/[A-Za-z][A-Za-z0-9]{2,}/g) || [])
    for (const t of splitIdent(w)) if (!STOP.has(t) && words.size < 80) words.add(t);
  return {
    path,
    lang,
    hash: hashText(text),
    size: text.length,
    loc: text.split('\n').filter((l) => l.trim()).length,
    isTest: isTestPath(path),
    pkg: lf.pkg,
    symbols: lf.symbols,
    imports: lf.imports,
    reexports: lf.reexports,
    routes: lf.routes,
    urls: lf.urls,
    fileCalls: lf.fileCalls,
    defaultName: lf.defaultName,
    exportNames: lf.exportNames,
    words: [...words],
  };
}
