/**
 * opendevv/harness/engines.ts
 *
 * Setup guides for the hosted route: the six inference engines OpenDevv ranks (personal top 3 by developer adoption,
 * enterprise top 3 by production deployments) and the catch-all for any other OpenAI-compatible server.
 *
 * Sources (checked December 2026, full list in docs/model-integrations.md): Ollama docs (OpenAI compatibility,
 * OLLAMA_ORIGINS, context length), llama.cpp server README, LM Studio server CLI, vLLM OpenAI server and serve args,
 * SGLang server docs, TensorRT-LLM trtllm-serve docs.
 *
 * `{origin}` in a command is replaced with the page's origin when the card renders, so the CORS line the user copies
 * allows exactly this page. The desktop app calls servers from its main process and needs no CORS setting at all.
 */

export interface SetupStep {
  /** What the step does ("Install", "Download a model", "Start the server"). */
  label: string;
  /** The command to copy (one line where possible). */
  cmd: string;
  note?: string;
}

export interface EngineGuide {
  id: string;
  /** Why it ranks where it does (shown under the name). */
  why: string;
  port: number;
  steps: SetupStep[];
  /** How browsers are allowed in (CORS). */
  cors: string;
  /** The command or setting that allows this page, used by the connection test's fix. */
  corsFix: string;
  /** How tool calling is turned on (OpenDevv's agents call tools). */
  tools: string;
  /** How to give the model enough context (OpenDevv's agents want 64K or more). */
  context: string;
  /** Context window in tokens that the setup commands above configure; the connection test can report the real one. */
  window: number;
  auth: string;
  /** Hardware and platform, in a few words. */
  runsOn: string;
  docsUrl: string;
}

