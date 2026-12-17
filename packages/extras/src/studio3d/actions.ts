/**
 * extras/studio3d/actions.ts
 *
 * Every export of the 3D Studio. Each one builds its own view of the asset with the current look and clip state
 * (so the viewer keeps playing), renders or writes what was asked, frees the view and downloads the file.
 * Progress shows in the Studio's busy bar; errors show as a red note instead of failing silently.
 */
import { yieldTask } from './yieldTask';
import type { Studio3DController } from './controller';
import { createView, createComposite, disposeView, type ViewRec } from './engine';
import { writeGlb } from './glb';
import { writeObj, writeUsdz } from './formats';
import { snapshot, poster, socialCard, iconSet, spriteSheet, gifOf, recordWebm, png, webmSupported, progressAt } from './raster';
import { snippetsFor } from './snippets';
import { licenceOf, type Asset } from './catalog';
import { zipBytes } from '../zip';
import { downloadBlob } from '../exporters';
import { copyText, downloadText } from '../state';
import { store } from './store';
import { measure } from './inspect';

const blob = (b: Uint8Array, type: string) => new Blob([b as BlobPart], { type });
const enc = new TextEncoder();

/** Runs `fn` with a fresh view of `id` (the composition when composing the open asset). */
export async function withRec<T>(c: Studio3DController, fn: (rec: ViewRec, a: Asset) => Promise<T> | T, id = c.open, lookOver = {}): Promise<T> {
  const a = c.byId(id);
  if (!a) throw new Error('No asset is open');
  const look = { ...c.look, ...lookOver };
  const state = c.clip().state;
  const rec = c.compose.on && id === c.open && c.compose.partner ? createComposite(id, c.compose.partner, look, { gap: c.compose.gap, scale: c.compose.scale, yaw: c.compose.yaw, state }) : createView(id, look, state);
  try {
    return await fn(rec, a);
  } finally {
    disposeView(rec);
  }
}

/** Busy bar + error note around an export. A superseded export returns null without a success message. */
export async function run(c: Studio3DController, label: string, fn: () => Promise<string | void | null>): Promise<void> {
  if (c.busy) return;
  c.busy = label;
  c.progress = 0;
  c.changed();
  await yieldTask();
  try {
    const msg = await fn();
    c.busy = '';
    if (msg === null) return c.changed();
    c.say(msg || label + ' ready');
  } catch (e) {
    c.busy = '';
    c.say(label + ' failed: ' + String((e as Error).message || e), 'err');
  }
}

const fileBase = (c: Studio3DController) => (c.compose.on && c.compose.partner ? `${c.open}+${c.compose.partner}` : c.open);
const timeNow = (c: Studio3DController) => { const cl = c.clip(); return { t: cl.emotion ? cl.dur * 0.55 : 1.2, p: cl.emotion ? (c.playing ? 0.55 : c.scrub || 0.55) : 0 }; };
const caption = (c: Studio3DController, a: Asset) => c.ex.caption.trim() || (a.kit === 'robots' ? `${a.use}. It ${a.emotion}.` : a.use || a.emotion);
const kicker = (a: Asset) => `${a.familyLabel} · ${a.code}`;

