import type { XProject } from '../files';

type ProjectInfo = Pick<XProject, 'kind' | 'name' | 'files' | 'projectId'>;

/** References select a path in a project the user already opened. They never grant access. */
export async function fileReferences({ kind, name, files, projectId }: ProjectInfo): Promise<Map<string, string>> {
  const refs = new Map<string, string>();
  // The graph itself remains available in contexts without Web Crypto.
  if (!globalThis.crypto?.subtle) return refs;
  const encoder = new TextEncoder();
  const scope = kind === 'sample' ? 'sample' : 'project';
  await Promise.all(files.map(async ({ path }) => {
    // Only the sample and a verified project can be selected automatically.
    // A plain file import needs a user confirmation after matching the path.
    const input = encoder.encode(JSON.stringify(projectId
      ? ['codeviz-v2', kind, projectId, path]
      : ['codeviz-v1', kind, name, path]));
    const digest = await crypto.subtle.digest('SHA-256', input);
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    refs.set(path, scope + '.' + hex);
  }));
  return refs;
}

/** null means ordinary navigation. An empty string marks a malformed selection. */
export function readReference(hash: string): string | null {
  if (!hash.startsWith('#file=')) return null;
  return /^#file=(sample|project)\.[a-f0-9]{64}$/.test(hash) ? hash.slice(6) : '';
}

export function fileLink(href: string, ref: string): string {
  // Build from the current page only. Never copy embed flags, grants or other query data.
  const url = new URL(href);
  url.username = url.password = '';
  url.search = '?tab=code-graphs';
  url.hash = 'file=' + ref;
  return url.href;
}

export function syncReference(ref?: string): void {
  // The workspace validates an embedded tool against the exact URL it mounted.
  if (window.parent !== window) return;
  try {
    if (ref) history.replaceState(history.state, '', fileLink(location.href, ref));
    else if (readReference(location.hash) !== null) history.replaceState(history.state, '', location.pathname + location.search);
  } catch { /* Selection still works when history writes are blocked. */ }
}
