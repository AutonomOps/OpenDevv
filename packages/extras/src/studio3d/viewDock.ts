/**
 * extras/studio3d/viewDock.ts
 *
 * Template values for the studio's inspector (Look, Pose, Export, Code, Info, Use) and for the page panels (About,
 * Requests, Settings, Collections, Diagnostics).
 */
import { yieldTask } from './yieldTask';
import type { Studio3DController, Dock } from './controller';
import { BUCKETS, CHANGELOG, CREDITS, kitStamps, licenceOf, usedIn, type Asset } from './catalog';
import { BACKGROUNDS, LIGHTS, MATERIALS, FACES, x3g } from './engine';
import { BUDGETS } from './inspect';
import { snippetsFor } from './snippets';
import { store } from './store';
import { actions } from './actions';
import { runDiagnostics, scale } from './diag';
import { webmSupported } from './raster';
import { FEATURES } from '../registry';
import { tileOf } from './view';

const chip = (x: boolean) => ({ bg: x ? 'var(--e-accent)' : 'var(--e-card)', fg: x ? 'var(--e-on-accent)' : 'var(--e-text-2)', border: x ? 'var(--e-accent)' : 'var(--e-line)', pressed: x });
const fmt = (n: number) => n.toLocaleString('en-US');
const cm = (m: number) => (m * 100).toFixed(1) + ' cm';
const LEVEL = { ok: { dot: 'var(--e-green, #18A957)', word: 'OK' }, warn: { dot: 'var(--e-amber, #F5A524)', word: 'Check' }, bad: { dot: 'var(--e-red-ink, #D92D20)', word: 'Fix' } };

