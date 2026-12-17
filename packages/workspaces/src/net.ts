/**
 * OpenDevv-v0/workspace/net.ts
 *
 * fetch that goes through the desktop app's main process when it is available (no CORS), else window.fetch.
 */
/** fetch that goes through Electron's main process when available (no CORS), else window.fetch */
export async function xfetch(url?: any, init: Record<string, any> = {}) {
  const native = typeof window !== 'undefined' && window.opendevvNative;
  if (native && native.fetch) {
    const requestId = crypto.randomUUID();
    const cancel = () => void native.cancel?.(requestId).catch(() => {});
    init.signal?.throwIfAborted();
    init.signal?.addEventListener('abort', cancel, { once: true });
    const r = await native.fetch(url, { method: init.method || 'GET', headers: init.headers || {}, body: init.body, requestId })
      .finally(() => init.signal?.removeEventListener('abort', cancel));
    init.signal?.throwIfAborted();
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: { get: (h?: any) => r.headers[h.toLowerCase()] },
      text: async () => r.body,
      json: async () => JSON.parse(r.body),
    };
  }
  return fetch(url, init);
}

/** Keep the native cancellation grant alive after headers. Pulling on demand
 * lets the existing SSE parsers decode split UTF-8 sequences across IPC. */
export async function xstream(url: string, init: RequestInit & { body: string; headers: Record<string, string> }): Promise<Response> {
  const native = typeof window !== 'undefined' && window.opendevvNative;
  if (!native) return fetch(url, init);
  const { openStream, readStream, cancel } = native;
  if (!openStream || !readStream || !cancel) {
    // The paired browser companion returns a bounded transcript.
    const result = await xfetch(url, init);
    if ('body' in result) return result;
    const empty = [204, 205, 304].includes(result.status);
    return new Response(empty ? null : await result.text(), { status: result.status });
  }

  const { method, headers, body, signal } = init;
  const requestId = crypto.randomUUID();
  let stopped = false;
  const detach = () => signal?.removeEventListener('abort', stop);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    detach();
    void cancel(requestId).catch(() => {});
  };
  signal?.throwIfAborted();
  signal?.addEventListener('abort', stop, { once: true });
  let opened = false;
  try {
    const head = await openStream(url, { method, headers, body, requestId });
    opened = head.hasBody;
    signal?.throwIfAborted();
    if (!head.hasBody) {
      detach();
      return new Response(null, head);
    }
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const bytes = await readStream(requestId);
          signal?.throwIfAborted();
          if (bytes === null) {
            detach();
            controller.close();
          } else controller.enqueue(bytes);
        } catch (error) {
          stop();
          throw signal?.reason ?? error;
        }
      },
      cancel: stop,
    }, { highWaterMark: 0 });
    return new Response(stream, head);
  } catch (error) {
    // An ID rejected by the host may already belong to a different job.
    if (opened) stop();
    else detach();
    throw signal?.reason ?? error;
  }
}
