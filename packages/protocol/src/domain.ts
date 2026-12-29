/**
 * types/domain.ts
 *
 * Shared domain types for OpenDevv and the OpenDevv-v0 engine. The runtime modules import these with `import type`,
 * so this file adds nothing to the bundle. It documents the event model that the activity stream, the execution
 * graph, the Gantt lanes and the trace all share.
 */
import type { StdioHost } from '../../harness/src/mcp/stdio';

/* ───────────── engine ───────────── */

/** Every way a run can reach a model. */
export type ProviderId =
  | 'builtin'
  | 'anthropic'
  | 'openai'
  | 'deepseek'
  | 'gemini'
  | 'openrouter'
  | 'claude-code'
  | 'codex'
  // Bring-your-key providers added Dec 2026 (src/opendevv/harness/providers.ts)
  | 'xai'
  | 'moonshot'
  | 'zai'
  | 'minimax'
  | 'qwen'
  | 'mistral'
  | 'together'
  | 'fireworks'
  | 'groq'
  // Coding plan with its own key
  | 'zai-plan'
  // Hosted: the user's own OpenAI-compatible inference server
  | 'ollama'
  | 'llamacpp'
  | 'lmstudio'
  | 'vllm'
  | 'sglang'
  | 'trtllm'
  | 'custom'
  | 'none';
/** Plan is read-only, Ask routes every write through an approval, Auto applies edits (shell and MCP still ask). */
export type Mode = 'plan' | 'ask' | 'auto';
/** How the agents are arranged for a request. Lite is the harness without planner, contract or rubric. */
export type Strategy = 'solo' | 'harness' | 'swarm' | 'lite';
export type NodeState = 'idle' | 'running' | 'waiting' | 'done' | 'failed' | 'skipped';

/** Persisted user settings (localStorage "opendevv-v0.settings"). */
export interface Settings {
  provider: ProviderId;
  apiKey: string;
  model: string;
  customModel?: string;
  baseUrl?: string;
  /** Opt into the Responses API only on the OpenAI connection. */
  openaiResponses?: boolean;
  /** 'json' when the connection test found no native tool calls on the server (clients/openai.ts JSON tool mode). */
  toolMode?: 'native' | 'json';
  /** Context window in tokens, from the connection test (Ollama reports it) or set by hand (context/profile.ts). */
  contextWindow?: number;
  /** Small-model profile (context/profile.ts): 'auto' turns it on for local engines. */
  smallModel?: 'auto' | 'on' | 'off' | boolean;
  /** read_file numbers its lines; unset follows the small-model profile. */
  readLineNumbers?: boolean;
  /** Run the project's verify command after changes (verify/): on unless false. */
  verify?: boolean;
  /** Fix rounds after a failed verify in Solo, 0 to 5 (default 2). Harness and Lite use maxRounds. */
  verifyRounds?: number;
  /** The verify command line; replaces the detected one. The app passes the command saved for the workspace. */
  verifyCommand?: string;
  /** Seconds a verify command may run before it is stopped (default 300). */
  verifyTimeout?: number;
  maxRounds: number;
  threshold: number;
  stepBudget: number;
  ghToken: string;
  accent: string;
  themePref: 'light' | 'dark' | 'system';
  motion: 'full' | 'reduced';
  /** Offer the ask_user tool. Set by the pages that can show its question card. */
  askUser?: boolean;
  [extra: string]: unknown;
}

/** A tool as the model sees it (Anthropic tool schema). */
export interface Tool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  /** MCP servers describe tools with camelCase inputSchema and behaviour hints. */
  inputSchema?: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; [k: string]: unknown };
  /** Reads only: no writes, approvals or preview. Consecutive read-only calls from one response run side by side. */
  readOnly?: boolean;
}
export interface Usage {
  in: number;
  out: number;
}

/** One message in a model conversation. */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string | unknown[];
}

/** An image a tool returns beside its text (view_image): the base64 bytes and their media type. */
export interface ToolImage {
  mime: string;
  data: string;
}

/** A tool result with images. Clients send `text` as the result and the images as image parts where they can. */
export interface ImageReply {
  text: string;
  images: ToolImage[];
}

/** Whether the model may ('auto', the default), must ('required'), must not ('none') call a tool, or must call the
 * named one. */
export type ToolChoice = 'auto' | 'required' | 'none' | { name: string };

