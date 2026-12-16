/**
 * extras/studio3d/compress.ts
 *
 * Geometry compression for GLB export, loaded only when asked for:
 *   meshopt  EXT_meshopt_compression through meshoptimizer's JS / WebAssembly encoder.
 *   Draco    KHR_draco_mesh_compression through Google's Draco encoder (the copy three.js ships in examples/jsm/libs).
 * Decoders for both are loaded the same way, so the Studio can prove that a compressed export decodes back to the
 * same number of points and triangles (self-test, diagnostics).
 *
 * ES modules and classic Draco scripts are served locally, including in desktop sessions.
 */

const MESHOPT_URL = '/vendor/meshoptimizer.js';
const DRACO_ENCODER_URL = '/vendor/draco_encoder.js';
const DRACO_DECODER_URL = '/vendor/draco_decoder.js';

type AnyObj = any;
const cache: Record<string, Promise<AnyObj> | undefined> = {};

/** Imports an ES module by URL and resolves with its namespace. */
export function loadModule(url: string): Promise<AnyObj> {
  const hit = cache[url];
  if (hit) return hit;
  const pending = import(url).catch((error) => {
    delete cache[url];
    throw error;
  });
  cache[url] = pending;
  return pending;
}

/** Loads a classic script that defines `global` and resolves with it. */
export function loadScript(url: string, global: string): Promise<AnyObj> {
  const hit = cache[url];
  if (hit) return hit;
  const p: Promise<AnyObj> = new Promise((res, rej) => {
    const w = window as AnyObj;
    if (w[global]) return res(w[global]);
    const s = document.createElement('script');
    s.src = url;
    s.onload = () => (w[global] ? res(w[global]) : rej(new Error(global + ' missing after loading ' + url)));
    s.onerror = () => rej(new Error('Could not load ' + url));
    document.head.appendChild(s);
  });
  cache[url] = p;
  return p;
}

async function meshopt(): Promise<AnyObj> {
  const m = await loadModule(MESHOPT_URL);
  const E = m.MeshoptEncoder || (m.default && m.default.MeshoptEncoder);
  const D = m.MeshoptDecoder || (m.default && m.default.MeshoptDecoder);
  if (!E || !D) throw new Error('meshoptimizer did not expose its encoder');
  await E.ready;
  await D.ready;
  return { E, D };
}

/** Encodes one buffer view for EXT_meshopt_compression (format v0). */
export async function meshoptEncode(data: Uint8Array, count: number, size: number, mode: 'ATTRIBUTES' | 'TRIANGLES' | 'INDICES'): Promise<Uint8Array> {
  const { E } = await meshopt();
  return E.encodeGltfBuffer(data, count, size, mode);
}

/** Decodes a meshopt buffer view back (used to check exports). */
export async function meshoptDecode(packed: Uint8Array, count: number, size: number, mode: string): Promise<Uint8Array> {
  const { D } = await meshopt();
  const out = new Uint8Array(count * size);
  D.decodeGltfBuffer(out, count, size, packed, mode);
  return out;
}

/** Creates an Emscripten Draco module (encoder or decoder) and resolves once it is ready. */
function dracoModule(factory: AnyObj): Promise<AnyObj> {
  return new Promise((res, rej) => {
    let done = false;
    const ok = (m: AnyObj) => { if (!done && m) { done = true; res({ m }); } };
    try {
      const r = factory({ onModuleLoaded: ok });
      if (r && r.Encoder) ok(r);
      else if (r && r.Decoder) ok(r);
    } catch (e) {
      rej(e);
    }
    setTimeout(() => { if (!done) rej(new Error('Draco module did not start')); }, 30000);
  });
}

/** Draco-encodes one triangle mesh. Returns the bytes, the encoded point / face counts and the attribute ids. */
export async function dracoEncode(P: Float32Array, N: Float32Array | null, U: Float32Array | null, I: Uint16Array | Uint32Array): Promise<{ bytes: Uint8Array; points: number; faces: number; ids: Record<string, number> }> {
  const factory = await loadScript(DRACO_ENCODER_URL, 'DracoEncoderModule');
  const { m } = await dracoModule(factory);
  const encoder = new m.Encoder();
  const builder = new m.MeshBuilder();
  const mesh = new m.Mesh();
  const n = P.length / 3;
  const add = builder.AddFloatAttribute ? builder.AddFloatAttribute.bind(builder) : builder.AddFloatAttributeToMesh.bind(builder);
  const ids: Record<string, number> = {};
  builder.AddFacesToMesh(mesh, I.length / 3, I instanceof Uint32Array ? I : Uint32Array.from(I));
  ids.POSITION = add(mesh, m.POSITION, n, 3, P);
  if (N) ids.NORMAL = add(mesh, m.NORMAL, n, 3, N);
  if (U) ids.TEXCOORD_0 = add(mesh, m.TEX_COORD, n, 2, U);
  const track = typeof encoder.SetTrackEncodedProperties === 'function';
  if (track) encoder.SetTrackEncodedProperties(true);
  encoder.SetSpeedOptions(5, 5);
  encoder.SetAttributeQuantization(m.POSITION, 14);
  if (N) encoder.SetAttributeQuantization(m.NORMAL, 10);
  if (U) encoder.SetAttributeQuantization(m.TEX_COORD, 12);
  // Edgebreaker reorders and may merge points; without tracking, sequential keeps counts predictable.
  encoder.SetEncodingMethod(track ? m.MESH_EDGEBREAKER_ENCODING : m.MESH_SEQUENTIAL_ENCODING);
  const buf = new m.DracoInt8Array();
  const len = encoder.EncodeMeshToDracoBuffer(mesh, buf);
  if (!len) throw new Error('Draco could not encode this mesh');
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = buf.GetValue(i) & 255;
  const points = track ? encoder.GetNumberOfEncodedPoints() : n;
  const faces = track ? encoder.GetNumberOfEncodedFaces() : I.length / 3;
  m.destroy(buf); m.destroy(mesh); m.destroy(builder); m.destroy(encoder);
  return { bytes, points, faces, ids };
}

/** Decodes a Draco buffer and returns its point and face counts (used to check exports). */
export async function dracoDecodeCounts(bytes: Uint8Array): Promise<{ points: number; faces: number }> {
  const factory = await loadScript(DRACO_DECODER_URL, 'DracoDecoderModule');
  const { m } = await dracoModule(factory);
  const decoder = new m.Decoder();
  const buffer = new m.DecoderBuffer();
  buffer.Init(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), bytes.byteLength);
  const mesh = new m.Mesh();
  const status = decoder.DecodeBufferToMesh(buffer, mesh);
  const ok = status.ok();
  const out = { points: ok ? mesh.num_points() : 0, faces: ok ? mesh.num_faces() : 0 };
  m.destroy(mesh); m.destroy(buffer); m.destroy(decoder);
  if (!ok) throw new Error('Draco decode failed: ' + status.error_msg());
  return out;
}
