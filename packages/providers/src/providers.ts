/**
 * opendevv/harness/providers.ts
 *
 * Every way OpenDevv can reach a model, grouped into the four routes of the Connect window:
 *
 *   1. test    Optional, operator-funded trial with an authenticated session.
 *   2. key     Bring your API key: frontier labs, open-weight labs and routers / open-model hosts.
 *   3. sub     Subscription: plans the user already pays for. Claude and ChatGPT plans run through their CLIs in
 *              the desktop app; coding plans that hand out an API key (GLM Coding Plan) work anywhere.
 *   4. hosted  Hosted: the user's own inference server. Personal top 3 (Ollama, llama.cpp, LM Studio), enterprise
 *              top 3 (vLLM, SGLang, TensorRT-LLM) and any other OpenAI-compatible server.
 *
 * OpenAI-compatible connections use Chat Completions by default. The OpenAI key route
 * can also use Responses with the same endpoint binding and credential.
 *
 * Prices live in ./pricing.ts (checked against the vendors' pages in December 2026, see docs/model-integrations.md).
 * Setup guides for the hosted engines live in ./engines.ts.
 */

export type ProviderGroup = 'test' | 'key' | 'sub' | 'hosted';
/** The cluster a provider sits in inside its route (columns of the route map, sub-headings of the cards). */
export type ProviderTier = 'test' | 'frontier' | 'open' | 'router' | 'desktop' | 'plan' | 'personal' | 'enterprise' | 'custom';
/** The wire protocol: the built-in helper, Anthropic Messages, OpenAI Chat Completions or a local CLI. */
export type ProviderApi = 'builtin' | 'anthropic' | 'openai' | 'runtime';

export interface Provider {
  id: string;
  group: ProviderGroup;
  tier: ProviderTier;
  name: string;
  vendor: string;
  /** One or two letters for the monogram tile when there is no brand mark. */
  mark: string;
  /** Monogram tile colour. */
  color: string;
  /** Key into window.OPENDEVV_LOGOS (assets/logos/logos.js). */
  logo?: string;
  blurb: string;
  api: ProviderApi;
  /** Default OpenAI-compatible root (the part before /chat/completions). Hosted engines let the user change it. */
  base?: string;
  endpointHint?: string;
  keyHint?: string;
  keyUrl?: string;
  /** Hosted engines: a key is only needed when the server was started with one. */
  keyOptional?: boolean;
  /** Curated models with list prices (ids must match ./pricing.ts). */
  models?: string[];
  defaultModel?: string;
  /** The user may type any model id. */
  freeModel?: boolean;
  /** GET {base}/models lists the models this key or server can use ("Load models"). */
  discover?: boolean;
  /** Needs the OpenDevv desktop app (a CLI on the user's machine). */
  desktop?: boolean;
  /** Hosted: popularity rank inside its tier (1 to 3). */
  rank?: number;
  /** Short tag shown on the card ("Cheapest", "Fastest", "1M context"). */
  tag?: string;
  /** Whether a browser page can call the endpoint directly. 'setup' = the server needs a CORS setting. */
  cors?: 'open' | 'setup' | 'unknown';
  docsUrl?: string;
  /** Placeholder for the model field. */
  modelHint?: string;
}

/* ───────────── 1. test mode ───────────── */
const TEST: Provider[] = [
  {
    id: 'test', group: 'test', tier: 'test', api: 'builtin', name: 'OpenDevv Trial', vendor: 'OpenDevv', mark: 'T', color: '#2F6BFF',
    models: [],
    blurb: 'Check availability and sign in to use a limited trial. Your operator chooses the model and usage limit.',
  },
];

