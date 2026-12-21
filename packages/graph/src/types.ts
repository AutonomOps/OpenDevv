/**
 * opendevv-graph/types.ts
 *
 * The OpenDevv-Graph data model. A repository becomes a property graph:
 *   nodes  Folder, File and the symbols defined in files (Class, Interface, Function, Method, Component, Hook, Route)
 *   edges  CONTAINS (folder → folder/file), DEFINES (file → symbol), MEMBER_OF (method → class or object),
 *          IMPORTS (file → file), CALLS (symbol → symbol), EXTENDS / IMPLEMENTS (class → class),
 *          RENDERS (component → component), TESTS (test file → file), HANDLES (route → handler)
 * Every inferred edge carries a confidence between 0 and 1 and the reason it was inferred, so agents can tell a
 * certain relation from a guess. Clusters (Louvain communities) and processes (execution flows traced from entry
 * points) are computed once at index time, so a single tool call can return complete context.
 */

export type NodeKind = 'Folder' | 'File' | 'Class' | 'Interface' | 'Function' | 'Method' | 'Component' | 'Hook' | 'Route';
export type EdgeType =
  | 'CONTAINS'
  | 'DEFINES'
  | 'MEMBER_OF'
  | 'IMPORTS'
  | 'CALLS'
  | 'EXTENDS'
  | 'IMPLEMENTS'
  | 'RENDERS'
  | 'TESTS'
  | 'HANDLES';
export type Lang = 'js' | 'py' | 'go' | 'java' | 'cs' | 'rust' | 'php' | 'ruby' | 'cpp' | 'swift' | 'dart' | 'objc' | 'zig' | 'r' | 'cobol' | 'other';

/** Symbol kinds (everything except folders and files). */
export const SYMBOL_KINDS: NodeKind[] = ['Class', 'Interface', 'Function', 'Method', 'Component', 'Hook', 'Route'];

export interface GraphNode {
  /** 'dir:src/a' for folders, 'src/a.ts' for files, 'src/a.ts#Name' or 'src/a.ts#Owner.method' for symbols. */
  id: string;
  kind: NodeKind;
  /** Display name; methods read 'Owner.method'. */
  name: string;
  /** Defining file ('' for folders). */
  file: string;
  /** 1-based first and last line (0 for folders and files). */
  line: number;
  end: number;
  exported: boolean;
  lang: Lang;
  /** Owner id for methods (a class, interface or object literal of functions). */
  owner?: string;
  /** One-line signature, as written. */
  sig?: string;
  /** First line of the comment above the definition. */
  doc?: string;
  /** Louvain community index (see community.ts). */
  community?: number;
}

export interface GraphEdge {
  from: string;
  to: string;
  type: EdgeType;
  /** 0–1. 0.95 same file, 0.9 resolved import, 0.6 unique global name, 0.35 ambiguous candidate. */
  confidence: number;
  /** Why the edge exists, for example 'import', 'same-file', 'this-member', 'ambiguous'. */
  reason: string;
}

export interface Community {
  id: number;
  label: string;
  members: string[];
  files: string[];
  /** Share of the members' edge weight that stays inside the community (0–1). */
  cohesion: number;
}

export interface Process {
  id: string;
  name: string;
  entry: string;
  steps: string[];
  kind: 'route' | 'handler' | 'main' | 'export' | 'component';
}

/* ───────────── facts the parsers extract from one file, before cross-file resolution ───────────── */

/** A call site: `name(...)` with the receiver chain before it ('' for a bare call, 'this', 'kv', 'a.b'). */
export interface CallFact {
  name: string;
  recv: string;
  line: number;
  isNew?: boolean;
}

export interface SymbolFact {
  name: string;
  kind: NodeKind;
  line: number;
  end: number;
  exported: boolean;
  /** Enclosing class or object name for methods. */
  owner?: string;
  /** Another version of a function: a Kotlin `actual` one, or an extension function next to a plain one of its name. */
  variant?: 'actual' | 'extension';
  ext?: string[];
  impl?: string[];
  sig?: string;
  doc?: string;
  calls: CallFact[];
  /** Components rendered in JSX. */
  renders?: string[];
}

export interface ImportFact {
  spec: string;
  /** Named bindings; `name` is the exported name ('default' for default imports), `alias` the local one. */
  names: { name: string; alias: string }[];
  /** Namespace binding (`import * as ns`, `import a.b as ns`, Go package alias). */
  ns: string;
  line: number;
}

export interface ReexportFact {
  spec: string;
  names: string[] | '*';
}

export interface RouteFact {
  method: string;
  path: string;
  line: number;
  /** Handler as written ('getUser', 'users.list'); '' for an inline handler. */
  handler: string;
}

export interface FileFacts {
  path: string;
  lang: Lang;
  hash: string;
  size: number;
  loc: number;
  isTest: boolean;
  /** Package or namespace (Go, Java, Kotlin, C#). */
  pkg: string;
  symbols: SymbolFact[];
  imports: ImportFact[];
  reexports: ReexportFact[];
  routes: RouteFact[];
  /** URL paths this file requests (fetch, axios, $.ajax), for route_map. */
  urls: { path: string; line: number }[];
  /** Calls made at module level (outside any symbol). */
  fileCalls: CallFact[];
  /** Name of the default export, when there is one. */
  defaultName: string;
  /** Names exported with `export { a, b }` or `module.exports = { a }`. */
  exportNames: string[];
  /** Words from comments, used by search. */
  words: string[];
}

export interface GraphStats {
  files: number;
  folders: number;
  symbols: number;
  edges: number;
  communities: number;
  processes: number;
  /** Parsed this time / reused from cache / skipped (binary, too large, over the cap). */
  parsed: number;
  cached: number;
  skipped: number;
  truncated: boolean;
  ms: number;
}

export interface GraphProgress {
  phase: 'listing' | 'reading' | 'resolving' | 'clustering' | 'flows' | 'search' | 'done' | 'error' | 'cancelled';
  done: number;
  total: number;
  note: string;
  /** Running totals of this index run: symbols found, files parsed now and files reused from the parse cache. */
  symbols?: number;
  parsed?: number;
  cached?: number;
  /** Files left out of this run (binary, too large, generated, or over the file cap). */
  skipped?: number;
  /** Paths handled in the latest batch of reads (up to 24), oldest first. */
  recent?: string[];
  /** Preview IMPORTS edges (file → file) from the latest batch: relative specifiers joined to the importing file's
   * folder, nothing resolved. The finished graph replaces them. */
  links?: [string, string][];
}
