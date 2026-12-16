/**
 * extras/studio3d/raster.ts
 *
 * Image and video exports: PNG snapshots (1× / 2×, transparent, trimmed, outline and ink styles for docs), a poster
 * with a caption, a 1200 × 630 social card, app icons (1024 / 512 / 192 / 180) and favicons (16 / 32 / 48 + .ico),
 * sprite sheets with frame data, animated GIF frames and WebM recordings of a clip or a turntable. Every frame comes
 * from engine.drawFrame at an exact pixel size, so it matches the viewer.
 */
import { drawFrame, BACKGROUNDS, type ViewRec } from './engine';
import type { Clip } from './catalog';
import { encodeGif } from './gif';
import { writeIco } from './formats';

const FONT = 'Geist, "Helvetica Neue", Arial, sans-serif';

export const canvas = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx2d = (c: HTMLCanvasElement): CanvasRenderingContext2D => c.getContext('2d') as CanvasRenderingContext2D;

/** Emotion progress at time t for a clip (looping takes) or 0 (idle and state clips). */
export const progressAt = (clip: Clip, t: number): number => (clip.emotion ? (t % clip.dur) / clip.dur : 0);

/** One frame of the asset alone (transparent), `size` px square (the engine caps it at 1024). */
export function frame(rec: ViewRec, size: number, t: number, p: number, o: { noFeather?: boolean; state?: string } = {}): HTMLCanvasElement {
  const c = canvas(size, size);
  drawFrame(rec, c, size, size, t, p, { exact: true, noFeather: o.noFeather, state: o.state });
  return c;
}

/** Paints an export background (`bg` is a BACKGROUNDS id; 'transparent' paints nothing). */
export function paintBg(g: CanvasRenderingContext2D, w: number, h: number, bg: string, brand = '#2F6BFF'): boolean {
  const B = BACKGROUNDS.find((b) => b.id === bg) || BACKGROUNDS[0];
  if (bg === 'transparent' || !B.fill) return false;
  if (bg === 'blue') { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0A2A9E'); gr.addColorStop(1, '#2E6BFF'); g.fillStyle = gr; }
  else if (bg === 'brand') { g.fillStyle = brand; }
  else if (bg === 'ink') { const gr = g.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.4, Math.max(w, h) * 0.75); gr.addColorStop(0, '#1A2440'); gr.addColorStop(1, '#070B16'); g.fillStyle = gr; }
  else g.fillStyle = B.fill;
  g.fillRect(0, 0, w, h);
  if (bg === 'grid') { g.strokeStyle = 'rgba(47,107,255,.12)'; g.lineWidth = 1; const s = Math.max(16, Math.round(w / 32)); for (let x = 0; x <= w; x += s) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke(); } for (let y = 0; y <= h; y += s) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke(); } }
  if (bg === 'canvas') { const gr = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, Math.max(w, h) * 0.6); gr.addColorStop(0, 'rgba(47,107,255,.12)'); gr.addColorStop(1, 'rgba(47,107,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  return true;
}
const darkBg = (bg: string) => !!(BACKGROUNDS.find((b) => b.id === bg) || { dark: false }).dark || bg === 'brand';

