// Known provider origins require HTTPS. For a custom service the operator must
// explicitly allow the exact origin (scheme, host, port) for this session.
const SERVICES = new Set([
  'api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com', 'api.x.ai',
  'api.deepseek.com', 'api.moonshot.ai', 'api.z.ai', 'api.minimax.io', 'dashscope-intl.aliyuncs.com',
  'api.mistral.ai', 'openrouter.ai', 'api.together.xyz', 'api.fireworks.ai', 'api.groq.com',
  'api.github.com', 'raw.githubusercontent.com',
].map(host => 'https://' + host))
const LOOPBACK = new Set(['localhost', '[::1]', '127.0.0.1'])
// The renderer's credential lines refuse the same names (store/mcpAuth.ts RESERVED_HEADER); a test keeps them equal.
export const BLOCKED = /^(?:host|cookie2?|connection|content-length|transfer-encoding|upgrade|origin|referer|forwarded|te|trailer|via|expect|sec-.*|proxy-.*|x-forwarded-.*)$/i
const LIMIT = 16 * 1024 * 1024

// The development companion listens on 3001. A launcher companion can use
// another port, which is refused as well.
export function gateway(approve, transport = fetch, companionPort = 3001) {
  const allowed = new Set(SERVICES)
  const companions = new Set(['3001', String(companionPort)])
  return async function request(url, { body, headers, method = 'GET' }, signal, stream = false) {
    if (typeof url !== 'string' || url.length > 8192 || !['GET', 'POST', 'DELETE', 'PATCH', 'PUT'].includes(method)) {
      throw new Error('Invalid network operation.')
    }
    const target = new URL(url)
    if (target.username || target.password || target.hash ||
        !(target.protocol === 'https:' || (target.protocol === 'http:' && LOOPBACK.has(target.hostname)))) {
      throw new Error('Use HTTPS or an explicit loopback address, without embedded credentials.')
    }
    if (LOOPBACK.has(target.hostname) && companions.has(target.port)) throw new Error('Cannot relay to the local companion.')
    if (body != null && (typeof body !== 'string' || Buffer.byteLength(body) > LIMIT)) throw new Error('Invalid network payload.')
    const outgoing = new Headers(headers)
    for (const name of outgoing.keys()) {
      if (BLOCKED.test(name)) throw new Error('Unsupported request header.')
    }
    if (!allowed.has(target.origin)) {
      await approve('Allow this service for the current session?', { origin: target.origin }, signal)
      signal.throwIfAborted()
      allowed.add(target.origin)
    }
    const response = await transport(target, {
      method, headers: outgoing, body, signal, credentials: 'omit', redirect: 'error',
    })
    const incoming = {}
    for (const [name, value] of response.headers) {
      if (!['set-cookie', 'set-cookie2'].includes(name)) incoming[name] = value
    }
    // Apply the same cumulative limit before either transport consumes bytes.
    // Cancelling the downstream reader also cancels the upstream HTTP body.
    let bytes = 0
    const bounded = response.body?.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        signal.throwIfAborted()
        bytes += chunk.byteLength
        if (bytes > LIMIT) throw new Error('Network response exceeds 16 MiB.')
        controller.enqueue(chunk)
      },
    }), stream ? undefined : { signal })
    const head = { status: response.status, headers: incoming }
    if (stream) return { head, reader: bounded?.getReader() }
    const decoder = new TextDecoder()
    let text = ''
    if (bounded) {
      for await (const chunk of bounded) text += decoder.decode(chunk, { stream: true })
    }
    return { ...head, body: text + decoder.decode() }
  }
}
