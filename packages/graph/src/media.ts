/**
 * opendevv-graph/media.ts
 *
 * Documents and media in the knowledge layer (knowledge graph ingests PDFs, audio and video next to the code). Everything
 * runs in the browser; nothing is uploaded unless the host passes a `describe` function that uses the model.
 *
 *   PDF       text from the page content streams (FlateDecode inflated with DecompressionStream; Tj / TJ / ' / "
 *             operators, literal and hex strings), page count from the page objects. Scanned PDFs (images only) and
 *             fonts without a plain encoding give little or no text; the report says so.
 *   captions  WebVTT and SRT files (and a .vtt / .srt / .txt next to a video or audio file with the same name):
 *             cue text without timestamps
 *   video     duration and size from a <video> element, frames sampled to JPEG; with `describe`, the model writes
 *             what the frames show
 *   audio     duration; speech is not transcribed in the browser, so the text comes from a caption sidecar
 * Each item becomes a document section in the knowledge layer whose mentions link to the symbols it names, so
 * "where the docs mention it", stale-doc checks and Ask Code see it like Markdown.
 */
import type { CodeGraph } from './indexer';
import type { Knowledge } from './knowledge';

export type MediaKind = 'pdf' | 'captions' | 'video' | 'audio';
export interface MediaItem {
  path: string;
  kind: MediaKind;
  text: string;
  pages?: number;
  duration?: number;
  frames?: number;
  note: string;
}

/* ───────────── PDF ───────────── */

const latin1 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
};

async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  const DS = (globalThis as any).DecompressionStream;
  if (!DS) return null;
  for (const fmt of ['deflate', 'deflate-raw']) {
    try {
      const out = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(new DS(fmt))).arrayBuffer();
      return new Uint8Array(out);
    } catch {
      /* try the next format */
    }
  }
  return null;
}

const unescapePdf = (s: string): string =>
  s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_m, c: string) => {
    if (/^[0-7]+$/.test(c)) return String.fromCharCode(parseInt(c, 8));
    return ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' } as Record<string, string>)[c] ?? '';
  });
const hexString = (h: string): string => {
  const x = h.replace(/\s+/g, '');
  let out = '';
  // two-byte (UTF-16BE) when it starts with a BOM, else one byte per character
  if (/^feff/i.test(x)) for (let i = 4; i + 3 < x.length; i += 4) out += String.fromCharCode(parseInt(x.slice(i, i + 4), 16));
  else for (let i = 0; i + 1 < x.length; i += 2) out += String.fromCharCode(parseInt(x.slice(i, i + 2), 16));
  return out;
};

/** Text operators of one content stream. */
function textOps(content: string): string {
  const out: string[] = [];
  // groups: 1 = TJ array, 2 = hex string shown with Tj, 3 = a positioning operator (a line break)
  const re = /\((?:\\.|[^\\)])*\)\s*(?:Tj|'|")|\[((?:\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>|[^\]])*)\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj|(?:^|\s)(T\*|Td|TD|ET|Tm)(?=\s|$)/g;
  for (const m of content.matchAll(re)) {
    if (m[3]) {
      if (m[3] !== 'Tm') out.push('\n');
      continue;
    }
    if (m[2] != null) {
      out.push(hexString(m[2]));
      continue;
    }
    if (m[1] != null) {
      for (const p of m[1].matchAll(/\(((?:\\.|[^\\)])*)\)|<([0-9A-Fa-f\s]*)>|(-?\d+(?:\.\d+)?)/g)) {
        if (p[1] != null) out.push(unescapePdf(p[1]));
        else if (p[2] != null) out.push(hexString(p[2]));
        else if (p[3] && Number(p[3]) < -200) out.push(' '); // a wide kern is a word gap
      }
      continue;
    }
    const lit = /^\(((?:\\.|[^\\)])*)\)/.exec(m[0]);
    if (lit) out.push(unescapePdf(lit[1]));
  }
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

