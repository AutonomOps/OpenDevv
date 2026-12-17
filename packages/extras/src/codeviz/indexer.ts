import type { XProject } from '../files';
import type { Analysis } from './graph';

export type IndexInput = Pick<XProject, 'name' | 'kind' | 'files' | 'projectId'>;
export interface IndexResult { analysis: Analysis; refs: Map<string, string> }

/** One worker per project. Termination also interrupts synchronous parsing of a large file. */
export function indexProject(project: XProject, signal: AbortSignal): Promise<IndexResult> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker('./dist/codeviz-worker.js', { name: 'CodeViz' });
    const finish = (result?: IndexResult) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (result) resolve(result);
      else reject(signal.reason || new Error('CodeViz could not index this project.'));
    };
    const cancel = () => finish();
    // A terminated worker does not emit an error event. Keep recovery available in that case too.
    const timer = setTimeout(cancel, 60_000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = (e: MessageEvent<IndexResult>) => finish(e.data);
    worker.onerror = e => { e.preventDefault(); cancel(); };
    worker.onmessageerror = cancel;
    try {
      // Never pass a folder handle or permission state to the parser.
      const { name, kind, files, projectId } = project;
      worker.postMessage({ name, kind, files, projectId } satisfies IndexInput);
    } catch {
      cancel();
    }
  });
}
