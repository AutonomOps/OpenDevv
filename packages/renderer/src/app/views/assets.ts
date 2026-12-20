/**
 * opendevv/app/views/assets.ts
 *
 * The 3D assets page: categories, search, the asset grid and the asset detail viewer.
 * Split out of view.ts; reads the shared view context and writes template values onto ctx.out.
 */
import { buildView } from '../../classic/buildView';
import { DOCK, PAGES, PROP, ROBOT, STATE, truncate, usd } from '../constants';
import { fmtMs, graphModel, nodeView, toolKind } from '../graph';
import { hoverCard, inspector } from '../inspector';
import { MEMORY_KINDS } from '../../../../harness/src/context/memory';
import { MODEL_LABEL, priceOf, vsOpus } from '../../../../providers/src/pricing';
import { PROVIDERS, providerById } from '../../../../providers/src/providers';
import { fetchOriginalSkill, matchSkills } from '../../../../harness/src/context/skills';
import { skillDocView } from '../skillDoc';
import { extrasView } from '../extras';
import * as H from '../../../../harness/src/context';
import { BOT_GLYPH, OBJECT_GLYPH } from '../../../../runtime/src/shared/flat3d';
import type { ViewCtx } from './ctx';

/** The flat glyph a tile shows where WebGL cannot draw its asset: a robot's head, or a cube for a utility object. */
const assetGlyph = (kind: string): string => (kind === 'robot' ? BOT_GLYPH : OBJECT_GLYPH);

