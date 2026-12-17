/**
 * extras/studio3d/controller.ts
 *
 * State and actions of the 3D Studio page (Extras - 3D Studio.dc.html). The page's logic class creates one
 * Studio3DController and binds the template to studio3dView(controller) (view.ts). Exports live in actions.ts,
 * checks and measurements in diag.ts.
 *
 * Library: kits, favourites, recent, collections, own tags, colour buckets, search, group by kit or family, select
 * mode for batch export, asset of the week. Studio (an open asset): clip, play / pause / scrub, look (background,
 * lighting, material, wireframe, shadow, tint, camera, expression, pose, name tag, LOD), composer, dock tabs.
 */
import { toast } from '../components/Toast';
import { loadCatalog, assetOfWeek, bucketOf, clipsOf, matches, similar, type Asset, type Clip } from './catalog';
import { DEFAULT_LOOK, ZERO_POSE, CAMERAS, whenReady, webglOk, createView, disposeView, type Look } from './engine';
import { measure, quality, type Stats, type Check } from './inspect';
import { store, type Settings } from './store';

export type Dock = 'look' | 'pose' | 'clips' | 'export' | 'code' | 'info' | 'use';
export type Panel = '' | 'about' | 'requests' | 'settings' | 'diag' | 'collections';

export interface ExportOpts {
  size: number; scale: 1 | 2; bg: string; trim: boolean; style: '' | 'outline' | 'ink'; caption: string;
  fps: number; gifSize: number; frames: number; pivotAtFeet: boolean; height: number; compress: 'none' | 'meshopt' | 'draco'; withClip: boolean;
}

export class Studio3DController {
  ready = false;
  engineError = '';
  webgl = webglOk();
  assets: Asset[] = [];
  bornAt = Date.now();
  // library
  q = '';
  kit = 'all';
  bucket = '';
  n = 48;
  hover = '';
  selectMode = false;
  selected = new Set<string>();
  settings: Settings = store.settings();
  greeting = false;
  failed = new Set<string>();
  // studio
  open = '';
  clipId = 'signature';
  playing = true;
  scrub = 0;
  look: Look = { ...DEFAULT_LOOK, pose: { ...ZERO_POSE } };
  dock: Dock = 'look';
  compose = { on: false, partner: '', gap: 1, scale: 1, yaw: -0.5, pick: '' };
  ex: ExportOpts = { size: 512, scale: 2, bg: 'transparent', trim: true, style: '', caption: '', fps: 20, gifSize: 320, frames: 24, pivotAtFeet: true, height: 0, compress: 'none', withClip: false };
  stats: Stats | null = null;
  checks: Check[] = [];
  medians: Record<string, number> = {};
  busy = '';
  progress = 0;
  flash = '';
  flashKind: 'ok' | 'err' = 'ok';
  panel: Panel = '';
  tagDraft = '';
  colDraft = '';
  req = { title: '', kind: 'Robot', detail: '', priority: 'Normal' };
  arHref = '';
  private arJob?: symbol;
  perf = { engineMs: 0, firstPreviewMs: 0, buildMs: 0, fps: 0 };
  diag: Record<string, string> = {};
  diagResults: { name: string; ok: boolean; detail: string }[] = [];
  lodFor = '';
  lodTris: number[] = [];
  snippet = 'embed';
  toolPick = 'amplify';
  reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private flashT: any = 0;

  constructor(public onChange: () => void) {
    if (this.reduced) this.playing = false;
    const t0 = performance.now();
    whenReady().then(() => {
      this.perf.engineMs = Math.round(performance.now() - t0);
      this.assets = loadCatalog();
      this.ready = true;
      this.greeting = !this.settings.greeted;
      this.readHash();
      this.changed();
    }, (e) => {
      this.engineError = String((e && e.message) || e);
      this.assets = loadCatalog();
      this.ready = true;
      this.changed();
    });
    window.addEventListener('hashchange', () => { this.readHash(); this.changed(); });
  }

  changed(): void { this.onChange(); }

  say(text: string, kind: 'ok' | 'err' = 'ok'): void {
    toast(text, kind);
    this.flash = text;
    this.flashKind = kind;
    clearTimeout(this.flashT);
    this.flashT = setTimeout(() => { this.flash = ''; this.changed(); }, kind === 'err' ? 6000 : 3200);
    this.changed();
  }

