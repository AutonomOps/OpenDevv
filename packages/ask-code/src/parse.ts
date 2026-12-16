/**
 * askcode/parse.ts
 *
 * Splits a (possibly still streaming) answer into blocks the renderer draws:
 *   md      Markdown text
 *   widget  ```widget {"id":"impact.blast-stats","focus":"saveUser"}``` → one of the 100 code widgets
 *   visual  ```visual {"type":"flow", …}``` → a raw AIMinds archetype spec
 * An unfinished fence (the answer is still arriving) is held back instead of shown half-written. Citations are
 * the `path:line` references in the text that name an indexed file.
 */
export type Block = { t: 'md'; text: string } | { t: 'widget'; id: string; focus: string } | { t: 'visual'; spec: any };

export interface Parsed {
  blocks: Block[];
  cites: { file: string; line: number }[];
}

const FENCE = /```(widget|visual)\s*\n?([\s\S]*?)```/g;

export function parseAnswer(text: string, knownFile: (p: string) => boolean): Parsed {
  const blocks: Block[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  FENCE.lastIndex = 0;
  while ((m = FENCE.exec(text))) {
    if (m.index > last) blocks.push({ t: 'md', text: text.slice(last, m.index) });
    try {
      const j = JSON.parse(m[2].trim());
      if (m[1] === 'widget' && j && typeof j.id === 'string') blocks.push({ t: 'widget', id: j.id, focus: String(j.focus || '') });
      else if (m[1] === 'visual' && j && typeof j.type === 'string' && j.data && typeof j.data === 'object') blocks.push({ t: 'visual', spec: j });
    } catch {
      /* malformed fence: dropped, never rendered broken */
    }
    last = FENCE.lastIndex;
  }
  let tail = text.slice(last);
  const open = tail.search(/```(widget|visual)/);
  if (open >= 0) tail = tail.slice(0, open); // still arriving
  if (tail.trim()) blocks.push({ t: 'md', text: tail });
  const cites: { file: string; line: number }[] = [];
  const seen = new Set<string>();
  for (const c of text.matchAll(/([\w@./-]+\.[A-Za-z0-9]{1,6}):(\d+)(?:-\d+)?/g)) {
    const key = c[1] + ':' + c[2];
    if (!seen.has(key) && knownFile(c[1])) {
      seen.add(key);
      cites.push({ file: c[1], line: Number(c[2]) });
    }
  }
  return { blocks: blocks.filter((b) => b.t !== 'md' || b.text.trim()), cites };
}
