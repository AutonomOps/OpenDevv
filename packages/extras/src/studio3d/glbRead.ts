/**
 * extras/studio3d/glbRead.ts
 *
 * Reads .glb files: a structural validator (used on the Studio's own exports and on files you import) and a small
 * loader that turns a checked file into three.js objects for the Studio's viewer.
 *
 * Safety for imported files: at most 25 MB, a 4 MB JSON chunk, 2 million vertices and triangles, 10,000 nodes,
 * 16 images of at most 4096 px a side. Only data inside the file is read: buffers or images that point to another
 * URL are refused (nothing is fetched), so a file cannot make the page load anything. Compressed geometry
 * (Draco, meshopt) is reported and checked structurally but not previewed.
 */
import { IMPORTED, type Asset } from './catalog';

type AnyObj = any;

export const LIMITS = { bytes: 25 * 1024 * 1024, json: 4 * 1024 * 1024, vertices: 2_000_000, triangles: 2_000_000, nodes: 10_000, images: 16, imageSide: 4096 };
const CT: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NC: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMPRESSED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression'];

export interface GlbReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  json: AnyObj;
  bin: Uint8Array | null;
  compressed: string[];
  counts: { meshes: number; primitives: number; nodes: number; materials: number; textures: number; images: number; animations: number; vertices: number; triangles: number; bytes: number };
}

