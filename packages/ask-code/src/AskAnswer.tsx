/** @jsx h */
/**
 * askcode/AskAnswer.tsx
 *
 * Renders one Ask Code answer: Markdown (headings, lists, tables, code, emphasis, links) with every `path:line`
 * reference turned into a citation chip that lights the node on the graph, plus visual cards drawn by the AIMinds
 * runtime (`window.AIMVisual`). Mounted from the OpenDevv template as the global `OpenDevvAskAnswer`.
 *
 * Props: blocks ({t:'md',text} | {t:'card', name, spec}), onCite(file, line), known(file) → boolean.
 */
import { h, react } from '../../runtime/src/shared/react';
import { CodeWidget, canRender } from './view/CodeWidget';

export interface AnswerCard {
  t: 'card';
  name: string;
  spec: any;
  /** A code widget (askcode/widgets), drawn by OpenDevv's own renderer; other cards are AIMinds chat visuals. */
  code?: boolean;
}
export type AnswerBlock = { t: 'md'; text: string } | AnswerCard;

export interface AskAnswerProps {
  blocks: AnswerBlock[];
  onCite?: (file: string, line: number) => void;
  known?: (file: string) => boolean;
  /** 'glossy' draws code widgets in the dark teal skin and AIMinds visuals on a white paper card. */
  skin?: 'light' | 'glossy';
}

const CITE = /^([\w@./-]+\.[A-Za-z0-9]{1,6}):(\d+)(?:-\d+)?$/;