/* ───────────── 2. bring your API key ───────────── */
const KEY: Provider[] = [
  // Frontier labs
  {
    id: 'anthropic', group: 'key', tier: 'frontier', api: 'anthropic', name: 'Anthropic API', vendor: 'Anthropic', mark: 'A', color: '#D97757', logo: 'claude',
    keyHint: 'sk-ant-…', keyUrl: 'https://console.anthropic.com/settings/keys', base: 'https://api.anthropic.com/v1', cors: 'open', discover: true,
    models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'], defaultModel: 'claude-sonnet-5-5',
    blurb: 'Your own key, called directly from your browser or the desktop app. OpenDevv has no server in between.',
  },
  {
    id: 'openai', group: 'key', tier: 'frontier', api: 'openai', name: 'OpenAI API', vendor: 'OpenAI', mark: 'O', color: '#10A37F', logo: 'openai',
    keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys', base: 'https://api.openai.com/v1', cors: 'open', discover: true,
    models: [], freeModel: true, modelHint: 'model id, or Load models',
    blurb: 'Choose the API your model supports. Load models from your account or type the model ID.',
  },
  {
    id: 'gemini', group: 'key', tier: 'frontier', api: 'openai', name: 'Google Gemini', vendor: 'Google AI Studio', mark: 'G', color: '#1A73E8', logo: 'gemini',
    keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey', base: 'https://generativelanguage.googleapis.com/v1beta/openai', cors: 'open', discover: true,
    models: ['gemini-3.8-flash', 'gemini-3.1-pro-preview'], defaultModel: 'gemini-3.8-flash',
    blurb: 'Gemini through its OpenAI-compatible endpoint with your AI Studio key.',
  },
  {
    id: 'xai', group: 'key', tier: 'frontier', api: 'openai', name: 'xAI Grok', vendor: 'xAI', mark: 'X', color: '#111111', logo: 'grok',
    keyHint: 'xai-…', keyUrl: 'https://console.x.ai', base: 'https://api.x.ai/v1', cors: 'unknown', discover: true,
    models: [], freeModel: true, modelHint: 'model id, or Load models',
    blurb: 'Grok models with your xAI key. Load the list your key can use.',
  },
  // Open-weight labs: the cheapest way to run the whole harness
  {
    id: 'deepseek', group: 'key', tier: 'open', api: 'openai', name: 'DeepSeek', vendor: 'DeepSeek', mark: 'D', color: '#4D6BFE', logo: 'deepseek',
    keyHint: 'sk-…', keyUrl: 'https://platform.deepseek.com/api_keys', base: 'https://api.deepseek.com/v1', cors: 'unknown', discover: true, tag: 'Off-peak half price',
    models: ['deepseek-flash', 'deepseek-v4-pro'], defaultModel: 'deepseek-flash',
    blurb: 'A cheap way to run the full harness. Browsers may block the call (CORS); the desktop app always works.',
  },
  {
    id: 'moonshot', group: 'key', tier: 'open', api: 'openai', name: 'Kimi', vendor: 'Moonshot AI', mark: 'K', color: '#1F1F1F', logo: 'kimi',
    keyHint: 'sk-…', keyUrl: 'https://platform.moonshot.ai/console/api-keys', base: 'https://api.moonshot.ai/v1', cors: 'unknown', discover: true, tag: '1M context',
    models: ['kimi-k3.1-pro', 'kimi-k3', 'kimi-k2.6'], defaultModel: 'kimi-k3.1-pro',
    blurb: 'Moonshot\u2019s agentic coding models. K3.1 Pro is a third cheaper than K3; K2.6 is the budget pick.',
  },
  {
    id: 'zai', group: 'key', tier: 'open', api: 'openai', name: 'GLM', vendor: 'Z.ai', mark: 'Z', color: '#2D2D2D', logo: 'zai',
    keyHint: 'your Z.ai key', keyUrl: 'https://z.ai/manage-apikey/apikey-list', base: 'https://api.z.ai/api/paas/v4', cors: 'unknown', discover: true, tag: 'From $0.15 / M',
    models: ['glm-5.3', 'glm-5.3-flashx', 'glm-5.3-flash'], defaultModel: 'glm-5.3',
    blurb: 'Z.ai\u2019s GLM-5.3 family with a 1M context. Flash and FlashX are among the cheapest capable coding models.',
  },
  {
    id: 'minimax', group: 'key', tier: 'open', api: 'openai', name: 'MiniMax', vendor: 'MiniMax', mark: 'M', color: '#E73562', logo: 'minimax',
    keyHint: 'your MiniMax key', keyUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key', base: 'https://api.minimax.io/v1', cors: 'unknown', discover: true, tag: 'Cheapest',
    models: ['MiniMax-M3.1-Flash', 'MiniMax-M3'], defaultModel: 'MiniMax-M3.1-Flash',
    blurb: 'M3.1 Flash costs $0.15 in and $0.60 out per million tokens at any context length.',
  },
  {
    id: 'qwen', group: 'key', tier: 'open', api: 'openai', name: 'Qwen', vendor: 'Alibaba Cloud Model Studio', mark: 'Q', color: '#615CED', logo: 'qwen',
    keyHint: 'sk-…', keyUrl: 'https://modelstudio.console.alibabacloud.com/?tab=playground#/api-key', base: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', cors: 'unknown', discover: true,
    models: [], freeModel: true, modelHint: 'model id, or Load models',
    blurb: 'Qwen models through Model Studio\u2019s OpenAI-compatible mode (international endpoint).',
  },
  {
    id: 'mistral', group: 'key', tier: 'open', api: 'openai', name: 'Mistral', vendor: 'Mistral AI', mark: 'M', color: '#FA520F', logo: 'mistral',
    keyHint: 'your Mistral key', keyUrl: 'https://console.mistral.ai/api-keys', base: 'https://api.mistral.ai/v1', cors: 'unknown', discover: true,
    models: [], freeModel: true, modelHint: 'model id, or Load models',
    blurb: 'Mistral and Codestral models with your La Plateforme key.',
  },
  {
    id: 'azure', group: 'key', tier: 'frontier', api: 'openai', name: 'Azure OpenAI', vendor: 'Microsoft', mark: 'Az', color: '#0067B8',
    endpointHint: 'https://RESOURCE.openai.azure.com/openai/v1', keyHint: 'Azure resource key', freeModel: true, modelHint: 'deployment name',
    blurb: 'Enter your resource endpoint ending in /openai/v1 and the deployment name you created in Azure.',
  },
  {
    id: 'bedrock', group: 'key', tier: 'router', api: 'openai', name: 'Amazon Bedrock', vendor: 'AWS', mark: 'B', color: '#273649',
    base: 'https://bedrock-runtime.us-east-1.amazonaws.com/openai/v1', endpointHint: 'https://bedrock-mantle.REGION.api.aws/v1',
    keyHint: 'Bedrock API key', freeModel: true, modelHint: 'model or inference profile ID',
    blurb: 'Choose a regional Bedrock runtime or Mantle endpoint that supports Chat Completions.',
  },
  {
    id: 'cloudflare', group: 'key', tier: 'router', api: 'openai', name: 'Workers AI', vendor: 'Cloudflare', mark: 'CF', color: '#C45100',
    endpointHint: 'https://api.cloudflare.com/client/v4/accounts/ACCOUNT_ID/ai/v1',
    keyHint: 'Workers AI API token', freeModel: true, modelHint: '@cf/…',
    blurb: 'Use the account endpoint with a scoped Workers AI token and a text generation model.',
  },
  {
    id: 'cerebras', group: 'key', tier: 'router', api: 'openai', name: 'Cerebras', vendor: 'Cerebras Inference', mark: 'Ce', color: '#273649',
    base: 'https://api.cerebras.ai/v1', keyHint: 'Cerebras API key', freeModel: true, discover: true, modelHint: 'model ID',
    blurb: 'Use a model served by Cerebras Inference with your own API key.',
  },
  // Routers and open-model hosts: one key, many open-weight models
  {
    id: 'openrouter', group: 'key', tier: 'router', api: 'openai', name: 'OpenRouter', vendor: 'OpenRouter', mark: 'R', color: '#6467F2', logo: 'openrouter',
    keyHint: 'sk-or-…', keyUrl: 'https://openrouter.ai/keys', base: 'https://openrouter.ai/api/v1', cors: 'open', discover: true,
    models: [], freeModel: true, modelHint: 'e.g. moonshotai/kimi-k3',
    blurb: 'One key for hundreds of models, including Kimi K3, GLM-5.3 and MiniMax. Type a slug from openrouter.ai/models.',
  },
  {
    id: 'together', group: 'key', tier: 'router', api: 'openai', name: 'Together AI', vendor: 'Together', mark: 'T', color: '#0F6FFF',
    keyHint: 'your Together key', keyUrl: 'https://api.together.ai/settings/api-keys', base: 'https://api.together.xyz/v1', cors: 'unknown', discover: true,
    models: [], freeModel: true, modelHint: 'model id, or Load models',
    blurb: 'Open-weight models (Kimi, GLM, DeepSeek, Qwen) served per token on Together\u2019s cloud.',
  },
  {
    id: 'fireworks', group: 'key', tier: 'router', api: 'openai', name: 'Fireworks AI', vendor: 'Fireworks', mark: 'F', color: '#6720FF',
    keyHint: 'fw_…', keyUrl: 'https://fireworks.ai/account/api-keys', base: 'https://api.fireworks.ai/inference/v1', cors: 'unknown', discover: true,
    models: [], freeModel: true, modelHint: 'accounts/fireworks/models/…',
    blurb: 'Fast open-weight inference. Model ids look like accounts/fireworks/models/<name>.',
  },
  {
    id: 'groq', group: 'key', tier: 'router', api: 'openai', name: 'Groq', vendor: 'GroqCloud', mark: 'G', color: '#F55036', logo: 'groq',
    keyHint: 'gsk_…', keyUrl: 'https://console.groq.com/keys', base: 'https://api.groq.com/openai/v1', cors: 'open', discover: true, tag: 'Fastest',
    models: [], freeModel: true, modelHint: 'model id, or Load models',
    blurb: 'Very fast open models on Groq\u2019s LPUs, with a free tier for trying things out.',
  },
];

