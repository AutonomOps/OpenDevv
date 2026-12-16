/**
 * extras/amplify/format.ts
 *
 * Assembles the final prompt from the selected files, the instructions and the decorators, in five formats:
 *   xml       Claude-style tags: <file_map>, <file_contents> with one <file> per path, <instructions>
 *   markdown  headings and fenced blocks (good for ChatGPT and Gemini)
 *   json      one JSON document (project, file map, files, instructions) for tools and API pipelines
 *   compact   for small local models: comment-only lines and blank runs removed, trailing spaces trimmed
 *   plain     files separated by path headers, for tools that dislike markup
 *   gemini    a Gemini API request body (generateContent) under `request`, with OpenDevv metadata beside it
 *   custom    the user's own wrapper with {{placeholders}} (see CUSTOM_DEFAULT and renderTemplate)
 */
import type { XFile } from '../files';
import type { Decorator } from './library';

export type PromptFormat = 'xml' | 'markdown' | 'json' | 'compact' | 'plain' | 'gemini' | 'custom';

export const PROMPT_FORMATS: { id: PromptFormat; label: string; ext: string }[] = [
  { id: 'xml', label: 'XML', ext: 'xml' },
  { id: 'markdown', label: 'Markdown', ext: 'md' },
  { id: 'json', label: 'JSON', ext: 'json' },
  { id: 'compact', label: 'Compact', ext: 'txt' },
  { id: 'plain', label: 'Plain', ext: 'txt' },
  { id: 'gemini', label: 'Gemini JSON', ext: 'json' },
  { id: 'custom', label: 'Custom', ext: 'txt' },
];

export interface PromptParts {
  files: XFile[];
  instructions: string;
  decorators: Decorator[];
  includeMap: boolean;
  includeFiles: boolean;
  projectName: string;
  /** Tree of the whole project, names only (the "repo map"); '' to leave it out. */
  repoMap?: string;
  /** The finish line placed after the instructions: test command, acceptance criteria, image references. */
  finish?: string;
  /** The wrapper for the custom format. */
  template?: string;
}

/** The custom format's starting template. Placeholders: see renderTemplate. */
export const CUSTOM_DEFAULT = '{{instructions}}\n\n{{repo_map}}\n\n{{file_map}}\n\n{{#files}}--- {{path}} ({{lang}}, {{tokens}} tokens)\n{{content}}\n\n{{/files}}';

/** Placeholder names the custom template understands, for the editor's help line. */
export const TEMPLATE_FIELDS = ['instructions', 'file_map', 'repo_map', 'project', 'date', 'file_count', '#files … /files', 'path', 'lang', 'tokens', 'content'];

/**
 * Fills a custom template. Outside the files block: {{instructions}} (with the finish line and reasoning styles),
 * {{file_map}}, {{repo_map}}, {{project}}, {{date}}, {{file_count}}. Inside {{#files}}…{{/files}}, repeated per file:
 * {{path}}, {{lang}}, {{tokens}}, {{content}}. Unknown placeholders are left as written, so typos show.
 */
