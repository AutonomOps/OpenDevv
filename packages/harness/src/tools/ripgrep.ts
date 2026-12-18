/**
 * OpenDevv-v0/engine/tools/ripgrep.ts
 *
 * The ripgrep shortlist for grep and search. On a desktop or companion project whose host has rg, the host names the
 * files that may match (runtime/host/search.mjs) and the tools read only those; the lines are still matched here, with
 * the same JavaScript expression, so the output keeps its form. Everywhere else, and whenever the host cannot answer
 * (no rg, a pattern rg reads differently, an error), the tools read every file as before.
 */
import type { Engine } from '../Engine';
import { SKIP_DIRS } from '../../../workspaces/src/paths';
import { nativeProject } from '../../../workspaces/src/sources';

/**
 * The workspace paths that may match `re`, or null to read every file.
 * @param under the folder searched ('' for the whole project)
 * @param skipped whether dependency and build folders (SKIP_DIRS) stay out
 */
export async function ripgrepShortlist(self: Engine, re: RegExp, under: string, skipped: boolean): Promise<Set<string> | null> {
  // The tools split a file on \n, so a file that ends in a newline ends in an empty line, which rg does not see: a
  // pattern that matches an empty line would find it in files rg leaves out. With grep's m flag ^ and $ also match at
  // a CR, U+2028 or U+2029 inside a line, and with s a dot matches them; rg breaks lines at \n only.
  if (re.test('') || /[ms]/.test(re.flags)) return null;
  const project = nativeProject(self.ws);
  const bridge = project?.bridge;
  if (!project || self.native !== bridge || typeof bridge.grepFiles !== 'function') return null;
  try {
    const found = await bridge.grepFiles(project.root, {
      pattern: re.source,
      under,
      ignoreCase: re.flags.includes('i'),
      skip: skipped ? [...SKIP_DIRS] : [],
    });
    self.checkAbort();
    return Array.isArray(found) ? new Set(found.filter((p) => typeof p === 'string')) : null;
  } catch (e) {
    if (e?.aborted || self.signal.aborted) throw e;
    return null;
  }
}
