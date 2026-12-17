/**
 * extras/studio3d/inspect.ts
 *
 * Numbers and checks for one asset: triangles, vertices, meshes, materials, textures, bounding box (in metres, the
 * kits model one unit as one metre), plus a quality pass (normals present and unit length, no NaN positions, few
 * degenerate triangles, a triangle budget, pivot at the feet, scale against the kit's median size, texture sizes).
 * Measured in the rest pose with the turn reset, so numbers do not depend on the viewer's camera.
 */
import { yieldTask } from './yieldTask';
import { restPose, createView, disposeView, DEFAULT_LOOK, type ViewRec } from './engine';
import { triCount } from './lod';

type AnyObj = any;

export interface Stats {
  meshes: number;
  visibleMeshes: number;
  tris: number;
  visibleTris: number;
  verts: number;
  materials: number;
  textures: { name: string; w: number; h: number }[];
  bbox: { w: number; h: number; d: number; minY: number; maxY: number; cx: number; cz: number };
  missingNormals: number;
  badNormals: number;
  nanPositions: number;
  degenerate: number;
  /** Triangles looked at by the degenerate-triangle sample. */
  sampled: number;
}

export const BUDGETS: Record<string, { label: string; tris: number }> = {
  web: { label: 'Web page', tris: 50000 },
  mobile: { label: 'Mobile app', tris: 20000 },
  ar: { label: 'AR / Quick Look', tris: 100000 },
};

function visibleUpTo(o: AnyObj, top: AnyObj): boolean {
  for (let n = o; n && n !== top; n = n.parent) if (!n.visible) return false;
  return true;
}

/** Measures the asset in its rest pose. */
export function measure(rec: ViewRec): Stats {
  restPose(rec);
  const piv = rec.v.pivot;
  const rot = piv.rotation.y;
  piv.rotation.y = 0;
  piv.updateMatrixWorld(true);
  const mats = new Set<AnyObj>();
  const texs = new Map<AnyObj, { name: string; w: number; h: number }>();
  const s: Stats = { meshes: 0, visibleMeshes: 0, tris: 0, visibleTris: 0, verts: 0, materials: 0, textures: [], bbox: { w: 0, h: 0, d: 0, minY: 0, maxY: 0, cx: 0, cz: 0 }, missingNormals: 0, badNormals: 0, nanPositions: 0, degenerate: 0, sampled: 0 };
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const T = (window as AnyObj).X3G.THREE;
  const p = new T.Vector3();
  piv.traverse((o: AnyObj) => {
    if (!o.isMesh || o.isSprite || o.isPoints || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry;
    const tc = triCount(g);
    s.meshes++;
    s.tris += tc;
    if (!visibleUpTo(o, piv)) return;
    [].concat(o.material || []).forEach((m: AnyObj) => {
      mats.add(m);
      ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap'].forEach((k) => {
        const t = m[k];
        const img = t && t.image;
        if (img && !texs.has(t)) texs.set(t, { name: (m.name || 'material') + ' · ' + k, w: img.width || 0, h: img.height || 0 });
      });
    });
    s.visibleMeshes++;
    s.visibleTris += tc;
    const pos = g.attributes.position;
    s.verts += pos.count;
    const nor = g.attributes.normal;
    if (!nor) s.missingNormals++;
    else {
      const step = Math.max(1, Math.floor(nor.count / 64));
      for (let i = 0; i < nor.count; i += step) {
        const l = Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i));
        if (Math.abs(l - 1) > 0.02) { s.badNormals++; break; }
      }
    }
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (!isFinite(p.x) || !isFinite(p.y) || !isFinite(p.z)) { s.nanPositions++; continue; }
      p.applyMatrix4(o.matrixWorld);
      mn[0] = Math.min(mn[0], p.x); mn[1] = Math.min(mn[1], p.y); mn[2] = Math.min(mn[2], p.z);
      mx[0] = Math.max(mx[0], p.x); mx[1] = Math.max(mx[1], p.y); mx[2] = Math.max(mx[2], p.z);
    }
    if (g.index) {
      const ix = g.index.array;
      const step = Math.max(3, Math.floor(ix.length / 3 / 200) * 3);
      const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
      for (let t = 0; t + 2 < ix.length; t += step) {
        a.fromBufferAttribute(pos, ix[t]); b.fromBufferAttribute(pos, ix[t + 1]); c.fromBufferAttribute(pos, ix[t + 2]);
        s.sampled++;
        if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-16) s.degenerate++;
      }
    }
  });
  piv.rotation.y = rot;
  piv.updateMatrixWorld(true);
  s.materials = mats.size;
  s.textures = [...texs.values()];
  if (isFinite(mn[0])) s.bbox = { w: mx[0] - mn[0], h: mx[1] - mn[1], d: mx[2] - mn[2], minY: mn[1], maxY: mx[1], cx: (mx[0] + mn[0]) / 2, cz: (mx[2] + mn[2]) / 2 };
  return s;
}

export interface Check { id: string; label: string; level: 'ok' | 'warn' | 'bad'; detail: string }

const pot = (n: number) => n > 0 && (n & (n - 1)) === 0;