/** Crops to the visible pixels (alpha > 8) plus `pad` px. */
export function trim(c: HTMLCanvasElement, pad = 8): HTMLCanvasElement {
  const g = ctx2d(c);
  const { data, width: w, height: h } = g.getImageData(0, 0, c.width, c.height);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = canvas(x1 - x0 + 1, y1 - y0 + 1);
  ctx2d(out).drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/**
 * Docs styles. 'outline': a solid ink outline around the silhouette. 'ink': line art (white fill, dark edges from
 * the alpha boundary and luminance changes), which prints well and suits light and dark docs alike.
 */
export function stylize(c: HTMLCanvasElement, style: 'outline' | 'ink', ink = '#0B1020'): HTMLCanvasElement {
  const w = c.width, h = c.height;
  const out = canvas(w, h);
  const g = ctx2d(out);
  if (style === 'outline') {
    const sil = canvas(w, h);
    const sg = ctx2d(sil);
    sg.drawImage(c, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = ink;
    sg.fillRect(0, 0, w, h);
    const r = Math.max(2, Math.round(w / 110));
    for (let a = 0; a < 16; a++) g.drawImage(sil, Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r);
    g.drawImage(c, 0, 0);
    return out;
  }
  const src = ctx2d(c).getImageData(0, 0, w, h).data;
  const img = g.createImageData(w, h);
  const d = img.data;
  const lum = new Float32Array(w * h), al = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) { al[i] = src[i * 4 + 3] / 255; lum[i] = ((0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2]) / 255) * al[i] + (1 - al[i]); }
  const at = (a: Float32Array, x: number, y: number) => a[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sob = (a: Float32Array) => { const gx = -at(a, x - 1, y - 1) - 2 * at(a, x - 1, y) - at(a, x - 1, y + 1) + at(a, x + 1, y - 1) + 2 * at(a, x + 1, y) + at(a, x + 1, y + 1); const gy = -at(a, x - 1, y - 1) - 2 * at(a, x, y - 1) - at(a, x + 1, y - 1) + at(a, x - 1, y + 1) + 2 * at(a, x, y + 1) + at(a, x + 1, y + 1); return Math.hypot(gx, gy); };
    const e = Math.min(1, sob(al) * 0.9 + Math.max(0, sob(lum) - 0.18) * 1.6);
    const i = (y * w + x) * 4, inside = al[y * w + x] > 0.5;
    const v = Math.round(255 * (1 - e));
    d[i] = d[i + 1] = d[i + 2] = inside ? v : 11;
    d[i + 3] = inside ? 255 : Math.round(255 * Math.min(1, e * 1.4));
  }
  g.putImageData(img, 0, 0);
  return out;
}

export interface SnapOpts { size: number; scale: 1 | 2; bg: string; trim: boolean; style: '' | 'outline' | 'ink'; t: number; p: number; state: string; brand?: string }

/** A PNG-ready snapshot: size × scale pixels (max 1024 for the 3D pass), optional trim and docs style. */
export function snapshot(rec: ViewRec, o: SnapOpts): HTMLCanvasElement {
  const px = Math.min(1024, o.size * o.scale);
  let art = frame(rec, px, o.t, o.p, { noFeather: o.bg === 'transparent' || o.trim, state: o.state });
  if (o.style) art = stylize(art, o.style);
  if (o.trim) art = trim(art, Math.round(px * 0.02));
  const out = canvas(art.width, art.height);
  const g = ctx2d(out);
  paintBg(g, out.width, out.height, o.style === 'ink' ? 'white' : o.bg, o.brand);
  g.drawImage(art, 0, 0);
  return out;
}

/** PNG bytes of a canvas. */
export async function png(c: HTMLCanvasElement): Promise<Uint8Array> {
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('This browser could not encode the PNG');
  return new Uint8Array(await blob.arrayBuffer());
}

function wrapText(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}

/** A 1080 × 1350 poster: the asset large, its name and your caption. */
export function poster(rec: ViewRec, o: { title: string; caption: string; kicker: string; bg: string; t: number; p: number; state: string; brand?: string }): HTMLCanvasElement {
  const W = 1080, H = 1350;
  const c = canvas(W, H);
  const g = ctx2d(c);
  if (!paintBg(g, W, H, o.bg === 'transparent' ? 'canvas' : o.bg, o.brand)) paintBg(g, W, H, 'canvas');
  const dark = darkBg(o.bg);
  g.drawImage(frame(rec, 1024, o.t, o.p, { state: o.state }), 28, 70, 1024, 1024);
  g.fillStyle = dark ? 'rgba(255,255,255,.72)' : '#5B6472';
  g.font = `600 26px ${FONT}`;
  g.fillText(o.kicker.toUpperCase(), 72, 1090);
  g.fillStyle = dark ? '#FFFFFF' : '#0B1020';
  g.font = `650 72px ${FONT}`;
  g.fillText(o.title, 72, 1170);
  g.fillStyle = dark ? 'rgba(255,255,255,.86)' : '#2B3340';
  g.font = `400 32px ${FONT}`;
  wrapText(g, o.caption, W - 144).slice(0, 3).forEach((l, i) => g.fillText(l, 72, 1226 + i * 42));
  return c;
}