/** Favourite assets (ids), kept on this device; shown as the "Favourites" category. */
const FAVS_KEY = 'opendevv.assets.favs';
function loadFavs(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAVS_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function toggleFav(id: string): void {
  const favs = loadFavs();
  try {
    localStorage.setItem(FAVS_KEY, JSON.stringify(favs.includes(id) ? favs.filter((x) => x !== id) : [id, ...favs]));
  } catch {
    /* storage blocked */
  }
}

export function assetsSection(ctx: ViewCtx): void {
  const { st, s, e, v, out, page, dark, R } = ctx;
  /* assets page */
  const A = window.OPENDEVV_3D || { robots: [], utility: [], collections: {}, utilityCategories: {} };
  const favs = loadFavs();
  // The Favourites chip disappears with the last favourite; fall back to All instead of an empty grid.
  if (e.assetsCat === 'favs' && !favs.length) e.assetsCat = 'all';
  const cats = [
    { id: 'all', label: 'All 200' },
    ...(favs.length ? [{ id: 'favs', label: `Favourites · ${favs.length}` }] : []),
    { id: 'robots', label: `Robots · ${A.robots.length}` },
    { id: 'utility', label: `Utility · ${A.utility.length}` },
    ...Object.entries(A.collections || {}).map(([id, c]: any) => ({ id: 'col:' + id, label: c.label })),
    ...Object.entries(A.utilityCategories || {}).map(([id, c]: any) => ({ id: 'cat:' + id, label: c.label })),
  ];
  out.assetCats = cats.map((c) => ({
    key: c.id,
    label: c.label,
    bg: e.assetsCat === c.id ? 'var(--e-accent)' : 'var(--e-card)',
    fg: e.assetsCat === c.id ? 'var(--e-on-accent)' : 'var(--e-text-2)',
    onClick: () => {
      e.assetsCat = c.id;
      e.assetsN = 48;
      st.changed();
    },
  }));
  const q = e.assetsQ.toLowerCase();
  const list = [
    ...A.robots.map((r: any) => ({
      ...r,
      kind: 'robot',
      color: (A.collections[r.col] || {}).color,
      group: (A.collections[r.col] || {}).label,
    })),
    ...A.utility.map((x: any) => ({
      ...x,
      kind: 'utility',
      color: (A.utilityCategories[x.cat] || {}).color,
      group: (A.utilityCategories[x.cat] || {}).label,
    })),
  ]
    .filter(
      (x) =>
        e.assetsCat === 'all' ||
        (e.assetsCat === 'favs' && favs.includes(x.id)) ||
        (e.assetsCat === 'robots' && x.kind === 'robot') ||
        (e.assetsCat === 'utility' && x.kind === 'utility') ||
        e.assetsCat === 'col:' + x.col ||
        e.assetsCat === 'cat:' + x.cat,
    )
    .filter((x) => !q || (x.name + ' ' + x.use + ' ' + x.emotion + ' ' + x.id).toLowerCase().includes(q));
  out.assetCount = `${list.length} assets`;
  out.assetTiles = list.slice(0, e.assetsN).map((x) => ({
    key: x.id,
    obj: x.id,
    name: x.name,
    use: x.use,
    emotion: x.emotion,
    group: x.group || '',
    color: x.color || '#2F6BFF',
    glyph: assetGlyph(x.kind),
    play: e.hover === x.id,
    onEnter: () => {
      e.hover = x.id;
      st.changed();
    },
    onLeave: () => {
      if (e.hover === x.id) {
        e.hover = null;
        st.changed();
      }
    },
    onOpen: () => {
      e.assetOpen = x.id;
      e.assetState = 'running';
      st.changed();
    },
    n: (x.kind === 'robot' ? 'R' : 'U') + String(x.n).padStart(3, '0'),
  }));
  // asset detail: a large looping viewer, the agent states it reacts to, and where the graph uses it
  const ai = e.assetOpen ? list.findIndex((x) => x.id === e.assetOpen) : -1;
  const ax = ai >= 0 ? list[ai] : null;
  if (ax) {
    const usedBy = Object.entries(ROBOT)
      .filter(([, o]: any) => o === ax.id)
      .map(([k]: any) => k)
      .concat(
        Object.entries(PROP)
          .filter(([, o]: any) => o === ax.id)
          .map(([k]: any) => k + ' (prop)'),
      );
    const STS = [
      ['running', 'Working'],
      ['idle', 'Idle'],
      ['waiting', 'Needs approval'],
      ['done', 'Done'],
      ['failed', 'Failed'],
    ];
    out.ad = {
      has: true,
      obj: ax.id,
      name: ax.name,
      n: (ax.kind === 'robot' ? 'Robot R' : 'Asset U') + String(ax.n).padStart(3, '0'),
      group: ax.group || '',
      color: ax.color || '#2F6BFF',
      glyph: assetGlyph(ax.kind),
      emotion: ax.emotion,
      use: ax.use,
      story: ax.story || '',
      hasStory: !!ax.story,
      kind: ax.kind === 'robot' ? 'Agent robot' : 'Utility object',
      usedBy: usedBy.length ? usedBy.join(', ') : 'Library only',
      mstate: e.assetState || 'running',
      play: (e.assetState || 'running') === 'running',
      states: STS.map(([k, label]: any) => ({
        key: k,
        label,
        bg: (e.assetState || 'running') === k ? 'var(--e-accent)' : 'var(--e-card)',
        fg: (e.assetState || 'running') === k ? 'var(--e-on-accent)' : 'var(--e-text-2)',
        onClick: () => {
          e.assetState = k;
          st.changed();
        },
      })),
      onClose: () => {
        e.assetOpen = null;
        st.changed();
      },
      fav: favs.includes(ax.id),
      favLabel: favs.includes(ax.id) ? 'Favourite' : 'Add to favourites',
      favFill: favs.includes(ax.id) ? 'currentColor' : 'none',
      favFg: favs.includes(ax.id) ? 'var(--e-amber)' : 'var(--e-text-2)',
      onFav: () => {
        toggleFav(ax.id);
        st.changed();
      },
      onPrev: () => {
        const p = list[(ai - 1 + list.length) % list.length];
        e.assetOpen = p.id;
        st.changed();
      },
      onNext: () => {
        const p = list[(ai + 1) % list.length];
        e.assetOpen = p.id;
        st.changed();
      },
      pos: ai + 1 + ' of ' + list.length,
    };
  } else out.ad = { has: false };
  out.assetMore = list.length > e.assetsN;
  out.onAssetMore = () => {
    e.assetsN += 48;
    st.changed();
  };
  out.onAssetQ = (ev?: any) => {
    e.assetsQ = ev.target.value;
    e.assetsN = 48;
    st.changed();
  };
  out.assetsQ = e.assetsQ;
}
