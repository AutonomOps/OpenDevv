/** @jsx h */
/**
 * extras/components/Code.tsx
 *
 * <OpenDevvCode code="…" lang="sql" />: a dark, syntax-highlighted code panel with line numbers, a language label,
 * an optional title, copy and download buttons and a height cap with its own scroll. Used for Markdown code fences
 * in every Extras answer and for generated artefacts (DDL, OpenAPI, XState, …). Highlighting comes from syntax.ts;
 * the panel stays dark in both themes so code reads the same everywhere.
 */
import { h, react } from '../../../runtime/src/shared/react';
import { highlight, tokenColor } from '../syntax';

export interface CodeProps {
  code?: string;
  lang?: string;
  title?: string;
  /** CSS max-height of the scroll area, e.g. "420px". */
  maxHeight?: string;
  lineNumbers?: boolean;
  wrap?: boolean;
  /** Offer a download under this file name. */
  fileName?: string;
  /** Hide the header row (label + buttons). */
  bare?: boolean;
}

const BG = '#0A1222';
const FG = '#E6ECF7';

export function CodeView(p: CodeProps) {
  const R = react();
  const code = String(p.code ?? '');
  const lines = R.useMemo(() => highlight(code, p.lang || ''), [code, p.lang]);
  const [copied, setCopied] = R.useState(false);
  const copy = () => {
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, () => {});
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
    a.download = p.fileName || 'code.txt';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  const nums = p.lineNumbers !== false && lines.length > 1;
  const gutter = String(lines.length).length * 8 + 14;
  const btn = { height: 24, padding: '0 9px', borderRadius: 7, border: '1px solid rgba(255,255,255,.14)', background: 'transparent', color: 'rgba(230,236,247,.85)', cursor: 'pointer', fontSize: 11, fontFamily: 'var(--font-sans)' };
  return (
    <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(255,255,255,.06)', background: BG, color: FG, boxShadow: 'inset 0 1px 0 rgba(255,255,255,.04)' }}>
      {!p.bare && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid rgba(255,255,255,.07)', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'rgba(230,236,247,.55)' }}>
          {p.title ? <span style={{ color: FG, fontFamily: 'var(--font-sans)', fontWeight: 600, fontSize: 12 }}>{p.title}</span> : null}
          <span>{p.lang || 'text'}</span>
          <span style={{ opacity: 0.7 }}>{lines.length} line{lines.length === 1 ? '' : 's'}</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            {p.fileName ? <button onClick={download} style={btn}>Download</button> : null}
            <button onClick={copy} style={btn}>{copied ? 'Copied' : 'Copy'}</button>
          </span>
        </div>
      )}
      <div style={{ maxHeight: p.maxHeight || 'none', overflow: 'auto', padding: '10px 0' }}>
        <pre style={{ margin: 0, fontFamily: 'var(--font-mono)', fontSize: 12.5, lineHeight: 1.6, whiteSpace: p.wrap ? 'pre-wrap' : 'pre', wordBreak: p.wrap ? 'break-word' : 'normal', minWidth: 'max-content' }}>
          {lines.map((toks: any, i: any) => (
            <div key={i} style={{ display: 'flex', paddingRight: 16 }}>
              {nums ? <span style={{ width: gutter, flex: 'none', textAlign: 'right', paddingRight: 12, color: 'rgba(230,236,247,.28)', userSelect: 'none' }}>{i + 1}</span> : <span style={{ width: 14, flex: 'none' }} />}
              <span style={{ flex: 1, minWidth: 0 }}>
                {toks.length ? toks.map((t: any, j: any) => <span key={j} style={{ color: tokenColor(t.kind, true) || undefined, fontStyle: t.kind === 'com' ? 'italic' : undefined }}>{t.text}</span>) : '\u200b'}
              </span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
