/**
 * extras/studio3d/diag.ts
 *
 * Measurements and export checks behind the Studio's Diagnostics panel and its self-test:
 *   perf      cold build + first draw of one preview, render cost of 8 previews per frame (the 60 fps budget),
 *             GPU objects before / while / after (memory released when views are disposed)
 *   exports   GLB (container rules, round trip through the Studio's reader, a baked clip), OBJ line counts,
 *             USDZ 64-byte alignment, GIF frames, ICO header; meshopt and Draco round trips; three.js's own
 *             GLTFLoader and the Khronos glTF-Validator from the installed assets
 *   scale     sizes (longest side) of every asset per kit, with the median (consistent scale), and every asset
 *             drawn once at rest: not blank, not black, not cut off at the frame, no error while building or drawing
 */
import { yieldTask } from './yieldTask';
import type { Studio3DController } from './controller';
import { createView, disposeView, drawFrame, x3g, DEFAULT_LOOK } from './engine';
import { writeGlb } from './glb';
import { inspectGlb, buildThree } from './glbRead';
import { writeObj, objCounts, writeUsdz, writeIco } from './formats';
import { gifOf } from './raster';
import { gifInfo } from './gif';
import { meshoptDecode, dracoDecodeCounts, loadModule } from './compress';
import { scaleReport, FLOOR_KITS } from './inspect';

type AnyObj = any;
export interface Result { name: string; ok: boolean; detail: string }

const ms = (t0: number) => Math.round(performance.now() - t0);

/** Cold first preview and the per-frame cost of 8 previews. */
export async function perf(ids: string[]): Promise<Result[]> {
  const out: Result[] = [];
  const X = x3g();
  const c = document.createElement('canvas');
  let t0 = performance.now();
  const first = createView(ids[0], DEFAULT_LOOK, 'running');
  drawFrame(first, c, 240, 240, 0, 0, { exact: true });
  const firstMs = ms(t0);
  disposeView(first);
  out.push({ name: 'First preview', ok: firstMs < 500, detail: `${firstMs} ms to build ${ids[0]} and draw its first frame (budget 500 ms, engine already loaded)` });
  const before = X.info();
  const recs = ids.slice(0, 8).map((id) => createView(id, DEFAULT_LOOK, 'running'));
  const cs = recs.map(() => document.createElement('canvas'));
  recs.forEach((r, i) => drawFrame(r, cs[i], 240, 240, 0, 0, { exact: true }));
  const during = X.info();
  const frames = 20;
  t0 = performance.now();
  for (let f = 0; f < frames; f++) recs.forEach((r, i) => drawFrame(r, cs[i], 240, 240, f / 30, (f / frames) % 1, { exact: true }));
  const per = (performance.now() - t0) / frames;
  out.push({ name: '8 previews per frame', ok: per < 16.7, detail: `${per.toFixed(1)} ms for 8 previews (${Math.min(60, Math.floor(1000 / per))} fps possible; 60 fps needs under 16.7 ms)` });
  recs.forEach((r) => disposeView(r));
  // memory with 40 previews: build and draw 40 views, then free them all
  const forty = ids.concat(ids, ids, ids, ids).slice(0, 40).map((id) => createView(id, DEFAULT_LOOK, 'idle'));
  const fc = document.createElement('canvas');
  forty.forEach((r) => drawFrame(r, fc, 160, 160, 0, 0, { exact: true }));
  const at40 = X.info();
  forty.forEach((r) => disposeView(r));
  await yieldTask();
  const after = X.info();
  const leaked = after.geometries - before.geometries;
  out.push({ name: 'GPU memory released', ok: leaked <= 2, detail: `geometries ${before.geometries} → ${during.geometries} with 8 views → ${at40.geometries} with 40 → ${after.geometries} after closing; textures ${before.textures} → ${at40.textures} → ${after.textures}; ${after.programs} shader programs` });
  return out;
}