/** Request accepted by every model client. */
export interface CompleteRequest {
  system: string;
  messages: ChatMessage[];
  tools?: Tool[];
  max_tokens?: number;
  /** Runs a tool call and returns its result; clients loop until the model stops calling tools. `at` places the call
   * in its model response: calls that share a batch were requested together, and seq is the position among them.
   * An ImageReply carries images; any other object is sent as JSON. */
  onTool?: (tool: Tool, input: Record<string, unknown>, at?: { batch: string; seq: number }) => Promise<string | ImageReply | object>;
  /** Receives intermediate assistant text, so the stream shows thoughts between tool calls. */
  onText?: (text: string) => void;
  /** Holds for the requests until a reply calls a tool, then the model chooses again ('none' holds throughout), so a
   * forced call cannot repeat forever. Sent where the API takes it (Chat Completions, Messages, Responses); a server
   * that refuses it gets the request again without it. Other clients ignore it. */
  tool_choice?: ToolChoice;
  /** Told before a client pauses and resends a step the server refused as rate limited or busy. */
  onWait?: (seconds: number, reason: string) => void;
  /** Told the tokens of the requests answered so far in this call, after each one, so that when a later request fails
   * or the run stops, the caller still counts the requests that were billed. Null once an answer reported no usage:
   * a partial count would understate the call. */
  onUsage?: (usage: Usage | null) => void;
  /** Characters of tool results a request sends whole (harness/src/context/profile.ts toolResultLimit). Clients that
   * run their own tool loop send older results past it as short stubs (clients/stubs.ts); without it, the default
   * window's budget applies. */
  resultBudget?: number;
  signal?: AbortSignal;
}

/** The interface every provider client implements (built-in helper, Anthropic, OpenAI-compatible, CLI runtimes). */
export interface ModelClient {
  kind: ProviderId | string;
  model: string;
  /** Model calls one complete() may make before it returns `exhausted`. */
  maxCalls: number;
  /** Set when test mode had to leave Haiku 5.5 for Haiku 4.5; the engine announces it in the stream. */
  fallbackFrom?: string;
  noThinking?: boolean;
  complete(req: CompleteRequest): Promise<{ text: string; usage: Usage | null; exhausted?: boolean; lastInput?: unknown }>;
}

/** Every event the engine emits. The store turns them into stream blocks, graph node states, lanes and the trace. */
export type EngineEvent = { at?: number; [k: string]: any } & (
  | { type: 'graph'; strategy: Strategy | 'plan'; nodes: [id: string, label: string][] }
  | { type: 'node'; id: string; state: NodeState; sub?: string }
  | { type: 'node-wait'; agent: string; on: boolean }
  | { type: 'phase'; agent: string; title: string; detail?: string }
  | { type: 'thinking'; agent: string; on: boolean }
  | { type: 'text'; agent: string; text: string; interim?: boolean }
  | {
      type: 'tool';
      id: string;
      agent: string;
      name: string;
      input: Record<string, unknown>;
      /** 'failed' marks a call that threw and a call a stopped or failed run left running. Sessions saved before the
       * engine said 'failed' hold 'error' for a call that threw (renderer toolFacts.ts toolFailed reads both). */
      state: 'running' | 'done' | 'failed' | 'rejected';
      output?: string;
      ms?: number;
      diff?: { path: string; before: string | null; after: string | null };
      /** The model response the call came from; calls with the same batch were requested together. */
      batch?: string;
      /** Position of the call within its batch, from 0. */
      seq?: number;
      /** The agent that made the call: its parent node in the execution graph. For a subagent's call, the agent that
       * started the subagent. */
      parent?: string;
      /** For a subagent's call: the id of the subagent call that started it. */
      via?: string;
      /** Structured facts for tool rows and graph labels: what the call names (path, command, url, pattern, entry), the
       * size of its output (bytes), and what the tool returns beside its text (`{ output, diff, meta }`), such as exit
       * for run_command, lines and total for read_file, matches for grep and search, add and del for edits, server
       * and tool for MCP. The tool's own facts win. */
      meta?: Record<string, unknown>;
    }
  | { type: 'todos'; agent: string; todos: { content: string; status: 'pending' | 'in_progress' | 'completed' }[] }
  | { type: 'usage'; in: number; out: number; calls: number; tools: number; cost: number; estimated: boolean; unpriced?: boolean }
  /** check_preview found `errors` console errors on `entry`. */
  | { type: 'verify'; source?: 'preview'; agent: string; errors: number; entry: string }
  | VerifyEvent
  /** The instruction files a run read, with their sizes (context/instructions.ts InstructionFile). */
  | { type: 'instructions'; files: { path: string; size: number; used: number; note?: 'duplicate' | 'truncated' }[] }
  | { type: string }
);

