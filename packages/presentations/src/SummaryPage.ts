/**
 * present/SummaryPage.ts
 *
 * Renders one A4 page (794 × 1123 CSS px) of the Quick PDF summary in the chosen design system: the cover (theme
 * cover art from AIM_DESIGN.coverHTML, abstract, key facts) or a body page (running header, blocks, footer). Visual
 * blocks are drawn by the AIMinds runtime (window.AIMVisual), the same component that draws them in the chat.
 * Exposed as the global component `OpenDevvSummaryPage`; the PresentPanel template mounts one per page, both in the
 * scaled preview and in the full-size capture stage.
 */
import { h } from '../../runtime/src/shared/react';
import { PAGE } from './summary';
import type { PageDesign } from './design';
import type { PageBlock, PageModel, SummaryDoc } from './types';

export interface SummaryPageProps {
  page: PageModel;
  n: number;
  total: number;
  doc: SummaryDoc;
  design: PageDesign;
  /** "Ask Code · zustand · 6 Dec 2026 · Claude Haiku 5.5" */
  meta: string;
}

const alpha = (hex: string, a: number): string => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

function block(b: PageBlock, d: PageDesign, key: string): any {
  const body = { fontFamily: d.body, fontSize: 13.5, lineHeight: 1.62, color: d.ink, margin: 0 };
  switch (b.t) {
    case 'h':
      return h(
        'div',
        { key, style: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 6 } },
        h('span', { style: { width: 28, height: 28, borderRadius: 9, flex: 'none', display: 'grid', placeItems: 'center', background: d.accent, color: d.onAccent, fontFamily: d.mono, fontSize: 12, fontWeight: 700 } }, String(b.n).padStart(2, '0')),
        h('div', { style: { fontFamily: d.display, fontSize: 23, lineHeight: 1.18, letterSpacing: '-0.01em', color: d.ink, textTransform: d.upper ? 'uppercase' : 'none' } }, b.text),
      );
    case 'p':
      return h('p', { key, style: { ...body, textWrap: 'pretty' } }, b.text);
    case 'ul':
      return h(
        'ul',
        { key, style: { ...body, listStyle: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 } },
        b.items.map((it, i) => h('li', { key: i, style: { display: 'flex', gap: 10 } }, h('span', { style: { width: 6, height: 6, borderRadius: 6, background: d.accent, flex: 'none', marginTop: 8 } }), h('span', null, it))),
      );
    case 'table':
      return h(
        'table',
        { key, style: { width: '100%', borderCollapse: 'collapse', fontFamily: d.body, fontSize: 12.2, color: d.ink, borderRadius: 10, overflow: 'hidden' } },
        h('thead', null, h('tr', null, b.columns.map((c, i) => h('th', { key: i, style: { textAlign: 'left', padding: '9px 10px', background: d.surface2, color: d.mute, fontSize: 10.5, letterSpacing: '.06em', textTransform: 'uppercase', fontWeight: 650 } }, c)))),
        h('tbody', null, b.rows.map((r, ri) => h('tr', { key: ri, style: { borderBottom: `1px solid ${d.line}` } }, r.map((c, ci) => h('td', { key: ci, style: { padding: '7px 10px', verticalAlign: 'top', lineHeight: 1.45 } }, c))))),
      );
    case 'callout':
      return h(
        'div',
        { key, style: { borderRadius: Math.min(d.radius, 16), background: alpha(d.accent, d.dark ? 0.16 : 0.08), padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 } },
        h('span', { style: { alignSelf: 'flex-start', fontFamily: d.mono, fontSize: 10, letterSpacing: '.1em', textTransform: 'uppercase', color: d.accent, fontWeight: 700 } }, b.label),
        h('span', { style: { ...body, fontSize: 13.2 } }, b.text),
      );
    case 'code':
      return h(
        'div',
        { key, style: { borderRadius: 12, background: '#0B1020', color: '#DCE6FF', padding: '12px 14px', fontFamily: d.mono, fontSize: 11.4, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflow: 'hidden', maxHeight: 18 * 17 + 40 } },
        h('div', { style: { fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: '#7F8DB5', marginBottom: 6 } }, b.lang),
        b.text,
      );
    case 'cites':
      return h(
        'div',
        { key, style: { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' } },
        h('span', { style: { fontFamily: d.mono, fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: d.mute, marginRight: 4 } }, 'Cited'),
        b.items.map((c, i) => h('span', { key: i, style: { fontFamily: d.mono, fontSize: 10.5, padding: '3px 8px', borderRadius: 7, background: d.surface2, color: d.ink } }, c)),
      );
    case 'visual': {
      const V = (window as any).AIMVisual;
      return h(
        'div',
        { key, style: { borderRadius: Math.min(d.radius, 18), background: d.surface, boxShadow: `0 0 0 1px ${d.line}`, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, height: 400, overflow: 'hidden' } },
        h('span', { style: { fontFamily: d.body, fontSize: 12, fontWeight: 650, color: d.mute } }, b.name),
        h('div', { style: { flex: 1, minHeight: 0, overflow: 'hidden' } }, V ? h(V, { spec: b.spec }) : h('div', { style: { fontFamily: d.body, fontSize: 12, color: d.mute } }, 'Visual runtime not loaded')),
      );
    }
    case 'list': {
      const tone = b.tone === 'risk' ? d.accent3 : d.accent;
      return h(
        'div',
        { key, style: { borderRadius: Math.min(d.radius, 18), background: d.surface, boxShadow: `0 0 0 1px ${d.line}`, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 } },
        h('div', { style: { fontFamily: d.display, fontSize: 18, color: d.ink, textTransform: d.upper ? 'uppercase' : 'none' } }, b.title),
        b.items.map((it, i) =>
          h(
            'div',
            { key: i, style: { display: 'flex', gap: 10, alignItems: 'flex-start' } },
            h('span', { style: { width: 20, height: 20, borderRadius: 6, flex: 'none', display: 'grid', placeItems: 'center', background: alpha(tone, 0.14), color: tone, fontFamily: d.mono, fontSize: 10.5, fontWeight: 700 } }, String(i + 1)),
            h('span', { style: { ...body, fontSize: 13 } }, it),
          ),
        ),
      );
    }
  }
}

function cover(p: SummaryPageProps): any {
  const d = p.design;
  const art = d.cover
    ? h('div', { style: { width: PAGE.w, height: Math.round((PAGE.w * 9) / 16), overflow: 'hidden', containerType: 'inline-size', position: 'relative' }, dangerouslySetInnerHTML: { __html: d.cover } })
    : h(
        'div',
        { style: { width: PAGE.w, height: Math.round((PAGE.w * 9) / 16), background: `linear-gradient(135deg, ${d.accent}, ${d.accent2})`, display: 'flex', alignItems: 'flex-end', padding: '0 64px 48px', boxSizing: 'border-box' } },
        h('div', { style: { fontFamily: d.display, fontSize: 46, lineHeight: 1.05, color: d.onAccent } }, p.doc.title),
      );
  return h(
    'div',
    { style: { width: PAGE.w, height: PAGE.h, background: d.bg2, color: d.ink, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' } },
    art,
    h(
      'div',
      { style: { flex: 1, minHeight: 0, padding: '34px 64px 40px', display: 'flex', flexDirection: 'column', gap: 22, boxSizing: 'border-box' } },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
        h('span', { style: { fontFamily: d.mono, fontSize: 10.5, letterSpacing: '.14em', textTransform: 'uppercase', color: d.accent, fontWeight: 700 } }, 'Summary'),
        p.doc.subtitle ? h('div', { style: { fontFamily: d.display, fontSize: 22, lineHeight: 1.25, color: d.ink } }, p.doc.subtitle) : null,
        h('p', { style: { fontFamily: d.body, fontSize: 15, lineHeight: 1.62, color: d.ink, margin: 0, textWrap: 'pretty' } }, p.doc.abstract),
      ),
      p.doc.keyFacts.length
        ? h(
            'div',
            { style: { display: 'grid', gridTemplateColumns: `repeat(${Math.min(4, p.doc.keyFacts.length)}, minmax(0, 1fr))`, gap: 12 } },
            p.doc.keyFacts.map((f, i) =>
              h(
                'div',
                { key: i, style: { borderRadius: Math.min(d.radius, 18), background: d.surface, boxShadow: `0 0 0 1px ${d.line}`, padding: '14px 14px 12px', display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 } },
                h('span', { style: { fontFamily: d.display, fontSize: 28, lineHeight: 1.05, color: [d.accent, d.accent2, d.accent3, d.accent][i % 4], overflowWrap: 'anywhere' } }, f.value),
                h('span', { style: { fontFamily: d.body, fontSize: 12, fontWeight: 650, color: d.ink } }, f.label),
                f.note ? h('span', { style: { fontFamily: d.body, fontSize: 11, lineHeight: 1.4, color: d.mute } }, f.note) : null,
              ),
            ),
          )
        : null,
      h('div', { style: { flex: 1 } }),
      h(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', gap: 16, borderTop: `1px solid ${d.line}`, paddingTop: 12, fontFamily: d.body, fontSize: 11, color: d.mute } },
        h('span', null, p.meta),
        h('span', null, p.doc.audience ? `For ${p.doc.audience}` : `${d.name} · ${d.system}`),
      ),
    ),
  );
}

export function SummaryPage(p: SummaryPageProps): any {
  if (!p || !p.page || !p.design || !p.doc) return null;
  if (p.page.kind === 'cover') return cover(p);
  const d = p.design;
  return h(
    'div',
    { style: { width: PAGE.w, height: PAGE.h, background: d.bg, color: d.ink, overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: `${PAGE.padTop}px ${PAGE.padX}px ${PAGE.padBottom}px`, boxSizing: 'border-box' } },
    h(
      'div',
      { style: { height: PAGE.head, flex: 'none', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, borderBottom: `1px solid ${d.line}`, marginBottom: 18, fontFamily: d.body, fontSize: 10.5, color: d.mute } },
      h('span', { style: { letterSpacing: '.08em', textTransform: 'uppercase', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 520 } }, p.doc.title),
      h('span', { style: { fontFamily: d.mono, whiteSpace: 'nowrap' } }, `${p.n} / ${p.total}`),
    ),
    h('div', { style: { flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 14 } }, p.page.blocks.map((b, i) => block(b, d, 'b' + i))),
    h(
      'div',
      { style: { height: PAGE.foot, flex: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', fontFamily: d.body, fontSize: 10, color: d.mute } },
      h('span', null, `OpenDevv · ${p.meta}`),
      h('span', null, d.system),
    ),
  );
}