/** Plain text and page count of a PDF. */
export async function pdfText(bytes: Uint8Array): Promise<{ text: string; pages: number }> {
  const raw = latin1(bytes);
  const pages = (raw.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  const parts: string[] = [];
  const re = /<<((?:(?!>>)[\s\S])*?)>>\s*stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const dict = m[1];
    if (/\/Subtype\s*\/(Image|Form)|\/Type\s*\/(XObject|XRef|ObjStm|Metadata)|\/Length1/.test(dict)) continue;
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    // the declared /Length when it is a direct number, else up to endstream without the line break before it
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    let stop = len && start + Number(len[1]) <= end ? start + Number(len[1]) : end;
    while (stop > start && (bytes[stop - 1] === 10 || bytes[stop - 1] === 13) && !(len && stop === start + Number(len[1]))) stop--;
    let data: Uint8Array | null = bytes.subarray(start, stop);
    if (/\/FlateDecode/.test(dict)) data = await inflate(data);
    else if (/\/Filter/.test(dict)) data = null; // other filters (DCT, LZW…) carry no plain text here
    if (!data) continue;
    const s = latin1(data);
    if (/\b(BT|Tj|TJ)\b/.test(s)) parts.push(textOps(s));
    re.lastIndex = end;
  }
  const text = parts.join('\n').replace(/[^\S\n]+/g, ' ').trim();
  return { text, pages };
}

/* ───────────── captions ───────────── */

/** Cue text of a WebVTT or SRT file. */
export function captionsText(s: string): string {
  return s
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim() && !/^WEBVTT/.test(l) && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^(NOTE|STYLE|REGION)\b/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, '').trim())
    .join('\n');
}

/* ───────────── video and audio (browser) ───────────── */

function mediaElement(blob: Blob, kind: 'video' | 'audio'): Promise<HTMLMediaElement> {
  return new Promise((ok, fail) => {
    const el = document.createElement(kind);
    el.preload = 'metadata';
    el.muted = true;
    (el as any).playsInline = true;
    el.src = URL.createObjectURL(blob);
    el.onloadedmetadata = () => ok(el);
    el.onerror = () => fail(new Error(`The browser cannot read this ${kind} file.`));
    setTimeout(() => fail(new Error(`Timed out reading the ${kind} file.`)), 15000);
  });
}

/** Frames sampled evenly from a video, as JPEG data URLs (at most `n`, `w` pixels wide). */
export async function videoFrames(blob: Blob, n = 4, w = 480): Promise<{ frames: string[]; duration: number; width: number; height: number }> {
  const v = (await mediaElement(blob, 'video')) as HTMLVideoElement;
  const duration = isFinite(v.duration) ? v.duration : 0;
  const frames: string[] = [];
  const c = document.createElement('canvas');
  const scale = Math.min(1, w / Math.max(1, v.videoWidth));
  c.width = Math.max(1, Math.round(v.videoWidth * scale));
  c.height = Math.max(1, Math.round(v.videoHeight * scale));
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < n && duration; i++) {
    const t = (duration * (i + 0.5)) / n;
    await new Promise<void>((ok) => {
      v.onseeked = () => ok();
      v.currentTime = t;
      setTimeout(ok, 4000);
    });
    try {
      ctx.drawImage(v, 0, 0, c.width, c.height);
      frames.push(c.toDataURL('image/jpeg', 0.7));
    } catch {
      break; // a tainted canvas (cross-origin) gives no pixels
    }
  }
  URL.revokeObjectURL(v.src);
  return { frames, duration, width: v.videoWidth, height: v.videoHeight };
}

export async function audioDuration(blob: Blob): Promise<number> {
  const a = await mediaElement(blob, 'audio');
  URL.revokeObjectURL(a.src);
  return isFinite(a.duration) ? a.duration : 0;
}

/* ───────────── extraction and the knowledge layer ───────────── */

const KIND: [RegExp, MediaKind][] = [
  [/\.pdf$/i, 'pdf'],
  [/\.(vtt|srt)$/i, 'captions'],
  [/\.(mp4|webm|mov|m4v|ogv)$/i, 'video'],
  [/\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/i, 'audio'],
];
export const mediaKindOf = (name: string): MediaKind | null => (KIND.find(([re]) => re.test(name)) || [null, null])[1];
const fmtTime = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * Extracts every supported file; a caption or .txt file whose name matches a video or audio file becomes its text.
 * `describe(frames, name)` (optional) asks the model what video frames show.
 */
