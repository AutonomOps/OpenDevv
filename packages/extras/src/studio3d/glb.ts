/**
 * extras/studio3d/glb.ts
 *
 * A glTF 2.0 binary (.glb) writer for X3G objects, written for the 3D Studio (no GLTFExporter: the kits load three.js
 * as a module from a CDN and the Studio needs a few things the stock exporter does not do: baked clips of the kits'
 * procedural motion, LOD swaps, pivot / height normalisation and meshopt or Draco compression).
 *
 * What is written: the node tree under the view's pivot (Groups and Meshes; sprites, particles and instanced debris
 * are effects and are skipped), one glTF mesh per three.js Mesh, PBR materials (clearcoat, transmission, IOR,
 * emissive strength and unlit as KHR extensions), canvas textures as PNG (flipped, so UVs stay as they are), and
 * optionally one animation: every node's translation / rotation / scale sampled over the clip, with scale 0 while a
 * part is hidden. Unchanged channels are dropped.
 *
 * Layout rules followed: 4-byte aligned bufferViews, POSITION accessors with min / max, unit-length normals,
 * JSON chunk padded with spaces and BIN chunk with zeros (glTF 2.0 §4.4).
 */
import { restPose, type ViewRec } from './engine';
import { meshoptEncode, dracoEncode } from './compress';

type AnyObj = any;

export interface AnimSpec {
  name: string;
  duration: number;
  fps: number;
  /** Emotion progress at time t (looping clips return t / duration, idle clips 0). */
  progress: (t: number) => number;
}
export interface GlbOptions {
  visibleOnly?: boolean;
  pivotAtFeet?: boolean;
  /** Scale the asset so it is this tall (metres); 0 keeps the kit's size. */
  height?: number;
  textures?: boolean;
  animation?: AnimSpec | null;
  compress?: 'none' | 'meshopt' | 'draco';
  name?: string;
}
export interface GlbResult { bytes: Uint8Array; json: AnyObj; meshes: number; tris: number; nodes: number; channels: number }

const FLOAT = 5126, USHORT = 5123, UINT = 5125;
const ARRAY_BUFFER = 34962, ELEMENT_ARRAY_BUFFER = 34963;
const enc = new TextEncoder();
const pad4 = (n: number) => (n + 3) & ~3;

interface View { data: Uint8Array; target?: number; stride?: number; meshopt?: { mode: 'ATTRIBUTES' | 'TRIANGLES' | 'INDICES'; count: number; size: number } }

