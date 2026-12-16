/**
 * extras/signals.ts
 *
 * Fast static checks over project files, shown before any model call (CodeHawk, CodeInsights, TestPilot, DocForge).
 * They are deliberately simple pattern checks: each one names what it looks for, so a count is easy to verify, and
 * the model's review then goes deeper. Nothing here leaves the browser.
 */
import type { XFile } from './files';

export interface Signal {
  id: string;
  label: string;
  severity: 'high' | 'medium' | 'low';
  hits: { path: string; line: number; text: string }[];
}

interface Check {
  id: string;
  label: string;
  severity: Signal['severity'];
  /** Only these file types. */
  files: RegExp;
  test: RegExp;
}

const CODE = /\.(m?[jt]sx?|py|go|rb|java|kt|php|cs|rs|swift|vue|svelte)$/i;
const CHECKS: Check[] = [
  { id: 'sql-concat', label: 'SQL built by string concatenation', severity: 'high', files: CODE, test: /(select|insert|update|delete)\b[^;\n]*['"`]\s*\+|\+\s*['"`][^'"`\n]*\b(where|values|set)\b/i },
  { id: 'secret', label: 'Hard-coded secret or fallback key', severity: 'high', files: /./, test: /(sk_live_[0-9a-z]{8,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY|\|\|\s*['"](change-?me|secret|password)['"])/i },
  { id: 'plain-password', label: 'Password compared in plain text', severity: 'high', files: CODE, test: /password(_hash)?\s*!==?\s*password|===?\s*req\.body\.password/i },
  { id: 'floating-promise', label: 'Promise started without await or catch', severity: 'medium', files: /\.(m?[jt]sx?)$/i, test: /^\s*(fetch|axios\.\w+)\(/ },
  { id: 'any', label: 'Untyped value (any)', severity: 'low', files: /\.tsx?$/i, test: /[:<(,]\s*any\b|as any\b/ },
  { id: 'todo', label: 'TODO / FIXME left in code', severity: 'low', files: /./, test: /\b(TODO|FIXME|HACK|XXX)\b/ },
  { id: 'console', label: 'console.log left in code', severity: 'low', files: /\.(m?[jt]sx?)$/i, test: /\bconsole\.log\(/ },
  { id: 'img-alt', label: 'Image without alt text', severity: 'medium', files: /\.(jsx|tsx|html|vue|svelte)$/i, test: /<img\b(?![^>]*\balt=)[^>]*>/i },
  { id: 'div-click', label: 'Clickable div instead of a button', severity: 'medium', files: /\.(jsx|tsx|html|vue|svelte)$/i, test: /<div\b[^>]*\bonClick=/ },
  { id: 'long-token', label: 'Long-lived token (30 days or more)', severity: 'medium', files: CODE, test: /expiresIn:\s*['"](\d{2,})d['"]/ },
];

/** Runs every check over the files; returns only checks with hits, most severe first. */
export function scanSignals(files: XFile[]): Signal[] {
  const out: Signal[] = [];
  for (const c of CHECKS) {
    const hits: Signal['hits'] = [];
    for (const f of files) {
      if (!c.files.test(f.path)) continue;
      const lines = f.text.split('\n');
      for (let i = 0; i < lines.length && hits.length < 50; i++) {
        if (c.test.test(lines[i])) hits.push({ path: f.path, line: i + 1, text: lines[i].trim().slice(0, 140) });
      }
    }
    if (hits.length) out.push({ id: c.id, label: c.label, severity: c.severity, hits });
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || b.hits.length - a.hits.length);
}

/** Lines of code, files and language mix, for the stats strip. */
export function projectStats(files: XFile[]) {
  const langs: Record<string, number> = {};
  let lines = 0;
  for (const f of files) {
    const n = f.text.split('\n').length;
    lines += n;
    langs[f.lang || 'text'] = (langs[f.lang || 'text'] || 0) + n;
  }
  const top = Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l);
  return { files: files.length, lines, tokens: files.reduce((n, f) => n + f.tokens, 0), languages: top };
}