/** Checks a .glb file against the glTF 2.0 container and reference rules (and the import limits). */
export function inspectGlb(bytes: Uint8Array, limits = LIMITS): GlbReport {
  const r: GlbReport = { ok: false, errors: [], warnings: [], json: null, bin: null, compressed: [], counts: { meshes: 0, primitives: 0, nodes: 0, materials: 0, textures: 0, images: 0, animations: 0, vertices: 0, triangles: 0, bytes: bytes.length } };
  const E = (s: string) => r.errors.push(s);
  if (bytes.length > limits.bytes) { E(`File is ${(bytes.length / 1048576).toFixed(1)} MB; the limit is ${limits.bytes / 1048576} MB`); return r; }
  if (bytes.length < 20) { E('Too short to be a GLB file'); return r; }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) { E('Not a GLB file (the first four bytes are not "glTF")'); return r; }
  if (dv.getUint32(4, true) !== 2) E('GLB version ' + dv.getUint32(4, true) + ' (only version 2 is supported)');
  const total = dv.getUint32(8, true);
  if (total !== bytes.length) E(`Header says ${total} bytes, the file has ${bytes.length}`);
  const jl = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) { E('The first chunk is not JSON'); return r; }
  if (jl > limits.json || 20 + jl > bytes.length) { E('JSON chunk is too large or runs past the end'); return r; }
  if (jl % 4) r.warnings.push('JSON chunk length is not a multiple of 4');
  try { r.json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl))); } catch (e) { E('JSON chunk does not parse: ' + (e as Error).message); return r; }
  let at = 20 + jl;
  if (at + 8 <= bytes.length) {
    const bl = dv.getUint32(at, true);
    if (dv.getUint32(at + 4, true) !== 0x004e4942) E('The second chunk is not BIN');
    else if (at + 8 + bl > bytes.length) E('BIN chunk runs past the end of the file');
    else r.bin = bytes.subarray(at + 8, at + 8 + bl);
    at += 8 + bl;
  }
  const J = r.json;
  if (!J.asset || String(J.asset.version) !== '2.0') E('asset.version must be "2.0"');
  const arr = (k: string) => (Array.isArray(J[k]) ? J[k] : []);
  const req: string[] = J.extensionsRequired || [];
  r.compressed = req.filter((x) => COMPRESSED.includes(x));
  // buffers: the GLB-stored buffer only; no external or data URIs are fetched
  arr('buffers').forEach((b: AnyObj, i: number) => {
    if (b.uri) E(`buffers[${i}] points to "${String(b.uri).slice(0, 40)}"; only data inside the file is read`);
    if (i === 0 && !b.uri && r.bin && b.byteLength > r.bin.length) E('buffers[0].byteLength is larger than the BIN chunk');
    if (i > 0 && !(b.extensions && (b.extensions.EXT_meshopt_compression || b.extensions.KHR_meshopt_compression))) E(`buffers[${i}] has no data in a GLB`);
  });
  const bufLen = (i: number) => (i === 0 ? (r.bin ? r.bin.length : 0) : (arr('buffers')[i] || {}).byteLength || 0);
  arr('bufferViews').forEach((v: AnyObj, i: number) => {
    if (v.buffer == null || !arr('buffers')[v.buffer]) E(`bufferViews[${i}] uses a missing buffer`);
    else if ((v.byteOffset || 0) + v.byteLength > bufLen(v.buffer)) E(`bufferViews[${i}] runs past its buffer`);
    if (v.byteStride != null && (v.byteStride < 4 || v.byteStride > 252 || v.byteStride % 4)) E(`bufferViews[${i}].byteStride ${v.byteStride} is invalid`);
  });
  arr('accessors').forEach((a: AnyObj, i: number) => {
    const es = CT[a.componentType], nc = NC[a.type];
    if (!es || !nc) { E(`accessors[${i}] has an unknown componentType or type`); return; }
    if (!(a.count > 0)) E(`accessors[${i}].count must be at least 1`);
    if (a.sparse) r.warnings.push(`accessors[${i}] is sparse (previewed without the sparse values)`);
    if (a.bufferView == null) return; // compressed or all zeros
    const v = arr('bufferViews')[a.bufferView];
    if (!v) { E(`accessors[${i}] uses a missing bufferView`); return; }
    const stride = v.byteStride || es * nc;
    const need = (a.byteOffset || 0) + stride * (a.count - 1) + es * nc;
    if (need > v.byteLength) E(`accessors[${i}] reads past its bufferView (${need} > ${v.byteLength})`);
    if ((a.byteOffset || 0) % es) E(`accessors[${i}].byteOffset is not aligned to its component size`);
  });
  const nodes = arr('nodes');
  r.counts.nodes = nodes.length;
  if (nodes.length > limits.nodes) E(`${nodes.length} nodes (limit ${limits.nodes})`);
  const parentOf = new Map<number, number>();
  nodes.forEach((n: AnyObj, i: number) => (n.children || []).forEach((c: number) => {
    if (!nodes[c]) E(`nodes[${i}] has a missing child ${c}`);
    else if (parentOf.has(c)) E(`node ${c} has two parents`);
    else parentOf.set(c, i);
    if (n.mesh != null && !arr('meshes')[n.mesh]) E(`nodes[${i}] uses a missing mesh`);
  }));
  nodes.forEach((_: AnyObj, i: number) => { let k = i, steps = 0; while (parentOf.has(k) && steps++ <= nodes.length) k = parentOf.get(k) as number; if (steps > nodes.length) E(`node ${i} is part of a cycle`); });
  arr('scenes').forEach((s: AnyObj, i: number) => (s.nodes || []).forEach((n: number) => { if (!nodes[n]) E(`scenes[${i}] uses a missing node ${n}`); else if (parentOf.has(n)) E(`scenes[${i}] lists node ${n}, which is not a root`); }));
  const acc = arr('accessors');
  arr('meshes').forEach((m: AnyObj, i: number) => {
    r.counts.meshes++;
    (m.primitives || []).forEach((p: AnyObj, j: number) => {
      r.counts.primitives++;
      const pos = p.attributes && acc[p.attributes.POSITION];
      if (!pos) { E(`meshes[${i}].primitives[${j}] has no POSITION`); return; }
      if (!pos.min || !pos.max) E(`meshes[${i}].primitives[${j}] POSITION has no min / max`);
      r.counts.vertices += pos.count;
      const mode = p.mode == null ? 4 : p.mode;
      const ic = p.indices != null && acc[p.indices] ? acc[p.indices].count : pos.count;
      if (mode === 4) r.counts.triangles += Math.floor(ic / 3);
      if (p.material != null && !arr('materials')[p.material]) E(`meshes[${i}].primitives[${j}] uses a missing material`);
      Object.entries(p.attributes || {}).forEach(([k, a]) => { const x = acc[a as number]; if (!x) E(`meshes[${i}].primitives[${j}].${k} uses a missing accessor`); else if (x.count !== pos.count) E(`meshes[${i}].primitives[${j}].${k} has ${x.count} items, POSITION has ${pos.count}`); });
      // every index must name an existing vertex
      if (p.indices != null && acc[p.indices] && r.bin && acc[p.indices].bufferView != null && !r.compressed.length) {
        const a = acc[p.indices], v = arr('bufferViews')[a.bufferView];
        if (v && v.buffer === 0) {
          const o = (v.byteOffset || 0) + (a.byteOffset || 0), es = CT[a.componentType];
          const d = new DataView(r.bin.buffer, r.bin.byteOffset + o, Math.min(a.count * es, r.bin.length - o));
          for (let k = 0; k < a.count && (k + 1) * es <= d.byteLength; k++) { const ix = es === 1 ? d.getUint8(k) : es === 2 ? d.getUint16(k * 2, true) : d.getUint32(k * 4, true); if (ix >= pos.count) { E(`meshes[${i}].primitives[${j}] index ${ix} is out of range (${pos.count} vertices)`); break; } }
        }
      }
    });
  });
  if (r.counts.vertices > limits.vertices) E(`${r.counts.vertices.toLocaleString('en-US')} vertices (limit ${limits.vertices.toLocaleString('en-US')})`);
  if (r.counts.triangles > limits.triangles) E(`${r.counts.triangles.toLocaleString('en-US')} triangles (limit ${limits.triangles.toLocaleString('en-US')})`);
  r.counts.materials = arr('materials').length;
  r.counts.textures = arr('textures').length;
  r.counts.images = arr('images').length;
  if (r.counts.images > limits.images) E(`${r.counts.images} images (limit ${limits.images})`);
  arr('images').forEach((im: AnyObj, i: number) => { if (im.uri && !/^data:image\/(png|jpeg);base64,/.test(im.uri)) E(`images[${i}] points to another file; only embedded images are read`); if (im.bufferView != null && !arr('bufferViews')[im.bufferView]) E(`images[${i}] uses a missing bufferView`); });
  arr('textures').forEach((t: AnyObj, i: number) => { if (t.source != null && !arr('images')[t.source]) E(`textures[${i}] uses a missing image`); });
  arr('animations').forEach((an: AnyObj, i: number) => {
    r.counts.animations++;
    (an.channels || []).forEach((c: AnyObj, j: number) => {
      const s = (an.samplers || [])[c.sampler];
      if (!s) E(`animations[${i}].channels[${j}] uses a missing sampler`);
      else { const inp = acc[s.input]; if (!inp || !inp.min || !inp.max) E(`animations[${i}] sampler input needs min / max`); if (!acc[s.output]) E(`animations[${i}] sampler output is missing`); }
      if (!c.target || !nodes[c.target.node]) E(`animations[${i}].channels[${j}] targets a missing node`);
    });
  });
  const known = ['KHR_materials_unlit', 'KHR_materials_emissive_strength', 'KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_ior', 'KHR_texture_transform', ...COMPRESSED];
  req.filter((x) => !known.includes(x)).forEach((x) => r.warnings.push(`Required extension ${x} is not understood by the preview`));
  r.ok = r.errors.length === 0;
  return r;
}

