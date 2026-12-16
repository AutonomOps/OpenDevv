/**
 * extras/studio3d/gif.ts
 *
 * A small animated-GIF writer (GIF89a) for the Studio's clip and turntable exports. Colours map to a fixed
 * 6 × 7 × 6 palette with 4 × 4 ordered dithering (fast, stable between frames, so loops do not shimmer); pixels with
 * alpha under 50 % become the transparent index. LZW follows the reference timing used by omggif (code size grows
 * just before the first entry that would overflow it; a clear code when the table reaches 4096).
 */

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const TRANSPARENT = 255;

/** The fixed palette: 252 colours (6 red × 7 green × 6 blue), then black padding; index 255 is transparent. */
export function palette(): Uint8Array {
  const p = new Uint8Array(256 * 3);
  let i = 0;
  for (let r = 0; r < 6; r++) for (let g = 0; g < 7; g++) for (let b = 0; b < 6; b++) { p[i++] = Math.round((r * 255) / 5); p[i++] = Math.round((g * 255) / 6); p[i++] = Math.round((b * 255) / 5); }
  return p;
}

/** Palette indices for one RGBA frame. */
export function quantize(rgba: Uint8ClampedArray, w: number, h: number, transparent: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i * 4;
    if (transparent && rgba[j + 3] < 128) { out[i] = TRANSPARENT; continue; }
    const d = BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47;
    const r = Math.max(0, Math.min(5, Math.round((rgba[j] / 255) * 5 + d)));
    const g = Math.max(0, Math.min(6, Math.round((rgba[j + 1] / 255) * 6 + d)));
    const b = Math.max(0, Math.min(5, Math.round((rgba[j + 2] / 255) * 5 + d)));
    out[i] = r * 42 + g * 6 + b;
  }
  return out;
}

/** GIF LZW for 8-bit indices; returns the code stream already cut into sub-blocks (with the 0 terminator). */
export function lzw(indices: Uint8Array, minCode = 8): Uint8Array {
  const clear = 1 << minCode, eoi = clear + 1;
  let size = minCode + 1, next = eoi + 1;
  let table = new Map<number, number>();
  const bytes: number[] = [];
  let cur = 0, shift = 0;
  const emit = (code: number) => { cur |= code << shift; shift += size; while (shift >= 8) { bytes.push(cur & 255); cur >>>= 8; shift -= 8; } };
  emit(clear);
  let ib = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (ib << 8) | k;
    const hit = table.get(key);
    if (hit !== undefined) { ib = hit; continue; }
    emit(ib);
    if (next === 4096) { emit(clear); next = eoi + 1; size = minCode + 1; table = new Map(); }
    else { if (next >= 1 << size) size++; table.set(key, next++); }
    ib = k;
  }
  emit(ib);
  emit(eoi);
  if (shift > 0) bytes.push(cur & 255);
  const out = new Uint8Array(bytes.length + Math.ceil(bytes.length / 255) + 1);
  let o = 0;
  for (let i = 0; i < bytes.length; i += 255) {
    const n = Math.min(255, bytes.length - i);
    out[o++] = n;
    for (let k = 0; k < n; k++) out[o++] = bytes[i + k];
  }
  out[o++] = 0;
  return out.subarray(0, o);
}

/** An animated GIF from RGBA frames of w × h; `delayMs` per frame, loops forever. */
export function encodeGif(frames: Uint8ClampedArray[], w: number, h: number, delayMs: number, transparent: boolean): Uint8Array {
  const parts: Uint8Array[] = [];
  const head = new Uint8Array(13);
  head.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  const hd = new DataView(head.buffer);
  hd.setUint16(6, w, true); hd.setUint16(8, h, true);
  head[10] = 0xf7; head[11] = 0; head[12] = 0;
  parts.push(head, palette());
  parts.push(Uint8Array.from([0x21, 0xff, 0x0b, ...Array.from('NETSCAPE2.0').map((c) => c.charCodeAt(0)), 0x03, 0x01, 0x00, 0x00, 0x00]));
  const delay = Math.max(2, Math.round(delayMs / 10));
  for (const f of frames) {
    const gce = Uint8Array.from([0x21, 0xf9, 0x04, transparent ? (2 << 2) | 1 : 1 << 2, delay & 255, (delay >> 8) & 255, transparent ? TRANSPARENT : 0, 0x00]);
    const desc = new Uint8Array(10);
    const dd = new DataView(desc.buffer);
    desc[0] = 0x2c; dd.setUint16(1, 0, true); dd.setUint16(3, 0, true); dd.setUint16(5, w, true); dd.setUint16(7, h, true); desc[9] = 0;
    parts.push(gce, desc, Uint8Array.from([8]), lzw(quantize(f, w, h, transparent)));
  }
  parts.push(Uint8Array.from([0x3b]));
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Decodes a GIF's frame count and size (enough to check our own files). */
export function gifInfo(b: Uint8Array): { ok: boolean; w: number; h: number; frames: number; loop: boolean } {
  const sig = String.fromCharCode(...Array.from(b.subarray(0, 6)));
  if (sig !== 'GIF89a' && sig !== 'GIF87a') return { ok: false, w: 0, h: 0, frames: 0, loop: false };
  const w = b[6] | (b[7] << 8), h = b[8] | (b[9] << 8);
  let i = 13 + (b[10] & 0x80 ? 3 * (1 << ((b[10] & 7) + 1)) : 0);
  let frames = 0, loop = false;
  const skipBlocks = () => { while (i < b.length && b[i] !== 0) i += b[i] + 1; i++; };
  while (i < b.length) {
    const t = b[i++];
    if (t === 0x3b) return { ok: true, w, h, frames, loop };
    if (t === 0x21) { const label = b[i++]; if (label === 0xff && String.fromCharCode(...Array.from(b.subarray(i + 1, i + 12))) === 'NETSCAPE2.0') loop = true; skipBlocks(); }
    else if (t === 0x2c) { const packed = b[i + 8]; i += 9; if (packed & 0x80) i += 3 * (1 << ((packed & 7) + 1)); i++; skipBlocks(); frames++; }
    else return { ok: false, w, h, frames, loop };
  }
  return { ok: false, w, h, frames, loop };
}
