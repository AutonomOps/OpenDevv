/** @jsx h */
/**
 * extras/components/CodeEditor.tsx
 *
 * <OpenDevvCodeEditor>: CodeWhisper's input. A transparent textarea over a syntax-highlighted copy of the same text
 * (syntax.ts), with a line-number gutter; scroll positions stay in sync. Line notes from "Explain line by line"
 * show as dots in the gutter and as a tooltip when the pointer rests on that line. Every handler of the plain
 * textarea is passed through, so selection focus, drops and shortcuts keep working.
 * Also <OpenDevvSections>: an answer split at "## " headings into sections that fold and unfold.
 */
import { h, react } from '../../../runtime/src/shared/react';
import { highlight, tokenColor } from '../syntax';
import { Markdown } from './Markdown';

const LH = 20;
const PAD = 12;

export function CodeEditor(p: { value?: string; lang?: string; placeholder?: string; notes?: Record<string, string>; inputRef?: any; onInput?: any; onSelect?: any; onKeyDown?: any; onDrop?: any; onDragOver?: any; minHeight?: number }) {
  const R = react();
  const pre = R.useRef(null) as { current: HTMLPreElement | null };
  const gut = R.useRef(null) as { current: HTMLDivElement | null };
  const [tip, setTip] = R.useState(null as null | { y: number; text: string; line: number });
  const value = p.value || '';
  const lines = R.useMemo(() => highlight(value, p.lang || 'ts'), [value, p.lang]);
  const dark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
  const notes = p.notes || {};
  const onScroll = (e: any) => { const t = e.target; if (pre.current) { pre.current.scrollTop = t.scrollTop; pre.current.scrollLeft = t.scrollLeft; } if (gut.current) gut.current.scrollTop = t.scrollTop; setTip(null); };
  const onMove = (e: any) => {
    const t = e.target as HTMLTextAreaElement;
    const r = t.getBoundingClientRect();
    const line = Math.floor((e.clientY - r.top + t.scrollTop - PAD) / LH) + 1;
    const n = notes[String(line)];
    setTip(n ? { y: (line - 1) * LH + PAD - t.scrollTop, text: n, line } : null);
  };
  const font = { fontFamily: 'var(--font-mono)', fontSize: 12.5, lineHeight: LH + 'px', tabSize: 2, whiteSpace: 'pre', margin: 0, padding: PAD } as Record<string, unknown>;
  const count = Math.max(1, value.split('\n').length);
  return (
    <div style={{ position: 'relative', display: 'flex', minHeight: p.minHeight || 260, height: Math.min(560, Math.max(p.minHeight || 260, count * LH + PAD * 2 + 4)), borderRadius: 14, border: '1px solid var(--e-line)', background: 'var(--e-card-2)', overflow: 'hidden' }}>
      <div ref={gut} aria-hidden="true" style={{ ...font, width: 46, flex: 'none', paddingRight: 8, textAlign: 'right', color: 'var(--e-text-4)', overflow: 'hidden', borderRight: '1px solid var(--e-line)', userSelect: 'none' }}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} title={notes[String(i + 1)] || ''} style={{ position: 'relative', color: notes[String(i + 1)] ? 'var(--e-accent)' : undefined, fontWeight: notes[String(i + 1)] ? 650 : 400 }}>
            {notes[String(i + 1)] ? <span style={{ position: 'absolute', left: 4, top: 7, width: 6, height: 6, borderRadius: 3, background: 'var(--e-accent)' }} /> : null}
            {i + 1}
          </div>
        ))}
      </div>
      <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <pre ref={pre} aria-hidden="true" style={{ ...font, position: 'absolute', inset: 0, overflow: 'hidden', color: 'var(--e-text)', pointerEvents: 'none' }}>
          {value ? (lines as { text: string; kind: string }[][]).map((ln: { text: string; kind: string }[], i: number) => <div key={i}>{ln.length ? ln.map((t: { text: string; kind: string }, j: number) => <span key={j} style={{ color: tokenColor(t.kind as any, dark) }}>{t.text}</span>) : ' '}</div>) : <span style={{ color: 'var(--e-text-4)' }}>{p.placeholder || ''}</span>}
        </pre>
        <textarea ref={p.inputRef} value={value} onInput={p.onInput} onChange={() => undefined} onSelect={p.onSelect} onKeyDown={p.onKeyDown} onDrop={p.onDrop} onDragOver={p.onDragOver} onScroll={onScroll} onMouseMove={onMove} onMouseLeave={() => setTip(null)} spellCheck={false} aria-label="Code" wrap="off"
          style={{ ...font, position: 'absolute', inset: 0, width: '100%', height: '100%', resize: 'none', border: 0, outline: 'none', background: 'transparent', color: 'transparent', caretColor: 'var(--e-text)', overflow: 'auto' }} />
        {tip ? <div role="tooltip" style={{ position: 'absolute', left: 16, right: 16, top: Math.max(4, tip.y + LH + 2), zIndex: 3, padding: '8px 10px', borderRadius: 10, background: 'var(--e-text)', color: 'var(--e-card)', fontSize: 12, lineHeight: 1.45, boxShadow: 'var(--shadow-pop)', pointerEvents: 'none', whiteSpace: 'normal' }}><b style={{ fontWeight: 650 }}>Line {tip.line} · </b>{tip.text}</div> : null}
      </div>
    </div>
  );
}

/** An answer whose "## " sections fold and unfold (CodeWhisper). Text before the first heading stays open. */
export function Sections(p: { text?: string }) {
  const text = p.text || '';
  const parts = text.split(/\n(?=## )/);
  const head = parts[0].startsWith('## ') ? '' : parts.shift() || '';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {head.trim() ? <Markdown text={head} /> : null}
      {parts.map((s, i) => {
        const nl = s.indexOf('\n');
        const title = (nl < 0 ? s : s.slice(0, nl)).replace(/^##\s+/, '');
        return (
          <details key={i} open style={{ borderRadius: 12, border: '1px solid var(--e-line)', padding: '6px 12px' }}>
            <summary style={{ cursor: 'pointer', fontSize: 15, fontWeight: 650, color: 'var(--e-text)', padding: '4px 0' }}>{title}</summary>
            <div style={{ paddingTop: 6 }}><Markdown text={nl < 0 ? '' : s.slice(nl + 1)} /></div>
          </details>
        );
      })}
    </div>
  );
}