/** Reads accessor `i` as a Float32Array (attributes) or Uint32Array (indices); handles strides and normalised ints. */
function readAccessor(J: AnyObj, bin: Uint8Array, i: number, asIndex = false): { a: Float32Array | Uint32Array; size: number } {
  const A = J.accessors[i];
  const size = NC[A.type], es = CT[A.componentType];
  const out = asIndex ? new Uint32Array(A.count * size) : new Float32Array(A.count * size);
  if (A.bufferView == null) return { a: out, size };
  const v = J.bufferViews[A.bufferView];
  const stride = v.byteStride || es * size;
  const base = (v.byteOffset || 0) + (A.byteOffset || 0);
  const d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const norm = A.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 } as Record<number, number>)[A.componentType] || 1 : 1;
  for (let k = 0; k < A.count; k++) for (let c = 0; c < size; c++) {
    const o = base + k * stride + c * es;
    let x = A.componentType === 5126 ? d.getFloat32(o, true) : A.componentType === 5125 ? d.getUint32(o, true) : A.componentType === 5123 ? d.getUint16(o, true) : A.componentType === 5122 ? d.getInt16(o, true) : A.componentType === 5121 ? d.getUint8(o) : d.getInt8(o);
    if (norm !== 1) x = Math.max(-1, x / norm);
    out[k * size + c] = x;
  }
  return { a: out, size };
}

/** Decodes the embedded images (refusing any larger than the limit). */
export async function decodeImages(rep: GlbReport, limits = LIMITS): Promise<(ImageBitmap | null)[]> {
  const J = rep.json;
  const out: (ImageBitmap | null)[] = [];
  for (const im of J.images || []) {
    try {
      let blob: Blob | null = null;
      if (im.bufferView != null && rep.bin) { const v = J.bufferViews[im.bufferView]; blob = new Blob([rep.bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)], { type: im.mimeType || 'image/png' }); }
      else if (im.uri && /^data:/.test(im.uri)) blob = await (await fetch(im.uri)).blob();
      const bmp = blob ? await createImageBitmap(blob) : null;
      if (bmp && (bmp.width > limits.imageSide || bmp.height > limits.imageSide)) { bmp.close(); out.push(null); rep.warnings.push('An image larger than 4096 px was skipped'); }
      else out.push(bmp);
    } catch {
      out.push(null);
    }
  }
  return out;
}

