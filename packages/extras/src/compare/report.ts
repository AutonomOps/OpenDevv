/**
 * extras/compare/report.ts
 *
 * Shareable outputs of File Compare:
 *   markdownReport()  summary table plus one ```diff block per changed file (renders on GitHub, GitLab, Notion)
 *   htmlReport()      a self-contained, styled HTML page with side-by-side rows, line numbers and word highlights,
 *                     for attaching to tickets or mailing to people who do not use git
 */
import type { FolderEntry, FolderStats } from './folders';
import { fmtBytes } from './folders';
import { diffModel, splitRows, unifiedRows } from './hunks';

export interface ReportFile {
  path: string;
  status: string;
  before: string;
  after: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function unifiedText(before: string, after: string, ignoreWs: boolean): string {
  const m = diffModel(before, after, ignoreWs);
  return unifiedRows(m, 3).map((r) => (r.type === 'hunk' ? `@@ -${r.hunk.aStart},${r.hunk.del} +${r.hunk.bStart},${r.hunk.add} @@` : r.type === 'fold' ? `  … ${r.count} unchanged lines` : `${r.side.kind === ' ' ? ' ' : r.side.kind}${r.side.segs.map((s) => s.text).join('')}`)).join('\n');
}

export function markdownReport(title: string, files: ReportFile[], ignoreWs: boolean, stats?: FolderStats, summary?: string): string {
  const out = [`# ${title}`, '', `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} by OpenDevv File Compare.`, ''];
  if (stats) out.push('| Files | Modified | Added | Removed | Renamed | Unchanged | Lines + / − | Size |', '|---|---|---|---|---|---|---|---|', `| ${stats.total} | ${stats.modified} | ${stats.added} | ${stats.removed} | ${stats.renamed} | ${stats.unchanged} | +${stats.add} / −${stats.del} | ${fmtBytes(stats.sizeL)} → ${fmtBytes(stats.sizeR)} |`, '');
  if (summary) out.push('## Summary', '', summary.trim(), '');
  for (const f of files) {
    const body = unifiedText(f.before, f.after, ignoreWs);
    const fence = body.includes('```') ? '````' : '```';
    out.push(`## ${f.path} (${f.status})`, '', fence + 'diff', body, fence, '');
  }
  return out.join('\n');
}

export function htmlReport(title: string, files: ReportFile[], ignoreWs: boolean, entries?: FolderEntry[]): string {
  const css = `body{margin:0;font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;background:#F5F7FA;color:#0B1220}main{max-width:1280px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:24px;margin:0 0 4px;letter-spacing:-.02em}.meta{color:#7A8394;font-size:13px;margin-bottom:22px}
.file{background:#fff;border:1px solid #E3E7EE;border-radius:14px;margin:0 0 18px;overflow:hidden}.fh{display:flex;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid #E3E7EE;font:600 13px ui-monospace,SFMono-Regular,Menlo,monospace}
.st{font:600 11px ui-sans-serif,system-ui;padding:2px 8px;border-radius:999px;background:#EAF1FF;color:#1F55E0}table{border-collapse:collapse;width:100%;table-layout:fixed;font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}
td{vertical-align:top;padding:0 8px;white-space:pre-wrap;word-break:break-word}td.n{width:44px;color:#A8AFBB;text-align:right;user-select:none}.d{background:#FDECEC}.a{background:#E8F7EE}.e{background:#F8FAFC}
.d mark{background:rgba(239,68,68,.25);border-radius:3px}.a mark{background:rgba(22,163,74,.25);border-radius:3px}mark{color:inherit}.h td{background:#EAF1FF;color:#1F55E0;padding:3px 10px}.f td{background:#F5F7FA;color:#7A8394;padding:3px 10px;font-style:italic}
.sum{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px}.sum span{background:#fff;border:1px solid #E3E7EE;border-radius:10px;padding:6px 10px;font-size:13px}`;
  const seg = (segs: { text: string; changed: boolean }[], kind: string) => segs.map((s) => (s.changed && kind !== ' ' ? `<mark>${esc(s.text)}</mark>` : esc(s.text))).join('');
  const blocks = files.map((f) => {
    const rows = splitRows(diffModel(f.before, f.after, ignoreWs), 3).map((r) => {
      if (r.type === 'hunk') return `<tr class="h"><td colspan="4">@@ −${r.hunk.aStart},${r.hunk.del} +${r.hunk.bStart},${r.hunk.add} @@</td></tr>`;
      if (r.type === 'fold') return `<tr class="f"><td colspan="4">${r.count} unchanged line${r.count === 1 ? '' : 's'}</td></tr>`;
      const lc = r.left.kind === '-' ? 'd' : r.left.kind === '' ? 'e' : '';
      const rc = r.right.kind === '+' ? 'a' : r.right.kind === '' ? 'e' : '';
      return `<tr><td class="n ${lc}">${r.left.num}</td><td class="${lc}">${seg(r.left.segs, r.left.kind)}</td><td class="n ${rc}">${r.right.num}</td><td class="${rc}">${seg(r.right.segs, r.right.kind)}</td></tr>`;
    }).join('');
    return `<section class="file"><div class="fh"><span>${esc(f.path)}</span><span class="st">${esc(f.status)}</span></div><table><colgroup><col style="width:44px"><col><col style="width:44px"><col></colgroup>${rows}</table></section>`;
  }).join('\n');
  const sum = entries ? `<div class="sum">${(['modified', 'added', 'removed', 'renamed', 'unchanged'] as const).map((s) => `<span>${s}: <b>${entries.filter((e) => e.status === s).length}</b></span>`).join('')}</div>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${css}</style></head><body><main><h1>${esc(title)}</h1><div class="meta">Generated ${new Date().toLocaleString()} by OpenDevv File Compare</div>${sum}${blocks || '<p>No differences.</p>'}</main></body></html>`;
}
