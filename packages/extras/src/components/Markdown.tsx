/** @jsx h */
/**
 * extras/components/Markdown.tsx
 *
 * <OpenDevvMarkdown text="..."/>: renders model output as styled React elements (never as raw HTML, so model output
 * cannot inject markup). Supports headings, paragraphs, bullet, numbered and task lists, block quotes, pipe tables,
 * horizontal rules, fenced code (syntax-highlighted, numbered, copyable through components/Code.tsx), and inline
 * bold, italic, code and links. Colours come from the OpenDevv theme variables, so it follows light and dark mode.
 */
import { h, react } from '../../../runtime/src/shared/react';
import { CodeView } from './Code';

type Block =
  | { t: 'h'; level: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'ul' | 'ol'; items: { text: string; task?: boolean; done?: boolean; depth: number }[] }
  | { t: 'quote'; text: string }
  | { t: 'code'; lang: string; code: string }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'hr' };

/** Splits Markdown into blocks. Line-oriented and forgiving: unknown syntax falls back to paragraphs. */
export function parseBlocks(src: string): Block[] {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let i = 0;
  const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)/);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
      i++;
      out.push({ t: 'code', lang: fence[2] || '', code: body.join('\n') });
      continue;
    }
    const head = line.match(/^(#{1,6})\s+(.*)$/);
    if (head) { out.push({ t: 'h', level: head[1].length, text: head[2].replace(/\s+#+\s*$/, '') }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    if (isTableRow(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const headCells = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      out.push({ t: 'table', head: headCells, rows });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push({ t: 'quote', text: body.join(' ') });
      continue;
    }
    const li = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items: { text: string; task?: boolean; done?: boolean; depth: number }[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!m) {
          // continuation line of the previous item
          if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) { items[items.length - 1].text += ' ' + lines[i].trim(); i++; continue; }
          break;
        }
        const task = m[3].match(/^\[([ xX])\]\s+(.*)$/);
        items.push({ text: task ? task[2] : m[3], task: !!task, done: !!task && task[1] !== ' ', depth: Math.min(2, Math.floor(m[1].length / 2)) });
        i++;
      }
      out.push({ t: ordered ? 'ol' : 'ul', items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|~~~|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++].trim());
    if (para.length) out.push({ t: 'p', text: para.join(' ') });
    else i++;
  }
  return out;
}

/** Inline Markdown → React children: `code`, **bold**, *italic*, [links](https://…). */
function inline(text: string, keyBase: string): any[] {
  const parts: any[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const k = `${keyBase}-${n++}`;
    const tok = m[0];
    if (m[1]) parts.push(<code key={k} style={{ fontFamily: 'var(--font-mono)', fontSize: '.88em', padding: '1px 5px', borderRadius: 6, background: 'var(--e-chip)', color: 'var(--e-text)' }}>{tok.slice(1, -1)}</code>);
    else if (m[2] || m[3]) parts.push(<strong key={k} style={{ fontWeight: 650, color: 'var(--e-text)' }}>{tok.slice(2, -2)}</strong>);
    else if (m[4]) parts.push(<em key={k}>{tok.slice(1, -1)}</em>);
    else if (m[5]) {
      const label = tok.slice(1, tok.indexOf(']'));
      parts.push(<a key={k} href={m[6]} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--e-accent)' }}>{label}</a>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function CodeBlock({ lang, code }: { lang: string; code: string; key?: string }) {
  // Highlighted, numbered, copyable: the shared code panel (components/Code.tsx).
  return <CodeView code={code} lang={lang} maxHeight="560px" />;
}

export function Markdown(props: { text?: string; compact?: boolean }) {
  const R = react();
  const blocks = R.useMemo(() => parseBlocks(props.text || ''), [props.text]);
  const size = props.compact ? 13 : 14.5;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: props.compact ? 8 : 12, fontSize: size, lineHeight: 1.65, color: 'var(--e-text-2)', minWidth: 0 }}>
      {blocks.map((b: Block, i: number) => {
        const k = 'b' + i;
        if (b.t === 'h') {
          const fs = [0, 22, 18.5, 16, 15, 14, 14][b.level];
          return <div key={k} role="heading" aria-level={b.level} style={{ fontSize: fs, fontWeight: 650, letterSpacing: '-.015em', color: 'var(--e-text)', marginTop: i ? 6 : 0, textWrap: 'balance' }}>{inline(b.text, k)}</div>;
        }
        if (b.t === 'p') return <p key={k} style={{ margin: 0, textWrap: 'pretty' }}>{inline(b.text, k)}</p>;
        if (b.t === 'hr') return <hr key={k} style={{ border: 0, borderTop: '1px solid var(--e-line)', margin: '4px 0' }} />;
        if (b.t === 'quote') return <blockquote key={k} style={{ margin: 0, padding: '8px 14px', borderRadius: 10, background: 'var(--e-card-2)', color: 'var(--e-text-2)' }}>{inline(b.text, k)}</blockquote>;
        if (b.t === 'code') return <CodeBlock key={k} lang={b.lang} code={b.code} />;
        if (b.t === 'table')
          return (
            <div key={k} style={{ overflowX: 'auto', border: '1px solid var(--e-line)', borderRadius: 12 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: size - 1 }}>
                <thead><tr>{b.head.map((c, j) => <th key={j} style={{ textAlign: 'left', padding: '8px 12px', background: 'var(--e-card-2)', color: 'var(--e-text)', fontWeight: 600, borderBottom: '1px solid var(--e-line)' }}>{inline(c, k + 'h' + j)}</th>)}</tr></thead>
                <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j} style={{ padding: '8px 12px', borderTop: ri ? '1px solid var(--e-line)' : 0, verticalAlign: 'top' }}>{inline(c, k + 'r' + ri + j)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        const ordered = b.t === 'ol';
        return (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {b.items.map((it, j) => (
              <div key={j} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', paddingLeft: it.depth * 18 }}>
                <span style={{ flex: 'none', minWidth: ordered ? 20 : 12, height: 20, display: 'grid', placeItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600, borderRadius: 6, color: it.task ? (it.done ? '#fff' : 'var(--e-text-4)') : 'var(--e-accent)', background: it.task ? (it.done ? 'var(--e-green)' : 'transparent') : ordered ? 'var(--e-blue-soft)' : 'transparent', border: it.task && !it.done ? '1.5px solid var(--e-line-2)' : 0, marginTop: 2 }}>{it.task ? (it.done ? '\u2713' : '') : ordered ? j + 1 : '\u2022'}</span>
                <span style={{ flex: 1, minWidth: 0, textWrap: 'pretty' }}>{inline(it.text, k + 'i' + j)}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