export function renderTemplate(template: string, p: PromptParts, instructions: string): string {
  const files = p.includeFiles ? p.files : [];
  let out = template.replace(/\{\{#files\}\}([\s\S]*?)\{\{\/files\}\}/g, (_m, block: string) =>
    files.map((f) => block.replace(/\{\{(path|lang|tokens|content)\}\}/g, (_x, k: string) => (k === 'path' ? f.path : k === 'lang' ? f.lang || 'text' : k === 'tokens' ? String(f.tokens) : f.text))).join(''),
  );
  const vals: Record<string, string> = {
    instructions,
    file_map: p.includeMap && p.files.length ? fileMap(p.files, p.projectName) : '',
    repo_map: p.repoMap || '',
    project: p.projectName,
    date: new Date().toISOString().slice(0, 10),
    file_count: String(p.files.length),
  };
  out = out.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (k in vals ? vals[k] : m));
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** A folder in the file map: child name → child folder (files are folders without children). */
interface MapNode {
  [name: string]: MapNode;
}

/** An ASCII tree of the selected paths. */
export function fileMap(files: XFile[], root: string): string {
  const tree: MapNode = {};
  for (const f of files) {
    let node = tree;
    for (const part of f.path.split('/')) node = node[part] ||= {};
  }
  const lines = [root || '.'];
  const walk = (node: MapNode, prefix: string) => {
    const keys = Object.keys(node).sort((a, b) => {
      const ad = Object.keys(node[a]).length > 0;
      const bd = Object.keys(node[b]).length > 0;
      return ad === bd ? a.localeCompare(b) : ad ? -1 : 1;
    });
    keys.forEach((k, i) => {
      const last = i === keys.length - 1;
      lines.push(`${prefix}${last ? '└── ' : '├── '}${k}`);
      walk(node[k], prefix + (last ? '    ' : '│   '));
    });
  };
  walk(tree, '');
  return lines.join('\n');
}

const fenceFor = (text: string) => (text.includes('```') ? '````' : '```');

/** Compact text for small context windows: drops comment-only lines and blank runs, trims trailing spaces. */
export function compactText(text: string, path: string): string {
  const hashComments = /\.(py|sh|rb|ya?ml|toml|ini|env)$/i.test(path);
  const slashComments = /\.(m?[jt]sx?|java|kt|go|rs|cs|c|cc|cpp|h|swift|scala|php|css|scss)$/i.test(path);
  return text
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l, i) => !(slashComments && /^\s*\/\//.test(l)) && !(hashComments && /^\s*#(?!!)/.test(l) && i > 0))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Assembles the prompt in one format (see the file header); custom and gemini return early. */
export function buildPrompt(p: PromptParts, format: PromptFormat): string {
  const deco = p.decorators.map((d) => d.text).join('\n\n');
  const instructions = [p.instructions.trim(), (p.finish || '').trim(), deco].filter(Boolean).join('\n\n');
  const repo = p.repoMap || '';
  const out: string[] = [];
  if (format === 'custom') return renderTemplate(p.template || CUSTOM_DEFAULT, p, instructions);
  if (format === 'gemini') {
    // A Gemini generateContent body under `request` (send it as is), OpenDevv's metadata beside it.
    const parts: { text: string }[] = [];
    if (instructions) parts.push({ text: instructions });
    if (repo) parts.push({ text: `Repository map:\n${repo}` });
    if (p.includeMap && p.files.length) parts.push({ text: `File map:\n${fileMap(p.files, p.projectName)}` });
    if (p.includeFiles) for (const f of p.files) parts.push({ text: `File: ${f.path} (${f.lang || 'text'})\n${f.text}` });
    return JSON.stringify({
      metadata: { generator: 'OpenDevv Amplify Prompt', project: p.projectName, files: p.files.map((f) => ({ path: f.path, language: f.lang || 'text', tokens: f.tokens })), file_tokens: p.files.reduce((n, f) => n + f.tokens, 0) },
      request: { contents: [{ role: 'user', parts }] },
    }, null, 2);
  }
  if (format === 'xml') {
    if (repo) out.push(`<repo_map>\n${repo}\n</repo_map>`);
    if (p.includeMap && p.files.length) out.push(`<file_map>\n${fileMap(p.files, p.projectName)}\n</file_map>`);
    if (p.includeFiles && p.files.length) out.push(`<file_contents>\n${p.files.map((f) => `<file path="${f.path}" lang="${f.lang || 'text'}">\n${f.text}\n</file>`).join('\n')}\n</file_contents>`);
    if (instructions) out.push(`<instructions>\n${instructions}\n</instructions>`);
  } else if (format === 'markdown') {
    if (repo) out.push(`## Repository map\n\n\`\`\`\n${repo}\n\`\`\``);
    if (p.includeMap && p.files.length) out.push(`## File map\n\n\`\`\`\n${fileMap(p.files, p.projectName)}\n\`\`\``);
    if (p.includeFiles && p.files.length) out.push(`## Files\n\n${p.files.map((f) => { const fence = fenceFor(f.text); return `### ${f.path}\n\n${fence}${f.lang || ''}\n${f.text}\n${fence}`; }).join('\n\n')}`);
    if (instructions) out.push(`## Instructions\n\n${instructions}`);
  } else if (format === 'json') {
    return JSON.stringify({
      project: p.projectName,
      ...(repo ? { repo_map: repo } : {}),
      ...(p.includeMap && p.files.length ? { file_map: fileMap(p.files, p.projectName) } : {}),
      ...(p.includeFiles && p.files.length ? { files: p.files.map((f) => ({ path: f.path, language: f.lang || 'text', content: f.text })) } : {}),
      ...(instructions ? { instructions } : {}),
    }, null, 2);
  } else if (format === 'compact') {
    if (repo) out.push(`REPO\n${repo}`);
    if (p.includeMap && p.files.length) out.push(`FILES\n${p.files.map((f) => f.path).join('\n')}`);
    if (p.includeFiles && p.files.length) out.push(p.files.map((f) => `# ${f.path}\n${compactText(f.text, f.path)}`).join('\n\n'));
    if (instructions) out.push(`TASK\n${instructions}`);
  } else {
    if (repo) out.push(`REPO MAP\n${repo}`);
    if (p.includeMap && p.files.length) out.push(`FILE MAP\n${fileMap(p.files, p.projectName)}`);
    if (p.includeFiles && p.files.length) out.push(p.files.map((f) => `===== ${f.path} =====\n${f.text}`).join('\n\n'));
    if (instructions) out.push(`INSTRUCTIONS\n${instructions}`);
  }
  return out.join('\n\n');
}