/**
 * The project's verify command (harness/src/verify): `running` when a round starts, then `passed` or `failed` with the
 * exit, time and a trimmed digest of the failure. `unavailable` when the host cannot run commands (the built-in gates
 * still run), `skipped` when the user declined it. `lesson` is the memory row stored when a failure was fixed.
 */
export interface VerifyEvent {
  type: 'verify';
  source: 'command';
  agent: string;
  state: 'running' | 'passed' | 'failed' | 'unavailable' | 'skipped';
  command: string;
  round?: number;
  rounds?: number;
  /** Exit code, or 'timeout' / 'stopped' when the host ended the command. */
  exit?: number | 'timeout' | 'stopped' | null;
  ms?: number;
  digest?: string;
  reason?: string;
  lesson?: string;
}

/** What a permission gate asks the user, or (kind 'question', from ask_user) a question for the user to answer. */
export interface ApprovalRequest {
  agent: string;
  tool: string;
  path?: string;
  command?: string;
  diff?: { before: string | null; after: string | null };
  kind?: 'question';
  question?: string;
  /** Answers the user can pick; they can also type their own. */
  options?: string[];
  [k: string]: unknown;
}
/** A question is answered with the user's text; 'no' means they skipped it. */
export type ApprovalAnswer = 'yes' | 'all' | 'no' | { answer: string };

/** Thrown when the user stops a run; callers check `aborted` to tell a stop from a failure. */
export type StoppedError = Error & { aborted?: boolean };

/** The subset of the MCP client the engine relies on. */
export interface McpClientLike {
  connect(): Promise<Tool[]>;
  call(name: string, args?: object): Promise<string>;
}
export interface McpServer {
  name: string;
  slug: string;
  client: McpClientLike;
  tools: Tool[];
  [k: string]: unknown;
}

/** The two React functions the stores use; injected by the Design Component so the bundle has no React import. */
export interface ReactLike {
  createRef<T = any>(): { current: T | null };
  createElement(type: any, props?: any, ...children: any[]): any;
  [k: string]: any;
}

/* ───────────── OpenDevv harness ───────────── */

export interface Provider {
  id: string;
  group: 'test' | 'key' | 'sub';
  name: string;
  vendor: string;
  blurb: string;
  mark: string;
  color: string;
  keyHint?: string;
  keyUrl?: string;
  models?: string[];
  defaultModel?: string;
  freeModel?: boolean;
  desktop?: boolean;
  [k: string]: unknown;
}

export interface Skill {
  id: string;
  name: string;
  owner: string;
  category: string;
  desc: string;
  url: string;
  raw: string;
  source: string;
}
export interface SkillMatch {
  skill: Skill;
  score: number;
  category: string;
  why: string[];
}
export interface SkillsCatalog {
  version?: number;
  generatedAt?: string;
  total: number;
  categories: { id: string; label: string; count: number }[];
  skills: Skill[];
  sources: { id: string; repo: string; url: string }[];
}

export type MemoryKind = 'goal' | 'decision' | 'convention' | 'file' | 'outcome' | 'note' | 'lesson';
export interface MemoryItem {
  id: string;
  kind: MemoryKind;
  text: string;
  at: number;
  uses: number;
  source: 'run' | 'you' | string;
}

/** The enhancer's output: the request rewritten as a brief with acceptance checks. */
export interface Brief {
  title: string;
  goal: string;
  enhanced: string;
  acceptance: string[];
  stack: string;
  risks: string[];
  keywords: string[];
  fallback?: boolean;
  error?: string;
}

export interface TurnStep {
  state: NodeState | 'warn' | 'stopped';
  sub?: string;
  ms?: number;
}

export interface WorkflowMatch {
  name: string;
  source: 'built-in' | 'saved';
  why: string[];
  instructions: string;
}

