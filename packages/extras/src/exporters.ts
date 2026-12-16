/**
 * extras/exporters.ts
 *
 * Image exports shared by the diagram tools (Flow IQ, CodeViz): SVG text → PNG at 2× on the theme background.
 * Mermaid is configured without HTML labels and the CodeViz graph is plain SVG, so the canvas is never tainted.
 */

/** Triggers a download for a Blob. */
export function downloadBlob(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}

/** Rasterises an SVG string and downloads it as PNG. Resolves false when the browser blocks it. */
export function svgToPng(svg: string, name: string, background?: string, scale = 2): Promise<boolean> {
  return new Promise((resolve) => {
    const src = svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        const g = c.getContext('2d');
        if (!g) return resolve(false);
        g.fillStyle = background || (document.documentElement.getAttribute('data-theme') === 'dark' ? '#0B0F17' : '#FFFFFF');
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob((b) => { if (b) { downloadBlob(name, b); resolve(true); } else resolve(false); });
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  });
}

/** A file-name friendly slug: "Order lifecycle (v2)" → "order-lifecycle-v2". */
export const slug = (s: string): string => String(s || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'diagram';