export async function extractMedia(files: File[], opts: { describe?: (frames: string[], name: string) => Promise<string> } = {}): Promise<MediaItem[]> {
  const items: MediaItem[] = [];
  const stem = (n: string) => n.replace(/\.[^.]+$/, '').toLowerCase();
  const sidecars = new Map<string, File>();
  for (const f of files) if (/\.(vtt|srt|txt)$/i.test(f.name)) sidecars.set(stem(f.name), f);
  const used = new Set<File>();
  for (const f of files) {
    const kind = mediaKindOf(f.name);
    const path = 'media/' + ((f as any).webkitRelativePath || f.name);
    try {
      if (kind === 'pdf') {
        const r = await pdfText(new Uint8Array(await f.arrayBuffer()));
        items.push({ path, kind, text: r.text, pages: r.pages, note: r.text.length > 40 ? `${r.pages || '?'} pages, ${r.text.length.toLocaleString()} characters of text` : `${r.pages || '?'} pages but no extractable text (scanned or unusual fonts)` });
      } else if (kind === 'video' || kind === 'audio') {
        const side = sidecars.get(stem(f.name));
        if (side) used.add(side);
        let text = side ? (/\.(vtt|srt)$/i.test(side.name) ? captionsText(await side.text()) : await side.text()) : '';
        let duration = 0;
        let frames = 0;
        if (kind === 'video') {
          const v = await videoFrames(f).catch(() => ({ frames: [] as string[], duration: 0, width: 0, height: 0 }));
          duration = v.duration;
          frames = v.frames.length;
          if (opts.describe && v.frames.length) text = [`What the video shows: ${await opts.describe(v.frames, f.name).catch((e) => `(could not describe: ${(e as Error).message})`)}`, text].filter(Boolean).join('\n\n');
        } else duration = await audioDuration(f).catch(() => 0);
        items.push({ path, kind, text, duration, frames, note: `${kind}${duration ? ' · ' + fmtTime(duration) : ''}${side ? ` · captions from ${side.name}` : kind === 'audio' ? ' · no caption file, so no speech text' : ''}${frames ? ` · ${frames} frames${opts.describe ? ' described' : ' sampled'}` : ''}` });
      }
    } catch (e) {
      items.push({ path, kind: kind || 'pdf', text: '', note: `could not read: ${(e as Error).message || e}` });
    }
  }
  for (const f of files)
    if (mediaKindOf(f.name) === 'captions' && !used.has(f)) {
      const text = captionsText(await f.text());
      items.push({ path: 'media/' + f.name, kind: 'captions', text, note: `captions · ${text.split('\n').length} lines` });
    }
  return items;
}

/** Adds extracted items to the knowledge layer as document sections linked to the symbols they mention. */
export function addMediaToKnowledge(g: CodeGraph, k: Knowledge, items: MediaItem[]): { sections: number; mentions: number } {
  const names = new Map<string, string>();
  for (const n of g.nodes.values()) if (n.kind !== 'File' && n.kind !== 'Folder' && n.name.length >= 4) names.set(n.name.split('.').pop()!, n.id);
  let mentions = 0;
  for (const it of items) {
    if (!it.text) continue;
    k.texts.set(it.path, it.text);
    const lines = it.text.split('\n');
    const found: { target: string; line: number; text: string }[] = [];
    lines.forEach((ln, i) => {
      for (const w of ln.match(/[A-Za-z_$][\w$]{3,}/g) || []) {
        const id = names.get(w);
        if (id && !found.some((f) => f.target === id)) found.push({ target: id, line: i + 1, text: ln.trim().slice(0, 160) });
      }
    });
    mentions += found.length;
    k.sections = k.sections.filter((s) => s.file !== it.path);
    k.sections.push({ id: `${it.path}#media`, file: it.path, line: 1, title: `${it.path.split('/').pop()} (${it.note})`, level: 1, mentions: found });
  }
  return { sections: items.filter((x) => x.text).length, mentions };
}
