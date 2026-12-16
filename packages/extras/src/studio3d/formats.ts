/**
 * extras/studio3d/formats.ts
 *
 * Other files the 3D Studio writes:
 *   OBJ + MTL   Wavefront geometry and materials (sRGB colours, Ns from roughness, PNG maps), positions in metres
 *   USDZ        a USDA layer with UsdPreviewSurface materials, zipped with 64-byte alignment (AR Quick Look,
 *               SceneKit, RealityKit, Reality Converter)
 *   ICO         favicon container holding PNG images (16, 32, 48)
 * All geometry is written in the asset's own space (rest pose, turn reset), the same space as the GLB export.
 */
import { restPose, type ViewRec } from './engine';
import { zipBytes } from '../zip';

type AnyObj = any;
const enc = new TextEncoder();

function exportable(o: AnyObj): boolean {
  return !!(o.isMesh && !o.isSprite && !o.isPoints && !o.isInstancedMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position);
}
function visibleUpTo(o: AnyObj, top: AnyObj): boolean {
  for (let n = o; n && n !== top; n = n.parent) if (!n.visible) return false;
  return true;
}
const num = (x: number) => { const s = (Math.abs(x) < 1e-7 ? 0 : x).toFixed(5); return s.replace(/\.?0+$/, '') || '0'; };
const ident = (s: string, used: Set<string>) => {
  let b = (s || 'part').replace(/[^A-Za-z0-9_]/g, '_');
  if (!/^[A-Za-z_]/.test(b)) b = '_' + b;
  let n = b, i = 1;
  while (used.has(n)) n = b + '_' + i++;
  used.add(n);
  return n;
};

/** Visible meshes of the view in the rest pose, with world-space (asset-space) transforms ready. */
function meshesOf(rec: ViewRec): { meshes: AnyObj[]; restore: () => void } {
  const piv = rec.v.pivot;
  const rot = piv.rotation.y;
  piv.rotation.y = 0;
  restPose(rec);
  piv.updateMatrixWorld(true);
  const meshes: AnyObj[] = [];
  piv.traverse((o: AnyObj) => { if (exportable(o) && visibleUpTo(o, piv)) meshes.push(o); });
  return { meshes, restore: () => { piv.rotation.y = rot; piv.updateMatrixWorld(true); } };
}

function srgb(c: AnyObj): [number, number, number] {
  const h = c.getHex();
  return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
}

/** Wavefront OBJ + MTL (+ PNG maps). */
export async function writeObj(rec: ViewRec, name: string): Promise<{ obj: string; mtl: string; maps: { path: string; data: Uint8Array }[]; tris: number; verts: number }> {
  const T = (window as AnyObj).X3G.THREE;
  const { meshes, restore } = meshesOf(rec);
  const used = new Set<string>();
  const matName = new Map<AnyObj, string>();
  const maps: { path: string; data: Uint8Array }[] = [];
  const texPath = new Map<AnyObj, string>();
  const o: string[] = [`# ${name}: OpenDevv 3D Studio export (metres, Y up)`, `mtllib ${name}.mtl`];
  const m: string[] = [`# ${name} materials`];
  let base = 1, tris = 0, verts = 0;
  const v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3();
  for (const mesh of meshes) {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!matName.has(mat)) {
      const mn = ident(mat.name || 'material', used);
      matName.set(mat, mn);
      const [r, g, b] = srgb(mat.color || new T.Color(1, 1, 1));
      const rough = mat.roughness == null ? 0.6 : mat.roughness;
      m.push('', `newmtl ${mn}`, `Kd ${num(r)} ${num(g)} ${num(b)}`, 'Ka 0 0 0', `Ks ${num((1 - rough) * 0.5)} ${num((1 - rough) * 0.5)} ${num((1 - rough) * 0.5)}`, `Ns ${num(10 + Math.pow(1 - rough, 2) * 890)}`, `d ${num(mat.opacity == null ? 1 : mat.opacity)}`, 'illum 2');
      if (mat.emissive && (mat.emissive.r || mat.emissive.g || mat.emissive.b)) { const e = srgb(mat.emissive); m.push(`Ke ${num(e[0])} ${num(e[1])} ${num(e[2])}`); }
      if (mat.map && mat.map.image && mat.map.image.width) {
        let p = texPath.get(mat.map);
        if (!p) {
          const c = document.createElement('canvas');
          c.width = mat.map.image.width; c.height = mat.map.image.height;
          const g2 = c.getContext('2d');
          if (g2) {
            g2.drawImage(mat.map.image, 0, 0);
            const blob: Blob | null = await new Promise((res) => c.toBlob(res, 'image/png'));
            if (blob) { p = `${name}_map${maps.length + 1}.png`; maps.push({ path: p, data: new Uint8Array(await blob.arrayBuffer()) }); texPath.set(mat.map, p); }
          }
        }
        if (p) m.push(`map_Kd ${p}`);
      }
    }
    const g = mesh.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    nm.getNormalMatrix(mesh.matrixWorld);
    o.push('', `o ${ident(mesh.name || 'mesh', used)}`, `usemtl ${matName.get(mat)}`);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); o.push(`v ${num(v.x)} ${num(v.y)} ${num(v.z)}`); }
    if (uv) for (let i = 0; i < uv.count; i++) o.push(`vt ${num(uv.getX(i))} ${num(uv.getY(i))}`);
    if (nor) for (let i = 0; i < nor.count; i++) { n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); o.push(`vn ${num(n.x)} ${num(n.y)} ${num(n.z)}`); }
    const idx = g.index ? g.index.array : null;
    const count = idx ? idx.length : pos.count;
    const f = (k: number) => { const i = (idx ? idx[k] : k) + base; return uv && nor ? `${i}/${i}/${i}` : nor ? `${i}//${i}` : uv ? `${i}/${i}` : `${i}`; };
    for (let k = 0; k + 2 < count; k += 3) { o.push(`f ${f(k)} ${f(k + 1)} ${f(k + 2)}`); tris++; }
    base += pos.count;
    verts += pos.count;
  }
  restore();
  return { obj: o.join('\n') + '\n', mtl: m.join('\n') + '\n', maps, tris, verts };
}

