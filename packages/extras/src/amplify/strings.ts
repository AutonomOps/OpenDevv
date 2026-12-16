/**
 * extras/amplify/strings.ts
 *
 * User-facing strings of Amplify Prompt's logic (toasts, statuses, notes), keyed for translation. Only English ships
 * today; a translation is a second table with the same keys, picked by `setLocale`. Placeholders are {name}. The
 * page's static copy lives in its template, which the editor translates in place.
 */

const EN = {
  'copy.done': 'Copied {tokens} tokens as {format}',
  'copy.blocked': 'The clipboard is blocked here, so the prompt was downloaded instead.',
  'workflow.applied': 'Applied workflow "{name}"',
  'workflow.saved': 'Saved as workflow "{name}"',
  'smart.needText': 'Write the instructions first; smart selection ranks files against them.',
  'smart.done': 'Selected the {n} most relevant files',
  'smart.none': 'No file matched the instructions',
  'enhance.status': 'Enhancing\u2026',
  'enhance.done': 'Instructions enhanced \u00b7 Undo is next to the button',
  'clarify.status': 'Asking for clarifying questions\u2026',
  'criteria.status': 'Writing acceptance criteria\u2026',
  'criteria.done': 'Acceptance criteria added after the instructions',
  'trim.done': 'Left out {n} files to fit under the rot line',
  'trim.notEnough': 'Pinned files alone pass the rot line; unpin some to trim further.',
  'split.done': 'Split into two prompts: copy part 1, wait for the answer, then copy part 2.',
  'snippet.saved': 'Saved the instructions as a snippet',
  'preset.saved': 'Saved the reasoning styles as "{name}"',
  'history.restored': 'Restored the prompt from {when}',
  'settings.exported': 'Settings downloaded',
  'settings.imported': 'Imported settings: {snippets} snippets, {presets} presets',
  'settings.reset': 'Settings reset to the defaults',
  'drop.added': 'Added {n} dropped files',
  'drop.renamed': '{n} had the same path as a project file and were kept under dropped/',
  'images.added': '{n} images listed as attachments (attach them in the chat yourself)',
  'github.loading': 'Reading the repository from GitHub\u2026',
  'reload.done': 'Read the folder again: {added} new, {removed} gone',
  'reload.lost': 'OpenDevv lost access to the folder. Reconnect to read it again.',
  'memory.restored': 'Restored your last selection for this project',
  'index.ready': 'Search index ready ({n} files, {ms} ms, {via})',
  'related.none': 'No related files found in the graph',
} as const;

export type StringKey = keyof typeof EN;

const TABLES: Record<string, Partial<Record<StringKey, string>>> = { en: EN };
let locale = 'en';

/** Picks the table for a locale ('en' when there is none). */
export function setLocale(l: string): void {
  locale = TABLES[l] ? l : 'en';
}

/** The string for `key` with {placeholders} filled. */
export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  const s = (TABLES[locale] && TABLES[locale][key]) || EN[key];
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Every key, for tests and for translators. */
export const STRING_KEYS = Object.keys(EN) as StringKey[];
