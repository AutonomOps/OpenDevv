/**
 * extras/studio3d/view.ts
 *
 * Template values for "Extras - 3D Studio.dc.html": the library (header, blue band, asset of the week, recent row,
 * grid sections, select bar) and the studio overlay's chrome (top bar, camera presets, clip bar, busy bar, flash).
 * The inspector tabs and the panels are in viewDock.ts. Values are flat so the template stays plain markup.
 */
import type { Studio3DController } from './controller';
import { KITS, BUCKETS, bucketOf, isoWeek, type Asset } from './catalog';
import { CAMERAS, BACKGROUNDS } from './engine';
import { store } from './store';
import { dockView } from './viewDock';
import { actions } from './actions';

const on = (x: boolean) => ({ bg: x ? 'var(--e-accent)' : 'transparent', fg: x ? 'var(--e-on-accent)' : 'var(--e-text-2)', border: x ? 'var(--e-accent)' : 'var(--e-line)' });
const bandChip = (x: boolean) => ({ bg: x ? '#FFFFFF' : 'rgba(255,255,255,.10)', fg: x ? '#1238C8' : '#FFFFFF', border: x ? '#FFFFFF' : 'rgba(255,255,255,.28)' });

export function tileOf(c: Studio3DController, a: Asset, i: number, reduced: boolean) {
  const favs = store.favs();
  const sel = c.selected.has(a.id);
  // no WebGL (or the engine failed): every tile shows its coloured fallback instead of an empty canvas
  const noGl = !c.webgl || !!c.engineError;
  const failed = c.failed.has(a.id) || noGl;
  const tint = c.settings.brandOn && c.settings.brand ? c.settings.brand : '';
  return {
    key: a.id,
    obj: a.id,
    name: a.name,
    code: a.code,
    family: a.familyLabel,
    color: a.color,
    tint,
    play: !reduced && c.hover === a.id,
    fav: favs.includes(a.id),
    notFav: !favs.includes(a.id),
    failed,
    ok: !failed,
    failText: noGl ? 'No 3D preview' : 'Preview failed',
    canRetry: failed && !noGl,
    selectMode: c.selectMode,
    selected: sel,
    check: sel ? '✓' : '',
    ring: sel ? '0 0 0 2px var(--e-accent), 0 18px 34px -22px rgba(23,69,224,.8)' : 'none',
    label: `${a.code} ${a.name}, ${a.familyLabel}. ${a.emotion}.` + (c.selectMode ? (sel ? ' Selected.' : ' Not selected.') : ' Opens the studio.'),
    delay: Math.min(i, 24) * 18 + 'ms',
    onError: () => c.markFailed(a.id),
    onRetry: (e?: Event) => { if (e && e.stopPropagation) e.stopPropagation(); c.retryTile(a.id); },
    onEnter: () => { c.hover = a.id; c.changed(); },
    onLeave: () => { if (c.hover === a.id) { c.hover = ''; c.changed(); } },
    onClick: () => (c.selectMode ? c.toggleSelected(a.id) : c.openAsset(a.id)),
    onFav: (e?: Event) => { if (e && e.stopPropagation) e.stopPropagation(); c.toggleFav(a.id); },
  };
}