export function dockView(c: Studio3DController, a: Asset | null) {
  const panels = panelView(c);
  if (!a) return { ...panels, dockTabs: [], dk: {} };
  const tabs: { id: Dock; label: string }[] = [{ id: 'look', label: 'Look' }, { id: 'pose', label: 'Pose' }, { id: 'export', label: 'Export' }, { id: 'code', label: 'Code' }, { id: 'info', label: 'Info' }, { id: 'use', label: 'Use' }];
  const L = c.look;
  const robot = a.kit === 'robots';
  if (c.dock === 'look' && c.lodFor !== a.id + L.material && !c.busy) {
    c.lodFor = a.id + L.material;
    c.lodTris = [];
    actions.lodCounts(c).then((n) => { c.lodTris = n; c.changed(); }, () => undefined);
  }
  const snips = snippetsFor(a, { state: c.clip().state });
  const snip = snips.find((s) => s.id === c.snippet) || snips[0];
  const s = c.stats;
  const stamp = kitStamps().find((k) => k.file === a.file);
  const cols = store.collections();
  const mine = store.tagsOf(a.id);
  const overrides = store.robots();
  const arOk = (() => { try { return document.createElement('a').relList.supports('ar'); } catch { return false; } })();
  const pose = (k: 'head' | 'tilt' | 'armL' | 'armR' | 'lean', label: string, min: number, max: number) => ({ key: k, label, min: String(min), max: String(max), step: '0.01', value: String(L.pose[k]), shown: Math.round((L.pose[k] * 180) / Math.PI) + '°', onInput: (e: any) => c.setPose(k, Number(e.target.value)) });
  const dk = {
    isLook: c.dock === 'look', isPose: c.dock === 'pose', isExport: c.dock === 'export', isCode: c.dock === 'code', isInfo: c.dock === 'info', isUse: c.dock === 'use',
    // look
    bgs: BACKGROUNDS.map((b) => ({ key: b.id, label: b.label, css: b.css, ring: L.bg === b.id ? '0 0 0 2px var(--e-accent)' : '0 0 0 1px var(--e-line)', pressed: L.bg === b.id, onClick: () => c.setLook({ bg: b.id }) })),
    lights: LIGHTS.map((l) => ({ key: l.id, label: l.label, ...chip(L.light === l.id), onClick: () => c.setLook({ light: l.id }) })),
    materials: MATERIALS.map((m) => ({ key: m.id, label: m.label, ...chip(L.material === m.id), onClick: () => c.setLook({ material: m.id }) })),
    tints: [{ id: '', label: 'Own colour', swatch: a.color }, ...BUCKETS.map((b) => ({ id: b.swatch, label: b.label, swatch: b.swatch })), ...(c.settings.brand ? [{ id: c.settings.brand, label: 'Brand', swatch: c.settings.brand }] : [])].map((t) => ({ key: t.id || 'own', label: t.label, swatch: t.swatch, pressed: (L.tint || '') === t.id, ring: (L.tint || '') === t.id ? '0 0 0 2px var(--e-card), 0 0 0 4px ' + t.swatch : '0 0 0 1px var(--e-line)', onClick: () => c.setLook({ tint: t.id }) })),
    tintValue: L.tint || a.color,
    onTintInput: (e: any) => c.setLook({ tint: String(e.target.value) }),
    shadowOn: L.shadow, shadowLabel: L.shadow ? 'Shadow on' : 'Shadow off', ...prefix('shadow', chip(L.shadow)), onShadow: () => c.setLook({ shadow: !L.shadow }),
    wireOn: L.wireframe, wireLabel: L.wireframe ? 'Wireframe on' : 'Wireframe off', ...prefix('wire', chip(L.wireframe)), onWire: () => c.setLook({ wireframe: !L.wireframe }),
    lods: [0, 1, 2].map((k) => ({ key: String(k), label: k === 0 ? 'Full' : 'LOD ' + k, tris: c.lodTris[k] ? fmt(c.lodTris[k]) + ' tris' : '…', ...chip(L.lod === k), onClick: () => c.setLook({ lod: k }) })),
    onResetLook: () => c.resetLook(),
    // pose
    isRobot: robot,
    faces: FACES.map((f) => ({ key: f.id || 'state', label: f.label, ...chip(L.face === f.id), onClick: () => c.setLook({ face: f.id }) })),
    poses: [pose('head', 'Head turn', -0.9, 0.9), pose('tilt', 'Head tilt', -0.45, 0.45), pose('armL', 'Left arm', -0.6, 2.6), pose('armR', 'Right arm', -0.6, 2.6), pose('lean', 'Lean', -0.35, 0.35)],
    nameTag: L.nameTag,
    onNameTag: (e: any) => c.setLook({ nameTag: String(e.target.value || '').slice(0, 18) }),
    onResetPose: () => { c.resetPose(); c.setLook({ face: '', nameTag: '' }); },
    // export
    sizes: [512, 1024].map((n) => ({ key: String(n), label: n + ' px', ...chip(c.ex.size === n), onClick: () => { c.ex.size = n; c.ex.scale = n === 1024 ? 1 : c.ex.scale; c.changed(); } })),
    scales: [1, 2].map((n) => ({ key: String(n), label: n + '×', ...chip(c.ex.scale === n), onClick: () => { c.ex.scale = n as 1 | 2; if (n === 2) c.ex.size = 512; c.changed(); } })),
    exBgs: [...BACKGROUNDS.map((b) => ({ id: b.id, label: b.label })), { id: 'brand', label: 'Brand' }].map((b) => ({ key: b.id, label: b.label, ...chip(c.ex.bg === b.id), onClick: () => { c.ex.bg = b.id; c.changed(); } })),
    styles: [{ id: '', label: 'Shaded' }, { id: 'outline', label: 'Outline' }, { id: 'ink', label: 'Ink lines' }].map((x) => ({ key: x.id || 'shaded', label: x.label, ...chip(c.ex.style === x.id), onClick: () => { c.ex.style = x.id as '' | 'outline' | 'ink'; c.changed(); } })),
    trimOn: c.ex.trim, ...prefix('trim', chip(c.ex.trim)), onTrim: () => { c.ex.trim = !c.ex.trim; c.changed(); },
    caption: c.ex.caption, captionPh: robot ? `${a.use}. It ${a.emotion}.` : a.use,
    onCaption: (e: any) => { c.ex.caption = String(e.target.value || ''); c.changed(); },
    frameOpts: [12, 24, 36].map((n) => ({ key: String(n), label: n + ' frames', ...chip(c.ex.frames === n), onClick: () => { c.ex.frames = n; c.changed(); } })),
    feetOn: c.ex.pivotAtFeet, ...prefix('feet', chip(c.ex.pivotAtFeet)), onFeet: () => { c.ex.pivotAtFeet = !c.ex.pivotAtFeet; c.changed(); },
    heights: [{ v: 0, l: 'Kit size' }, { v: 1, l: '1 m tall' }, { v: 0.5, l: '0.5 m tall' }].map((x) => ({ key: String(x.v), label: x.l, ...chip(c.ex.height === x.v), onClick: () => { c.ex.height = x.v; c.changed(); } })),
    compressions: [{ id: 'none', l: 'None' }, { id: 'meshopt', l: 'meshopt' }, { id: 'draco', l: 'Draco' }].map((x) => ({ key: x.id, label: x.l, ...chip(c.ex.compress === x.id), onClick: () => { c.ex.compress = x.id as 'none' | 'meshopt' | 'draco'; c.changed(); } })),
    compressNote: c.ex.compress === 'none' ? 'Plain GLB opens everywhere.' : c.ex.compress === 'meshopt' ? 'EXT_meshopt_compression: needs a viewer with the meshopt decoder (three.js, Babylon, gltfpack). The encoder runs locally.' : 'KHR_draco_mesh_compression: needs a Draco decoder (three.js DRACOLoader, Babylon). The encoder runs locally.',
    canWebm: webmSupported(),
    clipName: c.clip().label,
    onPng: () => actions.png(c), onPoster: () => actions.poster(c), onSocial: () => actions.social(c), onIcons: () => actions.icons(c),
    onGif: () => actions.gif(c), onWebm: () => actions.webm(c), onTurnGif: () => actions.gif(c, true), onTurnWebm: () => actions.webm(c, true), onSprite: () => actions.sprite(c),
    onGlb: () => actions.glb(c), onGlbClip: () => actions.glb(c, true), onObj: () => actions.obj(c), onUsdz: () => actions.usdz(c), onLods: () => actions.lods(c),
    arSupported: arOk, arReady: !!c.arHref, arHref: c.arHref || '#', onAr: () => actions.ar(c),
    // code
    snippets: snips.map((x) => ({ key: x.id, label: x.label, ...chip(snip.id === x.id), onClick: () => { c.snippet = x.id; c.changed(); } })),
    snipCode: snip.code, snipNote: snip.note, snipLang: snip.lang,
    onCopySnip: () => actions.copySnippet(c, snip.id),
    // info
    hasStats: !!s,
    statRows: s ? [
      ['Triangles', fmt(s.visibleTris) + (s.tris > s.visibleTris ? ` shown (${fmt(s.tris)} with effects)` : '')],
      ['Vertices', fmt(s.verts)],
      ['Meshes', `${s.visibleMeshes} shown of ${s.meshes}`],
      ['Materials', String(s.materials)],
      ['Size (W × H × D)', `${cm(s.bbox.w)} × ${cm(s.bbox.h)} × ${cm(s.bbox.d)}`],
      ['Lowest point', cm(s.bbox.minY)],
      ['Textures', s.textures.length ? s.textures.map((t) => `${t.w}×${t.h}`).join(', ') : 'none (colours only)'],
    ].map(([k, v]) => ({ key: k, k, v })) : [],
    checks: c.checks.map((x) => ({ key: x.id, label: x.label, detail: x.detail, dot: LEVEL[x.level].dot, word: LEVEL[x.level].word })),
    budgets: Object.entries(BUDGETS).map(([id, b]) => ({ key: id, label: b.label, ...chip(c.settings.budget === id), onClick: () => { c.setSettings({ budget: id as 'web' | 'mobile' | 'ar' }); c.measureSoon(); } })),
    licence: licenceOf(a),
    used: usedIn(a.id).join(' · ') || 'Not used in OpenDevv yet',
    story: a.story || a.emotion,
    useLine: a.use,
    kitLine: stamp ? `${stamp.name} ${stamp.version} · ${stamp.file} · ${stamp.date}` : a.file,
    similar: c.similarTo(a.id).map((x, i) => tileOf(c, x, i, true)),
    myTags: mine.map((t) => ({ key: t, label: '#' + t, onRemove: () => c.removeTag(t) })),
    tagDraft: c.tagDraft,
    onTagDraft: (e: any) => { c.tagDraft = String(e.target.value || ''); c.changed(); },
    onTagKey: (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); c.addTag(); } },
    onAddTag: () => c.addTag(),
    colChips: cols.map((x) => ({ key: x.id, label: x.name, ...chip(x.ids.includes(a.id)), onClick: () => c.toggleInCollection(x.id) })),
    hasCols: cols.length > 0,
    onNewColWithAsset: () => c.newCollection(true),
    // use
    tools: FEATURES.map((f) => ({ key: f.id, label: f.label + (overrides[f.id] ? ' (custom)' : ''), selected: c.toolPick === f.id })),
    toolPick: c.toolPick,
    onToolPick: (e: any) => { c.toolPick = String(e.target.value); c.changed(); },
    canBeToolRobot: robot,
    onUseForTool: () => c.setToolRobot(c.toolPick, a.id),
    overrides: Object.entries(overrides).map(([tool, rid]) => ({ key: tool, label: (FEATURES.find((f) => f.id === tool) || { label: tool }).label, robot: (c.byId(rid) || { name: rid }).name, obj: rid, onReset: () => c.setToolRobot(tool, null) })),
    hasOverrides: Object.keys(overrides).length > 0,
    isAppMascot: store.appMascot() === a.id,
    appMascotLabel: store.appMascot() === a.id ? 'OpenDevv mascot (current)' : "Make it OpenDevv's mascot",
    onAppMascot: () => c.setAppMascot(a.id),
    onAppMascotReset: () => c.setAppMascot(null),
    // composer
    partners: c.assets.filter((x) => x.id !== a.id).map((x) => ({ key: x.id, label: `${x.code} ${x.name}`, selected: x.id === c.compose.partner })),
    onPartner: (e: any) => c.setCompose({ partner: String(e.target.value) }),
    gap: String(c.compose.gap), onGap: (e: any) => c.setCompose({ gap: Number(e.target.value) }),
    pscale: String(c.compose.scale), onPScale: (e: any) => c.setCompose({ scale: Number(e.target.value) }),
    pyaw: String(c.compose.yaw), onPYaw: (e: any) => c.setCompose({ yaw: Number(e.target.value) }),
  };
  return { ...panels, dockTabs: tabs.map((t) => ({ key: t.id, label: t.label, ...chip(c.dock === t.id), onClick: () => c.setDock(t.id) })), dk };
}