/** Builds three.js objects from a checked, uncompressed file. Returns the root and its first animation (if any). */
export function buildThree(T: AnyObj, rep: GlbReport, images: (ImageBitmap | null)[]): { root: AnyObj; clip: AnyObj | null } {
  const J = rep.json, bin = rep.bin || new Uint8Array(0);
  const mats: AnyObj[] = (J.materials || []).map((m: AnyObj) => {
    const pbr = m.pbrMetallicRoughness || {};
    const ext = m.extensions || {};
    const f = pbr.baseColorFactor || [1, 1, 1, 1];
    const o: AnyObj = { color: new T.Color().setRGB(f[0], f[1], f[2]), opacity: f[3], transparent: m.alphaMode === 'BLEND' || f[3] < 1, side: m.doubleSided ? T.DoubleSide : T.FrontSide };
    const mat = ext.KHR_materials_unlit ? new T.MeshBasicMaterial(o) : ext.KHR_materials_clearcoat || ext.KHR_materials_transmission ? new T.MeshPhysicalMaterial(o) : new T.MeshStandardMaterial(o);
    if (!ext.KHR_materials_unlit) { mat.metalness = pbr.metallicFactor ?? 1; mat.roughness = pbr.roughnessFactor ?? 1; }
    if (m.emissiveFactor && mat.emissive) { mat.emissive.setRGB(m.emissiveFactor[0], m.emissiveFactor[1], m.emissiveFactor[2]); mat.emissiveIntensity = ext.KHR_materials_emissive_strength ? ext.KHR_materials_emissive_strength.emissiveStrength : 1; }
    if (ext.KHR_materials_clearcoat) { mat.clearcoat = ext.KHR_materials_clearcoat.clearcoatFactor || 0; mat.clearcoatRoughness = ext.KHR_materials_clearcoat.clearcoatRoughnessFactor || 0; }
    if (ext.KHR_materials_transmission) mat.transmission = ext.KHR_materials_transmission.transmissionFactor || 0;
    const ti = pbr.baseColorTexture && J.textures && J.textures[pbr.baseColorTexture.index];
    const img = ti && ti.source != null ? images[ti.source] : null;
    if (img) { const tx = new T.Texture(img); tx.flipY = false; tx.colorSpace = T.SRGBColorSpace; tx.needsUpdate = true; mat.map = tx; }
    mat.name = m.name || 'material';
    return mat;
  });
  const fallback = new T.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.6 });
  const objs: AnyObj[] = [];
  const make = (i: number): AnyObj => {
    const n = J.nodes[i];
    const g = new T.Group();
    g.name = n.name || 'node-' + i;
    if (n.matrix) new T.Matrix4().fromArray(n.matrix).decompose(g.position, g.quaternion, g.scale);
    else { if (n.translation) g.position.fromArray(n.translation); if (n.rotation) g.quaternion.fromArray(n.rotation); if (n.scale) g.scale.fromArray(n.scale); }
    if (n.mesh != null && !rep.compressed.length) {
      (J.meshes[n.mesh].primitives || []).forEach((p: AnyObj) => {
        if ((p.mode == null ? 4 : p.mode) !== 4) return;
        const geo = new T.BufferGeometry();
        const pos = readAccessor(J, bin, p.attributes.POSITION);
        geo.setAttribute('position', new T.BufferAttribute(pos.a, 3));
        if (p.attributes.NORMAL != null) geo.setAttribute('normal', new T.BufferAttribute(readAccessor(J, bin, p.attributes.NORMAL).a, 3));
        if (p.attributes.TEXCOORD_0 != null) geo.setAttribute('uv', new T.BufferAttribute(readAccessor(J, bin, p.attributes.TEXCOORD_0).a, 2));
        if (p.indices != null) geo.setIndex(new T.BufferAttribute(readAccessor(J, bin, p.indices, true).a, 1));
        if (!geo.attributes.normal) geo.computeVertexNormals();
        const mesh = new T.Mesh(geo, p.material != null ? mats[p.material] : fallback);
        mesh.name = (J.meshes[n.mesh].name || g.name) + '-mesh';
        g.add(mesh);
      });
    }
    objs[i] = g;
    (n.children || []).forEach((c: number) => g.add(make(c)));
    return g;
  };
  const root = new T.Group();
  root.name = 'import';
  const scene = (J.scenes || [])[J.scene || 0] || { nodes: (J.nodes || []).map((_: AnyObj, i: number) => i).filter((i: number) => !(J.nodes || []).some((n: AnyObj) => (n.children || []).includes(i))) };
  (scene.nodes || []).forEach((i: number) => root.add(make(i)));
  let clip: AnyObj = null;
  const an = (J.animations || [])[0];
  if (an) {
    const tracks: AnyObj[] = [];
    (an.channels || []).forEach((c: AnyObj) => {
      const s = an.samplers[c.sampler], obj = objs[c.target.node];
      if (!s || !obj) return;
      const times = readAccessor(J, bin, s.input).a as Float32Array;
      const out = readAccessor(J, bin, s.output);
      let vals = out.a as Float32Array;
      if (s.interpolation === 'CUBICSPLINE') { const sz = out.size, k = times.length; const v = new Float32Array(k * sz); for (let f = 0; f < k; f++) for (let q = 0; q < sz; q++) v[f * sz + q] = vals[(f * 3 + 1) * sz + q]; vals = v; }
      const name = obj.uuid + '.' + (c.target.path === 'translation' ? 'position' : c.target.path === 'rotation' ? 'quaternion' : 'scale');
      const Track = c.target.path === 'rotation' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack;
      if (c.target.path === 'weights') return;
      tracks.push(new Track(name, Array.from(times), Array.from(vals), s.interpolation === 'STEP' ? T.InterpolateDiscrete : T.InterpolateLinear));
    });
    if (tracks.length) clip = new T.AnimationClip(an.name || 'clip', -1, tracks);
  }
  return { root, clip };
}