  private reportSave(key: Parameters<typeof store.temporary>[0], message?: string): void {
    if (store.temporary(key)) this.say('Storage unavailable. This change is temporary.', 'err');
    else if (message) this.say(message);
    else this.changed();
  }

  /* ───────────── library ───────────── */

  byId(id: string): Asset | undefined { return this.assets.find((a) => a.id === id); }

  /** Assets for the current kit chip, colour, search and tags. */
  list(): Asset[] {
    const favs = store.favs();
    const recent = store.recent();
    const tags = store.tags();
    let pool: Asset[];
    const k = this.kit;
    if (k === 'favs') pool = favs.map((id) => this.byId(id)).filter(Boolean) as Asset[];
    else if (k === 'recent') pool = recent.map((id) => this.byId(id)).filter(Boolean) as Asset[];
    else if (k.startsWith('col:')) { const c = store.collections().find((x) => 'col:' + x.id === k); pool = c ? (c.ids.map((id) => this.byId(id)).filter(Boolean) as Asset[]) : []; }
    else if (k.startsWith('tag:')) pool = this.assets.filter((a) => (tags[a.id] || []).includes(k.slice(4)));
    else if (k.startsWith('fam:')) pool = this.assets.filter((a) => a.family === k.slice(4));
    else pool = this.assets.filter((a) => k === 'all' || a.kit === k);
    return pool.filter((a) => (!this.bucket || bucketOf(a.color) === this.bucket) && matches(a, this.q, tags[a.id] || []));
  }

  setQuery(q: string): void { this.q = q; this.n = 48; this.changed(); }
  setKit(k: string): void { this.kit = this.kit === k && k !== 'all' ? 'all' : k; this.n = 48; this.changed(); }
  setBucket(b: string): void { this.bucket = this.bucket === b ? '' : b; this.n = 48; this.changed(); }
  more(): void { this.n += 48; this.changed(); }
  setGroupBy(g: Settings['groupBy']): void { this.setSettings({ groupBy: g }); }
  toggleSelectMode(): void { this.selectMode = !this.selectMode; if (!this.selectMode) this.selected.clear(); this.changed(); }
  toggleSelected(id: string): void { if (this.selected.has(id)) this.selected.delete(id); else this.selected.add(id); this.changed(); }
  selectVisible(): void { this.list().slice(0, this.n).forEach((a) => this.selected.add(a.id)); this.changed(); }
  markFailed(id: string): void { if (!this.failed.has(id)) { this.failed.add(id); this.changed(); } }
  retryTile(id: string): void { this.failed.delete(id); this.changed(); }
  dismissGreeting(): void { this.greeting = false; this.settings = store.setSettings({ greeted: true }); this.changed(); }
  weekly(): Asset | null { return assetOfWeek(this.assets); }

  /* ───────────── studio ───────────── */

  asset(): Asset | undefined { return this.open ? this.byId(this.open) : undefined; }
  clips(): Clip[] { const a = this.asset(); return a ? clipsOf(a) : []; }
  clip(): Clip { const cs = this.clips(); return cs.find((c) => c.id === this.clipId) || cs[0] || { id: 'idle', label: 'Idle', state: 'idle', emotion: false, dur: 4, hint: '' }; }

  /** A link belongs to one snapshot, even if the same asset is closed and reopened. */
  clearAr(): void {
    this.arJob = undefined;
    if (this.arHref) URL.revokeObjectURL(this.arHref);
    this.arHref = '';
  }

  beginAr(): () => boolean {
    this.clearAr();
    const job = Symbol();
    this.arJob = job;
    return () => this.arJob === job;
  }

  openAsset(id: string, o: { keepLook?: boolean } = {}): void {
    const a = this.byId(id);
    if (!a) return;
    this.open = id;
    store.touch(id);
    if (!o.keepLook) { this.look = { ...this.look, nameTag: '', pose: { ...ZERO_POSE }, face: '', lod: 0 }; }
    if (!this.clips().some((c) => c.id === this.clipId)) this.clipId = 'signature';
    this.stats = null;
    this.checks = [];
    this.clearAr();
    this.compose.on = false;
    this.measureSoon();
    this.writeHash();
    this.changed();
  }
  close(): void { this.open = ''; this.compose.on = false; this.clearAr(); this.writeHash(); this.changed(); }
  step(dir: number): void {
    const l = this.list();
    if (!l.length) return;
    const i = l.findIndex((a) => a.id === this.open);
    this.openAsset(l[(i + dir + l.length) % l.length].id, { keepLook: true });
  }
  setDock(d: Dock): void { this.dock = d; if (d === 'info' && !this.stats) this.measureSoon(); this.changed(); }
  setClip(id: string): void { this.clearAr(); this.clipId = id; this.scrub = 0; if (!this.reduced) this.playing = true; this.writeHash(); this.changed(); }
  togglePlay(): void { this.playing = !this.playing; this.changed(); }
  setScrub(v: number): void { this.scrub = Math.max(0, Math.min(1, v)); this.playing = false; this.changed(); }