/* ───────────── 3. subscriptions ───────────── */
const SUB: Provider[] = [
  {
    id: 'claude-code', group: 'sub', tier: 'desktop', api: 'runtime', name: 'Claude subscription', vendor: 'Claude Code', mark: 'C', color: '#D97757', logo: 'claude', desktop: true,
    blurb: 'Pro or Max plan through Claude Code on your machine. You sign in inside Claude Code; OpenDevv never sees the credential.',
  },
  {
    id: 'codex', group: 'sub', tier: 'desktop', api: 'runtime', name: 'ChatGPT subscription', vendor: 'Codex CLI', mark: 'X', color: '#10A37F', logo: 'openai', desktop: true,
    blurb: 'Plus or Pro plan through the Codex CLI on your machine, signed in with ChatGPT.',
  },
  {
    id: 'zai-plan', group: 'sub', tier: 'plan', api: 'openai', name: 'GLM Coding Plan', vendor: 'Z.ai', mark: 'Z', color: '#2D2D2D', logo: 'zai',
    keyHint: 'your Coding Plan key', keyUrl: 'https://z.ai/subscribe', base: 'https://api.z.ai/api/coding/paas/v4', cors: 'unknown', discover: false,
    models: ['glm-5.3', 'glm-5.3-flashx'], defaultModel: 'glm-5.3',
    blurb: 'A monthly plan that includes GLM-5.3 for coding tools. Calls go to Z.ai\u2019s coding endpoint with the plan\u2019s key, in the browser or the desktop app.',
  },
];

