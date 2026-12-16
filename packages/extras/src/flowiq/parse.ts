/**
 * extras/flowiq/parse.ts
 *
 * Reads a diagram answer while it streams. The model is asked for a fixed layout:
 *
 *   TITLE: short title
 *   ```mermaid
 *   …diagram…
 *   ```
 *   NOTES:
 *   - observation
 *   ```<lang>
 *   …artefact…
 *   ```
 *
 * parseDiagram() works on partial text too: `mermaid` holds the complete lines written so far and `mermaidDone`
 * says whether the fence closed, so the canvas can redraw as the diagram grows. Answers that ignore the layout
 * (a bare diagram, a fence without a language) are still understood.
 */

export interface ParsedDiagram {
  title: string;
  mermaid: string;
  mermaidDone: boolean;
  notes: string[];
  artefact: string;
  artefactDone: boolean;
}

const KEYWORD = /^(erDiagram|classDiagram|sequenceDiagram|flowchart|graph|stateDiagram(-v2)?|journey|gantt|mindmap|timeline|C4Context|architecture-beta|block-beta)\b/m;

/**
 * Sequence diagrams print quotes in participant names literally. This removes them from `participant` / `actor`
 * lines ("A" as "B", X as "B", "Label"), giving quoted multi-word names an ID plus alias, and rewrites quoted names in
 * the message lines to the same IDs. Other diagrams are returned unchanged. Used for new answers and for versions
 * saved before the fix.
 */
export function unquoteSequence(src: string): string {
  if (!/^sequenceDiagram\b/.test(src)) return src;
  const id = (s: string) => s.replace(/\W+/g, '_');
  const renames = new Map<string, string>();
  let out = src
    .replace(/^(\s*(?:participant|actor)\s+)"([^"\n]+)"(\s+as\s+)"?([^"\n]+?)"?\s*$/gm, (_m, a: string, name: string, as: string, label: string) => { renames.set(name, id(name)); return `${a}${id(name)}${as}${label}`; })
    .replace(/^(\s*(?:participant|actor)\s+[^\s"]+\s+as\s+)"([^"\n]+)"\s*$/gm, '$1$2')
    .replace(/^(\s*(?:participant|actor)\s+)"([^"\n]+)"\s*$/gm, (_m, a: string, label: string) => { renames.set(label, id(label)); return /\W/.test(label) ? `${a}${id(label)} as ${label}` : `${a}${label}`; });
  for (const [name, to] of renames) out = out.split(`"${name}"`).join(to);
  return out;
}

export function parseDiagram(text: string): ParsedDiagram {
  const src = String(text || '').replace(/\r/g, '');
  const title = (/^\s*TITLE:\s*(.+)$/m.exec(src)?.[1] || '').trim().replace(/^["']|["']$/g, '');
  let mermaid = '';
  let mermaidDone = false;
  let after = 0;
  const open = /```\s*mermaid[^\n]*\n/i.exec(src) || (() => {
    const any = /```[^\n]*\n/.exec(src);
    return any && KEYWORD.test(src.slice(any.index + any[0].length, any.index + any[0].length + 40)) ? any : null;
  })();
  if (open) {
    const start = open.index + open[0].length;
    const close = src.indexOf('```', start);
    if (close >= 0) { mermaid = src.slice(start, close); mermaidDone = true; after = close + 3; }
    else { mermaid = src.slice(start); after = src.length; }
  } else {
    const k = KEYWORD.exec(src);
    if (k) { mermaid = src.slice(k.index).split(/\n(?:NOTES:|```)/)[0]; mermaidDone = /\nNOTES:|```/.test(src.slice(k.index)); after = k.index + mermaid.length; }
  }
  // While streaming, only complete lines are drawn; a half-written edge would make the whole diagram fail.
  if (!mermaidDone && mermaid.includes('\n')) mermaid = mermaid.slice(0, mermaid.lastIndexOf('\n'));
  mermaid = unquoteSequence(mermaid.replace(/^\s*%%\{init[\s\S]*?\}%%\s*/m, '').trim());

  const rest = src.slice(after);
  const notesBlock = /NOTES:\s*\n([\s\S]*?)(?:\n\s*\n|```|$)/i.exec(rest);
  const notes = notesBlock ? notesBlock[1].split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 6) : [];
  let artefact = '';
  let artefactDone = false;
  const a = /```[\w+-]*[^\n]*\n/.exec(rest);
  if (a) {
    const s = a.index + a[0].length;
    const e = rest.indexOf('```', s);
    if (e >= 0) { artefact = rest.slice(s, e); artefactDone = true; }
    else artefact = rest.slice(s);
  }
  return { title, mermaid, mermaidDone, notes, artefact: artefact.replace(/\s+$/, ''), artefactDone };
}

/** The output contract appended to every diagram system prompt. */
export function layoutContract(kind: string, artefact?: { label: string; lang: string; guide: string }): string {
  return [
    'Answer in exactly this layout, with nothing before or after it:',
    'TITLE: <a short title>',
    '```mermaid',
    `<the diagram, starting with "${kind}">`,
    '```',
    'NOTES:',
    '- <2 to 4 short observations about the design: risks, assumptions, what to decide next>',
    ...(artefact ? ['```' + artefact.lang, `<${artefact.label}: ${artefact.guide}>`, '```'] : []),
  ].join('\n');
}