export const ENGINES: Record<string, EngineGuide> = {
  ollama: {
    id: 'ollama',
    why: '#1 local runner by developer adoption; most local tools speak to it',
    port: 11434,
    runsOn: 'macOS, Windows, Linux · CPU, Apple Silicon or GPU',
    steps: [
      { label: 'Install', cmd: 'curl -fsSL https://ollama.com/install.sh | sh', note: 'macOS and Windows: download the app from ollama.com.' },
      { label: 'Download a coding model', cmd: 'ollama pull qwen3.8:27b', note: '18 GB, needs 24 to 32 GB of memory. On 16 GB use gpt-oss:20b.' },
      { label: 'Start it for this page, with a 64K context', cmd: 'OLLAMA_ORIGINS="{origin}" OLLAMA_CONTEXT_LENGTH=64000 ollama serve', note: 'Quit the Ollama menu-bar app first so this server owns port 11434.' },
    ],
    cors: 'Ollama only answers browser pages listed in OLLAMA_ORIGINS (localhost origins are allowed by default).',
    corsFix: 'OLLAMA_ORIGINS="{origin}" ollama serve',
    tools: 'Native for models with the "tools" badge in the Ollama library (Qwen3.8, gpt-oss, Gemma 4, Granite 4.2).',
    context: 'The default window follows your VRAM: 4K under 24 GiB, 32K up to 48 GiB, 256K above. Agents need 64K: set OLLAMA_CONTEXT_LENGTH=64000.',
    window: 64000,
    auth: 'No key on a local server. Leave the key empty.',
    docsUrl: 'https://docs.ollama.com/openai',
  },
  llamacpp: {
    id: 'llamacpp',
    why: '#2 · the engine under Ollama, LM Studio and most local apps',
    port: 8080,
    runsOn: 'Everything: CPU, Apple Silicon, CUDA, ROCm, Vulkan',
    steps: [
      { label: 'Install', cmd: 'brew install llama.cpp', note: 'Or a release build from github.com/ggml-org/llama.cpp (Windows: winget install llama.cpp).' },
      { label: 'Download and serve a model, tools on, 64K context', cmd: 'llama-server -hf ggml-org/gpt-oss-20b-GGUF --jinja -c 65536 --port 8080', note: '-hf downloads a GGUF from Hugging Face; -m path/to/model.gguf serves a file you have.' },
    ],
    cors: 'llama-server answers any origin by default.',
    corsFix: 'llama-server … --port 8080   (CORS is open by default; check a proxy in front of it)',
    tools: 'Start with --jinja so the model\u2019s chat template handles tool calls.',
    context: 'Set the window with -c 65536 (more context costs more memory).',
    window: 65536,
    auth: 'Optional: start with --api-key <key> and paste the same key here.',
    docsUrl: 'https://github.com/ggml-org/llama.cpp/tree/master/tools/server',
  },
  lmstudio: {
    id: 'lmstudio',
    why: '#3 · the most popular desktop app for local models',
    port: 1234,
    runsOn: 'macOS (MLX), Windows, Linux · CPU or GPU',
    steps: [
      { label: 'Install', cmd: 'https://lmstudio.ai/download', note: 'Then download a model in the Discover tab, or: lms get openai/gpt-oss-20b' },
      { label: 'Load it with a 64K context', cmd: 'lms load openai/gpt-oss-20b --context-length 65536' },
      { label: 'Start the server with CORS on', cmd: 'lms server start --port 1234 --cors', note: 'Or Developer → Settings → Enable CORS, then Start.' },
    ],
    cors: 'Off by default. Turn on Enable CORS (or start with --cors) so browser pages can call it.',
    corsFix: 'lms server start --port 1234 --cors',
    tools: 'Native through the OpenAI-compatible tools parameter for models that support tool use.',
    context: 'Set Context Length when loading the model (lms load … --context-length 65536).',
    window: 65536,
    auth: 'No key unless you turned on authentication in the server settings.',
    docsUrl: 'https://lmstudio.ai/docs/developer',
  },
  vllm: {
    id: 'vllm',
    why: '#1 enterprise · the industry standard for open-source production serving',
    port: 8000,
    runsOn: 'Linux · NVIDIA or AMD data-centre GPUs',
    steps: [
      { label: 'Install', cmd: 'uv pip install vllm', note: 'Or the vllm/vllm-openai Docker image.' },
      { label: 'Serve a Hugging Face model with tool calls and a 64K window', cmd: 'vllm serve Qwen/Qwen3.8-27B --port 8000 --max-model-len 65536 --enable-auto-tool-choice --tool-call-parser hermes --api-key "$VLLM_API_KEY"', note: 'Pick the tool parser for your model family: hermes (Qwen), llama3_json (Llama), mistral (Mistral).' },
    ],
    cors: 'vLLM answers any origin unless you restrict it with --allowed-origins.',
    corsFix: 'vllm serve <model> --allowed-origins \'["{origin}"]\'',
    tools: 'Add --enable-auto-tool-choice and a --tool-call-parser that matches the model.',
    context: 'Set --max-model-len 65536 (or the model\u2019s full window if the GPU has room).',
    window: 65536,
    auth: 'Start with --api-key and paste the same key here.',
    docsUrl: 'https://docs.vllm.ai/en/latest/serving/openai_compatible_server.html',
  },
  sglang: {
    id: 'sglang',
    why: '#2 enterprise · fastest-growing, built for agents and MoE models',
    port: 30000,
    runsOn: 'Linux · NVIDIA or AMD data-centre GPUs',
    steps: [
      { label: 'Install', cmd: 'uv pip install sglang', note: 'Or the lmsysorg/sglang Docker image.' },
      { label: 'Serve a model with tool calls and a 64K window', cmd: 'python -m sglang.launch_server --model-path Qwen/Qwen3.8-27B --port 30000 --context-length 65536 --tool-call-parser qwen25 --api-key "$SGLANG_API_KEY"', note: 'Newer releases also accept: sglang serve <model> --port 30000. Binds to 127.0.0.1 by default.' },
    ],
    cors: 'The SGLang server sends permissive CORS headers; restrict access with --api-key or your proxy.',
    corsFix: 'python -m sglang.launch_server … --port 30000   (CORS is open; check a proxy in front of it)',
    tools: 'Add --tool-call-parser for the model family (qwen25, llama3, deepseekv3, kimi_k2, glm45 …).',
    context: 'Set --context-length 65536.',
    window: 65536,
    auth: 'Start with --api-key and paste the same key here.',
    docsUrl: 'https://docs.sglang.ai',
  },
  trtllm: {
    id: 'trtllm',
    why: '#3 enterprise · maximum throughput on NVIDIA H100 and B200 fleets',
    port: 8000,
    runsOn: 'Linux · NVIDIA GPUs (container)',
    steps: [
      { label: 'Start the TensorRT-LLM container', cmd: 'docker run --rm -it --gpus all --ipc=host -p 8000:8000 nvcr.io/nvidia/tensorrt-llm/release', note: 'Shared IPC (--ipc=host) avoids worker crashes, per NVIDIA\u2019s install guide.' },
      { label: 'Serve a model', cmd: 'trtllm-serve Qwen/Qwen3.8-27B --host 0.0.0.0 --port 8000', note: 'trtllm-serve has no authentication: keep it on a private network or behind your gateway.' },
    ],
    cors: 'trtllm-serve documents no CORS option. Use the OpenDevv desktop app, or put it behind your gateway and allow this page there.',
    corsFix: 'Desktop app, or a reverse proxy that adds: Access-Control-Allow-Origin: {origin}',
    tools: 'Depends on the model\u2019s chat template. OpenDevv tests it and switches to JSON tool mode when native tool calls are missing.',
    context: 'Set the token budget when you serve (--max_num_tokens) and pick a model built for long context.',
    window: 65536,
    auth: 'None by default. If your gateway adds a key, paste it here.',
    docsUrl: 'https://nvidia.github.io/TensorRT-LLM/commands/trtllm-serve/trtllm-serve.html',
  },
  custom: {
    id: 'custom',
    why: 'Anything that speaks /v1/chat/completions',
    port: 0,
    runsOn: 'Wherever your server runs',
    steps: [
      { label: 'Common base URLs', cmd: 'TGI http://localhost:8080/v1 · LocalAI http://localhost:8080/v1 · Jan http://localhost:1337/v1 · LiteLLM http://localhost:4000/v1', note: 'Paste the root that ends in /v1 (OpenDevv adds /chat/completions and /models).' },
    ],
    cors: 'A browser page needs the server to allow its origin; the desktop app does not.',
    corsFix: 'Allow the origin {origin} on the server or its proxy (Access-Control-Allow-Origin).',
    tools: 'OpenDevv tests native tool calls and falls back to JSON tool mode when they are missing.',
    context: 'Give the model at least a 64K window if the server lets you choose.',
    window: 65536,
    auth: 'Paste the bearer key your server or gateway expects, if any.',
    docsUrl: '',
  },
};

/** Replaces {origin} with the page origin (the desktop app's own origin needs no CORS rule, but the text stays valid). */
export const withOrigin = (s: string, origin: string): string => s.split('{origin}').join(origin || 'https://your-opendevv-origin');
