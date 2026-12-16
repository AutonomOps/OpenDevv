/**
 * opendevv/connect/selftest.ts
 *
 * An in-page self-test for the four connection routes, runnable from the console of OpenDevv.dc.html:
 *
 *   await OpenDevvModules.app.connectSelfTest()        → { passed, failed, results: [{ name, ok, detail }] }
 *
 * It installs a temporary fetch mock that imitates the six hosted engines (each with a different quirk), the
 * OpenAI-compatible clouds and Anthropic, runs the route resolver, the connection doctor and the model client
 * (native tool calls and JSON tool mode) against it, then restores window.fetch. No settings are changed and no
 * real network call is made.
 *
 * Mocked behaviours:
 *   Ollama      :11434  models, native tools, /api/ps reports a 4K window (context warning)
 *   llama.cpp   :8080   models, native tools
 *   LM Studio   :1234   running but CORS off (normal requests fail, no-cors requests pass)
 *   vLLM        :8000   needs a key (401 without), rejects native tools (JSON tool mode)
 *   SGLang      :30000  models, native tools
 *   TensorRT    :8001   nothing listening
 *   custom      :4000   a LiteLLM-style gateway, no /models route (404), chat works
 */
import { makeClient } from '../clients/makeClient';
import { parseToolCall } from '../clients/openai';
import { PROVIDERS, fetchHints, normalizeBase, providerById, routeFor } from '../providers';
import { priceFor } from '../../../harness/src/models';
import { fastModelFor } from '../../../harness/src/enhance';
import { runDoctor } from './doctor';

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

/** The fake servers. Returns a fetch replacement; `log` collects "METHOD url" lines. */
function mockFetch(real: typeof fetch, log: string[]): typeof fetch {
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const m = url.match(/^http:\/\/localhost:(\d+)(\/.*)$/);
    if (!m) {
      if (/api\.moonshot\.ai|api\.z\.ai|api\.minimax\.io/.test(url)) {
        log.push(`${init.method || 'GET'} ${url}`);
        if (url.endsWith('/models')) return J({ data: [{ id: 'kimi-k3.1-pro' }, { id: 'glm-5.3' }, { id: 'MiniMax-M3.1-Flash' }] });
        return J({ choices: [{ message: { role: 'assistant', content: 'OK' } }], usage: { prompt_tokens: 8, completion_tokens: 1 } });
      }
      return real(input as any, init);
    }
    const port = m[1];
    const path = m[2];
    const headers = (init.headers || {}) as Record<string, string>;
    log.push(`${init.method || 'GET'} :${port}${path}${headers.authorization ? ' [auth]' : ''}`);
    const noCors = init.mode === 'no-cors';
    if (port === '8001') throw new TypeError('Failed to fetch');
    if (port === '1234') {
      if (noCors) return new Response('', { status: 200 });
      throw new TypeError('Failed to fetch');
    }
    if (noCors) return new Response('', { status: 200 });
    // :8002 an OpenAI-style model that rejects max_tokens; :8003 a server with a 4K context window.
    if (port === '8002' && path.endsWith('/chat/completions')) {
      const b = JSON.parse(String(init.body || '{}'));
      if ('max_tokens' in b) return J({ error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." } }, 400);
      return J({ choices: [{ message: { role: 'assistant', content: 'OK completion tokens' } }] });
    }
    if (port === '8003' && path.endsWith('/chat/completions')) {
      const b = JSON.parse(String(init.body || '{}'));
      if ((b.max_tokens || 0) > 2100) return J({ error: { message: `This model's maximum context length is 4096 tokens. However, you requested ${2000 + b.max_tokens} tokens (2000 in the messages, ${b.max_tokens} in the completion).` } }, 400);
      return J({ choices: [{ message: { role: 'assistant', content: 'OK shrunk ' + b.max_tokens } }] });
    }
    if (port === '8000' && headers.authorization !== 'Bearer secret') return J({ error: 'Unauthorized' }, 401);
    if (path.endsWith('/api/ps')) return J({ models: [{ name: 'qwen3.8:27b', model: 'qwen3.8:27b', context_length: 4096 }] });
    if (path.endsWith('/models')) {
      if (port === '4000') return J({ detail: 'Not Found' }, 404);
      const ids: Record<string, string[]> = { '11434': ['qwen3.8:27b', 'gpt-oss:20b'], '8080': ['gpt-oss-20b'], '8000': ['Qwen/Qwen3.8-27B'], '30000': ['Qwen/Qwen3.8-27B'] };
      return J({ object: 'list', data: (ids[port] || []).map((id) => ({ id, object: 'model' })) });
    }
    if (path.endsWith('/chat/completions')) {
      const b = JSON.parse(String(init.body || '{}'));
      const msgs = b.messages || [];
      const last = msgs[msgs.length - 1] || {};
      const sys = String((msgs[0] && msgs[0].content) || '');
      if (b.tools && port === '8000') return J({ error: { message: '"auto" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set' } }, 400);
      if (b.tools && last.role !== 'tool')
        return J({ choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: b.tools[0].function.name, arguments: port === '30000' ? {} : '{}' } }] } }], usage: { prompt_tokens: 20, completion_tokens: 5 } });
      if (b.tools) return J({ choices: [{ message: { role: 'assistant', content: 'Native tools done' } }] });
      if (sys.includes('```tool') && !String(last.content || '').startsWith('Result of')) return J({ choices: [{ message: { role: 'assistant', content: '```tool\n{"name":"get_time","input":{}}\n```' } }] });
      if (String(last.content || '').startsWith('Result of')) return J({ choices: [{ message: { role: 'assistant', content: 'JSON tools done' } }] });
      return J({ choices: [{ message: { role: 'assistant', content: 'OK' } }], usage: { prompt_tokens: 9, completion_tokens: 1 } });
    }
    return J({}, 404);
  }) as typeof fetch;
}

