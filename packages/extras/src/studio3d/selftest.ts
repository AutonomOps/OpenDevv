/**
 * extras/studio3d/selftest.ts
 *
 * `OpenDevv.extras.studio3dSelfTest()`: checks of the 3D Studio's writers, readers and catalog without the network
 * (exporters: GLB header / chunks / round trip / baked clip, OBJ lines, USDZ alignment, GIF frames, ICO header,
 * zip alignment; import safety limits; tint restore; LOD; catalog counts, colour buckets, similar assets, the week
 * pick, clips, share links; every robot, tool icon and MCP server tile drawn and checked). Needs the 3D engine
 * (three.js) to be ready; resolves { passed, failed, results }.
 */
import { loadCatalog, bucketOf, similar, assetOfWeek, isoWeek, clipsOf, matches, usedIn } from './catalog';
import { createView, disposeView, DEFAULT_LOOK, whenReady, applyLook, ZERO_POSE } from './engine';
import { writeGlb, packGlb } from './glb';
import { inspectGlb, buildThree, LIMITS } from './glbRead';
import { writeObj, objCounts, writeUsdz, writeIco } from './formats';
import { encodeGif, gifInfo, lzw } from './gif';
import { simplifyGeometry, triCount } from './lod';
import { measure, quality, sizeOf } from './inspect';
import { renderReport, renderResult } from './diag';
import { zipBytes, crc32 } from '../zip';
import { tintObject, untintObject, allMaterials } from '../../../runtime/src/shared/tint3d';

type AnyObj = any;

