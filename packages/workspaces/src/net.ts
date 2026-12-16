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