function inline(text: string, p: AskAnswerProps, key: string): any[] {
  const out: any[] = [];
  const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${key}-${i++}`;
    if (tok.startsWith('`')) {
      const body = tok.slice(1, -1);
      const c = body.match(CITE);
      if (c && (!p.known || p.known(c[1])))
        out.push(
          h('button', { key: k, type: 'button', title: 'Show on the graph', onClick: () => p.onCite && p.onCite(c[1], Number(c[2])), // display:inline (not inline-flex) so a long path:line wraps like text; clone keeps the pill padding on every line
          style: { all: 'unset', cursor: 'pointer', display: 'inline', padding: '1px 7px', margin: '0 1px', borderRadius: 7, background: 'var(--e-blue-soft)', color: 'var(--e-blue-ink)', fontFamily: 'var(--font-mono)', fontSize: '0.86em', lineHeight: 1.7, overflowWrap: 'anywhere', wordBreak: 'break-word', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } }, h('svg', { width: 10, height: 10, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, style: { display: 'inline', verticalAlign: '-1px', marginRight: 4 } }, h('circle', { cx: 12, cy: 12, r: 4 }), h('path', { d: 'M12 2v4M12 18v4M2 12h4M18 12h4' })), body),
        );
      else out.push(h('code', { key: k, style: { fontFamily: 'var(--font-mono)', fontSize: '0.88em', background: 'var(--e-chip)', padding: '1px 6px', borderRadius: 6, overflowWrap: 'anywhere', wordBreak: 'break-word', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } }, body));
    } else if (tok.startsWith('**')) out.push(h('strong', { key: k, style: { fontWeight: 650 } }, tok.slice(2, -2)));
    else if (tok.startsWith('[')) {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/)!;
      out.push(h('a', { key: k, href: lm[2], target: '_blank', rel: 'noreferrer', style: { color: 'var(--e-accent)' } }, lm[1]));
    } else out.push(h('em', { key: k }, tok.slice(1, -1)));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function markdown(text: string, p: AskAnswerProps, key: string): any[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: any[] = [];
  let i = 0;
  let n = 0;
  const K = (): string => `${key}-${n++}`;
  while (i < lines.length) {
    const ln = lines[i];
    if (/^\s*```/.test(ln)) {
      const lang = ln.replace(/^\s*```/, '').trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push(h('pre', { key: K(), style: { margin: '10px 0', padding: '12px 14px', borderRadius: 12, background: '#0B1020', color: '#DCE6FF', fontFamily: 'var(--font-mono)', fontSize: 12.5, lineHeight: 1.6, overflowX: 'auto' } }, lang ? h('div', { style: { fontSize: 10.5, letterSpacing: '.08em', textTransform: 'uppercase', color: '#7F8DB5', marginBottom: 6 } }, lang) : null, body.join('\n')));
      continue;
    }
    const hd = ln.match(/^(#{1,4})\s+(.*)/);
    if (hd) {
      const lvl = hd[1].length;
      out.push(h('div', { key: K(), role: 'heading', 'aria-level': lvl + 1, style: { fontSize: lvl === 1 ? 19 : lvl === 2 ? 16.5 : 15, fontWeight: 650, margin: '14px 0 6px', letterSpacing: '-0.01em', color: 'var(--e-text)', overflowWrap: 'anywhere' } }, inline(hd[2], p, K())));
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(ln)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        if (!/^\s*\|[\s:-]+\|[\s|:-]*$/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split('|').map((c) => c.trim()));
        i++;
      }
      out.push(h('div', { key: K(), style: { overflowX: 'auto', margin: '10px 0' } }, h('table', { style: { borderCollapse: 'collapse', fontSize: 13, width: '100%' } }, h('tbody', null, rows.map((r, ri) => h('tr', { key: ri, style: { borderBottom: '1px solid var(--e-line)' } }, r.map((c, ci) => h(ri === 0 ? 'th' : 'td', { key: ci, style: { textAlign: 'left', padding: '6px 10px', fontWeight: ri === 0 ? 600 : 400, color: ri === 0 ? 'var(--e-text-2)' : 'var(--e-text)' } }, inline(c, p, `${key}-t${ri}-${ci}`)))))))));
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(ln)) {
      const ordered = /^\s*\d/.test(ln);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
      out.push(h(ordered ? 'ol' : 'ul', { key: K(), style: { margin: '6px 0', paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 4 } }, items.map((t, ti) => h('li', { key: ti, style: { lineHeight: 1.6, overflowWrap: 'anywhere', minWidth: 0 } }, inline(t, p, `${key}-l${ti}`)))));
      continue;
    }
    if (!ln.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(```|#{1,4}\s|\||[-*•]\s|\d+[.)]\s)/.test(lines[i])) para.push(lines[i++]);
    // A streamed table can stop after its first pipe. Always consume at least one line.
    if (!para.length) para.push(lines[i++]);
    out.push(h('p', { key: K(), style: { margin: '6px 0', lineHeight: 1.65, textWrap: 'pretty', overflowWrap: 'anywhere' } }, inline(para.join(' '), p, K())));
  }
  return out;
}

export function AskAnswer(p: AskAnswerProps): any {
  const R = react();
  const [, tick] = R.useState(0);
  const Visual = (window as any).AIMVisual;
  R.useEffect(() => {
    if (Visual) return undefined;
    const t = setInterval(() => (window as any).AIMVisual && (tick((x: number) => x + 1), clearInterval(t)), 400);
    return () => clearInterval(t);
  }, [!!Visual]);
  const blocks = p.blocks || [];
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14.5, color: 'var(--e-text)', minWidth: 0 } },
    blocks.map((b, bi) =>
      b.t === 'md'
        ? h('div', { key: bi }, markdown(b.text, p, 'b' + bi))
        : (b as AnswerCard).code && canRender(b.spec && b.spec.type)
          ? h('div', { key: bi, style: { margin: '10px 0', minWidth: 0 } }, h(CodeWidget, { spec: b.spec, skin: p.skin === 'glossy' ? 'glossy' : 'light', caption: b.name, onCite: p.onCite }))
          : h(
            'figure',
            { key: bi, style: { margin: '10px 0', padding: '12px', borderRadius: 18, color: p.skin === 'glossy' ? '#0F1522' : undefined, background: p.skin === 'glossy' ? 'linear-gradient(180deg, #FFFFFF, #F2F8F7)' : 'var(--e-card, #fff)', border: p.skin === 'glossy' ? '0' : '1px solid var(--e-line)', boxShadow: '0 1px 2px rgba(15,21,34,.04)', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden', ['--ga-font-ui' as any]: 'var(--font-sans)', ['--ga-font-mono' as any]: 'var(--font-mono)' } },
            h('figcaption', { style: { display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 10.5, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--e-text-3)', marginBottom: 8 } }, h('span', { style: { width: 6, height: 6, borderRadius: 9, background: 'var(--e-accent)' } }), b.name),
            Visual ? h(Visual, { spec: b.spec }) : h('div', { style: { padding: 24, textAlign: 'center', color: 'var(--e-text-3)', fontSize: 13 } }, 'Loading the visual library…'),
          ),
    ),
  );
}