function prefix(p: string, o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  Object.entries(o).forEach(([k, v]) => (out[p + k[0].toUpperCase() + k.slice(1)] = v));
  return out;
}

function panelView(c: Studio3DController) {
  const P = c.panel;
  const reqs = store.requests();
  const cols = store.collections();
  const info = (() => { try { return x3g() && x3g().info ? x3g().info() : null; } catch { return null; } })();
  return {
    panelOpen: !!P,
    panelTitle: { about: 'About the kits', requests: 'Request an asset', settings: 'Studio settings', diag: 'Diagnostics', collections: 'Collections', '': '' }[P],
    onPanelClose: () => c.setPanel(P),
    isAbout: P === 'about', isRequests: P === 'requests', isSettings: P === 'settings', isDiag: P === 'diag', isCollections: P === 'collections',
    kits: kitStamps().map((k) => ({ key: k.key, name: k.name, line: `${k.version} · ${k.date} · ${k.file}${k.count ? ` · ${k.count} objects` : ''}`, note: k.note })),
    changelog: CHANGELOG.map((e) => ({ key: e.date + e.title, date: e.date, title: e.title, items: e.items.map((t, i) => ({ key: String(i), t })) })),
    credits: CREDITS.map((x) => ({ key: x.what, what: x.what, who: x.who, licence: x.licence, url: x.url || '#', hasUrl: !!x.url })),
    req: c.req,
    reqKinds: ['Robot', 'Utility object', 'Glossy object', 'Pose or clip', 'Export format'].map((k) => ({ key: k, label: k, selected: c.req.kind === k })),
    reqPriorities: ['Low', 'Normal', 'High'].map((k) => ({ key: k, label: k, selected: c.req.priority === k })),
    onReqTitle: (e: any) => { c.req.title = String(e.target.value || ''); c.changed(); },
    onReqKind: (e: any) => { c.req.kind = String(e.target.value); c.changed(); },
    onReqPriority: (e: any) => { c.req.priority = String(e.target.value); c.changed(); },
    onReqDetail: (e: any) => { c.req.detail = String(e.target.value || ''); c.changed(); },
    onReqAdd: () => c.addRequest(),
    requests: reqs.map((r) => ({ key: r.id, title: r.title, meta: `${r.kind} · ${r.priority} · ${new Date(r.created).toLocaleDateString()}`, detail: r.detail, onRemove: () => { store.removeRequest(r.id); c.changed(); } })),
    hasRequests: reqs.length > 0,
    onReqExport: () => actions.requestsMarkdown(c),
    brand: c.settings.brand,
    brandOn: c.settings.brandOn,
    brandLabel: c.settings.brandOn ? 'Brand colour on every tile' : 'Brand colour off',
    ...prefix('brandChip', chip(c.settings.brandOn)),
    onBrand: (e: any) => c.setSettings({ brand: String(e.target.value) }),
    onBrandToggle: () => c.setSettings({ brandOn: !c.settings.brandOn }),
    appMascot: store.appMascot() ? ((c.byId(store.appMascot()) || { name: store.appMascot() }).name) : 'Orchestrator (default)',
    onAppMascotReset2: () => c.setAppMascot(null),
    setOverrides: Object.entries(store.robots()).map(([tool, rid]) => ({ key: tool, label: (FEATURES.find((f) => f.id === tool) || { label: tool }).label, robot: (c.byId(rid) || { name: rid }).name, onReset: () => c.setToolRobot(tool, null) })),
    hasSetOverrides: Object.keys(store.robots()).length > 0,
    cols: cols.map((x) => ({ key: x.id, name: x.name, n: `${x.ids.length} assets`, onOpen: () => { c.panel = ''; c.kit = 'col:' + x.id; c.changed(); }, onExport: () => actions.collection(c, x.id), onDelete: () => c.deleteCollection(x.id) })),
    hasColList: cols.length > 0,
    colName: c.colDraft,
    onColName: (e: any) => { c.colDraft = String(e.target.value || ''); c.changed(); },
    onColCreate: () => c.newCollection(false),
    diagRows: c.diagResults.map((r, i) => ({ key: String(i), name: r.name, detail: r.detail, dot: r.ok ? 'var(--e-green, #18A957)' : 'var(--e-red-ink, #D92D20)', word: r.ok ? 'Pass' : 'Fail' })),
    hasDiag: c.diagResults.length > 0,
    diagSummary: c.diagResults.length ? `${c.diagResults.filter((r) => r.ok).length} of ${c.diagResults.length} passed` : '',
    perfLine: `three.js ready in ${c.perf.engineMs} ms · last viewer build ${c.perf.buildMs} ms · viewer ${c.perf.fps || '–'} fps` + (info ? ` · GPU: ${info.geometries} geometries, ${info.textures} textures, ${info.programs} programs` : ''),
    onDiagRun: () => diagnose(c, false),
    onDiagNet: () => diagnose(c, true),
    onDiagScale: () => diagScale(c),
  };
}

async function diagnose(c: Studio3DController, network: boolean): Promise<void> {
  if (c.busy) return;
  c.busy = network ? 'Extended checks' : 'Checks';
  c.changed();
  await yieldTask();
  try { c.diagResults = await runDiagnostics(c, network); } catch (e) { c.diagResults = [{ name: 'Diagnostics', ok: false, detail: String((e as Error).message || e) }]; }
  c.busy = '';
  c.changed();
}
async function diagScale(c: Studio3DController): Promise<void> {
  if (c.busy) return;
  c.busy = 'Scale report';
  c.changed();
  await yieldTask();
  try { c.diagResults = await scale(c); } catch (e) { c.diagResults = [{ name: 'Scale', ok: false, detail: String((e as Error).message || e) }]; }
  c.busy = '';
  c.progress = 0;
  c.changed();
}