class Builder {
  json: AnyObj = { asset: { version: '2.0', generator: 'OpenDevv 3D Studio' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  views: View[] = [];
  used = new Set<string>();
  view(data: Uint8Array, target?: number, stride?: number, meshopt?: View['meshopt']): number {
    this.views.push({ data, target, stride, meshopt });
    return this.views.length - 1;
  }
  accessor(a: AnyObj): number {
    this.json.accessors.push(a);
    return this.json.accessors.length - 1;
  }
  floats(arr: Float32Array, type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', size: number, target?: number, minmax = false): number {
    const count = arr.length / size;
    const bv = this.view(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), target, target === ARRAY_BUFFER ? size * 4 : undefined, { mode: 'ATTRIBUTES', count, size: size * 4 });
    const a: AnyObj = { bufferView: bv, componentType: FLOAT, count, type };
    if (minmax) {
      const mn = new Array(size).fill(Infinity), mx = new Array(size).fill(-Infinity);
      for (let i = 0; i < arr.length; i++) { const k = i % size; if (arr[i] < mn[k]) mn[k] = arr[i]; if (arr[i] > mx[k]) mx[k] = arr[i]; }
      a.min = mn; a.max = mx;
    }
    return this.accessor(a);
  }
  indices(idx: Uint16Array | Uint32Array): number {
    const bv = this.view(new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength), ELEMENT_ARRAY_BUFFER, undefined, { mode: 'TRIANGLES', count: idx.length, size: idx.BYTES_PER_ELEMENT });
    return this.accessor({ bufferView: bv, componentType: idx.BYTES_PER_ELEMENT === 2 ? USHORT : UINT, count: idx.length, type: 'SCALAR' });
  }
  /** Lays the views out into the BIN chunk (meshopt-encoding vertex, index and animation data when asked). */
  async finish(mode: 'none' | 'meshopt' | 'draco'): Promise<Uint8Array> {
    const J = this.json;
    const parts: Uint8Array[] = [];
    let off = 0;
    const push = (d: Uint8Array) => { const at = off; parts.push(d); off += d.length; const p = pad4(off) - off; if (p) { parts.push(new Uint8Array(p)); off += p; } return at; };
    if (mode === 'meshopt') {
      let fallback = 0;
      for (const v of this.views) {
        const bv: AnyObj = {};
        if (v.meshopt && v.meshopt.size % 4 === 0 && (v.meshopt.mode !== 'TRIANGLES' || v.meshopt.count % 3 === 0)) {
          const stride = v.meshopt.size;
          const packed = await meshoptEncode(v.data, v.meshopt.count, stride, v.meshopt.mode);
          const at = push(packed);
          bv.buffer = 1; bv.byteOffset = fallback; bv.byteLength = v.data.length;
          if (v.stride) bv.byteStride = v.stride;
          bv.extensions = { EXT_meshopt_compression: { buffer: 0, byteOffset: at, byteLength: packed.length, byteStride: stride, mode: v.meshopt.mode, count: v.meshopt.count } };
          fallback = pad4(fallback + v.data.length);
        } else {
          bv.buffer = 0; bv.byteOffset = push(v.data); bv.byteLength = v.data.length;
          if (v.stride) bv.byteStride = v.stride;
        }
        if (v.target) bv.target = v.target;
        J.bufferViews.push(bv);
      }
      J.buffers = [{ byteLength: off }, { byteLength: Math.max(4, fallback), extensions: { EXT_meshopt_compression: { fallback: true } } }];
      this.used.add('EXT_meshopt_compression');
      J.extensionsRequired = [...new Set([...(J.extensionsRequired || []), 'EXT_meshopt_compression'])];
    } else {
      for (const v of this.views) {
        const bv: AnyObj = { buffer: 0, byteOffset: push(v.data), byteLength: v.data.length };
        if (v.stride) bv.byteStride = v.stride;
        if (v.target) bv.target = v.target;
        J.bufferViews.push(bv);
      }
      J.buffers = [{ byteLength: off }];
    }
    if (this.used.size) J.extensionsUsed = [...this.used];
    const bin = new Uint8Array(off);
    let o = 0;
    for (const p of parts) { bin.set(p, o); o += p.length; }
    return bin;
  }
}

/** Packs JSON and BIN into a .glb file (header, JSON chunk, BIN chunk). */
export function packGlb(json: AnyObj, bin: Uint8Array): Uint8Array {
  let js = enc.encode(JSON.stringify(json));
  const jl = pad4(js.length);
  if (jl !== js.length) { const t = new Uint8Array(jl).fill(0x20); t.set(js); js = t; }
  const bl = pad4(bin.length);
  const total = 12 + 8 + jl + (bin.length ? 8 + bl : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20);
  if (bin.length) { dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true); out.set(bin, 28 + jl); }
  return out;
}

function exportable(o: AnyObj): boolean {
  return !!(o.isMesh && !o.isSprite && !o.isPoints && !o.isInstancedMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position);
}
const skip = (o: AnyObj) => o.isSprite || o.isPoints || o.isInstancedMesh || o.isLight || o.isCamera;
function visibleUpTo(o: AnyObj, top: AnyObj): boolean {
  for (let n = o; n && n !== top; n = n.parent) if (!n.visible) return false;
  return true;
}

