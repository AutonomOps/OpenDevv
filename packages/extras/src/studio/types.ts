/**
 * extras/studio/types.ts
 *
 * A Studio tool is an Extras page driven by configuration: an input (text or code), optional project files, option
 * pickers, one or more actions, and a model call whose Markdown answer is rendered, saved to history and exported.
 * Eight OpenDevv tools share this page (ExtrasStudio.dc.html); each one is a StudioConfig below.
 */

export interface StudioChoice {
  id: string;
  label: string;
  hint?: string;
}

export interface StudioOption {
  id: string;
  label: string;
  choices: StudioChoice[];
  default: string;
  /**
   * Show the option only while the tool's key choice (the ribbon: an action or another option's value) is one of
   * these ids. CodeWhisper's "Translate to" only matters for Translate; "Explain for" only for Explain.
   */
  when?: string[];
}

export interface StudioAction {
  id: string;
  label: string;
  hint?: string;
}

export interface StudioExample {
  label: string;
  text: string;
  options?: Record<string, string>;
}

/** A specialist for chat-mode tools (Experts Chat). */
export interface StudioPersona {
  id: string;
  label: string;
  blurb: string;
  robot: string;
  system: string;
  starters: string[];
}

export interface StudioFile {
  path: string;
  text: string;
}

/** A one-click follow-up on the current answer ("Shorter", "Add risks"): the instruction is sent with the answer. */
export interface StudioRefine {
  id: string;
  label: string;
  ask: string;
  /** Hide the chip while an option has this value (e.g. { language: 'en' } hides "Translate to English"). */
  hideWhen?: Record<string, string>;
  /** Show the chip only after this option changed since the answer was written (Translate after a language change). */
  onlyWhenChanged?: string;
}

/** A fill-in template for the input. [Square bracket] parts become fields. */
export interface StudioTemplate {
  id: string;
  label: string;
  group: string;
  text: string;
  options?: Record<string, string>;
}

export interface StudioConfig {
  id: string;
  mode: 'single' | 'chat';
  inputLabel: string;
  placeholder: string;
  /** Monospace input for code. */
  codeInput?: boolean;
  /** Offer the project picker so files can be attached. */
  useFiles: boolean;
  /** Attach the sample project's most relevant files automatically when nothing else is attached. */
  options: StudioOption[];
  actions: StudioAction[];
  examples: StudioExample[];
  outputTitle: string;
  maxTokens?: number;
  /** Static checks to show for attached files (CodeHawk, CodeInsights, TestPilot). */
  signals?: boolean;
  personas?: StudioPersona[];
  /** Follow-ups offered under the answer; each one becomes a new version of it. */
  refine?: StudioRefine[];
  /** 'split' puts the composer and the answer side by side when there is room (they stack on narrow screens). */
  layout?: 'stack' | 'split';
  /** Offer "Open in Claude / ChatGPT / …" under the answer. */
  openIn?: boolean;
  /** Fill-in templates for the input (What's on Your Mind). */
  templates?: StudioTemplate[];
  /** Dictation into the input (Web Speech API, where the browser has it). */
  voice?: boolean;
  /** When option `option` has value `value`, run every document in `steps` in turn instead of one answer. */
  suite?: { option: string; value: string; steps: string[] };
  /** Show DocForge's local documentation coverage for the attached files. */
  docHealth?: boolean;
  /** The answer's main output is code: offer Copy code and Compare with the input. */
  codeResult?: boolean;
  system(opts: Record<string, string>, action: string, persona?: StudioPersona): string;
  prompt(input: string, files: StudioFile[], opts: Record<string, string>, action: string): string;
}

/** Formats attached files for a prompt: path headers and fenced content, capped per file. */
export function filesBlock(files: StudioFile[], perFile = 14_000): string {
  if (!files.length) return '';
  return (
    '\n\n<files>\n' +
    files.map((f) => `<file path="${f.path}">\n${f.text.length > perFile ? f.text.slice(0, perFile) + '\n…(truncated)' : f.text}\n</file>`).join('\n') +
    '\n</files>'
  );
}

/** Shared rules appended to every Studio system prompt. */
export function houseRules(language = 'English'): string {
  return `Write in clear, direct ${language}. Use Markdown: short headings, bullet lists, tables where they help, fenced code with a language tag. Be specific to the user's input and files; never invent file names, APIs or numbers that are not in the input. If something needed is missing, say what and continue with stated assumptions.`;
}

export const HOUSE_RULES = houseRules();