/* ───────────── 4. hosted: your own inference server ───────────── */
const HOSTED: Provider[] = [
  // Personal and desktop, ranked by developer adoption
  {
    id: 'ollama', group: 'hosted', tier: 'personal', rank: 1, api: 'openai', name: 'Ollama', vendor: 'Local · port 11434', mark: 'O', color: '#111111', logo: 'ollama',
    base: 'http://localhost:11434/v1', keyOptional: true, freeModel: true, discover: true, cors: 'setup', modelHint: 'e.g. qwen3.8:27b',
    blurb: 'The default way developers run models locally: one-line install, `ollama pull`, and an OpenAI-compatible API on port 11434.',
  },
  {
    id: 'llamacpp', group: 'hosted', tier: 'personal', rank: 2, api: 'openai', name: 'llama.cpp', vendor: 'llama-server · port 8080', mark: 'll', color: '#3B3F46',
    base: 'http://localhost:8080/v1', keyOptional: true, freeModel: true, discover: true, cors: 'open', modelHint: 'the name llama-server reports',
    blurb: 'The C/C++ engine under most local apps. Run llama-server yourself for full control over quantization, KV cache and context.',
  },
  {
    id: 'lmstudio', group: 'hosted', tier: 'personal', rank: 3, api: 'openai', name: 'LM Studio', vendor: 'Desktop app · port 1234', mark: 'LM', color: '#4338CA',
    base: 'http://localhost:1234/v1', keyOptional: true, freeModel: true, discover: true, cors: 'setup', modelHint: 'e.g. openai/gpt-oss-20b',
    blurb: 'A desktop app for downloading models and turning on a local API server with one click (GGUF and Apple MLX).',
  },
  // Enterprise and production, ranked by production deployments
  {
    id: 'vllm', group: 'hosted', tier: 'enterprise', rank: 1, api: 'openai', name: 'vLLM', vendor: 'GPU server · port 8000', mark: 'vL', color: '#E8A33D',
    base: 'http://localhost:8000/v1', keyOptional: true, freeModel: true, discover: true, cors: 'open', modelHint: 'the served model name',
    blurb: 'The open-source standard for production serving on NVIDIA and AMD GPUs: PagedAttention, continuous batching, the broadest model support.',
  },
  {
    id: 'sglang', group: 'hosted', tier: 'enterprise', rank: 2, api: 'openai', name: 'SGLang', vendor: 'GPU server · port 30000', mark: 'SG', color: '#B4532A',
    base: 'http://localhost:30000/v1', keyOptional: true, freeModel: true, discover: true, cors: 'open', modelHint: 'the served model name',
    blurb: 'The fastest-growing challenger to vLLM. RadixAttention reuses the KV cache across agent turns, which suits long multi-step runs and big MoE models.',
  },
  {
    id: 'trtllm', group: 'hosted', tier: 'enterprise', rank: 3, api: 'openai', name: 'TensorRT-LLM', vendor: 'NVIDIA · trtllm-serve · port 8000', mark: 'NV', color: '#5E8E00',
    base: 'http://localhost:8000/v1', keyOptional: true, freeModel: true, discover: true, cors: 'setup', modelHint: 'the model passed to trtllm-serve',
    blurb: 'NVIDIA\u2019s optimised inference library for H100 and B200 fleets. More setup, the highest raw throughput on NVIDIA hardware.',
  },
  // Anything else that speaks OpenAI Chat Completions
  {
    id: 'custom', group: 'hosted', tier: 'custom', api: 'openai', name: 'Any OpenAI-compatible server', vendor: 'TGI, LocalAI, Jan, LiteLLM, gateways', mark: '{}', color: '#475569',
    base: '', keyOptional: true, freeModel: true, discover: true, cors: 'unknown', modelHint: 'model id',
    blurb: 'Hugging Face TGI, LocalAI, Jan, KoboldCpp, a LiteLLM proxy or your company\u2019s gateway. Paste the base URL that ends in /v1.',
  },
];

