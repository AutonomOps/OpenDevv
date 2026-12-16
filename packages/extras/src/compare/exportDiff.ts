/**
 * extras/compare/exportDiff.ts
 *
 * Pictures and documents of a diff, drawn from the model (not screenshots, so they are exact and work offline):
 *   diffSvg()   the rows as an SVG (monospace text, coloured backgrounds), up to 3,000 rows
 *   diffPng()   the same rows on a canvas at 2× (up to 900 rows, the canvas height limit)
 *   textPdf()   a small hand-written PDF 1.4 (Courier, A4 pages, coloured line backgrounds) for the report
 */
import { splitRows, unifiedRows, type DiffModel } from './hunks';

export interface DrawRow {
  kind: 'hunk' | 'fold' | 'eq' | 'add' | 'del' | 'pair';
  a: string;
  b: string;
  text: string;
  /** Split view: the right side's text (left goes in `text`). */
  right?: string;
  rightKind?: 'add' | 'eq' | 'none';
}

/** Flat rows for drawing (unified or split), with the page's context setting. */
export function drawRows(m: DiffModel, view: 'split' | 'unified', context: number, max: number): DrawRow[] {
  if (view === 'unified') {
    return unifiedRows(m, context, max).map((r) => (r.type === 'hunk' ? { kind: 'hunk', a: '', b: '', text: `@@ -${r.hunk.aStart},${r.hunk.del} +${r.hunk.bStart},${r.hunk.add} @@` } : r.type === 'fold' ? { kind: 'fold', a: '', b: '', text: `⋯ ${r.count} unchanged lines` } : { kind: r.side.kind === '+' ? 'add' : r.side.kind === '-' ? 'del' : 'eq', a: r.a, b: r.b, text: r.side.segs.map((s) => s.text).join('') }));
  }
  return splitRows(m, context, max).map((r) => {
    if (r.type === 'hunk') return { kind: 'hunk', a: '', b: '', text: `@@ -${r.hunk.aStart},${r.hunk.del} +${r.hunk.bStart},${r.hunk.add} @@` };
    if (r.type === 'fold') return { kind: 'fold', a: '', b: '', text: `⋯ ${r.count} unchanged lines` };
    const lt = r.left.segs.map((s) => s.text).join('');
    const rt = r.right.segs.map((s) => s.text).join('');
    return { kind: r.left.kind === '-' ? 'del' : r.left.kind === '' ? 'pair' : 'eq', a: r.left.num, b: r.right.num, text: lt, right: rt, rightKind: r.right.kind === '+' ? 'add' : r.right.kind === '' ? 'none' : 'eq' };
  });
}

const BG: Record<string, string> = { hunk: '#EEF2FF', fold: '#F4F5F7', eq: '#FFFFFF', add: '#E7F6EC', del: '#FDECEC', pair: '#FFFFFF', none: '#F7F7F9' };
const INK: Record<string, string> = { hunk: '#3B4BA8', fold: '#7A8190', eq: '#1F2430', add: '#0E6B34', del: '#A8242A', pair: '#1F2430', none: '#1F2430' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s).replace(/\t/g, '  ');

