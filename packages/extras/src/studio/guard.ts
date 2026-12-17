/**
 * extras/studio/guard.ts
 *
 * Local checks on text before it leaves the page, all synchronous and offline:
 *   scanText      secrets (API keys, tokens, private keys, passwords in URLs) and personal data (emails, phone
 *                 numbers). Secrets block a model run until the user confirms; both warn before "Open in".
 *   redactPersonal  replaces emails and phone numbers with [email] / [phone]
 *   licenceNote   spots licence headers and copyright notices on pasted code
 *   styleNotes    passive-voice and filler-word counts for the reading statistics
 *   detectLanguage  a best guess at the language of pasted code (label on the input, idioms in the prompt)
 *   codeMetrics   non-blank lines and decision points (if / for / while / case / && / || …) for before / after
 *   mailtoUrl, issueUrl  hand-off links for What's on Your Mind (email client, GitHub issue)
 */

export interface Finding {
  kind: 'secret' | 'personal';
  label: string;
  /** The match with its middle hidden, so the warning never repeats the secret. */
  sample: string;
}

const SECRETS: { label: string; re: RegExp }[] = [
  { label: 'an AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'an API key (sk-…)', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/ },
  { label: 'a GitHub token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{50,}/ },
  { label: 'a Slack token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { label: 'a Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'a Stripe live key', re: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}/ },
  { label: 'a private key', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { label: 'a JSON Web Token', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { label: 'a password in a URL', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]{3,}@/i },
];

const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
/** Phone-like runs: optional +country, optional (area), then 3–4 digit groups. Seven digits at least (checked below). */
const PHONE = /(?<![\w.])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{3,4}[\s.-]\d{3,4}(?:[\s.-]\d{2,4})?(?![\w.])/g;

const mask = (v: string) => (v.length <= 8 ? v.slice(0, 2) + '…' : v.slice(0, 4) + '…' + v.slice(-2));
const phonesIn = (s: string) => (s.match(PHONE) || []).filter((p) => p.replace(/\D/g, '').length >= 7);

/** Secrets and personal data in `text` (at most the first 400,000 characters are scanned). */
export function scanText(text: string): Finding[] {
  const s = String(text || '').slice(0, 400_000);
  const out: Finding[] = [];
  for (const k of SECRETS) {
    const m = s.match(k.re);
    if (m) out.push({ kind: 'secret', label: k.label, sample: mask(m[0]) });
  }
  const emails = s.match(EMAIL) || [];
  if (emails.length) out.push({ kind: 'personal', label: emails.length === 1 ? 'an email address' : `${emails.length} email addresses`, sample: mask(emails[0] || '') });
  const phones = phonesIn(s);
  if (phones.length) out.push({ kind: 'personal', label: phones.length === 1 ? 'a phone number' : `${phones.length} phone numbers`, sample: mask(phones[0]) });
  return out;
}

/** "an AWS access key (AKIA…XY) and an email address (jane…om)" */
export function describeFindings(f: Finding[]): string {
  const parts = f.map((x) => `${x.label} (${x.sample})`);
  return parts.length <= 1 ? parts.join('') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

/** Replaces emails and phone numbers; returns the text and how many were replaced. */
export function redactPersonal(text: string): { text: string; count: number } {
  let count = 0;
  let t = String(text || '').replace(EMAIL, () => { count++; return '[email]'; });
  t = t.replace(PHONE, (m) => { if (m.replace(/\D/g, '').length < 7) return m; count++; return '[phone]'; });
  return { text: t, count };
}

/** A short note when pasted code carries a licence header or copyright notice; '' when it does not. */
export function licenceNote(code: string): string {
  const s = String(code || '').slice(0, 20_000);
  const spdx = s.match(/SPDX-License-Identifier:\s*([\w.+-]+)/);
  if (spdx) return `an SPDX licence header (${spdx[1]})`;
  if (/GNU (?:Affero |Lesser )?General Public License|\bL?GPL-?[23](?:\.0)?\b/.test(s)) return 'GPL licence text';
  if (/Copyright\s*(?:\(c\)|©)?\s*\d{4}|©\s*\d{4}/i.test(s)) return 'a copyright notice';
  return '';
}

const FILLERS = ['just', 'really', 'very', 'actually', 'basically', 'literally', 'quite', 'simply', 'totally', 'definitely', 'honestly', 'obviously', 'somewhat', 'rather'];
const PARTICIPLE = '(?:\\w+ed|\\w+en|made|done|built|sent|written|given|taken|shown|known|seen|told|found|held|kept|left|paid|put|set|sold|spent|thought|understood|brought|bought|caught|taught|run|won)';
const PASSIVE = new RegExp(`\\b(?:am|is|are|was|were|be|been|being)\\s+(?:\\w+ly\\s+)?${PARTICIPLE}\\b`, 'gi');

/** Passive constructions and filler words in prose (code blocks are ignored). */
export function styleNotes(md: string): { passive: number; fillers: number; fillerWords: string[] } {
  const prose = String(md || '').replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');
  const passive = (prose.match(PASSIVE) || []).length;
  const found: Record<string, number> = {};
  for (const w of prose.toLowerCase().match(/\b[a-z]+\b/g) || []) if (FILLERS.includes(w)) found[w] = (found[w] || 0) + 1;
  const fillerWords = Object.entries(found).sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return { passive, fillers: Object.values(found).reduce((n, c) => n + c, 0), fillerWords };
}

/** Best guess at the language of a code snippet; '' when unsure. Order matters: the more specific checks run first. */
export function detectLanguage(code: string): string {
  const s = String(code || '').slice(0, 20_000);
  if (!s.trim()) return '';
  const t = s.trim();
  if (/^[[{]/.test(t)) { try { JSON.parse(t); return 'JSON'; } catch { /* not JSON */ } }
  if (/^\s*<\?php/m.test(s)) return 'PHP';
  if (/^\s*package\s+main\b|^\s*func\s+(\(\w+\s+\*?\w+\)\s*)?\w+\(|import\s+"fmt"/m.test(s)) return 'Go';
  if (/\bfn\s+\w+\s*(<[^>]*>)?\(|\blet\s+mut\s|\bimpl\b[^{]*\{|::new\(/.test(s)) return 'Rust';
  if (/^\s*#include\s*[<"]/m.test(s)) return /\bstd::|\btemplate\s*<|\bclass\s+\w+\s*[:{]/.test(s) ? 'C++' : 'C';
  if (/\busing\s+System\b|\bnamespace\s+[\w.]+\s*[{;]|Console\.Write/.test(s)) return 'C#';
  if (/\bpublic\s+(?:static\s+)?(?:final\s+)?(?:class|void|int|String|record)\b|System\.out\.println|@Override/.test(s)) return 'Java';
  if (/\bfun\s+\w+\s*\(|\bval\s+\w+\s*[:=]|\bdata\s+class\b/.test(s)) return 'Kotlin';
  if (/\bimport\s+SwiftUI\b|\bguard\s+let\b|\bfunc\s+\w+\s*\([^)]*\)\s*(->|\{)/.test(s)) return 'Swift';
  if (/^\s*(?:async\s+)?def\s+\w+\s*\(.*\)\s*(->\s*[\w\[\], .]+)?:\s*$|^\s*class\s+\w+(\(.*\))?:\s*$|^\s*from\s+[\w.]+\s+import\s|^\s*import\s+\w+\s*$/m.test(s)) return 'Python';
  if (/^\s*def\s+\w+|\.each\s+do\b|\bdo\s*\|\w+\||^\s*require\s+['"]/m.test(s) && /^\s*end\s*$/m.test(s)) return 'Ruby';
  if (/\b(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+(?:TABLE|INDEX))\b/i.test(s) && /\b(?:FROM|TABLE|INTO|SET|ON)\b/i.test(s) && !/\b(?:const|let|function|def)\b/.test(s)) return 'SQL';
  const jsx = /<[A-Z][\w.]*[\s/>]|<\/[a-z]+>|\/>/.test(s);
  if (/:\s*(?:string|number|boolean|unknown|any|void|never)\b|\binterface\s+\w+|\btype\s+\w+\s*=|\bas\s+const\b|\w+<[\w, ]+>\(/.test(s)) return jsx ? 'TypeScript (TSX)' : 'TypeScript';
  if (/\b(?:const|let|var|function)\b|=>|\brequire\(|module\.exports|\bexport\s+default\b/.test(s)) return jsx ? 'JavaScript (JSX)' : 'JavaScript';
  if (/^\s*(?:SELECT|WITH)\b/i.test(s)) return 'SQL';
  if (/^[\w-]+:\s*\S/m.test(s) && !/[;{}()]/.test(s)) return 'YAML';
  return '';
}

/** Non-blank lines and decision points, a rough stand-in for cyclomatic complexity. */
export function codeMetrics(code: string): { lines: number; branches: number } {
  const c = String(code || '');
  return {
    lines: c.split('\n').filter((l) => l.trim()).length,
    branches: (c.match(/\b(?:if|elif|for|foreach|while|case|catch|except|when)\b|&&|\|\||\?\?|\band\b|\bor\b/g) || []).length,
  };
}

/** mailto: link for an email answer: the first subject line found, and the body without the subject block. */
export function mailtoUrl(md: string): string {
  const lines = String(md || '').split(/\r?\n/);
  const heading = lines.findIndex(line => /^\s*(?:#{1,6}\s+)?(?:\*\*)?Subject options\b/i.test(line));
  let choice = '';
  if (heading >= 0) {
    let end = heading + 1;
    while (end < lines.length && !lines[end].trim()) end++;
    // A loose Markdown list can have blank lines between choices. Only
    // cross a gap for a continuing number, never for a new list of tasks.
    let previous: number | undefined;
    while (end < lines.length) {
      let next = end;
      while (next < lines.length && !lines[next].trim()) next++;
      const item = lines[next]?.match(/^\s*(?:[-*]\s+|(\d+)[.)]\s*)(\S.*)$/);
      if (!item) break;
      const number = item[1] === undefined ? undefined : Number(item[1]);
      if (next > end && (previous === undefined || number !== previous + 1)) break;
      choice ||= item[2];
      previous = number;
      end = next + 1;
    }
    if (choice) lines.splice(heading, end - heading);
  }
  if (!choice) {
    const single = /^\s*(?:[-*]\s*|\d+[.)]\s*)?(?:\*\*)?Subject(?:\s+line)?(?:\*\*)?\s*:\s*(?:\*\*)?\s*(\S.*)$/i;
    for (const [index, line] of lines.entries()) {
      const match = line.match(single);
      if (!match) continue;
      choice = match[1];
      // Some drafts label each alternative instead of using a heading.
      let end = index + 1;
      while (end < lines.length && single.test(lines[end])) end++;
      lines.splice(index, end - index);
      break;
    }
    // Keep the previous unlabelled suggestion in the body when there is
    // no colon. It could also be ordinary prose beginning with "Subject".
    choice ||= lines.join('\n').match(/^[ \t]*(?:[-*][ \t]*|\d+[.)][ \t]*)?(?:\*\*)?Subject\b(?![ \t]+options\b)(?:[ \t]+line)?(?:\*\*)?[ \t]+(.+)$/im)?.[1] || '';
  }
  const subject = choice.replace(/\*\*/g, '').trim().replace(/^["“]|["”]$/g, '');
  const body = lines.join('\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim()
    .slice(0, 1800);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Stop before a pair crossing the limit. Repair lone surrogates only in the URL, leaving the answer intact. */
function issueField(text: string, limit: number): string {
  const end = (text.codePointAt(limit - 1) ?? 0) > 0xffff ? limit - 1 : limit;
  return text.slice(0, end).replace(/[\uD800-\uDFFF]/gu, '\uFFFD');
}

/** New-issue link on GitHub with the title (first heading or line) and the body; '' when the repo is not owner/name. */
export function issueUrl(repo: string, md: string): string {
  const r = String(repo || '').trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(r)) return '';
  const text = String(md || '').trim();
  const head = text.match(/^#{1,3}\s+(.+)$/m);
  const title = issueField((head ? head[1] : text.split('\n').find((l) => l.trim()) || 'Task').replace(/\*\*/g, '').trim(), 120);
  const body = issueField(text, 6000) + (text.length > 6000 ? '\n\n…(shortened; the full spec is in OpenDevv)' : '');
  return `https://github.com/${r}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

/** UTF-8 safe base64url, for share links. */
export function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(s: string): string {
  const b = atob(String(s || '').replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