export const actions = {
  png: (c: Studio3DController) => run(c, 'PNG', () => withRec(c, async (rec, a) => {
    const { t, p } = timeNow(c);
    const cv = snapshot(rec, { size: c.ex.size, scale: c.ex.scale, bg: c.ex.bg, trim: c.ex.trim, style: c.ex.style, t, p, state: c.clip().state, brand: c.settings.brand });
    downloadBlob(`${fileBase(c)}${c.ex.style ? '-' + c.ex.style : ''}@${c.ex.scale}x.png`, blob(await png(cv), 'image/png'));
    return `PNG ${cv.width} × ${cv.height} saved` + (a.kit === 'import' ? '' : '');
  })),
  poster: (c: Studio3DController) => run(c, 'Poster', () => withRec(c, async (rec, a) => {
    const { t, p } = timeNow(c);
    const cv = poster(rec, { title: a.name, caption: caption(c, a), kicker: kicker(a), bg: c.ex.bg, t, p, state: c.clip().state, brand: c.settings.brand });
    downloadBlob(`${fileBase(c)}-poster.png`, blob(await png(cv), 'image/png'));
    return 'Poster 1080 × 1350 saved';
  })),
  social: (c: Studio3DController) => run(c, 'Social card', () => withRec(c, async (rec, a) => {
    const { t, p } = timeNow(c);
    const cv = socialCard(rec, { title: a.name, caption: caption(c, a), kicker: kicker(a), bg: c.ex.bg, t, p, state: c.clip().state, brand: c.settings.brand });
    downloadBlob(`${fileBase(c)}-social.png`, blob(await png(cv), 'image/png'));
    return 'Social card 1200 × 630 saved';
  })),
  icons: (c: Studio3DController) => run(c, 'Icons', () => withRec(c, async (rec, a) => {
    const files = await iconSet(rec, a.name, c.ex.bg, 1.2, 0, c.settings.brand);
    downloadBlob(`${fileBase(c)}-icons.zip`, blob(zipBytes(files), 'application/zip'));
    return `${files.length} icon files saved (1024, 512, 192, 180, favicons and .ico)`;
  })),
  sprite: (c: Studio3DController) => run(c, 'Sprite sheet', () => withRec(c, async (rec) => {
    const cl = c.clip();
    const seconds = c.look.camera === 'turntable' ? 7 : cl.dur;
    const s = await spriteSheet(rec, cl, { frames: c.ex.frames, cell: 256, bg: c.ex.bg, state: cl.state, seconds, name: fileBase(c), brand: c.settings.brand });
    downloadBlob(`${fileBase(c)}-${cl.id}-sheet.zip`, blob(zipBytes([{ path: `${fileBase(c)}-sheet.png`, data: s.png }, { path: `${fileBase(c)}-sheet.json`, data: enc.encode(s.json) }]), 'application/zip'));
    return `Sprite sheet ${s.cols} × ${s.rows} (${c.ex.frames} frames) saved`;
  })),
  gif: (c: Studio3DController, turntable = false) => run(c, turntable ? 'Turntable GIF' : 'GIF', () => withRec(c, async (rec) => {
    const cl = c.clip();
    const seconds = turntable ? 7 : cl.dur + (cl.emotion ? 0 : 0);
    const bytes = gifOf(rec, cl, { size: c.ex.gifSize, fps: Math.min(25, c.ex.fps), seconds, bg: c.ex.bg, state: cl.state, brand: c.settings.brand });
    downloadBlob(`${fileBase(c)}-${turntable ? 'turntable' : cl.id}.gif`, blob(bytes, 'image/gif'));
    return `GIF saved (${(bytes.length / 1024).toFixed(0)} KB)`;
  }, c.open, turntable ? { camera: 'turntable' } : {})),
  webm: (c: Studio3DController, turntable = false) => run(c, turntable ? 'Turntable video' : 'Video', () => withRec(c, async (rec) => {
    if (!webmSupported()) throw new Error('this browser cannot record WebM; use GIF or the sprite sheet');
    const cl = c.clip();
    const seconds = turntable ? 7 : Math.max(cl.dur, 2) * 2;
    const v = await recordWebm(rec, cl, { size: 720, fps: 30, seconds, bg: c.ex.bg === 'transparent' ? 'canvas' : c.ex.bg, state: cl.state, brand: c.settings.brand, onProgress: (k) => { c.progress = k; c.changed(); } });
    downloadBlob(`${fileBase(c)}-${turntable ? 'turntable' : cl.id}.webm`, v);
    return `WebM ${seconds.toFixed(1)} s saved`;
  }, c.open, turntable ? { camera: 'turntable' } : {})),
  glb: (c: Studio3DController, withClip = false) => run(c, withClip ? 'GLB with clip' : 'GLB', () => withRec(c, async (rec, a) => {
    const cl = c.clip();
    const r = await writeGlb(rec, { visibleOnly: true, pivotAtFeet: c.ex.pivotAtFeet, height: c.ex.height, compress: c.ex.compress, name: a.name, animation: withClip ? { name: cl.label, duration: cl.dur, fps: 24, progress: (t) => progressAt(cl, t) } : null });
    downloadBlob(`${fileBase(c)}${withClip ? '-' + cl.id : ''}${c.ex.compress !== 'none' ? '-' + c.ex.compress : ''}.glb`, blob(r.bytes, 'model/gltf-binary'));
    return `GLB saved: ${r.meshes} meshes, ${r.tris.toLocaleString('en-US')} triangles, ${(r.bytes.length / 1024).toFixed(0)} KB` + (r.channels ? `, ${r.channels} animation channels` : '');
  })),
  obj: (c: Studio3DController) => run(c, 'OBJ', () => withRec(c, async (rec) => {
    const name = fileBase(c).replace(/[^A-Za-z0-9_+-]/g, '_');
    const r = await writeObj(rec, name);
    const files = [{ path: name + '.obj', data: enc.encode(r.obj) }, { path: name + '.mtl', data: enc.encode(r.mtl) }, ...r.maps];
    downloadBlob(`${name}-obj.zip`, blob(zipBytes(files), 'application/zip'));
    return `OBJ + MTL saved: ${r.tris.toLocaleString('en-US')} triangles` + (r.maps.length ? `, ${r.maps.length} maps` : '');
  })),
  usdz: (c: Studio3DController) => run(c, 'USDZ', () => withRec(c, async (rec) => {
    const r = writeUsdz(rec, fileBase(c));
    downloadBlob(`${fileBase(c)}.usdz`, blob(r.bytes, 'model/vnd.usdz+zip'));
    return `USDZ saved: ${r.meshes} meshes (geometry and materials)`;
  })),
  /** Builds a USDZ for AR Quick Look and keeps its URL for the "View in AR" link. */
  ar: async (c: Studio3DController) => {
    if (c.busy) return;
    const current = c.beginAr();
    return run(c, 'AR file', async () => {
      // The user may change models during the busy bar's initial paint.
      if (!current()) return null;
      try {
        const bytes = await withRec(c, rec => writeUsdz(rec, fileBase(c)).bytes);
        if (!current()) return null;
        c.arHref = URL.createObjectURL(blob(bytes, 'model/vnd.usdz+zip'));
        return 'Ready: tap "View in AR"';
      } catch {
        if (!current()) return null;
        throw new Error('Try again or download the USDZ file.');
      }
    });
  },
  lods: (c: Studio3DController) => run(c, 'LOD set', async () => {
    const files: { path: string; data: Uint8Array }[] = [];
    const rows: string[] = [];
    for (const lod of [0, 1, 2]) {
      const r = await withRec(c, (rec, a) => writeGlb(rec, { visibleOnly: true, pivotAtFeet: c.ex.pivotAtFeet, height: c.ex.height, name: a.name + ' LOD' + lod }), c.open, { lod });
      files.push({ path: `${fileBase(c)}-lod${lod}.glb`, data: r.bytes });
      rows.push(`LOD${lod}: ${r.tris} triangles, ${(r.bytes.length / 1024).toFixed(0)} KB`);
      c.progress = (lod + 1) / 3;
      c.changed();
    }
    files.push({ path: 'README.txt', data: enc.encode(rows.join('\n') + '\n\nLOD1 and LOD2 come from vertex clustering: each part with 64 or more triangles is reduced towards half (LOD1) or a quarter (LOD2) of its triangles; smaller parts stay as they are.\n') });
    downloadBlob(`${fileBase(c)}-lods.zip`, blob(zipBytes(files), 'application/zip'));
    return rows.join(' · ');
  }),
  /** Zip of GLB + PNG for many assets (selection, a collection). */
  batch: (c: Studio3DController, ids: string[], name: string) => run(c, 'Batch export', async () => {
    if (!ids.length) throw new Error('nothing selected');
    const files: { path: string; data: Uint8Array }[] = [];
    const manifest: unknown[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      await withRec(c, async (rec, a) => {
        const g = await writeGlb(rec, { visibleOnly: true, pivotAtFeet: c.ex.pivotAtFeet, height: c.ex.height, name: a.name });
        const shot = snapshot(rec, { size: 512, scale: 1, bg: 'transparent', trim: false, style: '', t: 1.2, p: 0, state: 'idle', brand: c.settings.brand });
        files.push({ path: `${id}.glb`, data: g.bytes }, { path: `${id}.png`, data: await png(shot) });
        manifest.push({ id, name: a.name, code: a.code, kit: a.kit, family: a.familyLabel, triangles: g.tris, use: a.use, licence: licenceOf(a) });
      }, id, { camera: 'auto', nameTag: '', pose: c.look.pose, lod: 0 });
      c.progress = (i + 1) / ids.length;
      c.changed();
      await yieldTask();
    }
    files.push({ path: 'manifest.json', data: enc.encode(JSON.stringify({ app: 'OpenDevv 3D Studio', exported: new Date().toISOString(), assets: manifest }, null, 2)) });
    downloadBlob(`${name}.zip`, blob(zipBytes(files), 'application/zip'));
    return `${ids.length} assets exported (GLB + PNG each, manifest.json)`;
  }),
  collection: (c: Studio3DController, colId: string) => {
    const col = store.collections().find((x) => x.id === colId);
    if (!col) return Promise.resolve();
    return actions.batch(c, col.ids, 'collection-' + col.name.replace(/[^A-Za-z0-9_-]+/g, '-').toLowerCase());
  },
  copySnippet: async (c: Studio3DController, id: string) => {
    const a = c.asset();
    if (!a) return;
    const s = snippetsFor(a, { state: c.clip().state }).find((x) => x.id === id);
    if (!s) return;
    const ok = await copyText(s.code);
    if (ok) c.say(s.label + ' copied');
    else { downloadText(`${a.id}-${s.id}.txt`, s.code); c.say('Clipboard blocked: downloaded instead'); }
  },
  copyShare: async (c: Studio3DController) => {
    const url = location.href.split('#')[0] + c.shareHash();
    const ok = await copyText(url);
    c.say(ok ? 'Link copied: it opens this asset with this clip and look' : 'Clipboard blocked: ' + url, ok ? 'ok' : 'err');
  },
  requestsMarkdown: (c: Studio3DController) => {
    const rs = store.requests();
    const md = ['# 3D asset requests', '', ...rs.map((r) => `- [ ] **${r.title}** (${r.kind}, ${r.priority}, ${new Date(r.created).toISOString().slice(0, 10)})${r.detail ? `\n  ${r.detail.replace(/\n/g, '\n  ')}` : ''}`)].join('\n') + '\n';
    downloadText('3d-asset-requests.md', md, 'text/markdown');
    c.say(`${rs.length} requests downloaded as Markdown`);
  },
  /** Triangles at each LOD for the open asset (shown in the Look tab). */
  lodCounts: (c: Studio3DController): Promise<number[]> => Promise.all([0, 1, 2].map((lod) => withRec(c, (rec) => measure(rec).visibleTris, c.open, { lod }))),
};
