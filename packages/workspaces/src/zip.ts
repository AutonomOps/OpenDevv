/**
 * OpenDevv-v0/workspace/zip.ts
 *
 * Minimal ZIP writer (store method, CRC-32) used for "Download as zip", plus the download() helper.
 */
/* ================================================================ zip (store) */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

const crc32 = (u8?: any) => {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export function zip(files?: any) {
  // This writer emits classic ZIP records. Reject values that would be
  // truncated in their 16- or 32-bit fields instead of wrapping on write.
  if (files.length > 0xffff) throw new Error('Too many files for a ZIP archive.');
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.path);
    const data = enc.encode(f.content);
    if (name.length > 0xffff || offset + 30 + name.length + data.length > 0xffffffff)
      throw new Error('Workspace exceeds ZIP format limits.');
    const crc = crc32(data);
    const h = new Uint8Array(30 + name.length);
    const v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true);
    v.setUint16(12, 0x21, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, name.length, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length);
    const w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x0800, true);
    w.setUint16(14, 0x21, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, data.length, true);
    w.setUint32(24, data.length, true);
    w.setUint16(28, name.length, true);
    w.setUint32(42, offset, true);
    c.set(name, 46);
    parts.push(h, data);
    central.push(c);
    offset += h.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  if (size > 0xffffffff) throw new Error('Workspace exceeds ZIP format limits.');
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

export async function exportZip(ws?: any) {
  const files = [];
  const revision = ws.revision;
  const folder = ws.name.replace(/[^\w.-]+/g, '-').replace(/^\.*$/, 'workspace');
  for (const f of ws.list()) {
    if (f.path.split(/[/\\]/).some((part: string) => !part || part === '.' || part === '..'))
      throw new Error('Invalid archive path: ' + f.path);
    try {
      const content = await ws.read(f.path);
      if (typeof content !== 'string') throw new Error('Missing text');
      files.push({ path: folder + '/' + f.path, content });
    } catch {
      throw new Error('Could not read ' + f.path + '. No ZIP was downloaded.');
    }
    if (ws.revision !== revision) throw new Error('Workspace changed during ZIP export. Try again.');
  }
  return zip(files);
}

export function download(blob?: any, name?: any) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}