/** The working method of a request (skills/src/methods.ts): the stages its agents go through in order. */
export interface MethodMatch {
  id: string;
  name: string;
  /** The project whose ideas the method follows, and its page. */
  basis: string;
  url: string;
  /** The words of the request that chose it; empty when it is pinned in Settings. */
  why: string;
  pinned: boolean;
  instructions: string;
}

/** The actual section included in the agent request, alongside its length before budgeting. */
export interface ContextSection {
  text: string;
  originalLength: number;
}
export type PreparedContext = Partial<Record<'graph' | 'method' | 'skills' | 'memory' | 'workflow', ContextSection>>;

/** One user request and everything OpenDevv did for it; the graph draws one lane per turn. */
export interface Turn {
  id: string;
  cpId: string;
  at: number;
  text: string;
  mode: Mode;
  strategy: Strategy | 'plan';
  steps: Partial<Record<'enhance' | keyof PreparedContext, TurnStep>>;
  method?: MethodMatch;
  workflow?: WorkflowMatch;
  prepared?: PreparedContext;
  brief: Brief | null;
  skills: {
    id: string;
    name: string;
    owner: string;
    desc: string;
    url: string;
    category: string;
    score: number;
    why: string[];
    loaded: boolean;
  }[];
  memories: Pick<MemoryItem, 'id' | 'kind' | 'text'>[];
  learned?: string[];
  /** OpenDevv-Graph lookup for this request (opendevv-graph/lookup.ts LookupResult), when the graph is on. */
  graphLookup?: any;
  status: string;
  graph: { id: string; label: string; state: NodeState; sub: string }[] | null;
  verdict?: string | null;
  model?: string;
  fallback?: string;
  usage: Usage & { cost: number; estimated: boolean; unpriced?: boolean };
  ms?: number;
  /** Usage reported by the engine run itself (the brief and skills steps are counted in `usage`). */
  runUsage?: (Usage & { cost: number; estimated: boolean; unpriced?: boolean }) | null;
  provider?: string;
}

/* ───────────── desktop bridge (electron/preload.js → window.opendevvNative) ───────────── */

export interface NativeBridge {
  isElectron: boolean;
  platform: string;
  pickFolder(): Promise<string | null>;
  projectId(root: string): Promise<string>;
  scan(root: string): Promise<{ path: string; size: number }[]>;
  readFile(root: string, rel: string): Promise<string>;
  writeFile(root: string, rel: string, text: string): Promise<true>;
  deleteFile(root: string, rel: string): Promise<true>;
  exec(root: string, command: string, requestId?: string): Promise<{ code: number; stdout: string; stderr: string }>;
  /** Files of the project that may match `pattern`, found with ripgrep (runtime/host/search.mjs); null when the host
   * has no rg or rg cannot read the pattern. Absent from hosts older than it. */
  grepFiles?(
    root: string,
    options: { pattern: string; under?: string; ignoreCase?: boolean; skip?: string[] },
  ): Promise<string[] | null>;
  cancel?(requestId: string): Promise<boolean>;
  fetch(
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string; requestId?: string },
  ): Promise<{ status: number; headers: Record<string, string>; body: string }>;
  openStream?(
    url: string,
    init: { method?: string; headers?: Record<string, string>; body?: string; requestId: string },
  ): Promise<{ status: number; headers: Record<string, string>; hasBody: boolean }>;
  readStream?(requestId: string): Promise<Uint8Array | null>;
  opendevv: {
    load(project: string, name: 'memory' | 'context' | 'sessions'): Promise<unknown>;
    save(project: string, name: 'memory' | 'context' | 'sessions', data: unknown): Promise<true>;
    secret: { set(key: string, value: string): Promise<true>; get(key: string): Promise<string> };
  };
  runtime: {
    detect(): Promise<Record<'claude-code' | 'codex', boolean>>;
    run(kind: 'claude-code' | 'codex', o: { prompt: string; root: string; requestId?: string }): Promise<{ ok: boolean; text?: string; error?: string }>;
  };
  /** Local MCP servers over stdio (runtime/host/mcp.mjs). Absent from builds that do not provide them. */
  mcp?: StdioHost;
}

/** Request accepted by the built-in Claude helper (window.claude.complete). */
export interface ClaudeHelperRequest {
  model?: string;
  system?: string;
  max_tokens?: number;
  messages: ChatMessage[];
  tools?: (Tool & { run: (input: any) => Promise<string> })[];
  tool_choice?: unknown;
  thinking?: unknown;
}