export async function studio3dSelfTest(): Promise<{ passed: number; failed: number; results: { name: string; ok: boolean; detail: string }[] }> {
  const results: { name: string; ok: boolean; detail: string }[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok: !!ok, detail: ok ? '' : detail });
  const safe = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); } catch (e) { check(name, false, 'threw: ' + String((e as Error).message || e)); } };
  const X = await whenReady();
  const T = X.THREE;

  await safe('catalog', () => {
    const all = loadCatalog();
    const n = (k: string) => all.filter((a) => a.kit === k).length;
    check('catalog: 100 robots, 100 utility, 16 glossy, 20 tools, 50 MCP servers', n('robots') === 100 && n('utility') === 100 && n('glossy') === 16 && n('tool') === 20 && n('mcp') === 50, `${n('robots')} / ${n('utility')} / ${n('glossy')} / ${n('tool')} / ${n('mcp')}`);
    check('catalog: unique ids and codes', new Set(all.map((a) => a.id)).size === all.length && new Set(all.map((a) => a.code)).size === all.length, 'duplicates');
    check('colour buckets', bucketOf('#E5484D') === 'red' && bucketOf('#2F6BFF') === 'blue' && bucketOf('#18A957') === 'green' && bucketOf('#94A3B8') === 'grey' && bucketOf('#7C5CFF') === 'violet', 'bucketOf');
    const a = all.find((x) => x.id === 'bot-thinker') as AnyObj;
    const sim = similar(a, all, 6);
    check('similar assets: 6, not itself, same family first', sim.length === 6 && !sim.some((x) => x.id === a.id) && sim[0].family === a.family, sim.map((x) => x.id).join(','));
    const w1 = assetOfWeek(all, new Date(2026, 11, 14)), w2 = assetOfWeek(all, new Date(2026, 11, 16));
    check('asset of the week: stable within a week', !!w1 && w1 === w2, `${w1 && w1.id} vs ${w2 && w2.id}`);
    check('ISO weeks: Dec 14 2026 is week 51, Dec 21 week 52', isoWeek(new Date(2026, 11, 14)).week === 51 && isoWeek(new Date(2026, 11, 21)).week === 52, String(isoWeek(new Date(2026, 11, 14)).week));
    check('clips: robots have 6, objects 2', clipsOf(a).length === 6 && clipsOf(all.find((x) => x.kit === 'utility') as AnyObj).length === 2, 'clipsOf');
    check('search: words AND, tags count', matches(a, 'thinker idea') && !matches(a, 'thinker database') && matches(a, 'mytag', ['mytag']), 'matches');
    check('used in OpenDevv', usedIn('bot-orchestrator').length > 0 && usedIn('bot-prompt-enhancer').some((s) => /Prompt Lab|graph/.test(s)), usedIn('bot-prompt-enhancer').join('; '));
  });

  // The robots, the tool icons and the MCP server tiles: every one builds, draws at rest and passes the Diagnostics
  // render check (for the robots: the stamp robots' paper and the brooms stay inside the frame).
  await safe('robot, tool and MCP renders', async () => {
    const all = loadCatalog();
    for (const [kit, n] of [['robots', 100], ['tool', 20], ['mcp', 50]] as const) {
      const ids = all.filter((a) => a.kit === kit).map((a) => a.id);
      const r = renderResult(kit, await renderReport(ids));
      check(`${r.name}: ${n} objects, none blank, black, clipped or failing`, ids.length === n && r.ok, r.detail);
    }
  });

  await safe('glb', async () => {
    const rec = createView('bot-planner', DEFAULT_LOOK, 'idle');
    try {
      const g = await writeGlb(rec, { visibleOnly: true, pivotAtFeet: true });
      const dv = new DataView(g.bytes.buffer, g.bytes.byteOffset, g.bytes.byteLength);
      check('GLB: magic, version 2, total length', dv.getUint32(0, true) === 0x46546c67 && dv.getUint32(4, true) === 2 && dv.getUint32(8, true) === g.bytes.length, 'header');
      const jl = dv.getUint32(12, true);
      check('GLB: JSON chunk type and 4-byte padding', dv.getUint32(16, true) === 0x4e4f534a && jl % 4 === 0, `json ${jl}`);
      check('GLB: BIN chunk type and padding', dv.getUint32(24 + jl, true) === 0x004e4942 && dv.getUint32(20 + jl, true) % 4 === 0, 'bin');
      const rep = inspectGlb(g.bytes);
      check('GLB: passes the container checks', rep.ok, rep.errors.join('; '));
      check('GLB: POSITION accessors carry min / max', rep.json.accessors.filter((a: AnyObj) => a.type === 'VEC3' && a.min).length >= g.meshes, 'min/max');
      check('GLB: bufferViews 4-byte aligned', rep.json.bufferViews.every((v: AnyObj) => (v.byteOffset || 0) % 4 === 0), 'alignment');
      const back = buildThree(T, rep, []);
      let tris = 0;
      back.root.traverse((o: AnyObj) => { if (o.isMesh) tris += triCount(o.geometry); });
      check('GLB: round trip keeps every triangle', tris === g.tris && g.tris > 500, `${tris} vs ${g.tris}`);
      const root = rep.json.nodes[0];
      check('GLB: pivot at feet moves the root', !!root.translation && Math.abs(root.translation[1]) < 0.5, JSON.stringify(root.translation));
      const ga = await writeGlb(rec, { visibleOnly: true, animation: { name: 'Signature', duration: 2.8, fps: 10, progress: (t) => t / 2.8 } });
      const ra = inspectGlb(ga.bytes);
      check('GLB: baked clip with channels and min / max times', ra.ok && ra.counts.animations === 1 && ga.channels > 3, `${ga.channels} channels; ${ra.errors[0] || ''}`);
      const hk = await writeGlb(rec, { visibleOnly: true, height: 1, pivotAtFeet: true });
      check('GLB: height normalisation scales the root', JSON.stringify(inspectGlb(hk.bytes).json.nodes[0].scale || []).length > 2, 'scale');
      // OBJ / USDZ
      const o = await writeObj(rec, 'planner');
      const oc = objCounts(o.obj);
      check('OBJ: faces = triangles, v = vertices, mtllib', oc.f === o.tris && oc.v === o.verts && /^mtllib planner\.mtl$/m.test(o.obj) && /^newmtl /m.test(o.mtl), JSON.stringify(oc));
      const u = writeUsdz(rec, 'planner');
      const uv = new DataView(u.bytes.buffer, u.bytes.byteOffset, u.bytes.byteLength);
      const at = 30 + uv.getUint16(26, true) + uv.getUint16(28, true);
      check('USDZ: layer first, 64-byte aligned, USDA header', at % 64 === 0 && /^#usda 1\.0/.test(u.usda) && /UsdPreviewSurface/.test(u.usda) && /upAxis = "Y"/.test(u.usda), `data at ${at}`);
      // stats and quality
      const s = measure(rec);
      const q = quality(s, 'robots', 'web', sizeOf(s));
      check('stats: triangles, size and feet', s.visibleTris > 500 && s.bbox.h > 0.3 && s.bbox.h < 1 && Math.abs(s.bbox.minY) < 0.02, `${s.visibleTris} tris, ${s.bbox.h.toFixed(3)} m, minY ${s.bbox.minY.toFixed(3)}`);
      check('quality: normals ok, budget ok, scale 1×', q.find((x) => x.id === 'normals')?.level === 'ok' && q.find((x) => x.id === 'budget')?.level === 'ok' && q.find((x) => x.id === 'scale')?.level === 'ok', JSON.stringify(q.map((x) => x.id + ':' + x.level)));
      // tint and restore
      const before = allMaterials(rec.v.pivot).map((m: AnyObj) => (m.color ? m.color.getHex() : 0)).join(',');
      tintObject(rec.v.pivot, T, '#E5484D', '#F5A524');
      const tinted = allMaterials(rec.v.pivot).map((m: AnyObj) => (m.color ? m.color.getHex() : 0)).join(',');
      untintObject(rec.v.pivot);
      const after = allMaterials(rec.v.pivot).map((m: AnyObj) => (m.color ? m.color.getHex() : 0)).join(',');
      check('tint: changes the accent, restores exactly', tinted !== before && after === before, 'colours');
      applyLook(rec, { ...DEFAULT_LOOK, material: 'clay', pose: { ...ZERO_POSE } });
      applyLook(rec, { ...DEFAULT_LOOK, material: 'original', pose: { ...ZERO_POSE } });
      const restored = allMaterials(rec.v.pivot).map((m: AnyObj) => (m.color ? m.color.getHex() : 0)).join(',');
      check('material presets restore the originals', restored === before, 'clay → original');
    } finally {
      disposeView(rec);
    }
  });

  await safe('lod', () => {
    const g = new T.SphereGeometry(1, 64, 48);
    const l1 = simplifyGeometry(T, g, 0.5), l2 = simplifyGeometry(T, g, 0.25);
    check('LOD: fewer triangles at each level', triCount(l1) < triCount(g) && triCount(l2) < triCount(l1) && triCount(l2) > 50, `${triCount(g)} → ${triCount(l1)} → ${triCount(l2)}`);
    check('LOD: normals recomputed', !!l1.attributes.normal, 'normal');
    [g, l1, l2].forEach((x) => x.dispose());
  });

  await safe('import safety', () => {
    const big = new Uint8Array(LIMITS.bytes + 1);
    check('import: refuses files over 25 MB', !inspectGlb(big).ok && /limit/.test(inspectGlb(big).errors[0]), inspectGlb(big).errors[0]);
    const junk = new Uint8Array(64);
    check('import: refuses a file without the glTF magic', !inspectGlb(junk).ok, 'magic');
    const ext = packGlb({ asset: { version: '2.0' }, buffers: [{ uri: 'https://example.com/x.bin', byteLength: 12 }] }, new Uint8Array(0));
    check('import: refuses external buffer URIs (nothing is fetched)', !inspectGlb(ext).ok && inspectGlb(ext).errors.some((e) => /only data inside/.test(e)), inspectGlb(ext).errors.join('; '));
    const bad = packGlb({ asset: { version: '2.0' }, buffers: [{ byteLength: 12 }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 12 }], accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] }, new Uint8Array(12));
    check('import: catches accessors that read past their view', !inspectGlb(bad).ok && inspectGlb(bad).errors.some((e) => /reads past/.test(e)), inspectGlb(bad).errors.join('; '));
    const cyc = packGlb({ asset: { version: '2.0' }, nodes: [{ children: [1] }, { children: [0] }], scenes: [{ nodes: [] }] }, new Uint8Array(0));
    check('import: catches node cycles', !inspectGlb(cyc).ok, inspectGlb(cyc).errors.join('; '));
  });

  await safe('gif, ico, zip', () => {
    const w = 8, h = 8;
    const f1 = new Uint8ClampedArray(w * h * 4).fill(255), f2 = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { f2[i * 4] = 40; f2[i * 4 + 1] = 90; f2[i * 4 + 2] = 255; f2[i * 4 + 3] = i % 2 ? 255 : 0; }
    const gif = encodeGif([f1, f2, f1], w, h, 100, true);
    const gi = gifInfo(gif);
    check('GIF: header, size, 3 frames, loops, trailer', gi.ok && gi.frames === 3 && gi.w === 8 && gi.loop && gif[gif.length - 1] === 0x3b, JSON.stringify(gi));
    const lz = lzw(new Uint8Array(5000).map((_, i) => i % 7));
    check('GIF: LZW blocks end with a 0 terminator', lz[lz.length - 1] === 0 && lz[0] <= 255, 'lzw');
    const ico = writeIco([{ size: 16, data: new Uint8Array(10) }, { size: 256, data: new Uint8Array(20) }]);
    const iv = new DataView(ico.buffer);
    check('ICO: directory, 256 stored as 0, offsets', iv.getUint16(2, true) === 1 && iv.getUint16(4, true) === 2 && ico[6 + 16] === 0 && iv.getUint32(6 + 16 + 12, true) === 38 + 10, 'ico');
    const z = zipBytes([{ path: 'a.usda', data: new TextEncoder().encode('#usda 1.0') }, { path: 'b.png', data: new Uint8Array(100) }], { align: 64 });
    const zv = new DataView(z.buffer);
    const a1 = 30 + zv.getUint16(26, true) + zv.getUint16(28, true);
    const off2 = a1 + 9;
    const a2 = off2 + 30 + zv.getUint16(off2 + 26, true) + zv.getUint16(off2 + 28, true);
    check('zip: 64-byte aligned data, CRC-32', a1 % 64 === 0 && a2 % 64 === 0 && zv.getUint32(14, true) === crc32(new TextEncoder().encode('#usda 1.0')), `${a1}, ${a2}`);
  });

  const passed = results.filter((r) => r.ok).length;
  return { passed, failed: results.length - passed, results };
}