export const PROVIDERS: Provider[] = [...TEST, ...KEY, ...SUB, ...HOSTED];

export const providerById = (id?: string | null): Provider | null => PROVIDERS.find((p) => p.id === id) || null;

/** The four routes in the order of the Connect window's rail. */
export const ROUTES: { id: ProviderGroup; n: string; title: string; sub: string; blurb: string }[] = [
  { id: 'test', n: '01', title: 'Trial', sub: 'When enabled by your operator', blurb: 'Check availability before sharing any code. You can also connect your own provider.' },
  { id: 'key', n: '02', title: 'Bring your API key', sub: 'Frontier, open-weight and routers', blurb: 'Paste a key from any of these providers. The key stays on this device (the OS keychain in the desktop app) and calls go straight to the provider.' },
  { id: 'sub', n: '03', title: 'Subscription', sub: 'A plan you already pay for', blurb: 'Use a Claude or ChatGPT plan through their CLIs in the desktop app, or a coding plan that comes with its own key.' },
  { id: 'hosted', n: '04', title: 'Hosted', sub: 'Your own inference server', blurb: 'Run the model on your machine or your cluster. OpenDevv talks to any OpenAI-compatible server: pick the engine, start it with the command shown, then Test.' },
];

/** Sub-headings for the tiers inside each route. */
export const TIERS: Record<ProviderTier, { title: string; short: string; sub: string }> = {
  test: { title: 'Try it now', short: 'Built-in', sub: '' },
  frontier: { title: 'Frontier labs', short: 'Frontier', sub: 'Closed models from the big three, plus Grok' },
  open: { title: 'Open-weight labs', short: 'Open-weight', sub: 'The cheapest way to run the whole harness' },
  router: { title: 'Routers and open-model hosts', short: 'Routers', sub: 'One key, many open-weight models' },
  desktop: { title: 'Through the desktop app', short: 'Desktop app', sub: 'The CLI does the work on your machine' },
  plan: { title: 'Coding plans with a key', short: 'Coding plans', sub: 'Works in the browser and the desktop app' },
  personal: { title: 'Personal and desktop · top 3', short: 'Personal', sub: 'Ranked by developer adoption' },
  enterprise: { title: 'Enterprise and production · top 3', short: 'Enterprise', sub: 'Ranked by production deployments' },
  custom: { title: 'Anything else', short: 'Any server', sub: 'Any server that speaks /v1/chat/completions' },
};

/** Whether a provider needs a key before it can connect. */
export const needsKey = (p: Provider): boolean => (p.api === 'openai' || p.api === 'anthropic') && !p.keyOptional;