/** Counts in an OBJ text (used by the self-test and the export check). */
export function objCounts(text: string): { v: number; vn: number; vt: number; f: number; o: number; usemtl: number } {
  const c = { v: 0, vn: 0, vt: 0, f: 0, o: 0, usemtl: 0 };
  for (const line of text.split('\n')) {
    const k = line.split(' ')[0];
    if (k === 'v' || k === 'vn' || k === 'vt' || k === 'f' || k === 'o' || k === 'usemtl') c[k]++;
  }
  return c;
}

/** USDZ: one USDA layer (meshes in asset space, UsdPreviewSurface materials), 64-byte aligned. */
export function writeUsdz(rec: ViewRec, name: string): { bytes: Uint8Array; usda: string; meshes: number } {
  const T = (window as AnyObj).X3G.THREE;
  const { meshes, restore } = meshesOf(rec);
  const used = new Set<string>(['Root', 'Materials']);
  const mats = new Map<AnyObj, string>();
  const matBlocks: string[] = [];
  const meshBlocks: string[] = [];
  const v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3();
  for (const mesh of meshes) {
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mats.has(mat)) {
      const id = ident('M_' + (mat.name || 'material'), used);
      mats.set(mat, id);
      const c = mat.color || new T.Color(1, 1, 1);
      const e = mat.emissive ? mat.emissive : new T.Color(0, 0, 0);
      const k = mat.emissiveIntensity == null ? 1 : Math.min(1, mat.emissiveIntensity);
      matBlocks.push(`        def Material "${id}"
        {
            token outputs:surface.connect = </Root/Materials/${id}/Surface.outputs:surface>

            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (${num(c.r)}, ${num(c.g)}, ${num(c.b)})
                color3f inputs:emissiveColor = (${num(e.r * k)}, ${num(e.g * k)}, ${num(e.b * k)})
                float inputs:metallic = ${num(mat.metalness || 0)}
                float inputs:roughness = ${num(mat.roughness == null ? 0.6 : mat.roughness)}
                float inputs:opacity = ${num(mat.opacity == null ? 1 : mat.opacity)}
                float inputs:clearcoat = ${num(mat.clearcoat || 0)}
                float inputs:clearcoatRoughness = ${num(mat.clearcoatRoughness || 0)}
                token outputs:surface
            }
        }`);
    }
    const g = mesh.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal;
    nm.getNormalMatrix(mesh.matrixWorld);
    const pts: string[] = [];
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); pts.push(`(${num(v.x)}, ${num(v.y)}, ${num(v.z)})`); }
    const nrm: string[] = [];
    if (nor) for (let i = 0; i < nor.count; i++) { n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); nrm.push(`(${num(n.x)}, ${num(n.y)}, ${num(n.z)})`); }
    const idx = g.index ? Array.from(g.index.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i);
    const tri = Math.floor(idx.length / 3);
    meshBlocks.push(`    def Mesh "${ident('Mesh_' + (mesh.name || 'part'), used)}" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        int[] faceVertexCounts = [${new Array(tri).fill(3).join(', ')}]
        int[] faceVertexIndices = [${idx.slice(0, tri * 3).join(', ')}]
        rel material:binding = </Root/Materials/${mats.get(mat)}>
${nrm.length ? `        normal3f[] normals = [${nrm.join(', ')}] (
            interpolation = "vertex"
        )
` : ''}        point3f[] points = [${pts.join(', ')}]
        uniform token subdivisionScheme = "none"
        uniform bool doubleSided = ${mat.side === 2 ? 1 : 0}
    }`);
  }
  restore();
  const usda = `#usda 1.0
(
    customLayerData = {
        string creator = "OpenDevv 3D Studio"
    }
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root" (
    assetInfo = {
        string name = "${name.replace(/"/g, '')}"
    }
    kind = "component"
)
{
    def Scope "Materials"
    {
${matBlocks.join('\n\n')}
    }

${meshBlocks.join('\n\n')}
}
`;
  const bytes = zipBytes([{ path: name.replace(/[^A-Za-z0-9_-]/g, '_') + '.usda', data: enc.encode(usda) }], { align: 64 });
  return { bytes, usda, meshes: meshes.length };
}

/** An .ico holding PNG images (Windows Vista+ and every browser read PNG entries). */
export function writeIco(pngs: { size: number; data: Uint8Array }[]): Uint8Array {
  const head = 6 + 16 * pngs.length;
  const total = head + pngs.reduce((s, p) => s + p.data.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true); dv.setUint16(2, 1, true); dv.setUint16(4, pngs.length, true);
  let off = head;
  pngs.forEach((p, i) => {
    const e = 6 + i * 16;
    dv.setUint8(e, p.size >= 256 ? 0 : p.size); dv.setUint8(e + 1, p.size >= 256 ? 0 : p.size);
    dv.setUint8(e + 2, 0); dv.setUint8(e + 3, 0); dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true);
    dv.setUint32(e + 8, p.data.length, true); dv.setUint32(e + 12, off, true);
    out.set(p.data, off);
    off += p.data.length;
  });
  return out;
}