/** An SVG of the diff rows: title band, line numbers, + / − marks and coloured rows. */
export function diffSvg(rows: DrawRow[], title: string, split: boolean): string {
  const H = 18;
  const cols = split ? 2 : 1;
  const colW = split ? 760 : 1100;
  const W = colW * cols + 20;
  const top = 44;
  const shown = rows.slice(0, 3000);
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${top + shown.length * H + 16}" viewBox="0 0 ${W} ${top + shown.length * H + 16}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="12">`, `<rect width="100%" height="100%" fill="#FFFFFF"/>`, `<rect x="0" y="0" width="${W}" height="34" fill="#0A2A9E"/><text x="14" y="22" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="14" font-weight="600">${esc(clip(title, 120))}</text>`];
  shown.forEach((r, i) => {
    const y = top + i * H;
    const cell = (x: number, kind: string, num: string, text: string, mark: string) => {
      out.push(`<rect x="${x}" y="${y}" width="${colW}" height="${H}" fill="${BG[kind]}"/>`);
      if (num) out.push(`<text x="${x + 44}" y="${y + 13}" fill="#9AA1AE" text-anchor="end">${esc(num)}</text>`);
      if (mark) out.push(`<text x="${x + 52}" y="${y + 13}" fill="${INK[kind]}">${mark}</text>`);
      out.push(`<text x="${x + 64}" y="${y + 13}" fill="${INK[kind]}" xml:space="preserve">${esc(clip(text, Math.floor((colW - 72) / 7.2)))}</text>`);
    };
    if (r.kind === 'hunk' || r.kind === 'fold') { out.push(`<rect x="10" y="${y}" width="${W - 20}" height="${H}" fill="${BG[r.kind]}"/><text x="18" y="${y + 13}" fill="${INK[r.kind]}">${esc(r.text)}</text>`); return; }
    if (split) {
      const lk = r.kind === 'pair' ? 'none' : r.kind;
      cell(10, lk, r.a, r.text, r.kind === 'del' ? '−' : '');
      cell(10 + colW, r.rightKind || 'eq', r.b, r.right || '', r.rightKind === 'add' ? '+' : '');
    } else cell(10, r.kind, r.kind === 'add' ? r.b : r.a, r.text, r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : '');
  });
  if (rows.length > shown.length) out.push(`<text x="14" y="${top + shown.length * H + 12}" fill="#7A8190">… ${rows.length - shown.length} more rows not drawn</text>`);
  out.push('</svg>');
  return out.join('');
}

/** A PNG of the diff rows (2× scale), drawn on a canvas. */
export async function diffPng(rows: DrawRow[], title: string, split: boolean): Promise<Blob> {
  const shown = rows.slice(0, 900);
  const H = 18;
  const colW = split ? 760 : 1100;
  const W = colW * (split ? 2 : 1) + 20;
  const top = 44;
  const height = top + shown.length * H + 16;
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = height * 2;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, W, height);
  g.fillStyle = '#0A2A9E';
  g.fillRect(0, 0, W, 34);
  g.fillStyle = '#FFFFFF';
  g.font = '600 14px system-ui, sans-serif';
  g.fillText(clip(title, 120), 14, 22);
  g.font = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  const cell = (x: number, y: number, kind: string, num: string, text: string, mark: string) => {
    g.fillStyle = BG[kind];
    g.fillRect(x, y, colW, H);
    g.fillStyle = '#9AA1AE';
    g.textAlign = 'right';
    if (num) g.fillText(num, x + 44, y + 13);
    g.textAlign = 'left';
    g.fillStyle = INK[kind];
    if (mark) g.fillText(mark, x + 50, y + 13);
    g.fillText(clip(text, Math.floor((colW - 72) / 7.2)), x + 64, y + 13);
  };
  shown.forEach((r, i) => {
    const y = top + i * H;
    if (r.kind === 'hunk' || r.kind === 'fold') { g.fillStyle = BG[r.kind]; g.fillRect(10, y, W - 20, H); g.fillStyle = INK[r.kind]; g.fillText(r.text, 18, y + 13); return; }
    if (split) { cell(10, y, r.kind === 'pair' ? 'none' : r.kind, r.a, r.text, r.kind === 'del' ? '−' : ''); cell(10 + colW, y, r.rightKind || 'eq', r.b, r.right || '', r.rightKind === 'add' ? '+' : ''); }
    else cell(10, y, r.kind, r.kind === 'add' ? r.b : r.a, r.text, r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : '');
  });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('The browser could not encode the PNG.'))), 'image/png'));
}

/* ───────────── PDF ───────────── */

export interface PdfLine {
  text: string;
  /** Text colour 0–1 RGB. */
  ink?: [number, number, number];
  /** Row background 0–1 RGB. */
  bg?: [number, number, number];
  bold?: boolean;
}

const latin1 = (s: string) => s.replace(/[−–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/⋯/g, '...').replace(/→/g, '->').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
const pdfStr = (s: string) => '(' + latin1(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';

/** A text PDF: A4 portrait, Courier 8 pt, 68 lines a page, long lines cut at 104 characters. */
export function textPdf(title: string, lines: PdfLine[]): Blob {
  const perPage = 68;
  const pages: PdfLine[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += perPage) pages.push(lines.slice(i, i + perPage));
  const objs: string[] = [];
  const add = (s: string) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('PAGES');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  pages.forEach((pg, pi) => {
    const ops: string[] = [];
    ops.push('0.039 0.165 0.62 rg 0 806 595 36 re f');
    ops.push(`BT /F2 12 Tf 1 1 1 rg 36 820 Td ${pdfStr(title.slice(0, 80))} Tj ET`);
    ops.push(`BT /F1 7 Tf 0.5 0.5 0.55 rg 500 20 Td ${pdfStr(`Page ${pi + 1} / ${pages.length}`)} Tj ET`);
    pg.forEach((l, i) => {
      const y = 790 - i * 11;
      if (l.bg) ops.push(`${l.bg.map((v) => v.toFixed(3)).join(' ')} rg 30 ${y - 3} 535 11 re f`);
      const ink = l.ink || [0.12, 0.14, 0.19];
      ops.push(`BT /${l.bold ? 'F2' : 'F1'} 8 Tf ${ink.map((v) => v.toFixed(3)).join(' ')} rg 34 ${y} Td ${pdfStr(l.text.length > 104 ? l.text.slice(0, 103) + '…' : l.text)} Tj ET`);
    });
    const stream = ops.join('\n');
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`));
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i++) bytes[i] = body.charCodeAt(i) & 0xff;
  return new Blob([bytes], { type: 'application/pdf' });
}