/** A 1200 × 630 social card (Open Graph / X): text on the left, the asset on the right. */
export function socialCard(rec: ViewRec, o: { title: string; caption: string; kicker: string; bg: string; t: number; p: number; state: string; brand?: string }): HTMLCanvasElement {
  const W = 1200, H = 630;
  const c = canvas(W, H);
  const g = ctx2d(c);
  if (!paintBg(g, W, H, o.bg === 'transparent' ? 'blue' : o.bg, o.brand)) paintBg(g, W, H, 'blue');
  const dark = o.bg === 'transparent' || darkBg(o.bg);
  g.drawImage(frame(rec, 620, o.t, o.p, { state: o.state }), W - 640, 5, 620, 620);
  g.fillStyle = dark ? 'rgba(255,255,255,.74)' : '#5B6472';
  g.font = `600 24px ${FONT}`;
  g.fillText(o.kicker.toUpperCase(), 72, 200);
  g.fillStyle = dark ? '#FFFFFF' : '#0B1020';
  g.font = `650 64px ${FONT}`;
  wrapText(g, o.title, 560).slice(0, 2).forEach((l, i) => g.fillText(l, 72, 280 + i * 72));
  g.fillStyle = dark ? 'rgba(255,255,255,.88)' : '#2B3340';
  g.font = `400 28px ${FONT}`;
  wrapText(g, o.caption, 540).slice(0, 3).forEach((l, i) => g.fillText(l, 72, 400 + i * 38));
  return c;
}

/** A square app icon: full-bleed background, the asset inside the 80 % safe zone (works as a maskable icon). */
export function appIcon(rec: ViewRec, size: number, bg: string, t: number, p: number, brand?: string): HTMLCanvasElement {
  const c = canvas(size, size);
  const g = ctx2d(c);
  if (!paintBg(g, size, size, bg === 'transparent' ? 'blue' : bg, brand)) paintBg(g, size, size, 'blue');
  const s = Math.round(size * 0.84);
  g.drawImage(frame(rec, Math.min(1024, s), t, p, { noFeather: true }), (size - s) / 2, (size - s) / 2 + size * 0.02, s, s);
  return c;
}

/** App icons, favicons and the HTML / manifest lines to use them, as zip entries. */
export async function iconSet(rec: ViewRec, name: string, bg: string, t: number, p: number, brand?: string): Promise<{ path: string; data: Uint8Array }[]> {
  const files: { path: string; data: Uint8Array }[] = [];
  const big = appIcon(rec, 1024, bg, t, p, brand);
  const scaled = (n: number) => { const c = canvas(n, n); const g = ctx2d(c); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, n, n); return c; };
  for (const n of [1024, 512, 192]) files.push({ path: `icon-${n}.png`, data: await png(n === 1024 ? big : scaled(n)) });
  files.push({ path: 'apple-touch-icon.png', data: await png(scaled(180)) });
  const fav = await Promise.all([16, 32, 48].map(async (n) => ({ size: n, data: await png(scaled(n)) })));
  fav.forEach((f) => files.push({ path: `favicon-${f.size}.png`, data: f.data }));
  files.push({ path: 'favicon.ico', data: writeIco(fav) });
  const enc = new TextEncoder();
  files.push({ path: 'site.webmanifest', data: enc.encode(JSON.stringify({ name, icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }, null, 2)) });
  files.push({ path: 'README.txt', data: enc.encode(`${name} icons from OpenDevv 3D Studio\n\nIn <head>:\n<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">\n\nicon-1024.png is the store / marketing size. The asset sits inside the 80% safe zone, so the 192 and 512 icons also work as maskable icons.\n`) });
  return files;
}

/** RGBA frames of a clip (or a full turn when the look's camera is 'turntable'). */
export function clipFrames(rec: ViewRec, clip: Clip, o: { frames: number; size: number; bg: string; state: string; seconds: number; brand?: string }): Uint8ClampedArray[] {
  const out: Uint8ClampedArray[] = [];
  const c = canvas(o.size, o.size);
  const g = ctx2d(c);
  for (let f = 0; f < o.frames; f++) {
    const t = (f / o.frames) * o.seconds;
    g.clearRect(0, 0, o.size, o.size);
    paintBg(g, o.size, o.size, o.bg, o.brand);
    g.drawImage(frame(rec, o.size, t, progressAt(clip, t), { state: o.state }), 0, 0);
    out.push(g.getImageData(0, 0, o.size, o.size).data);
  }
  return out;
}

