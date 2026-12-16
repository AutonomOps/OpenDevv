/**
 * opendevv/app/views/connectGraph.ts
 *
 * The route map at the top of the Connect window: OpenDevv → route hub → providers (one column per tier) → model.
 *
 * Layout is in real pixels: the panel's width is measured with a ResizeObserver (store.connectGraphRef) and the SVG
 * uses the same width as its viewBox, so edges meet the HTML nodes exactly at every size. Narrow panels switch the
 * provider chips to logo-only.
 *
 * Edge states: live (the connection in use: green, flowing), focus (the provider you selected: blue, flowing) and
 * idle (thin, still).
 */
import { MODEL_LABEL, priceOf } from '../../../../providers/src/pricing';
import { PROVIDERS, ROUTES, TIERS, type Provider, type ProviderGroup, type ProviderTier } from '../../../../providers/src/providers';

export interface GraphInput {
  /** Panel width in px (measured; 880 until the first measurement). */
  width: number;
  mode: ProviderGroup;
  /** Provider in use (any route), or ''. */
  activeId: string;
  /** Provider selected on the map, or ''. */
  focusId: string;
  models: Record<string, string>;
  /** Providers that would connect right now (key saved, server configured). */
  ready: (p: Provider) => boolean;
  logo: (p: Provider) => { src: string; filter: string } | null;
  onFocus: (id: string) => void;
}

const ROW = 52; // chip height 40 + 12 gap
const TOP = 50; // room for the column labels
const BOTTOM = 22;
const PAD = 14;
const CORE_W = 74;
const HUB_W = 138;

/** Route hub icons (24×24 stroke paths). */
const HUB_ICON: Record<ProviderGroup, string> = {
  test: 'M9 3h6M10 3v6L4.5 18.5A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2.5L14 9V3M7.5 15h9',
  key: 'M15.5 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM12 11v10M12 17h3M12 14h2',
  sub: 'M4 7h16v12H4zM4 11h16M8 15h3',
  hosted: 'M4 5h16v5H4zM4 14h16v5H4zM8 7.5h.01M8 16.5h.01',
};

/** Model card text for a provider: label and price line. */
function modelLine(p: Provider, models: Record<string, string>): { label: string; price: string } {
  if (p.group === 'test') return { label: models.test || 'Trial model', price: models.test ? 'Operator funded' : 'Check availability' };
  if (p.api === 'runtime') return { label: p.id === 'codex' ? 'Codex · ChatGPT plan' : 'Claude Code · your plan', price: 'Billed to your plan' };
  const id = models[p.id] || p.defaultModel || '';
  if (!id) return { label: 'Pick a model', price: p.group === 'hosted' ? 'Free · your hardware' : 'Load models or type an id' };
  const label = (MODEL_LABEL as Record<string, string>)[id] || id;
  if (p.group === 'hosted') return { label, price: 'Free · your hardware' };
  if (p.tier === 'plan') return { label, price: 'Included in your plan' };
  const pr = priceOf(id);
  return { label, price: pr ? `$${pr[0]} / $${pr[1]} per M tokens` : 'Priced by your account' };
}

const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const k = Math.max(24, (x2 - x1) * 0.5);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + k).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - k).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
};

const EDGE = {
  live: { stroke: 'var(--e-green)', width: '2.6', dash: '8 6', anim: 'cm-flow 0.9s linear infinite', opacity: '1' },
  focus: { stroke: 'var(--e-accent)', width: '2.2', dash: '6 8', anim: 'cm-flow 1.2s linear infinite', opacity: '1' },
  idle: { stroke: 'var(--e-edge, var(--e-line-2))', width: '1.3', dash: 'none', anim: 'none', opacity: '.9' },
};

