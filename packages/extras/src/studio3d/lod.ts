/**
 * extras/studio3d/lod.ts
 *
 * Level-of-detail meshes by vertex clustering: vertices that fall into the same cell of a uniform grid merge into
 * their average, triangles that collapse are dropped, normals are recomputed. The grid is refined until the triangle
 * count lands at or under the target share. Fast (one pass per try), dependency-free and good enough for distant or
 * small copies of the kit's smooth glossy shapes. Meshes with material groups or fewer than 64 triangles stay as
 * they are.
 */
type AnyObj = any;

/** Triangles of a geometry (indexed or not). */
export function triCount(geo: AnyObj): number {
  if (!geo || !geo.attributes || !geo.attributes.position) return 0;
  return Math.floor((geo.index ? geo.index.count : geo.attributes.position.count) / 3);
}

function cluster(pos: AnyObj, uv: AnyObj, idx: ArrayLike<number> | null, n: number, min: number[], cell: number) {
  const key = new Map<string, number>();
  const remap = new Int32Array(n);
  const sums: number[] = [];
  const uvs: number[] = [];
  const counts: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = Math.floor((x - min[0]) / cell) + ',' + Math.floor((y - min[1]) / cell) + ',' + Math.floor((z - min[2]) / cell);
    let c = key.get(k);
    if (c == null) { c = counts.length; key.set(k, c); counts.push(0); sums.push(0, 0, 0); if (uv) uvs.push(uv.getX(i), uv.getY(i)); }
    remap[i] = c;
    counts[c]++;
    sums[c * 3] += x; sums[c * 3 + 1] += y; sums[c * 3 + 2] += z;
  }
  const tris: number[] = [];
  const seen = new Set<string>();
  const m = idx ? idx.length : n;
  for (let t = 0; t + 2 < m; t += 3) {
    const a = remap[idx ? idx[t] : t], b = remap[idx ? idx[t + 1] : t + 1], c = remap[idx ? idx[t + 2] : t + 2];
    if (a === b || b === c || a === c) continue;
    const s = [a, b, c].sort((p, q) => p - q).join(',');
    if (seen.has(s)) continue;
    seen.add(s);
    tris.push(a, b, c);
  }
  return { sums, counts, uvs, tris };
}

/** A simplified copy of `geo` with about `ratio` of its triangles (0 < ratio < 1). */
export function simplifyGeometry(T: AnyObj, geo: AnyObj, ratio: number): AnyObj {
  const pos = geo.attributes.position;
  const total = triCount(geo);
  if (!pos || total < 64 || (geo.groups && geo.groups.length > 1)) return geo;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const min = [bb.min.x, bb.min.y, bb.min.z];
  const span = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) || 1;
  const uv = geo.attributes.uv || null;
  const idx = geo.index ? geo.index.array : null;
  const target = Math.max(12, Math.floor(total * ratio));
  let best: ReturnType<typeof cluster> | null = null;
  for (const res of [160, 120, 96, 72, 56, 44, 34, 26, 20, 15, 11, 8]) {
    const r = cluster(pos, uv, idx, pos.count, min, span / res);
    best = r;
    if (r.tris.length / 3 <= target) break;
  }
  if (!best || best.tris.length < 3) return geo;
  const nv = best.counts.length;
  const p = new Float32Array(nv * 3);
  for (let c = 0; c < nv; c++) for (let k = 0; k < 3; k++) p[c * 3 + k] = best.sums[c * 3 + k] / best.counts[c];
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(p, 3));
  if (uv) out.setAttribute('uv', new T.BufferAttribute(new Float32Array(best.uvs), 2));
  out.setIndex(nv > 65535 ? new T.BufferAttribute(new Uint32Array(best.tris), 1) : new T.BufferAttribute(new Uint16Array(best.tris), 1));
  out.computeVertexNormals();
  out.name = (geo.name || 'mesh') + '-lod';
  return out;
}
