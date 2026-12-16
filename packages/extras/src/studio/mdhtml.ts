/**
 * extras/studio/mdhtml.ts
 *
 * A small, dependency-free Markdown → standalone HTML converter for "Download HTML" and "Print / PDF" on Studio
 * answers (Blueprint documents, DocForge docs, CodeWhisper explanations). It covers what the models write: headings,
 * paragraphs, bold / italic / inline code, links, bullet and numbered lists (one level of nesting), task lists,
 * block quotes, fenced code (Mermaid kept as source), tables and horizontal rules. Every piece of text is escaped;
 * links only keep http(s), mailto and in-page anchors, so a shared or generated answer cannot inject markup.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Inline Markdown on one escaped line. */
function inline(raw: string): string {
  const codes: string[] = [];
  let s = raw.replace(/`([^`]+)`/g, (_m, c: string) => { codes.push(`<code>${esc(c)}</code>`); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, t: string, href: string) => (/^(https?:|mailto:|#)/i.test(href) ? `<a href="${href}">${t}</a>` : t))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[+i]);
}

/** Markdown → HTML body (no document wrapper). */
export function markdownToHtml(md: string): string {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  const isTableSep = (l: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l);
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    const fence = l.match(/^\s*```\s*([\w+#.-]*)/);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push(`<pre${fence[1] ? ` data-lang="${esc(fence[1])}"` : ''}><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    const h = l.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/\|/.test(l) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(l);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${markdownToHtml(q.join('\n'))}</blockquote>`);
      continue;
    }
    const li = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!m) { if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1] += ' ' + inline(lines[i].trim()); i++; continue; } break; }
        const nested = m[1].length >= 2 && items.length;
        const task = m[3].match(/^\[([ xX])\]\s+(.*)$/);
        const body = task ? `<input type="checkbox" disabled${task[1] !== ' ' ? ' checked' : ''}> ${inline(task[2])}` : inline(m[3]);
        if (nested) items[items.length - 1] += `<ul><li>${body}</li></ul>`;
        else items.push(body);
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((x) => `<li>${x}</li>`).join('')}</${tag}>`.replace(/<\/ul><ul>/g, ''));
      continue;
    }
    if (!l.trim()) { i++; continue; }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(```|#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(lines[i]) && !(/\|/.test(lines[i]) && i + 1 < lines.length && isTableSep(lines[i + 1]))) para.push(lines[i++].trim());
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

const CSS = `body{font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#0A1224;max-width:820px;margin:40px auto;padding:0 24px}
h1,h2,h3{line-height:1.25;letter-spacing:-.01em}h1{font-size:30px}h2{font-size:22px;margin-top:2em}h3{font-size:18px}
code{font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:#F1F4F9;padding:1px 5px;border-radius:5px}
pre{background:#0B1324;color:#E6ECF7;padding:14px 16px;border-radius:10px;overflow:auto}pre code{background:none;padding:0;color:inherit}
table{border-collapse:collapse;width:100%;margin:1em 0;font-size:14px}th,td{border:1px solid #E3E8F0;padding:7px 10px;text-align:left;vertical-align:top}th{background:#F7F9FC}
blockquote{margin:1em 0;padding:4px 16px;border-left:3px solid #C9D6F2;color:#455064}hr{border:0;border-top:1px solid #E3E8F0;margin:2em 0}a{color:#1D52DB}
footer{margin-top:3em;font-size:12px;color:#737D90}@media print{body{margin:0;max-width:none}pre{white-space:pre-wrap}a{color:inherit}}`;

/** A complete HTML document for a Markdown answer. `print` adds a script that opens the print dialog on load. */
export function htmlDocument(title: string, md: string, print = false): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head>
<body>
${markdownToHtml(md)}
<footer>Written with OpenDevv · ${esc(new Date().toISOString().slice(0, 10))}</footer>${print ? '\n<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},200)})</script>' : ''}
</body></html>`;
}