export function routeGraph(g: GraphInput) {
  const W = Math.max(480, g.width || 880);
  const route = ROUTES.find((r) => r.id === g.mode)!;
  const inMode = PROVIDERS.filter((p) => p.group === g.mode);
  const tiers = Array.from(new Set(inMode.map((p) => p.tier))) as ProviderTier[];
  const rows = Math.max(1, ...tiers.map((t) => inMode.filter((p) => p.tier === t).length));
  const H = Math.max(220, TOP + rows * ROW + BOTTOM);
  const cy = TOP + (H - TOP - BOTTOM) / 2;
  const focus = inMode.find((p) => p.id === g.focusId) || null;
  const live = inMode.find((p) => p.id === g.activeId) || null;

  // Horizontal plan: [core][hub] … columns … [model], all in px. Three densities, tried in order:
  //   full    named chips (104 to 136 px), full OpenDevv and hub cards
  //   medium  logo-only chips (46 px)
  //   narrow  logo-only chips, icon-only OpenDevv and hub cards, a smaller model card
  const n = tiers.length;
  const plan = (coreW: number, hubW: number, modelW: number) => {
    const coreR = PAD + coreW;
    const hubX = coreR + 24 + hubW / 2;
    const hubR = hubX + hubW / 2;
    const modelL = W - PAD - modelW;
    const left = hubR + 26;
    const right = modelL - 26;
    return { coreW, hubW, modelW, coreR, hubX, hubR, modelL, left, span: Math.max(40, right - left) };
  };
  let L = plan(CORE_W, HUB_W, Math.round(Math.min(188, Math.max(132, W * 0.2))));
  let chipW = Math.min(136, (L.span - (n - 1) * 16) / n);
  let density: 'full' | 'medium' | 'narrow' = 'full';
  if (chipW < 104) {
    density = 'medium';
    chipW = 46;
    if (L.span < n * 46 + (n - 1) * 16) {
      density = 'narrow';
      L = plan(46, 46, 120);
    }
  }
  const compact = density !== 'full';
  const gapCol = n > 1 ? Math.max(6, (L.span - n * chipW) / (n - 1)) : 0;
  const colX = (i: number) => (n === 1 ? L.left + L.span / 2 : L.left + chipW / 2 + i * (chipW + gapCol));
  const { coreR, hubX, hubR, modelL } = L;
  const modelW = L.modelW;

  const nodes: any[] = [];
  const labels: any[] = [];
  const pos: Record<string, { x: number; y: number }> = {};
  tiers.forEach((t, ti) => {
    const list = inMode.filter((p) => p.tier === t);
    const x = colX(ti);
    if (!compact || n === 1) labels.push({ key: 'l-' + t, left: x + 'px', title: TIERS[t].short.toUpperCase(), sub: t === 'personal' || t === 'enterprise' ? 'TOP 3' : '', hasSub: t === 'personal' || t === 'enterprise' });
    list.forEach((p, i) => {
      const y = cy - ((list.length - 1) * ROW) / 2 + i * ROW;
      pos[p.id] = { x, y };
      const isLive = !!live && live.id === p.id;
      const isFocus = !!focus && focus.id === p.id;
      const lg = g.logo(p);
      nodes.push({
        key: p.id,
        left: x + 'px',
        top: y + 'px',
        width: chipW + 'px',
        compact,
        full: !compact,
        name: p.name.replace(' subscription', '').replace('Any OpenAI-compatible server', 'Any server'),
        title: `${p.name} · ${p.vendor}`,
        hasLogo: !!lg,
        noLogo: !lg,
        logo: lg ? lg.src : '',
        logoFilter: lg ? lg.filter : 'none',
        mark: p.mark,
        color: p.color,
        hasRank: !!p.rank,
        rank: p.rank ? '#' + p.rank : '',
        border: isLive ? 'var(--e-green)' : isFocus ? 'var(--e-accent)' : 'var(--e-line)',
        ring: isLive ? '0 0 0 3px var(--e-green-soft), 0 12px 26px -14px var(--e-green)' : isFocus ? '0 0 0 3px var(--e-blue-soft), 0 12px 26px -14px var(--e-accent)' : 'var(--e-node-shadow)',
        nameFg: isLive || isFocus ? 'var(--e-text)' : 'var(--e-text-2)',
        dot: isLive ? 'var(--e-green)' : g.ready(p) ? 'var(--e-accent)' : 'transparent',
        hasDot: isLive || g.ready(p),
        delay: `${(0.035 * (ti * 3 + i)).toFixed(3)}s`,
        onClick: () => g.onFocus(p.id),
      });
    });
  });

  const edges: any[] = [];
  edges.push({ key: 'core-hub', d: curve(coreR, cy, hubX - L.hubW / 2, cy), ...EDGE[live ? 'live' : focus ? 'focus' : 'idle'] });
  inMode.forEach((p) => {
    const q = pos[p.id];
    const st = live && live.id === p.id ? 'live' : focus && focus.id === p.id ? 'focus' : 'idle';
    edges.push({ key: 'hub-' + p.id, d: curve(hubR, cy, q.x - chipW / 2, q.y), ...EDGE[st] });
  });
  const target = focus || live;
  const ml = target ? modelLine(target, g.models) : null;
  const modelY = target ? pos[target.id].y : cy;
  const targetLive = !!target && !!live && live.id === target.id;
  if (target) edges.push({ key: 'to-model', d: curve(pos[target.id].x + chipW / 2, pos[target.id].y, modelL, modelY), ...EDGE[targetLive ? 'live' : 'focus'] });
  // Idle edges first so the lit route is drawn on top.
  edges.sort((a, b) => (a.anim === 'none' ? 0 : 1) - (b.anim === 'none' ? 0 : 1));

  return {
    h: H + 'px',
    viewBox: `0 0 ${W} ${H}`,
    nodes,
    edges,
    labels,
    core: { full: density !== 'narrow', left: PAD + 'px', top: cy + 'px', width: L.coreW + 'px', sub: live ? 'connected' : focus ? 'previewing' : 'pick a route' },
    hub: {
      full: density !== 'narrow',
      left: hubX + 'px',
      top: cy + 'px',
      width: L.hubW + 'px',
      pad: density === 'narrow' ? '7px' : '10px 11px',
      title: route.title,
      sub: `${inMode.length} ${g.mode === 'hosted' ? 'engines' : g.mode === 'test' ? 'trial' : g.mode === 'sub' ? 'plans' : 'providers'}`,
      icon: HUB_ICON[g.mode],
      border: live ? 'var(--e-green)' : 'var(--e-accent)',
    },
    model: {
      left: modelL + 'px',
      top: modelY + 'px',
      width: modelW + 'px',
      has: !!target,
      label: ml ? ml.label : 'Pick a provider',
      price: ml ? ml.price : 'Its model shows here',
      state: targetLive ? 'LIVE' : target ? 'PREVIEW' : 'MODEL',
      stateBg: targetLive ? 'var(--e-green-soft)' : target ? 'var(--e-blue-soft)' : 'var(--e-chip)',
      stateFg: targetLive ? 'var(--e-green-ink)' : target ? 'var(--e-blue-ink)' : 'var(--e-text-3)',
      border: targetLive ? 'var(--e-green)' : target ? 'var(--e-accent)' : 'var(--e-line)',
      labelFg: target ? 'var(--e-text)' : 'var(--e-text-3)',
      pulse: targetLive ? 'cm-pulse 2.4s ease-in-out infinite' : 'none',
      onClick: () => {
        if (target) g.onFocus(target.id);
      },
    },
  };
}