/** Kits whose assets stand on the floor, so their lowest point belongs at y = 0: the robots (a hover base floats by
 * design). Utility objects, tool icons, MCP tiles and the glossy set are product shots over a contact shadow, several
 * floating or tilted on purpose, so their lowest point is no fault; Export → Pivot at feet still moves it to 0. */
export const FLOOR_KITS = ['robots'];

/** An asset's size for the scale checks: its longest side. A standing robot measures its height; an object lying flat
 * (a chip, a radar dish) measures across, not its thickness. */
export function sizeOf(s: Stats): number {
  return Math.max(s.bbox.w, s.bbox.h, s.bbox.d);
}

/** Quality checks for an asset of kit `kit`. `median` is the kit's median height in metres when known. */
export function quality(s: Stats, kit: string, budget: string, median?: number): Check[] {
  const b = BUDGETS[budget] || BUDGETS.web;
  const out: Check[] = [];
  out.push({ id: 'normals', label: 'Normals', level: s.missingNormals ? 'bad' : 'ok', detail: s.missingNormals ? `${s.missingNormals} meshes have no normals` : s.badNormals ? `Present on every mesh; ${s.badNormals} meshes store them at other lengths (three.js normalises them, and every export writes unit normals)` : 'Every visible mesh has unit normals' });
  out.push({ id: 'nan', label: 'Positions', level: s.nanPositions ? 'bad' : 'ok', detail: s.nanPositions ? `${s.nanPositions} vertices are not numbers` : 'No NaN or infinite positions' });
  const share = s.sampled ? s.degenerate / s.sampled : 0;
  out.push({ id: 'degenerate', label: 'Degenerate triangles', level: share > 0.05 ? 'warn' : 'ok', detail: s.degenerate ? `${s.degenerate} of ${s.sampled} sampled triangles have no area (${(share * 100).toFixed(1)} %; the poles of round shapes always have a few)` : `None in a sample of ${s.sampled}` });
  out.push({ id: 'budget', label: 'Triangle budget · ' + b.label, level: s.visibleTris > b.tris ? 'bad' : s.visibleTris > b.tris * 0.7 ? 'warn' : 'ok', detail: `${s.visibleTris.toLocaleString('en-US')} of ${b.tris.toLocaleString('en-US')} triangles` + (s.visibleTris > b.tris ? ': use LOD 1 or 2 for this target' : '') });
  if (FLOOR_KITS.includes(kit)) out.push({ id: 'pivot', label: 'Pivot at the feet', level: Math.abs(s.bbox.minY) <= 0.012 ? 'ok' : 'warn', detail: `Lowest point at ${(s.bbox.minY * 100).toFixed(1)} cm` + (Math.abs(s.bbox.minY) <= 0.012 ? '' : ': "Pivot at feet" in Export moves it to 0') });
  if (median && median > 0) {
    const k = sizeOf(s) / median;
    out.push({ id: 'scale', label: 'Scale against the kit', level: k > 2 || k < 0.5 ? 'warn' : 'ok', detail: `${(sizeOf(s) * 100).toFixed(1)} cm on its longest side, ${k.toFixed(2)}× the kit's median (${(median * 100).toFixed(1)} cm)` });
  }
  const bigTex = s.textures.filter((t) => t.w > 2048 || t.h > 2048);
  const npot = s.textures.filter((t) => !pot(t.w) || !pot(t.h));
  out.push({ id: 'textures', label: 'Textures', level: bigTex.length ? 'warn' : 'ok', detail: s.textures.length ? `${s.textures.length} textures` + (bigTex.length ? `, ${bigTex.length} over 2048 px` : '') + (npot.length ? `, ${npot.length} not power-of-two` : ', all power-of-two') : 'No textures' });
  out.push({ id: 'materials', label: 'Materials', level: s.materials > 24 ? 'warn' : 'ok', detail: `${s.materials} materials on visible parts` + (s.materials > 24 ? ': many shader switches per frame' : '') });
  return out;
}

/** Sizes (longest side) and heights of many assets (built one by one, in slices so the page stays responsive), with
 * the median size. */
export async function scaleReport(ids: string[], onProgress?: (done: number, total: number) => void): Promise<{ rows: { id: string; h: number; size: number; minY: number; hover: boolean }[]; median: number }> {
  const rows: { id: string; h: number; size: number; minY: number; hover: boolean }[] = [];
  for (let i = 0; i < ids.length; i++) {
    let rec: ViewRec | null = null;
    try {
      rec = createView(ids[i], DEFAULT_LOOK, 'idle');
      const s = measure(rec);
      // robots on a hover base float above the ground by design
      rows.push({ id: ids[i], h: s.bbox.h, size: sizeOf(s), minY: s.bbox.minY, hover: !!rec.v.pivot.getObjectByName('hover-ring') });
    } catch {
      /* skipped: the row is missing from the report */
    } finally {
      disposeView(rec);
    }
    if (i % 6 === 5) { if (onProgress) onProgress(i + 1, ids.length); await yieldTask(); }
  }
  const sizes = rows.map((r) => r.size).sort((a, b) => a - b);
  return { rows, median: sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0 };
}