export async function connectSelfTest(): Promise<{ passed: number; failed: number; results: Result[]; calls: string[] }> {
  const results: Result[] = [];
  const check = (name: string, ok: boolean, detail = '') => results.push({ name, ok: !!ok, detail });
  const calls: string[] = [];
  const real = window.fetch;
  const native = (window as any).opendevvNative;
  // The desktop bridge would bypass the mock; run the self-test against window.fetch only.
  (window as any).opendevvNative = undefined;
  window.fetch = mockFetch(real.bind(window), calls);
  const origin = location.origin;
  try {
    // 1. Registry and route resolver
    const groups = ['test', 'key', 'sub', 'hosted'];
    check('registry: four routes', groups.every((g) => PROVIDERS.some((p) => p.group === g)), groups.map((g) => `${g}:${PROVIDERS.filter((p) => p.group === g).length}`).join(' '));
    check('registry: hosted top 3 personal', ['ollama', 'llamacpp', 'lmstudio'].every((id, i) => providerById(id)?.rank === i + 1));
    check('registry: hosted top 3 enterprise', ['vllm', 'sglang', 'trtllm'].every((id, i) => providerById(id)?.rank === i + 1));
    check('normalizeBase', normalizeBase('localhost:11434/v1/') === 'http://localhost:11434/v1' && normalizeBase('https://api.x.ai/v1/chat/completions') === 'https://api.x.ai/v1' && normalizeBase('gpu.corp:8000/v1') === 'https://gpu.corp:8000/v1');
    check('route: test mode', routeFor(providerById('test'), {}, false)?.provider === 'builtin');
    check('route: key needs a key', routeFor(providerById('moonshot'), {}, false) === null && !!routeFor(providerById('moonshot'), { keys: { moonshot: 'sk-x' } }, false));
    check('route: hosted needs no key', routeFor(providerById('ollama'), { models: { ollama: 'qwen3.8:27b' } }, false)?.baseUrl === 'http://localhost:11434/v1');
    check('route: custom needs a URL', routeFor(providerById('custom'), { models: { custom: 'm' } }, false) === null && !!routeFor(providerById('custom'), { models: { custom: 'm' }, bases: { custom: 'localhost:4000/v1' } }, false));
    check('route: desktop subscription', routeFor(providerById('claude-code'), {}, false) === null && !!routeFor(providerById('claude-code'), {}, true));
    check('route: GLM Coding Plan', routeFor(providerById('zai-plan'), { keys: { 'zai-plan': 'k' } }, false)?.baseUrl === 'https://api.z.ai/api/coding/paas/v4');
    check('parseToolCall', parseToolCall('```tool\n{"name":"read_file","input":{"path":"a"}}\n```', ['read_file'])?.input.path === 'a' && parseToolCall('Done, no tool.', ['read_file']) === null);

    // 2. Doctor against each mocked engine
    const doc = async (id: string, over: { base?: string; key?: string; model?: string } = {}) => {
      const p = providerById(id)!;
      return runDoctor({ p, base: over.base ?? p.base ?? '', key: over.key ?? '', model: over.model ?? '', origin });
    };
    const st = (r: any, id: string) => (r.checks.find((c: any) => c.id === id) || { state: '-' }).state;
    const o = await doc('ollama');
    check('doctor ollama: ready with context warning', o.ok && o.picked === 'qwen3.8:27b' && st(o, 'tools') === 'ok' && st(o, 'context') === 'warn', o.summary);
    const l = await doc('llamacpp');
    check('doctor llama.cpp: ready', l.ok && st(l, 'tools') === 'ok', l.summary);
    const lm = await doc('lmstudio', { model: 'openai/gpt-oss-20b' });
    check('doctor LM Studio: CORS diagnosed', !lm.ok && lm.checks[0].label.includes('CORS') && String(lm.checks[0].fix).includes('--cors'), lm.checks[0].label);
    const v1 = await doc('vllm', { model: 'Qwen/Qwen3.8-27B' });
    check('doctor vLLM without key: asks for the server key', !v1.ok && /key/i.test(v1.checks[0].detail), v1.checks[0].detail);
    const v2 = await doc('vllm', { key: 'secret', model: 'Qwen/Qwen3.8-27B' });
    check('doctor vLLM with key: JSON tool mode', v2.ok && v2.toolMode === 'json' && st(v2, 'tools') === 'warn', v2.summary);
    const sg = await doc('sglang', { model: 'Qwen/Qwen3.8-27B' });
    check('doctor SGLang: ready (object arguments)', sg.ok && st(sg, 'tools') === 'ok', sg.summary);
    const tr = await doc('trtllm', { base: 'http://localhost:8001/v1', model: 'x' });
    check('doctor TensorRT-LLM down: nothing answered', !tr.ok && /Nothing answered/.test(tr.checks[0].detail), tr.checks[0].label);
    const cu = await doc('custom', { base: 'localhost:4000/v1', model: 'gpt-local' });
    check('doctor custom gateway: no /models but chat works', cu.ok && st(cu, 'reach') === 'warn' && st(cu, 'chat') === 'ok', cu.summary);
    const km = await doc('moonshot', { key: 'sk-test', model: 'kimi-k3.1-pro' });
    check('doctor Kimi key: ready', km.ok && st(km, 'tools') === '-', km.summary);
    const nk = await doc('zai');
    check('doctor GLM without key: asks for it', !nk.ok && /key/i.test(nk.checks[0].detail));

    // 3. Model client: native tools (Ollama, SGLang), JSON tool mode (vLLM), no auth header without a key
    const tools = [{ name: 'get_time', description: 'Returns the time', input_schema: { type: 'object', properties: {} } }];
    let ran = 0;
    const onTool = async () => {
      ran++;
      return '12:00';
    };
    const run = async (s: any) => makeClient({ maxRounds: 3, threshold: 7, ...s }).complete({ system: 'You are a test.', messages: [{ role: 'user', content: 'time?' }], tools, onTool, max_tokens: 64 } as any);
    calls.length = 0;
    const a = await run({ provider: 'ollama', baseUrl: 'http://localhost:11434/v1', apiKey: '', model: 'qwen3.8:27b' });
    check('client ollama: native tool loop', a.text === 'Native tools done' && ran === 1 && !calls.some((c) => c.includes('[auth]')), `${a.text} · tools run ${ran}`);
    const b = await run({ provider: 'vllm', baseUrl: 'http://localhost:8000/v1', apiKey: 'secret', model: 'Qwen/Qwen3.8-27B' });
    check('client vLLM: falls back to JSON tool mode', b.text === 'JSON tools done' && ran === 2, `${b.text} · tools run ${ran}`);
    const c2 = await run({ provider: 'vllm', baseUrl: 'http://localhost:8000/v1', apiKey: 'secret', model: 'Qwen/Qwen3.8-27B', toolMode: 'json' });
    check('client vLLM: remembered JSON tool mode skips the native try', c2.text === 'JSON tools done' && ran === 3);
    const g = await run({ provider: 'sglang', baseUrl: 'http://localhost:30000/v1', apiKey: '', model: 'Qwen/Qwen3.8-27B' });
    check('client SGLang: object arguments', g.text === 'Native tools done' && ran === 4);
    let unreachable = '';
    try {
      await run({ provider: 'trtllm', baseUrl: 'http://localhost:8001/v1', apiKey: '', model: 'x' });
    } catch (e: any) {
      unreachable = String(e.message || e);
    }
    check('client TensorRT-LLM down: readable error', /Could not reach TensorRT-LLM/.test(unreachable), unreachable.slice(0, 90));
    const k = await makeClient({ provider: 'minimax', baseUrl: 'https://api.minimax.io/v1', apiKey: 'k', model: 'MiniMax-M3.1-Flash' }).complete({ system: 's', messages: [{ role: 'user', content: 'hi' }], max_tokens: 16 } as any);
    check('client MiniMax key: plain chat', k.text === 'OK');
    const ask = (base: string, model: string, max: number) => makeClient({ provider: 'custom', baseUrl: base, apiKey: '', model }).complete({ system: 's', messages: [{ role: 'user', content: 'hi' }], max_tokens: max } as any);
    const oc = await ask('http://localhost:8002/v1', 'gpt-x', 64);
    check('client: switches to max_completion_tokens when asked', oc.text === 'OK completion tokens', oc.text);
    const cf = await ask('http://localhost:8003/v1', 'small', 4096);
    check('client: shrinks the output when the context is full', cf.text === 'OK shrunk 2032', cf.text);

    // 4. Pricing, router and network hints
    check('price: hosted free, Kimi priced, unknown not guessed', JSON.stringify(priceFor('qwen3.8:27b', 'ollama')) === '[0,0]' && JSON.stringify(priceFor('kimi-k3.1-pro', 'moonshot')) === '[2,10]' && priceFor('mystery-model', 'openai') === null && JSON.stringify(priceFor('glm-5.3', 'zai-plan')) === '[0,0]');
    check('router: keeps the provider prefix, never routes flat-rate', fastModelFor('anthropic/claude-opus-5-5', 'openrouter') === 'anthropic/claude-sonnet-5-5' && fastModelFor('glm-5.3', 'zai-plan') === '' && fastModelFor('glm-5.3', 'zai') === 'glm-5.3-flashx' && fastModelFor('qwen3.8:27b', 'ollama') === '');
    const https = location.protocol === 'https:';
    check('fetch hints: LAN names declared local (https pages only)', !https || (fetchHints('http://gpu-box:8000/v1').targetAddressSpace === 'local' && !fetchHints('http://localhost:11434/v1').targetAddressSpace && !fetchHints('https://api.x.ai/v1').targetAddressSpace), location.protocol);
  } catch (e: any) {
    check('self-test crashed', false, String((e && e.stack) || e).slice(0, 300));
  } finally {
    window.fetch = real;
    (window as any).opendevvNative = native;
  }
  const failed = results.filter((r) => !r.ok).length;
  return { passed: results.length - failed, failed, results, calls };
}
