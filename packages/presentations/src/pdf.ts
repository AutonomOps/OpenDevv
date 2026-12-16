/**
 * present/pdf.ts
 *
 * Direct PDF download, no print dialog: every page (or slide) is captured exactly as rendered with html-to-image
 * (the library AIM_EXPORT already uses, loaded once per page), encoded as JPEG, and written into a PDF by
 * jpegPdf() below: one full-bleed image per page (DCTDecode), so the file opens everywhere and looks identical to the
 * preview. The writer is about 60 lines of standard PDF 1.4 (catalog, page tree, one page + content stream + image
 * XObject per page, an info dictionary with a UTF-16 title, and the cross-reference table).
 */

const H2I_URL = '/vendor/html-to-image.js';
let loading: Promise<any> | null = null;

/** window.htmlToImage, loading it on first use. */
export function htmlToImage(): Promise<any> {
  const w = window as any;
  if (w.htmlToImage) return Promise.resolve(w.htmlToImage);
  if (!loading)
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = H2I_URL;
      s.async = true;
      s.onload = () => (w.htmlToImage ? res(w.htmlToImage) : rej(new Error('html-to-image did not load')));
      s.onerror = () => {
        loading = null;
        rej(new Error('Could not load the page capture library. Reload the application and try again.'));
      };
      document.head.appendChild(s);
    });
  return loading;
}

const b64bytes = (dataUrl: string): Uint8Array => {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export interface Captured {
  jpeg: Uint8Array;
  pxW: number;
  pxH: number;
}

/** Captures nodes one by one (fonts embedded once, reused for every page). `onEach(i)` reports progress. */
export async function captureJpegs(nodes: HTMLElement[], o: { w: number; h: number; ratio?: number; quality?: number; bg?: string; onEach?: (i: number) => void }): Promise<Captured[]> {
  if (!nodes.length) throw new Error('Nothing to capture yet. Wait for the pages to appear and try again.');
  const H = await htmlToImage();
  const ratio = o.ratio || 2;
  let fontEmbedCSS: string | undefined;
  try {
    fontEmbedCSS = H.getFontEmbedCSS ? await H.getFontEmbedCSS(nodes[0]) : undefined;
  } catch {
    fontEmbedCSS = undefined;
  }
  const out: Captured[] = [];
  for (let i = 0; i < nodes.length; i++) {
    o.onEach && o.onEach(i);
    const url: string = await H.toJpeg(nodes[i], { quality: o.quality || 0.92, pixelRatio: ratio, width: o.w, height: o.h, backgroundColor: o.bg || '#ffffff', ...(fontEmbedCSS != null ? { fontEmbedCSS } : {}) });
    if (!url || url.length < 2000) throw new Error(`Page ${i + 1} could not be captured. Try again.`);
    out.push({ jpeg: b64bytes(url), pxW: Math.round(o.w * ratio), pxH: Math.round(o.h * ratio) });
  }
  return out;
}

/** UTF-16BE hex string for PDF text (titles with any characters). */
const pdfText = (s: string): string => {
  let hex = 'FEFF';
  for (const ch of s.slice(0, 200)) {
    const c = ch.codePointAt(0)!;
    if (c > 0xffff) {
      const v = c - 0x10000;
      hex += ((0xd800 + (v >> 10)) >>> 0).toString(16).padStart(4, '0') + ((0xdc00 + (v & 0x3ff)) >>> 0).toString(16).padStart(4, '0');
    } else hex += c.toString(16).padStart(4, '0');
  }
  return `<${hex.toUpperCase()}>`;
};

/** A PDF with one full-page JPEG per page. Page size in points (1/72 in): A4 is 595.28 × 841.89, 16:9 is 960 × 540. */
export function jpegPdf(pages: Captured[], wPt: number, hPt: number, title: string): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const put = (x: string | Uint8Array): void => {
    const u = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(u);
    pos += u.length;
  };
  const obj = (id: number, body: string): void => {
    offsets[id] = pos;
    put(`${id} 0 obj\n${body}\nendobj\n`);
  };
  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker line
  const n = pages.length;
  const W = wPt.toFixed(2);
  const H = hPt.toFixed(2);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>`);
  pages.forEach((p, i) => {
    const id = 3 + i * 3;
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${id + 1} 0 R >>`);
    const draw = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    offsets[id + 2] = pos;
    put(`${id + 2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    put(p.jpeg);
    put('\nendstream\nendobj\n');
  });
  const info = 3 + n * 3;
  const d = new Date();
  const z = (v: number) => String(v).padStart(2, '0');
  obj(info, `<< /Title ${pdfText(title || 'OpenDevv')} /Producer (OpenDevv) /Creator (OpenDevv) /CreationDate (D:${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}Z) >>`);
  const xref = pos;
  let table = `xref\n0 ${info + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= info; id++) table += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  put(table);
  put(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

/** Saves a blob under a file name (the browser's download). */
export function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 2500);
}

/** A file-name slug for titles. */
export const slug = (s: string): string =>
  String(s || 'opendevv')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) || 'opendevv';

/** "2.4 MB" */
export const sizeLabel = (n: number): string => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