/** Report lines for the PDF: a summary, then each file's unified diff with coloured rows. */
export function pdfLines(files: { path: string; status: string; model: DiffModel }[], summary: string[]): PdfLine[] {
  const out: PdfLine[] = summary.map((s) => ({ text: s }));
  for (const f of files) {
    out.push({ text: '' }, { text: `${f.path}  (${f.status}, +${f.model.add} -${f.model.del})`, bold: true, bg: [0.93, 0.95, 1] });
    for (const r of drawRows(f.model, 'unified', 3, 4000)) {
      if (r.kind === 'hunk') out.push({ text: r.text, ink: [0.23, 0.29, 0.66] });
      else if (r.kind === 'fold') out.push({ text: r.text, ink: [0.48, 0.5, 0.56] });
      else out.push({ text: `${(r.kind === 'add' ? r.b : r.a).padStart(5)} ${r.kind === 'add' ? '+' : r.kind === 'del' ? '-' : ' '} ${r.text.replace(/\t/g, '  ')}`, bg: r.kind === 'add' ? [0.9, 0.96, 0.92] : r.kind === 'del' ? [0.99, 0.92, 0.92] : undefined, ink: r.kind === 'add' ? [0.05, 0.42, 0.2] : r.kind === 'del' ? [0.66, 0.14, 0.16] : undefined });
    }
  }
  return out;
}

/* ───────────── images ───────────── */

/** Pixels that differ between two images (drawn at the left image's size), with a red-marked diff image. */
export async function imageDiff(a: string, b: string): Promise<{ changed: number; total: number; pct: number; url: string; w: number; h: number; sameSize: boolean }> {
  const load = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read the image.')); i.src = src; });
  const [ia, ib] = await Promise.all([load(a), load(b)]);
  const w = Math.min(ia.naturalWidth || 1, 2048);
  const h = Math.min(ia.naturalHeight || 1, 2048);
  const ca = document.createElement('canvas');
  ca.width = w;
  ca.height = h;
  const ga = ca.getContext('2d', { willReadFrequently: true })!;
  ga.drawImage(ia, 0, 0, w, h);
  const da = ga.getImageData(0, 0, w, h);
  ga.clearRect(0, 0, w, h);
  ga.drawImage(ib, 0, 0, w, h);
  const db = ga.getImageData(0, 0, w, h);
  const out = ga.createImageData(w, h);
  let changed = 0;
  for (let i = 0; i < da.data.length; i += 4) {
    const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]) + Math.abs(da.data[i + 3] - db.data[i + 3]);
    if (d > 24) { changed++; out.data[i] = 239; out.data[i + 1] = 68; out.data[i + 2] = 68; out.data[i + 3] = 255; }
    else { const gray = (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3; out.data[i] = out.data[i + 1] = out.data[i + 2] = 200 + gray / 5; out.data[i + 3] = 90; }
  }
  ga.putImageData(out, 0, 0);
  const total = w * h;
  return { changed, total, pct: Math.round((changed / total) * 1000) / 10, url: ca.toDataURL('image/png'), w, h, sameSize: ia.naturalWidth === ib.naturalWidth && ia.naturalHeight === ib.naturalHeight };
}