  setLook(p: Partial<Look>): void {
    // Camera, background and lighting are viewer settings, outside the USDZ model.
    if ('material' in p || 'tint' in p || 'pose' in p || 'face' in p || 'nameTag' in p || 'lod' in p || 'shadow' in p) this.clearAr();
    this.look = { ...this.look, ...p }; this.writeHash(); this.changed();
  }
  setPose(k: keyof Look['pose'], v: number): void { this.clearAr(); this.look = { ...this.look, pose: { ...this.look.pose, [k]: v } }; this.changed(); }
  resetPose(): void { this.clearAr(); this.look = { ...this.look, pose: { ...ZERO_POSE } }; this.changed(); }
  resetLook(): void { this.clearAr(); this.look = { ...DEFAULT_LOOK, pose: { ...ZERO_POSE } }; this.writeHash(); this.changed(); }
  camera(id: string): void {
    if (id === 'auto' || id === 'turntable') return this.setLook({ camera: id, fov: 24 });
    const c = CAMERAS.find((x) => x.id === id);
    if (c) this.setLook({ camera: id, yaw: c.yaw, pitch: c.pitch, fov: c.fov, zoom: 1 });
  }
  /** Orbit gesture ended in the viewer (null yaw = reset to the kit's own camera). */
  orbit(yaw: number | null, pitch: number, zoom: number): void {
    if (yaw == null) this.look = { ...this.look, camera: 'auto', zoom: 1, fov: 24 };
    else this.look = { ...this.look, camera: 'orbit', yaw, pitch, zoom };
    this.writeHash();
    this.changed();
  }
  toggleFav(id = this.open): void { const on = store.toggleFav(id); this.reportSave('favs', on ? 'Added to favourites' : 'Removed from favourites'); }
  similarTo(id = this.open): Asset[] { const a = this.byId(id); return a ? similar(a, this.assets) : []; }

  /** Measures the open asset (rest pose) on a separate view, so the viewer keeps playing. */
  measureSoon(): void {
    const id = this.open;
    setTimeout(() => {
      if (id !== this.open || !this.ready || this.engineError) return;
      let rec = null;
      try {
        rec = createView(id, this.look, 'idle');
        this.stats = measure(rec);
        const a = this.byId(id);
        this.checks = quality(this.stats, a ? a.kit : '', this.settings.budget, a ? this.medians[a.kit] : undefined);
      } catch (e) {
        this.stats = null;
        this.checks = [{ id: 'build', label: 'Build', level: 'bad', detail: String((e as Error).message || e) }];
      } finally {
        disposeView(rec);
      }
      this.changed();
    }, 60);
  }

  /* ───────────── composer ───────────── */

  toggleCompose(): void {
    this.clearAr();
    if (!this.compose.on) {
      const pick = this.compose.partner && this.compose.partner !== this.open ? this.compose.partner : (this.similarTo()[0] || this.assets.find((a) => a.id !== this.open) || { id: '' }).id;
      this.compose = { ...this.compose, on: !!pick, partner: pick };
    } else this.compose = { ...this.compose, on: false };
    this.changed();
  }
  setCompose(p: Partial<Studio3DController['compose']>): void { this.clearAr(); this.compose = { ...this.compose, ...p }; this.changed(); }

  /* ───────────── tags, collections, settings ───────────── */

