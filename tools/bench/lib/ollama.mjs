/**
 * tools/bench/lib/ollama.mjs
 *
 * The local model server: which models it has (the same list `ollama list` prints), its version, and the transport
 * every benchmark request goes through. The transport adds the run's seed to chat completions, so each seed is a
 * reproducible sample on the same machine, and times each request.
 */

/** Ollama's OpenAI-compatible endpoint on this machine. */
export const DEFAULT_BASE = 'http://127.0.0.1:11434/v1';

/** The server root for Ollama's own API (/api/tags, /api/version): the base URL without its /v1 suffix. */
export function apiRoot(base = DEFAULT_BASE) {
  return String(base).replace(/\/+$/, '').replace(/\/v1$/i, '');
}

async function getJSON(url, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

/**
 * Installed models as { name, size, family, parameters, quantization }. Reads Ollama's /api/tags and falls back to the
 * OpenAI-style /models list of any other compatible server. Throws a readable error when the server is not reachable.
 */
export async function installedModels(base = DEFAULT_BASE, options = {}) {
  try {
    const tags = await getJSON(`${apiRoot(base)}/api/tags`, options);
    return (tags.models || []).map((m) => ({
      name: m.name || m.model,
      size: m.size ?? null,
      family: m.details?.family ?? null,
      parameters: m.details?.parameter_size ?? null,
      quantization: m.details?.quantization_level ?? null,
    }));
  } catch (first) {
    try {
      const list = await getJSON(`${String(base).replace(/\/+$/, '')}/models`, options);
      return (list.data || []).map((m) => ({ name: m.id, size: null, family: null, parameters: null, quantization: null }));
    } catch {
      throw new Error(`No model server answered at ${apiRoot(base)} (${first.message}). Start it with \`ollama serve\`, then check \`ollama list\`.`);
    }
  }
}

/** The Ollama version string, or null when the server does not report one. */
export async function serverVersion(base = DEFAULT_BASE, options = {}) {
  try {
    return (await getJSON(`${apiRoot(base)}/api/version`, options)).version ?? null;
  } catch {
    return null;
  }
}

/** Requested names that the server does not have. `qwen3:8b` matches exactly; a bare `qwen3` matches `qwen3:latest`. */
export function missingModels(requested, installed) {
  const names = new Set(installed.map((m) => m.name));
  return requested.filter((name) => !names.has(name) && !(!name.includes(':') && names.has(`${name}:latest`)));
}

/**
 * A fetch-compatible transport for createHost. Chat completion requests to `endpoint` get `seed` when they carry
 * none; nothing else in the request changes (the engine's own temperature, tools and limits are kept). `onRequest`
 * receives { ms, status, ok } for every model request, failed ones included.
 */
export function seededTransport({ seed, endpoint = DEFAULT_BASE, fetchImpl = fetch, onRequest } = {}) {
  const chat = new URL(`${String(endpoint).replace(/\/+$/, '')}/chat/completions`).href;
  return async function transport(url, init = {}) {
    const target = new URL(String(url)).href;
    let body = init.body;
    if (target === chat && init.method === 'POST' && typeof body === 'string' && Number.isInteger(seed)) {
      try {
        const json = JSON.parse(body);
        if (json && typeof json === 'object' && json.seed === undefined) body = JSON.stringify({ ...json, seed });
      } catch {
        // Not JSON: send it unchanged and let the server answer.
      }
    }
    const started = Date.now();
    try {
      const response = await fetchImpl(url, { ...init, body });
      if (target === chat) onRequest?.({ ms: Date.now() - started, status: response.status, ok: response.ok });
      return response;
    } catch (error) {
      if (target === chat) onRequest?.({ ms: Date.now() - started, status: 0, ok: false });
      throw error;
    }
  };
}