/** An animated GIF of a clip. */
export function gifOf(rec: ViewRec, clip: Clip, o: { size: number; fps: number; seconds: number; bg: string; state: string; brand?: string }): Uint8Array {
  const frames = Math.max(2, Math.round(o.seconds * o.fps));
  return encodeGif(clipFrames(rec, clip, { ...o, frames }), o.size, o.size, 1000 / o.fps, o.bg === 'transparent');
}

/** A sprite sheet (PNG) of `frames` cells with TexturePacker-style frame data (JSON). */
export async function spriteSheet(rec: ViewRec, clip: Clip, o: { frames: number; cell: number; bg: string; state: string; seconds: number; name: string; brand?: string }): Promise<{ png: Uint8Array; json: string; cols: number; rows: number }> {
  const cols = Math.ceil(Math.sqrt(o.frames)), rows = Math.ceil(o.frames / cols);
  const sheet = canvas(cols * o.cell, rows * o.cell);
  const g = ctx2d(sheet);
  const frames: Record<string, unknown> = {};
  for (let f = 0; f < o.frames; f++) {
    const t = (f / o.frames) * o.seconds;
    const x = (f % cols) * o.cell, y = Math.floor(f / cols) * o.cell;
    g.save(); g.beginPath(); g.rect(x, y, o.cell, o.cell); g.clip();
    g.translate(x, y); paintBg(g, o.cell, o.cell, o.bg, o.brand);
    g.drawImage(frame(rec, o.cell, t, progressAt(clip, t), { state: o.state }), 0, 0);
    g.restore();
    frames[`${o.name}-${String(f).padStart(3, '0')}`] = { frame: { x, y, w: o.cell, h: o.cell }, rotated: false, trimmed: false, sourceSize: { w: o.cell, h: o.cell }, duration: Math.round((o.seconds / o.frames) * 1000) };
  }
  const json = JSON.stringify({ frames, meta: { app: 'OpenDevv 3D Studio', image: `${o.name}-sheet.png`, size: { w: sheet.width, h: sheet.height }, scale: '1', clip: clip.id, fps: Math.round(o.frames / o.seconds) } }, null, 2);
  return { png: await png(sheet), json, cols, rows };
}

/** True when this browser can record WebM from a canvas. */
export function webmSupported(): boolean {
  return typeof MediaRecorder === 'function' && typeof (HTMLCanvasElement.prototype as any).captureStream === 'function' && ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].some((t) => MediaRecorder.isTypeSupported(t));
}

/** Records a clip (or turntable) to WebM in real time; resolves with the video. */
export function recordWebm(rec: ViewRec, clip: Clip, o: { size: number; fps: number; seconds: number; bg: string; state: string; brand?: string; onProgress?: (k: number) => void }): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!webmSupported()) return reject(new Error('This browser cannot record WebM from a canvas'));
    const c = canvas(o.size, o.size);
    const g = ctx2d(c);
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) as string;
    const stream = (c as any).captureStream(0) as MediaStream;
    const track = stream.getVideoTracks()[0] as any;
    const mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    mr.onerror = () => reject(new Error('Recording failed'));
    const total = Math.max(2, Math.round(o.seconds * o.fps));
    let f = 0;
    const step = () => {
      if (f >= total) { mr.stop(); return; }
      const t = (f / total) * o.seconds;
      g.clearRect(0, 0, o.size, o.size);
      paintBg(g, o.size, o.size, o.bg, o.brand);
      g.drawImage(frame(rec, o.size, t, progressAt(clip, t), { state: o.state }), 0, 0);
      if (track && track.requestFrame) track.requestFrame();
      f++;
      if (o.onProgress) o.onProgress(f / total);
      setTimeout(step, 1000 / o.fps);
    };
    mr.start();
    step();
  });
}