  addTag(id = this.open): void {
    const t = this.tagDraft.trim();
    if (!t) return;
    store.setTags(id, [...store.tagsOf(id), ...t.split(',')]);
    this.tagDraft = '';
    this.reportSave('tags');
  }
  removeTag(tag: string, id = this.open): void { store.setTags(id, store.tagsOf(id).filter((x) => x !== tag)); this.reportSave('tags'); }
  newCollection(withOpen = false): void {
    const name = this.colDraft.trim() || 'Collection ' + (store.collections().length + 1);
    const ids = withOpen && this.open ? [this.open] : this.selectMode ? [...this.selected] : [];
    const c = store.addCollection(name, ids);
    this.colDraft = '';
    this.reportSave('collections', `Collection "${c.name}" created` + (c.ids.length ? ` with ${c.ids.length} assets` : ''));
  }
  toggleInCollection(colId: string, id = this.open): void { const on = store.toggleIn(colId, id); this.reportSave('collections', on ? 'Added to the collection' : 'Removed from the collection'); }
  deleteCollection(colId: string): void { store.removeCollection(colId); if (this.kit === 'col:' + colId) this.kit = 'all'; this.reportSave('collections', 'Collection deleted'); }
  setSettings(p: Partial<Settings>): void { this.settings = store.setSettings(p); this.reportSave('settings'); }
  setToolRobot(toolId: string, robot: string | null): void { store.setRobot(toolId, robot); this.reportSave('robots', robot ? 'Saved. The tool shows this robot the next time it opens.' : 'Back to the default robot'); }
  setAppMascot(id: string | null): void { store.setAppMascot(id); this.reportSave('appMascot', id ? 'OpenDevv will show this asset as its mascot' : 'OpenDevv mascot reset to the Orchestrator'); }
  addRequest(): void {
    if (!this.req.title.trim()) return this.say('Give the request a short title', 'err');
    store.addRequest({ title: this.req.title.trim(), kind: this.req.kind, detail: this.req.detail.trim(), priority: this.req.priority });
    this.req = { title: '', kind: this.req.kind, detail: '', priority: 'Normal' };
    this.reportSave('requests', 'Request saved in this browser');
  }
  removeRequest(id: string): void {
    store.removeRequest(id);
    this.reportSave('requests');
  }
  setPanel(p: Panel): void { this.panel = this.panel === p ? '' : p; this.changed(); }

  /* ───────────── share links ───────────── */

  /** #a=<id>&clip=<clip>&cam=<yaw,pitch,zoom>&bg=…&light=…&mat=…&tint=… */
  shareHash(): string {
    if (!this.open) return '';
    const L = this.look;
    const q = new URLSearchParams({ a: this.open, clip: this.clipId });
    if (L.camera === 'orbit') q.set('cam', [L.yaw, L.pitch, L.zoom].map((x) => x.toFixed(3)).join(','));
    else if (L.camera !== 'auto') q.set('cam', L.camera);
    if (L.bg !== DEFAULT_LOOK.bg) q.set('bg', L.bg);
    if (L.light !== DEFAULT_LOOK.light) q.set('light', L.light);
    if (L.material !== DEFAULT_LOOK.material) q.set('mat', L.material);
    if (L.tint) q.set('tint', L.tint.replace('#', ''));
    return '#' + q.toString();
  }
  private writing = false;
  writeHash(): void {
    try {
      this.writing = true;
      history.replaceState(null, '', location.pathname + location.search + (this.open ? this.shareHash() : ''));
    } catch { /* sandboxed */ } finally { this.writing = false; }
  }
  readHash(): void {
    if (this.writing || !this.ready) return;
    const q = new URLSearchParams(location.hash.slice(1));
    const id = q.get('a');
    if (!id || !this.byId(id) || id === this.open) return;
    const L: Partial<Look> = {};
    const cam = q.get('cam');
    if (cam && cam.includes(',')) { const [y, p, z] = cam.split(',').map(Number); if ([y, p, z].every(isFinite)) Object.assign(L, { camera: 'orbit', yaw: y, pitch: p, zoom: z }); }
    else if (cam) { const c = CAMERAS.find((x) => x.id === cam); if (c) Object.assign(L, { camera: c.id, yaw: c.yaw, pitch: c.pitch, fov: c.fov }); else if (cam === 'turntable') L.camera = 'turntable'; }
    if (q.get('bg')) L.bg = q.get('bg') as string;
    if (q.get('light')) L.light = q.get('light') as string;
    if (q.get('mat')) L.material = q.get('mat') as string;
    if (q.get('tint') && /^[0-9a-f]{6}$/i.test(q.get('tint') as string)) L.tint = '#' + q.get('tint');
    this.look = { ...this.look, ...L };
    this.clipId = q.get('clip') || 'signature';
    this.openAsset(id, { keepLook: true });
  }
}