export function studio3dView(c: Studio3DController, reduced: boolean) {
  const favs = store.favs();
  const recent = store.recent();
  const cols = store.collections();
  const tags = store.allTags();
  const all = c.assets;
  const count = (k: string) => all.filter((a) => a.kit === k).length;
  const list = c.list();
  const shown = list.slice(0, c.n);
  const kitChips = [
    { id: 'all', label: 'All', n: all.length },
    ...KITS.filter((k) => k.id !== 'import' || count('import')).map((k) => ({ id: k.id, label: k.label, n: count(k.id) })),
    ...(favs.length ? [{ id: 'favs', label: '★ Favourites', n: favs.length }] : []),
    ...(recent.length ? [{ id: 'recent', label: 'Recent', n: recent.length }] : []),
    ...cols.map((x) => ({ id: 'col:' + x.id, label: x.name, n: x.ids.length })),
  ].map((k) => ({ key: k.id, label: k.label, n: String(k.n), ...bandChip(c.kit === k.id), pressed: c.kit === k.id, onClick: () => c.setKit(k.id) }));
  // families of the selected kit (collections of robots, categories of utility objects, tools and MCP servers)
  const famKit = c.kit === 'robots' || c.kit === 'utility' || c.kit === 'tool' || c.kit === 'mcp' ? c.kit : c.kit.startsWith('fam:') ? (all.find((a) => 'fam:' + a.family === c.kit) || { kit: '' }).kit : '';
  const fams: { id: string; label: string; color: string; n: number }[] = [];
  all.filter((a) => a.kit === famKit).forEach((a) => { const f = fams.find((x) => x.id === a.family); if (f) f.n++; else fams.push({ id: a.family, label: a.familyLabel, color: a.color, n: 1 }); });
  // grid sections
  type Sec = { key: string; label: string; n: string; blurb: string; tiles: ReturnType<typeof tileOf>[] };
  const secs: Sec[] = [];
  const g = c.q || c.kit === 'favs' || c.kit === 'recent' || c.kit.startsWith('col:') ? 'none' : c.settings.groupBy;
  let i = 0;
  shown.forEach((a) => {
    const key = g === 'kit' ? a.kit : g === 'family' ? a.kit + ':' + a.family : 'all';
    let s = secs.find((x) => x.key === key);
    if (!s) {
      const kit = KITS.find((k) => k.id === a.kit);
      const label = g === 'kit' ? (kit ? kit.label : a.kit) : g === 'family' ? a.familyLabel : '';
      const total = g === 'kit' ? list.filter((x) => x.kit === a.kit).length : g === 'family' ? list.filter((x) => x.family === a.family && x.kit === a.kit).length : list.length;
      s = { key, label, n: g === 'none' ? '' : `${total}`, blurb: g === 'kit' && kit ? kit.blurb + ' · ' + kit.file : '', tiles: [] };
      secs.push(s);
    }
    s.tiles.push(tileOf(c, a, i++, reduced));
  });
  const week = c.weekly();
  const wk = isoWeek(new Date());
  const a = c.asset();
  const clip = c.clip();
  const bg = BACKGROUNDS.find((b) => b.id === c.look.bg) || BACKGROUNDS[0];
  const camId = c.look.camera;
  const base = {
    ready: c.ready,
    loading: !c.ready,
    engineError: c.engineError,
    hasEngineError: !!c.engineError || !c.webgl,
    engineErrorText: !c.webgl ? 'WebGL is off in this browser, so previews show as coloured initials. Search, details, code and settings still work.' : `The 3D engine did not start (${c.engineError}). Check the local Three.js installation and reload.`,
    total: String(all.length),
    q: c.q,
    onQ: (e: any) => c.setQuery(String(e.target.value || '')),
    onQKey: (e: KeyboardEvent) => { if (e.key === 'Escape') c.setQuery(''); },
    kitChips,
    buckets: BUCKETS.map((b) => ({ key: b.id, label: b.label + ' assets', swatch: b.swatch, pressed: c.bucket === b.id, ring: c.bucket === b.id ? '0 0 0 2px #FFFFFF, 0 0 0 4px ' + b.swatch : '0 0 0 1px rgba(255,255,255,.35)', n: String(all.filter((x) => bucketOf(x.color) === b.id).length), onClick: () => c.setBucket(b.id) })),
    groupOpts: (['kit', 'family', 'none'] as const).map((k) => ({ key: k, label: k === 'kit' ? 'Kit' : k === 'family' ? 'Family' : 'None', bg: c.settings.groupBy === k ? '#FFFFFF' : 'transparent', fg: c.settings.groupBy === k ? '#1238C8' : '#FFFFFF', pressed: c.settings.groupBy === k, onClick: () => c.setGroupBy(k) })),
    selectLabel: c.selectMode ? 'Done selecting' : 'Select',
    onSelectMode: () => c.toggleSelectMode(),
    hasFams: fams.length > 1,
    fams: fams.map((f) => ({ key: f.id, label: f.label, n: String(f.n), color: f.color, ...on(c.kit === 'fam:' + f.id), onClick: () => c.setKit('fam:' + f.id) })),
    hasTags: tags.length > 0,
    tagChips: tags.slice(0, 14).map((t) => ({ key: t.tag, label: '#' + t.tag, n: String(t.n), ...on(c.kit === 'tag:' + t.tag), onClick: () => c.setKit('tag:' + t.tag) })),
    showWeek: !!week && !c.q && c.kit === 'all' && !c.bucket && !c.selectMode,
    week: week ? { obj: week.id, name: week.name, code: week.code, emotion: week.emotion, use: week.use, family: week.familyLabel, color: week.color, label: `Asset of week ${wk.week}`, onOpen: () => c.openAsset(week.id) } : { obj: '', name: '', code: '', emotion: '', use: '', family: '', color: '', label: '', onOpen: () => undefined },
    hasRecent: recent.length > 0 && !c.q && c.kit === 'all' && !c.selectMode,
    recentTiles: recent.slice(0, 6).map((id) => c.byId(id)).filter(Boolean).map((x, k) => tileOf(c, x as Asset, k, reduced)),
    resultLine: `${list.length} of ${all.length} assets` + (c.q ? ` match "${c.q}"` : '') + (c.bucket ? ` · ${c.bucket}` : ''),
    noResults: c.ready && list.length === 0,
    noResultsText: c.kit.startsWith('col:') ? 'This collection is empty. Open an asset and add it from Info.' : c.kit === 'favs' ? 'No favourites yet.' : 'Nothing matches. Try another word or colour.',
    onClearFilters: () => { c.q = ''; c.bucket = ''; c.kit = 'all'; c.changed(); },
    sections: secs.map((s) => ({ ...s, hasLabel: !!s.label })),
    hasMore: list.length > c.n,
    moreLabel: `Show ${Math.min(48, list.length - c.n)} more`,
    onMore: () => c.more(),
    selectMode: c.selectMode,
    selCount: `${c.selected.size} selected`,
    onSelectVisible: () => c.selectVisible(),
    onClearSel: () => { c.selected.clear(); c.changed(); },
    onExportSel: () => actions.batch(c, [...c.selected], 'opendevv-3d-assets'),
    onSelToCollection: () => c.newCollection(false),
    colDraft: c.colDraft,
    onColDraft: (e: any) => { c.colDraft = String(e.target.value || ''); c.changed(); },
    greeting: c.greeting,
    heroState: c.greeting ? 'done' : 'idle',
    heroPlay: !reduced && (c.greeting || Date.now() - c.bornAt < 4000),
    onGreeted: () => c.dismissGreeting(),
    // panels
    onPanelAbout: () => c.setPanel('about'),
    onPanelRequests: () => c.setPanel('requests'),
    onPanelSettings: () => c.setPanel('settings'),
    onPanelDiag: () => c.setPanel('diag'),
    onPanelCollections: () => c.setPanel('collections'),
    // flash / busy
    hasFlash: !!c.flash,
    flash: c.flash,
    flashBg: c.flashKind === 'err' ? 'var(--e-red-ink, #B42318)' : 'var(--e-text)',
    busy: !!c.busy,
    busyText: c.busy + (c.progress > 0 && c.progress < 1 ? ` · ${Math.round(c.progress * 100)}%` : '…'),
    busyW: Math.round((c.progress || 0.08) * 100) + '%',
    // studio overlay
    isOpen: !!a,
    stageBg: bg.css,
    stageDark: bg.dark,
    barFg: 'var(--e-text)',
  };
  if (!a) return { ...base, ...dockView(c, null) };
  const idx = list.findIndex((x) => x.id === a.id);
  return {
    ...base,
    ...dockView(c, a),
    st: {
      asset: a.id,
      partner: c.compose.on ? c.compose.partner : '',
      compose: c.compose.on ? { gap: c.compose.gap, scale: c.compose.scale, yaw: c.compose.yaw } : null,
      look: c.look,
      clip,
      playing: c.playing && !reduced,
      scrub: c.scrub,
      reduced,
      label: `${a.name} (${a.code})`,
      color: a.color,
      onOrbit: (y: number | null, p: number, z: number) => c.orbit(y, p, z),
      onError: () => undefined,
      onBuilt: (ms: number) => { c.perf.buildMs = ms; },
      onFps: (f: number) => { c.perf.fps = f; },
    },
    aName: a.name,
    aCode: a.code,
    aFamily: a.familyLabel,
    aColor: a.color,
    aEmotion: a.emotion,
    aPos: idx >= 0 ? `${idx + 1} of ${list.length}` : '',
    isFav: favs.includes(a.id),
    favLabel: favs.includes(a.id) ? 'Remove from favourites' : 'Add to favourites',
    favFill: favs.includes(a.id) ? 'currentColor' : 'none',
    favFg: favs.includes(a.id) ? 'var(--e-amber)' : 'var(--e-text-2)',
    onFav: () => c.toggleFav(),
    onClose: () => c.close(),
    onPrev: () => c.step(-1),
    onNext: () => c.step(1),
    onShare: () => actions.copyShare(c),
    onStageKey: (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); c.close(); } else if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'INPUT' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); c.togglePlay(); } },
    composeOn: c.compose.on,
    composeLabel: c.compose.on ? 'Composing' : 'Compose',
    composeBg: c.compose.on ? 'var(--e-accent)' : 'var(--e-card)',
    composeFg: c.compose.on ? 'var(--e-on-accent)' : 'var(--e-text)',
    onCompose: () => c.toggleCompose(),
    cams: [{ id: 'auto', label: 'Auto' }, ...CAMERAS.map((x) => ({ id: x.id, label: x.label })), { id: 'turntable', label: 'Turntable' }].map((x) => ({ key: x.id, label: x.label, ...on(camId === x.id), pressed: camId === x.id, onClick: () => c.camera(x.id) })),
    orbiting: camId === 'orbit',
    orbitText: `Orbit · ${Math.round((c.look.yaw * 180) / Math.PI)}° · tilt ${Math.round((c.look.pitch * 180) / Math.PI)}° · ${c.look.zoom.toFixed(2)}×`,
    clips: c.clips().map((x) => ({ key: x.id, label: x.label, hint: `${x.hint} · ${x.dur.toFixed(1)} s`, ...on(x.id === clip.id), pressed: x.id === clip.id, onClick: () => c.setClip(x.id) })),
    clipHint: clip.hint,
    playLabel: c.playing && !reduced ? 'Pause' : 'Play',
    playIcon: c.playing && !reduced ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5l11 7-11 7z',
    onPlay: () => c.togglePlay(),
    scrubVal: String(Math.round((c.playing ? 0 : c.scrub) * 100)),
    canScrub: clip.emotion,
    onScrub: (e: any) => c.setScrub(Number(e.target.value) / 100),
    reducedNote: reduced ? 'Reduced motion is on: press Play to see the clip.' : '',
    hasReducedNote: reduced,
  };
}