/** Writes every export format for `id` and checks it. `network` adds compression and interoperability checks. */
export async function exportsCheck(id: string, network = false): Promise<Result[]> {
  const out: Result[] = [];
  const push = (name: string, ok: boolean, detail: string) => out.push({ name, ok, detail });
  const rec = createView(id, DEFAULT_LOOK, 'idle');
  try {
    const g = await writeGlb(rec, { visibleOnly: true, pivotAtFeet: true });
    const rep = inspectGlb(g.bytes);
    push('GLB container', rep.ok, rep.ok ? `${(g.bytes.length / 1024).toFixed(0)} KB, ${rep.counts.meshes} meshes, ${rep.counts.triangles} triangles, ${rep.counts.materials} materials, ${rep.counts.images} images` : rep.errors.slice(0, 3).join('; '));
    const head = new DataView(g.bytes.buffer, g.bytes.byteOffset, 12);
    push('GLB header', head.getUint32(0, true) === 0x46546c67 && head.getUint32(4, true) === 2 && head.getUint32(8, true) === g.bytes.length, 'magic glTF, version 2, length matches');
    const T = x3g().THREE;
    const back = buildThree(T, rep, []);
    let n = 0;
    back.root.traverse((o: AnyObj) => { if (o.isMesh) n += Math.floor((o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3); });
    back.root.traverse((o: AnyObj) => { if (o.geometry) o.geometry.dispose(); });
    push('GLB round trip', n === g.tris, `${n} triangles read back, ${g.tris} written`);
    const ga = await writeGlb(rec, { visibleOnly: true, animation: { name: 'Signature', duration: 2.6, fps: 12, progress: (t) => t / 2.6 } });
    const ra = inspectGlb(ga.bytes);
    push('GLB with clip', ra.ok && ra.counts.animations === 1 && ga.channels > 0, `${ga.channels} channels, ${ra.counts.animations} animation` + (ra.ok ? '' : ': ' + ra.errors[0]));
    const o = await writeObj(rec, id);
    const oc = objCounts(o.obj);
    push('OBJ + MTL', oc.f === o.tris && oc.v === o.verts && oc.usemtl === oc.o, `${oc.v} v, ${oc.vn} vn, ${oc.vt} vt, ${oc.f} f in ${oc.o} objects; ${(o.mtl.match(/^newmtl /gm) || []).length} materials`);
    const u = writeUsdz(rec, id);
    const dv = new DataView(u.bytes.buffer, u.bytes.byteOffset, u.bytes.byteLength);
    const dataAt = 30 + dv.getUint16(26, true) + dv.getUint16(28, true);
    const first = new TextDecoder().decode(u.bytes.subarray(dataAt, dataAt + 10));
    push('USDZ', dv.getUint32(0, true) === 0x04034b50 && dataAt % 64 === 0 && first.startsWith('#usda 1.0'), `layer data starts at byte ${dataAt} (64-byte aligned), ${u.meshes} meshes`);
    const gif = gifOf(rec, { id: 'idle', label: 'Idle', state: 'idle', emotion: false, dur: 1, hint: '' }, { size: 96, fps: 8, seconds: 1, bg: 'transparent', state: 'idle' });
    const gi = gifInfo(gif);
    push('GIF', gi.ok && gi.frames === 8 && gi.loop && gi.w === 96, `${gi.frames} frames, ${gi.w} × ${gi.h}, loops: ${gi.loop}`);
    const ico = writeIco([{ size: 16, data: new Uint8Array([137, 80, 78, 71]) }, { size: 32, data: new Uint8Array([137, 80, 78, 71]) }]);
    const iv = new DataView(ico.buffer);
    push('ICO', iv.getUint16(2, true) === 1 && iv.getUint16(4, true) === 2 && iv.getUint32(6 + 12, true) === 38, 'type 1, 2 images, first image at byte 38');
    if (network) {
      try {
        const m = await writeGlb(rec, { visibleOnly: true, compress: 'meshopt' });
        const J = inspectGlb(m.bytes).json;
        const bv = J.bufferViews.find((v: AnyObj) => v.extensions && v.extensions.EXT_meshopt_compression && v.extensions.EXT_meshopt_compression.mode === 'ATTRIBUTES');
        const e = bv.extensions.EXT_meshopt_compression;
        const bin = inspectGlb(m.bytes).bin as Uint8Array;
        const dec = await meshoptDecode(bin.subarray(e.byteOffset, e.byteOffset + e.byteLength), e.count, e.byteStride, e.mode);
        push('meshopt round trip', dec.length === e.count * e.byteStride, `${(m.bytes.length / 1024).toFixed(0)} KB vs ${(g.bytes.length / 1024).toFixed(0)} KB uncompressed; first view decodes to ${dec.length} bytes`);
      } catch (err) { push('meshopt round trip', false, String((err as Error).message || err)); }
      try {
        const d = await writeGlb(rec, { visibleOnly: true, compress: 'draco' });
        const rd = inspectGlb(d.bytes);
        const p = rd.json.meshes[0].primitives[0];
        const ext = p.extensions.KHR_draco_mesh_compression;
        const v = rd.json.bufferViews[ext.bufferView];
        const counts = await dracoDecodeCounts((rd.bin as Uint8Array).subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
        const want = rd.json.accessors[p.attributes.POSITION].count;
        push('Draco round trip', counts.points === want, `${(d.bytes.length / 1024).toFixed(0)} KB; first mesh decodes to ${counts.points} points, ${counts.faces} faces (accessor says ${want})`);
      } catch (err) { push('Draco round trip', false, String((err as Error).message || err)); }
      try {
        const L = await loadModule('/vendor/GLTFLoader.js');
        const loader = new L.GLTFLoader();
        const ab = g.bytes.buffer.slice(g.bytes.byteOffset, g.bytes.byteOffset + g.bytes.byteLength);
        const gltf: AnyObj = await new Promise((res, rej) => loader.parse(ab, '', res, rej));
        let meshes = 0;
        gltf.scene.traverse((x: AnyObj) => { if (x.isMesh) meshes++; });
        push('three.js GLTFLoader', meshes === rep.counts.meshes, `parsed ${meshes} meshes (${rep.counts.meshes} written)`);
      } catch (err) { push('three.js GLTFLoader', false, String((err as Error).message || err)); }
      try {
        const V = await loadModule('/vendor/gltf-validator.js');
        const validate = V.validateBytes || (V.default && V.default.validateBytes);
        const report: AnyObj = await validate(g.bytes, { maxIssues: 50 });
        const is = report.issues;
        push('Khronos glTF-Validator', is.numErrors === 0, `${is.numErrors} errors, ${is.numWarnings} warnings, ${is.numInfos} infos` + (is.messages && is.messages[0] ? ` (first: ${is.messages[0].code})` : ''));
      } catch (err) { push('Khronos glTF-Validator', false, String((err as Error).message || err)); }
    }
  } finally {
    disposeView(rec);
  }
  return out;
}

/** One asset drawn once at rest: the share of the frame it covers, its brightest pixel, whether it reaches the frame's
 * border, and the error when it could not be built or drawn. */
export interface RenderRow { id: string; cover: number; peak: number; edge: boolean; error: string }

/**
 * Draws every asset once at rest (t = 0, p = 0) at 96 × 96 pixels with hard edges and reads the picture back. A good
 * asset covers part of the frame (not blank), is not black (lit lacquer always has a bright highlight, so a dark-ink
 * object still passes and only a failed light or material does not), has no opaque pixel on the border (not clipped)
 * and builds and draws without throwing.
 */
export async function renderReport(ids: string[], onProgress?: (done: number, total: number) => void): Promise<RenderRow[]> {
  const rows: RenderRow[] = [];
  const cv = document.createElement('canvas');
  for (let i = 0; i < ids.length; i++) {
    const row: RenderRow = { id: ids[i], cover: 0, peak: 0, edge: false, error: '' };
    let rec: ReturnType<typeof createView> | null = null;
    try {
      rec = createView(ids[i], DEFAULT_LOOK, 'idle');
      drawFrame(rec, cv, 96, 96, 0, 0, { exact: true, noFeather: true });
      const w = cv.width, h = cv.height;
      const d = (cv.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
      let on = 0;
      for (let k = 0; k < w * h; k++) {
        if (d[k * 4 + 3] <= 24) continue;
        on++;
        row.peak = Math.max(row.peak, (d[k * 4] + d[k * 4 + 1] + d[k * 4 + 2]) / 3);
        const x = k % w, y = Math.floor(k / w);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) row.edge = true;
      }
      row.cover = on / (w * h);
    } catch (e) {
      row.error = String((e as Error).message || e);
    } finally {
      disposeView(rec);
    }
    rows.push(row);
    if (i % 6 === 5) { if (onProgress) onProgress(i + 1, ids.length); await yieldTask(); }
  }
  return rows;
}

/** The render check of one kit as a result line, naming the first assets that failed and why. */
export function renderResult(kit: string, rows: RenderRow[]): Result {
  const why = (r: RenderRow) => (r.error ? 'threw ' + r.error.slice(0, 80) : r.cover < 0.02 ? 'blank' : r.peak < 64 ? 'black' : r.edge ? 'clipped' : '');
  const bad = rows.filter((r) => why(r));
  return { name: `Renders · ${kit}`, ok: rows.length > 0 && !bad.length, detail: `${rows.length} assets drawn at rest` + (bad.length ? `; ${bad.length} failed: ${bad.slice(0, 4).map((r) => r.id + ' ' + why(r)).join(', ')}` : '; none blank, black, clipped or failing') };
}

/** Sizes (longest side) per kit and their medians; stores the medians on the controller (used by the scale check).
 * Kits that stand on the floor (FLOOR_KITS) are checked for a pivot at the feet. Every asset of each kit is also
 * drawn once and checked (renderReport). */
export async function scale(c: Studio3DController): Promise<Result[]> {
  const out: Result[] = [];
  for (const kit of ['robots', 'utility', 'glossy', 'tool', 'mcp']) {
    const ids = c.assets.filter((a) => a.kit === kit).map((a) => a.id);
    if (!ids.length) continue;
    const r = await scaleReport(ids, (d, t) => { c.progress = d / t; c.changed(); });
    c.medians[kit] = r.median;
    const odd = r.rows.filter((x) => x.size > r.median * 2 || x.size < r.median * 0.5);
    const hovering = r.rows.filter((x) => x.hover).length;
    const floor = FLOOR_KITS.includes(kit);
    const off = floor ? r.rows.filter((x) => Math.abs(x.minY) > 0.012 && !x.hover) : [];
    out.push({ name: `Scale · ${kit}`, ok: !odd.length, detail: `${r.rows.length} assets, median ${(r.median * 100).toFixed(1)} cm on the longest side` + (odd.length ? `; ${odd.length} outside 0.5–2×: ${odd.slice(0, 4).map((x) => x.id).join(', ')}` : '; all within 0.5–2× of the median') });
    if (floor) out.push({ name: `Pivot at feet · ${kit}`, ok: !off.length, detail: (off.length ? `${off.length} assets start above or below 0 (Export → Pivot at feet moves them to 0): ${off.slice(0, 4).map((x) => `${x.id} ${(x.minY * 100).toFixed(1)} cm`).join(', ')}` : 'every asset stands on y = 0') + (hovering ? `; ${hovering} hover robots float by design` : '') });
    out.push(renderResult(kit, await renderReport(ids, (d, t) => { c.progress = d / t; c.changed(); })));
  }
  return out;
}

/** Runs everything for the Diagnostics panel. */
export async function runDiagnostics(c: Studio3DController, network: boolean): Promise<Result[]> {
  const ids = c.assets.filter((a) => a.kit !== 'import').map((a) => a.id);
  const all = [...(await perf([ids[0], ...ids.filter((_, i) => i % 23 === 5)])), ...(await exportsCheck(c.open || ids[0], network))];
  return all;
}
