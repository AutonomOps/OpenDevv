/**
 * OpenDevv-v0/view/markdown.ts
 *
 * A small, escaping Markdown renderer for assistant text: paragraphs, lists, headings, inline code and fenced code.
 */
/** Light markdown → paragraph blocks (headings, bullets, code fences, paragraphs). */
const mdCache = new Map();

export function paras(text?: any) {
  if (mdCache.has(text)) return mdCache.get(text);
  const out: any[] = [];
  const parts = String(text || '').split(/```/);
  parts.forEach((part, i) => {
    if (i % 2) {
      const nl = part.indexOf('\n');
      out.push({
        isCode: true,
        lang: nl > 0 ? part.slice(0, nl).trim() : '',
        text: (nl > 0 ? part.slice(nl + 1) : part).replace(/\n$/, ''),
      });
      return;
    }
    for (const chunk of part.split(/\n{2,}/)) {
      const lines = chunk.split('\n').filter((l) => l.trim());
      let buf: any[] = [];
      const flush: any = () => {
        if (buf.length) {
          out.push({ isP: true, text: buf.join(' ').replace(/\*\*/g, '') });
          buf = [];
        }
      };
      for (const l of lines) {
        const li = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        const h = l.match(/^#{1,4}\s+(.*)$/);
        if (li) {
          flush();
          out.push({ isLi: true, text: li[1].replace(/\*\*/g, '') });
        } else if (h) {
          flush();
          out.push({ isH: true, text: h[1].replace(/\*\*/g, '') });
        } else buf.push(l.trim());
      }
      flush();
    }
  });
  const res: any = out.map((p, i) => ({
    key: i,
    isP: !!p.isP,
    isLi: !!p.isLi,
    isH: !!p.isH,
    isCode: !!p.isCode,
    text: p.text,
    lang: p.lang || '',
  }));
  if (mdCache.size > 300) mdCache.clear();
  mdCache.set(text, res);
  return res;
}