let importN = 0;

/**
 * Checks `bytes`, decodes its images and registers it as an X3G object ('import-1', …) so the Studio can show and
 * export it like a kit asset. The model is centred, stood on the ground and scaled to 0.6 m tall for the preview.
 */
export async function registerImport(name: string, bytes: Uint8Array): Promise<{ asset: Asset; report: GlbReport }> {
  const rep = inspectGlb(bytes);
  if (!rep.ok) throw new Error(rep.errors.slice(0, 3).join('; '));
  if (rep.compressed.length) throw new Error('This file uses ' + rep.compressed.join(' and ') + ' compression; the preview reads uncompressed GLB files');
  const images = await decodeImages(rep);
  const X = (window as AnyObj).X3G;
  const T = X.THREE;
  // measure once to centre, ground and scale
  const probe = buildThree(T, rep, images).root;
  const box = new T.Box3().setFromObject(probe);
  const size = box.getSize(new T.Vector3());
  const k = size.y > 0 ? 0.6 / Math.max(size.y, size.x * 0.6, size.z * 0.6) : 1;
  const c = box.getCenter(new T.Vector3());
  probe.traverse((o: AnyObj) => { if (o.geometry) o.geometry.dispose(); });
  importN++;
  const id = 'import-' + importN;
  const first = (rep.json.animations || [])[0];
  X.def(id, {
    name, group: 'import', dur: 2.4, emotion: first ? 'plays "' + (first.name || 'clip') + '"' : 'stands still', fit: [0.5, 0.3, 0.14], yaw: -0.5, sway: 0.2, shadow: 1, shadowOp: 0.38,
    build() {
      const b = buildThree(T, rep, images);
      const wrap = new T.Group();
      wrap.name = 'import-wrap';
      b.root.position.set(-c.x, -box.min.y, -c.z);
      wrap.scale.setScalar(k);
      wrap.add(b.root);
      let mixer: AnyObj = null;
      if (b.clip) { mixer = new T.AnimationMixer(b.root); mixer.clipAction(b.clip).play(); }
      return { root: wrap, update(t: number, p: number) { if (mixer && b.clip) mixer.setTime(p > 0 ? p * b.clip.duration : 0); } };
    },
  });
  if (first) { const d = buildThree(T, rep, images); if (d.clip) X.defs[id].dur = Math.max(0.5, d.clip.duration); d.root.traverse((o: AnyObj) => { if (o.geometry) o.geometry.dispose(); }); }
  const asset: Asset = { id, n: importN, code: 'I' + importN, name, kit: 'import', family: 'import', familyLabel: 'Imported', color: '#94A3B8', emotion: X.defs[id].emotion, use: `${rep.counts.triangles.toLocaleString('en-US')} triangles · ${(bytes.length / 1024).toFixed(0)} KB`, story: '', act: '', prop: '', dur: X.defs[id].dur, file: name };
  IMPORTED.push(asset);
  return { asset, report: rep };
}