/** Trims a base URL, drops a trailing slash and a pasted /chat/completions, and adds http:// when missing. */
export function normalizeBase(raw?: string | null): string {
  let b = String(raw || '').trim();
  if (!b) return '';
  if (!/^https?:\/\//i.test(b)) b = (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.)/i.test(b) ? 'http://' : 'https://') + b;
  b = b.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');
  return b;
}

/** True for loopback and private-network hosts (they need CORS, and Chrome asks for local network access). */
export function isLocalBase(base?: string): boolean {
  try {
    const h = new URL(normalizeBase(base)).hostname;
    return /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i.test(h) || h.endsWith('.local');
  } catch {
    return false;
  }
}

/** The persisted connection settings the route resolver reads (OpenDevv's `es`, also read by the Extras pages). */
export interface RouteState {
  openaiResponses?: boolean;
  testMode?: boolean;
  provider?: string;
  keys?: Record<string, string>;
  models?: Record<string, string>;
  bases?: Record<string, string>;
}

/** What a run needs to reach the model: provider id, key, model and base URL. */
export interface Route {
  openaiResponses?: boolean;
  provider: string;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

/**
 * The route for a provider with the current settings, or null when it cannot run yet (missing key, model or base
 * URL, or a desktop-only subscription in the browser). One resolver for the app, the harness and every Extras page.
 */
export function routeFor(p: Provider | null, s: RouteState, hasRuntime: boolean): Route | null {
  if (!p) return null;
  if (p.group === 'test') return { provider: 'builtin', apiKey: '', model: s.models?.test || 'trial' };
  if (p.api === 'runtime') return hasRuntime ? { provider: p.id, apiKey: '', model: p.defaultModel || '' } : null;
  const key = ((s.keys || {})[p.id] || '').trim();
  const model = ((s.models || {})[p.id] || p.defaultModel || '').trim();
  const baseUrl = normalizeBase((s.bases || {})[p.id] || p.base);
  if (!model || !validEndpoint(p, baseUrl)) return null;
  if (needsKey(p) && !key) return null;
  if (p.api === 'openai' && !baseUrl) return null;
  return { provider: p.id, apiKey: key, model, baseUrl: p.api === 'anthropic' ? undefined : baseUrl,
    ...(p.id === 'openai' && s.openaiResponses === true ? { openaiResponses: true } : {}) };
}

/**
 * Extra fetch() options for calls to a base URL. Chrome's Local Network Access lets an https:// page call http://
 * servers on the local network once the user allows it, but only when Chrome knows before DNS resolution that the
 * target is local: private IP literals and .local names are recognised by themselves, any other http:// host (a LAN
 * name such as http://gpu-box:8000) has to be declared with targetAddressSpace: 'local' or it is blocked as mixed
 * content. Loopback (localhost) is never mixed content. Other browsers ignore the option.
 */
export function fetchHints(url?: string): Record<string, any> {
  try {
    if (typeof location === 'undefined' || location.protocol !== 'https:') return {};
    const u = new URL(String(url || ''));
    if (u.protocol !== 'http:') return {};
    const h = u.hostname.replace(/^\[|\]$/g, '');
    if (/^(localhost|127\.\d+\.\d+\.\d+|::1)$/i.test(h) || h.endsWith('.localhost')) return {};
    return { targetAddressSpace: 'local' };
  } catch {
    return {};
  }
}

/** True when calls cost nothing per token: the user's own server (hosted) or a flat-fee plan (subscriptions). */
export function flatRate(id?: string | null): boolean {
  const p = providerById(id);
  return !!p && (p.group === 'hosted' || p.group === 'sub');
}

/** Reject credentials embedded in a URL and keep account keys on their own service. */
export function validEndpoint(provider: Provider, address: string): boolean {
  if (provider.api !== 'openai') return true;
  try {
    const url = new URL(address);
    if (url.username || url.password || url.search || url.hash) return false;
    if (provider.group === 'hosted') return url.protocol === 'https:' || (url.protocol === 'http:' && isLocalBase(address));
    if (url.protocol !== 'https:' || url.port) return false;
    if (provider.id === 'azure') return /^[a-z0-9-]+\.openai\.azure\.com$/.test(url.hostname) && url.pathname === '/openai/v1';
    if (provider.id === 'cloudflare') return url.hostname === 'api.cloudflare.com' && /^\/client\/v4\/accounts\/[a-f0-9]{32}\/ai\/v1$/i.test(url.pathname);
    if (provider.id === 'bedrock') return /^bedrock-runtime\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname) && url.pathname === '/openai/v1'
      || /^bedrock-mantle\.[a-z0-9-]+\.api\.aws$/.test(url.hostname) && url.pathname === '/v1';
    return normalizeBase(provider.base) === address;
  } catch {
    return false;
  }
}
