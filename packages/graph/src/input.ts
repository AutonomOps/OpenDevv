import type { FileFacts } from './types';

/** The indexer's read queue bounds the number of in-flight files. Each
 * index owns a parser so cancellation interrupts even a synchronous parse. */
export function openParser(signal?: AbortSignal) {
  const worker = new Worker('./dist/graph-input.js', { name: 'OpenDevv graph input' });
  let cursor = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = new Map<number, { resolve: (facts: FileFacts) => void; reject: (error: Error) => void }>();
  let failure: Error | undefined;
  function close(error = new Error('Indexing stopped')) {
    if (failure) return;
    failure = error;
    signal?.removeEventListener('abort', cancel);
    clearTimeout(timer);
    worker.terminate();
    for (const task of pending.values()) task.reject(error);
    pending.clear();
  }
  const cancel = () => close();
  const fail = () => close(new Error('Graph parser failed. Rebuild the index to try again.'));
  function watchdog() {
    clearTimeout(timer);
    if (pending.size) timer = setTimeout(fail, 60_000);
  }
  worker.onmessage = ({ data }: MessageEvent<{ id: number; facts: FileFacts }>) => {
    const task = pending.get(data.id);
    if (!task) return;
    pending.delete(data.id);
    watchdog();
    task.resolve(data.facts);
  };
  worker.onerror = event => { event.preventDefault(); fail(); };
  worker.onmessageerror = fail;
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  return {
    parse(path: string, text: string) {
      return new Promise<FileFacts>((resolve, reject) => {
        if (failure) return reject(failure);
        const id = ++cursor;
        pending.set(id, { resolve, reject });
        if (pending.size === 1) watchdog();
        try { worker.postMessage({ id, path, text }); }
        catch { fail(); }
      });
    },
    close,
  };
}