/** PNG bytes of a texture's image, flipped vertically when three.js would flip it on upload (flipY). */
async function texturePng(t: AnyObj): Promise<Uint8Array | null> {
  const img = t && t.image;
  if (!img || !img.width || !img.height) return null;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  if (!g) return null;
  if (t.flipY) { g.translate(0, c.height); g.scale(1, -1); }
  g.drawImage(img, 0, 0);
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/png'));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Writes the view `rec` (its current look: tint, material, LOD, name tag) as a .glb. */
export async function writeGlb(rec: ViewRec, o: GlbOptions = {}): Promise<GlbResult> {
  const B = new Builder();
  const J = B.json;
  const T = (window as AnyObj).X3G.THREE;
  const piv = rec.v.pivot;
  const rot = piv.rotation.y;
  piv.rotation.y = 0;
  restPose(rec);
  const anim = o.animation || null;
  // Which objects go in: with an animation, everything that is visible in any sampled frame.
  const frames = anim ? Math.max(2, Math.round(anim.duration * anim.fps) + 1) : 0;
  const shown = new Set<AnyObj>();
  const markVisible = () => piv.traverse((n: AnyObj) => { if (exportable(n) && (!o.visibleOnly || visibleUpTo(n, piv))) shown.add(n); });
  if (anim) for (let f = 0; f < frames; f++) { const t = (f / (frames - 1)) * anim.duration; restPose(rec, t, anim.progress(t)); markVisible(); }
  restPose(rec);
  markVisible();
  const keep = new Set<AnyObj>();
  shown.forEach((m) => { for (let n = m; n && n !== piv; n = n.parent) keep.add(n); });
  // root node: the pivot, with optional feet / height normalisation
  const box = new T.Box3();
  shown.forEach((m: AnyObj) => { if (visibleUpTo(m, piv)) { m.updateMatrixWorld(true); m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); } });
  const h = box.isEmpty() ? 0 : box.max.y - box.min.y;
  const k = o.height && h > 0 ? o.height / h : 1;
  const root: AnyObj = { name: o.name || rec.id, children: [] };
  if (k !== 1) root.scale = [k, k, k];
  if (o.pivotAtFeet && !box.isEmpty()) root.translation = [-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k];
  J.nodes.push(root);
  J.scenes[0].nodes.push(0);
  const nodeOf = new Map<AnyObj, number>();
  const matOf = new Map<AnyObj, number>();
  const texOf = new Map<AnyObj, number>();
  const geoOf = new Map<AnyObj, AnyObj>();
  let tris = 0;
  const material = async (m: AnyObj): Promise<number> => {
    if (matOf.has(m)) return matOf.get(m) as number;
    const out: AnyObj = { name: m.name || 'material', pbrMetallicRoughness: {} };
    const pbr = out.pbrMetallicRoughness;
    const c = m.color || { r: 1, g: 1, b: 1 };
    pbr.baseColorFactor = [c.r, c.g, c.b, m.opacity == null ? 1 : m.opacity].map((x: number) => Math.max(0, Math.min(1, +x.toFixed(5))));
    if (m.isMeshBasicMaterial) { out.extensions = { KHR_materials_unlit: {} }; B.used.add('KHR_materials_unlit'); pbr.metallicFactor = 0; pbr.roughnessFactor = 1; }
    else { pbr.metallicFactor = +(m.metalness ?? 0).toFixed(4); pbr.roughnessFactor = +(m.roughness ?? 1).toFixed(4); }
    if (m.emissive && (m.emissive.r || m.emissive.g || m.emissive.b)) {
      const e = [m.emissive.r, m.emissive.g, m.emissive.b].map((x: number) => x * (m.emissiveIntensity ?? 1));
      const mx = Math.max(...e);
      out.emissiveFactor = e.map((x) => +(mx > 1 ? x / mx : x).toFixed(5));
      if (mx > 1) { out.extensions = { ...(out.extensions || {}), KHR_materials_emissive_strength: { emissiveStrength: +mx.toFixed(4) } }; B.used.add('KHR_materials_emissive_strength'); }
    }
    if (m.isMeshPhysicalMaterial) {
      const ext: AnyObj = out.extensions || {};
      if (m.clearcoat > 0) { ext.KHR_materials_clearcoat = { clearcoatFactor: +m.clearcoat.toFixed(4), clearcoatRoughnessFactor: +m.clearcoatRoughness.toFixed(4) }; B.used.add('KHR_materials_clearcoat'); }
      if (m.transmission > 0) { ext.KHR_materials_transmission = { transmissionFactor: +m.transmission.toFixed(4) }; B.used.add('KHR_materials_transmission'); }
      if (m.ior && Math.abs(m.ior - 1.5) > 1e-3) { ext.KHR_materials_ior = { ior: +m.ior.toFixed(4) }; B.used.add('KHR_materials_ior'); }
      if (Object.keys(ext).length) out.extensions = ext;
    }
    if (m.transparent && (m.opacity < 1 || m.map)) out.alphaMode = 'BLEND';
    if (m.side === 2) out.doubleSided = true;
    if (o.textures !== false && m.map) {
      let ti = texOf.get(m.map);
      if (ti == null) {
        const png = await texturePng(m.map);
        if (png) {
          J.images = J.images || []; J.textures = J.textures || []; J.samplers = J.samplers || [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
          J.images.push({ bufferView: B.view(png), mimeType: 'image/png' });
          J.textures.push({ sampler: 0, source: J.images.length - 1 });
          ti = J.textures.length - 1;
          texOf.set(m.map, ti);
        }
      }
      if (ti != null) pbr.baseColorTexture = { index: ti };
    }
    J.materials.push(out);
    matOf.set(m, J.materials.length - 1);
    return J.materials.length - 1;
  };
  const geometry = async (g: AnyObj): Promise<AnyObj> => {
    if (geoOf.has(g) && o.compress !== 'draco') return geoOf.get(g);
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const n = pos.count;
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i); }
    let N: Float32Array | null = null;
    if (nor) {
      N = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const x = nor.getX(i), y = nor.getY(i), z = nor.getZ(i); const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; }
    }
    let U: Float32Array | null = null;
    if (uv) { U = new Float32Array(n * 2); for (let i = 0; i < n; i++) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); } }
    let I: Uint16Array | Uint32Array;
    if (g.index) I = n > 65535 ? Uint32Array.from(g.index.array as ArrayLike<number>) : Uint16Array.from(g.index.array as ArrayLike<number>);
    else { I = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) I[i] = i; }
    const r: AnyObj = { count: I.length / 3 };
    if (o.compress === 'draco') {
      const d = await dracoEncode(P, N, U, I);
      const bv = B.view(d.bytes);
      B.used.add('KHR_draco_mesh_compression');
      J.extensionsRequired = [...new Set([...(J.extensionsRequired || []), 'KHR_draco_mesh_compression'])];
      const mm = (arr: Float32Array, s: number) => { const mn = new Array(s).fill(Infinity), mx = new Array(s).fill(-Infinity); for (let i = 0; i < arr.length; i++) { const k2 = i % s; mn[k2] = Math.min(mn[k2], arr[i]); mx[k2] = Math.max(mx[k2], arr[i]); } return { min: mn, max: mx }; };
      r.attributes = { POSITION: B.accessor({ componentType: FLOAT, count: d.points, type: 'VEC3', ...mm(P, 3) }) };
      if (N) r.attributes.NORMAL = B.accessor({ componentType: FLOAT, count: d.points, type: 'VEC3' });
      if (U) r.attributes.TEXCOORD_0 = B.accessor({ componentType: FLOAT, count: d.points, type: 'VEC2' });
      r.indices = B.accessor({ componentType: d.points > 65535 ? UINT : USHORT, count: d.faces * 3, type: 'SCALAR' });
      r.draco = { bufferView: bv, attributes: d.ids };
    } else {
      r.attributes = { POSITION: B.floats(P, 'VEC3', 3, ARRAY_BUFFER, true) };
      if (N) r.attributes.NORMAL = B.floats(N, 'VEC3', 3, ARRAY_BUFFER);
      if (U) r.attributes.TEXCOORD_0 = B.floats(U, 'VEC2', 2, ARRAY_BUFFER);
      r.indices = B.indices(I);
    }
    geoOf.set(g, r);
    return r;
  };
  const addNode = async (obj: AnyObj, parent: number) => {
    const nd: AnyObj = { name: obj.name || (obj.isMesh ? 'mesh' : 'group') };
    const p = obj.position, q = obj.quaternion, s = obj.scale;
    if (p.x || p.y || p.z) nd.translation = [p.x, p.y, p.z];
    if (q.x || q.y || q.z || q.w !== 1) nd.rotation = [q.x, q.y, q.z, q.w];
    if (s.x !== 1 || s.y !== 1 || s.z !== 1) nd.scale = [s.x, s.y, s.z];
    // A part that is hidden at rest (it only appears during the clip) rests at scale 0.
    if (!obj.visible) nd.scale = [0, 0, 0];
    J.nodes.push(nd);
    const idx = J.nodes.length - 1;
    nodeOf.set(obj, idx);
    (J.nodes[parent].children = J.nodes[parent].children || []).push(idx);
    if (shown.has(obj)) {
      const g = await geometry(obj.geometry);
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const prim: AnyObj = { attributes: g.attributes, indices: g.indices, material: await material(mat), mode: 4 };
      if (g.draco) prim.extensions = { KHR_draco_mesh_compression: g.draco };
      J.meshes.push({ name: nd.name, primitives: [prim] });
      nd.mesh = J.meshes.length - 1;
      tris += g.count;
    }
    for (const c of obj.children) if (!skip(c) && keep.has(c)) await addNode(c, idx);
  };
  for (const c of piv.children) if (!skip(c) && keep.has(c)) await addNode(c, 0);
  if (!J.nodes[0].children.length) delete J.nodes[0].children;
  // baked animation
  let channels = 0;
  if (anim) {
    const nodes = [...nodeOf.keys()];
    const tr = nodes.map(() => new Float32Array(frames * 3));
    const ro = nodes.map(() => new Float32Array(frames * 4));
    const sc = nodes.map(() => new Float32Array(frames * 3));
    const times = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      const t = (f / (frames - 1)) * anim.duration;
      times[f] = t;
      restPose(rec, t, anim.progress(t));
      nodes.forEach((n, i) => {
        tr[i].set([n.position.x, n.position.y, n.position.z], f * 3);
        ro[i].set([n.quaternion.x, n.quaternion.y, n.quaternion.z, n.quaternion.w], f * 4);
        sc[i].set(n.visible ? [n.scale.x, n.scale.y, n.scale.z] : [0, 0, 0], f * 3);
      });
    }
    const varies = (a: Float32Array, s: number) => { for (let i = s; i < a.length; i++) if (Math.abs(a[i] - a[i % s]) > 1e-5) return true; return false; };
    const samplers: AnyObj[] = [];
    const chans: AnyObj[] = [];
    const input = B.accessor({ bufferView: B.view(new Uint8Array(times.buffer), undefined, undefined, { mode: 'ATTRIBUTES', count: frames, size: 4 }), componentType: FLOAT, count: frames, type: 'SCALAR', min: [0], max: [anim.duration] });
    nodes.forEach((n, i) => {
      const node = nodeOf.get(n) as number;
      ([['translation', tr[i], 3, 'VEC3'], ['rotation', ro[i], 4, 'VEC4'], ['scale', sc[i], 3, 'VEC3']] as [string, Float32Array, number, 'VEC3' | 'VEC4'][]).forEach(([path, arr, s, type]) => {
        if (!varies(arr, s)) return;
        samplers.push({ input, output: B.floats(arr, type, s), interpolation: 'LINEAR' });
        chans.push({ sampler: samplers.length - 1, target: { node, path } });
      });
    });
    if (chans.length) { J.animations = [{ name: anim.name, samplers, channels: chans }]; channels = chans.length; }
    restPose(rec);
  }
  piv.rotation.y = rot;
  const bin = await B.finish(o.compress || 'none');
  if (!J.materials.length) delete J.materials;
  if (!J.meshes.length) delete J.meshes;
  const bytes = packGlb(J, bin);
  return { bytes, json: J, meshes: J.meshes ? J.meshes.length : 0, tris, nodes: J.nodes.length, channels };
}
