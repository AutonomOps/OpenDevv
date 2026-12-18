/**
 * OpenDevv-v0/engine/toolbelt.ts
 *
 * The tool belt and its permission gates. Plan mode exposes read-only tools; Ask mode routes every write through an
 * approval; Auto mode applies edits but still asks before shell commands and non-read-only MCP tools.
 */
import { tryJSON } from './json';
import { isReadOnlyMcpTool, wrapUntrusted, type McpClient } from './mcp';
import { diffStats } from '../../workspaces/src/diff';
import { normPath } from '../../workspaces/src/paths';
import { nativeProject } from '../../workspaces/src/sources';
import { buildPreview, previewViewport } from '../../workspaces/src/preview';
import type { Engine } from './Engine';
import type { ApprovalAnswer } from '../../protocol/src/domain';
import type { CallState } from './loop';
import { checkInput, coerceInput, RepeatGuard } from './tools/validate';
import { graphAgentTools, graphConfig, graphFor, graphSearchHint } from '../../graph/src';
import { applyRename, planRename, renameText } from '../../graph/src/refactor';
import { knowledgeOf } from '../../graph/src/knowledge';
import { hostTools, numberLines, workspaceTools } from './tools';
import { missHint } from './tools/edits';
import { hostRejection, jobTools, startJob } from './tools/jobs';
import { commandOutput, type CommandReply } from './tools/shell';
import { askUserTool } from './tools/ask';
import { loadReport, scriptFailure, scriptReport, takeUnread } from './tools/previewReport';
import { subagentTool } from './tools/subagent';
import { webTools } from './tools/web';
import { fitTools, lineNumbers, type ToolPhase } from './context/profile';
import { unmarked } from '../../providers/src/clients/toolCalls';

/** Engine methods in this group; mixed into Engine.prototype by Engine.ts. */
export const toolbeltMethods = {
  /* ---------------- tools */
  /** @param at where the call came from: its model response (batch, seq) and the model call's state (call) */
  async runTool(this: Engine, agent?: any, tool?: any, input?: any, at: { batch?: string; seq?: number; call?: CallState } = {}) {
    this.checkAbort();
    // A tool can refuse a call before it counts toward the step budget: a subagent past its own limit.
    const refused = tool?.refuse?.();
    if (refused) throw new Error(refused);
    const id = 't' + ++this.toolCount + '_' + Math.random().toString(36).slice(2, 6);
    const t0 = Date.now();
    this.usage.tools++;
    if (at.call) at.call.tools++;
    // Only the calls the budget lets through count as steps, so refused ones cannot use up steps held back for a later
    // phase: the Harness keeps its evaluator's checks and its receipt's write out of the generator's reach.
    const budget = this.s.stepBudget || 80;
    const held = this.held || 0;
    if ((this.steps || 0) >= budget - held) {
      this.budgetHit = true;
      // One notice for each limit reached: a model that calls again after the refusal does not repeat it, and a phase's
      // share ending (the Harness generator's) is not reported as the whole budget.
      if (this.budgetNoted !== budget - held) {
        this.budgetNoted = budget - held;
        const used = this.steps || 0;
        const message = held
          ? `Step budget: this phase's share is used up (${used} of ${budget} tool calls), so the agent was told to wrap up. ${held === 1 ? 'The last one is' : `The last ${held} are`} kept for ${this.heldFor || 'the phases still to come'}.`
          : `Step budget reached (${budget} tool calls). The agent was told to wrap up. Raise it in Settings for longer runs.`;
        this.emit({ type: 'budget', agent, limit: budget, used, held, message });
      }
      throw new Error('Step budget exhausted. Stop calling tools and write your final summary now.');
    }
    this.steps = (this.steps || 0) + 1;
    // The call's place in the execution graph: its model response (one batch per call when the client reports none),
    // its position in that response and the agent that made it. A subagent's calls hang under the call that started it.
    const sub = this.subagents?.[agent];
    const place = { batch: at.batch ?? id, seq: at.seq ?? 0, parent: sub ? sub.parent : agent, ...(sub && { via: sub.call }) };
    this.emit({ type: 'tool', id, agent, name: tool.name, input, state: 'running', ...place });
    const repeats = (this.repeats ||= new RepeatGuard());
    // Near misses such as "5" for a number are repaired first, so they neither fail the check nor count as new calls.
    const ready: any = coerceInput(tool.input_schema, input);
    const key = JSON.stringify([agent, tool.name, ready, this.ws?.revision]);
    try {
      // Refused calls go back to the model through the usual error path: a loop first, then input that does not fit.
      const looping = repeats.before(key, tool.name);
      if (looping) throw Object.assign(new Error(looping), { looping: true });
      const invalid = checkInput(tool.input_schema, ready);
      if (invalid) throw new Error(invalid);
      const res = await tool.run(ready, agent, { id });
      this.checkAbort();
      const out =
        res && typeof res === 'object' && 'output' in res
          ? res
          : { output: typeof res === 'string' ? res : JSON.stringify(res) };
      // Instruction files of the folders this call touched that its conversation has not seen (context/nested.ts).
      const guide = await this.folderInstructions(ready, out, at.call);
      if (at.call) {
        at.call.readChars += String(out.output).length + guide.length;
        at.call.observed.push(
          `${tool.name} ${JSON.stringify(input).slice(0, 200)} → ${unmarked(String(out.output).slice(0, 1200))}`,
        );
      }
      const note = repeats.after(key, String(out.output));
      this.emit({
        type: 'tool',
        id,
        agent,
        name: tool.name,
        input,
        state: 'done',
        // The repeat note is for the model; the card shows the tool's own output, which check_preview's parses as JSON.
        output: String(out.output).slice(0, 4000),
        diff: out.diff,
        meta: out.meta,
        ms: Date.now() - t0,
        ...place,
      });
      // A result stops at 60,000 characters, and a client may cut it there again: instruction files sent with a long
      // result take their room from the output, so they are never cut off. A copy of their marker in the output is
      // replaced, so what a tool returned cannot pose as instruction files.
      const room = guide ? Math.max(0, 60000 - note.length - guide.length) : 60000;
      const text = unmarked(String(out.output).slice(0, room)) + note + guide;
      // Images (view_image, MCP results) go back beside the text; the model client sends them as image parts. The
      // instruction files travel as data too (toolCalls.ts withGuide), so a stub of this result keeps exactly them.
      const extra = guide ? { guide } : null;
      if (out.images?.length) return { text, images: out.images, ...extra };
      return extra ? { text, ...extra } : text;
    } catch (e) {
      if (e.aborted || this.signal.aborted) throw e;
      if (!e.looping && e instanceof Error) e.message = unmarked(e.message) + repeats.after(key, e.message);
      this.emit({
        type: 'tool',
        id,
        agent,
        name: tool.name,
        input,
        state: e.rejected ? 'rejected' : 'error',
        output: String(e.message || e),
        ms: Date.now() - t0,
        ...place,
      });
      throw e;
    }
  },
  /** Shows a request to the user (an approval, or an ask_user question) and waits for the answer or a stop. */
  async waitForUser(this: Engine, agent?: any, req?: any): Promise<ApprovalAnswer> {
    this.emit({ type: 'node-wait', agent, on: true });
    this.checkAbort();
    let onAbort: () => void;
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => reject(Object.assign(new Error('Run stopped by user'), { aborted: true }));
      this.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const ans = await Promise.race([this.approve({ agent, ...req }), cancelled]);
      this.checkAbort();
      return ans;
    } finally {
      this.signal.removeEventListener('abort', onAbort!);
      this.emit({ type: 'node-wait', agent, on: false });
    }
  },
  async gate(this: Engine, agent?: any, req?: any) {
    this.checkAbort();
    if (this.mode === 'plan') throw new Error('Plan mode is read-only. Describe the change in your plan instead.');
    const command = req.tool === 'run_command' || req.tool === 'mcp';
    if (this.mode === 'auto' && !command) return;
    if (this.approveAll && !command) return;
    const ans = await this.waitForUser(agent, req);
    if (ans === 'all' && !command) this.approveAll = true;
    if (ans !== 'yes' && ans !== 'all')
      throw Object.assign(
        new Error('The user rejected this change. Do not retry it as-is; adjust the approach or explain.'),
        { rejected: true },
      );
  },
  /**
   * @param access 'read' | 'write'; @param owns optional file ownership list for swarm workers
   * @param phase the small-model profile's phase; read access explores, QA verifies, write access edits
   */
  tools(this: Engine, access = 'write', { owns = null, qa = false, phase }: { owns?: any; qa?: boolean; phase?: ToolPhase } = {}) {
    const ws = this.ws;
    const self = this;
    // Opt-in line numbers ("  12│text") let a model address lines and hunks exactly; the small-model profile turns them on.
    const numbered = lineNumbers(this.s);
    const guard = (p?: any) => {
      if (!owns) return;
      const ok = owns.some((o: any) => p === normPath(o) || p.startsWith(normPath(o) + '/'));
      if (!ok) throw new Error(`Ownership violation: ${p} belongs to another worker. You own: ${owns.join(', ')}`);
    };
    const T = [];
    T.push({
      name: 'list_files',
      readOnly: true,
      description: 'List workspace files (optionally under a directory prefix). Returns one path per line with sizes.',
      input_schema: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Directory prefix, e.g. "src". Omit for all files.' } },
      },
      run: async ({ path }: any) => {
        const pre = normPath(path || '');
        const f = ws.list().filter((x) => !pre || x.path === pre || x.path.startsWith(pre + '/'));
        return f.length
          ? f
              .slice(0, 500)
              .map((x) => `${x.path}  ${x.size}b`)
              .join('\n') + (f.length > 500 ? `\n… ${f.length - 500} more` : '')
          : 'No files' + (pre ? ' under ' + pre : '');
      },
    });
    T.push({
      name: 'read_file',
      readOnly: true,
      description:
        'Read a text file. Use offset/limit (line numbers, 1-based) for big files.' +
        (numbered ? ' Each line starts with its number and "│", which are not part of the file.' : ''),
      input_schema: {
        type: 'object',
        properties: { path: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } },
        required: ['path'],
      },
      run: async ({ path, offset, limit }: any) => {
        // fresh: a live folder returns the version on disk, picking up edits made outside OpenDevv.
        const text = await ws.read(path, { fresh: true });
        const lines = text.split('\n');
        const a = Math.max(1, offset || 1);
        const b = Math.min(lines.length, a - 1 + (limit || 1500));
        const body = numbered ? numberLines(lines.slice(a - 1, b), a) : lines.slice(a - 1, b).join('\n');
        return b < lines.length || a > 1 ? `${body}\n\n[lines ${a}-${b} of ${lines.length}]` : body;
      },
    });
    T.push({
      name: 'search',
      readOnly: true,
      description:
        'Search file contents with a JavaScript regular expression (case-insensitive). Returns path:line: text matches.',
      input_schema: {
        type: 'object',
        properties: { pattern: { type: 'string' }, path: { type: 'string', description: 'Optional directory prefix' } },
        required: ['pattern'],
      },
      run: async ({ pattern, path }: any) => {
        let re;
        try {
          re = new RegExp(pattern, 'i');
        } catch {
          re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        }
        const pre = normPath(path || '');
        const out = [];
        let scanned = 0;
        // The path is a folder boundary: "src" searches src/ but not src2/.
        const files = ws.list().filter((x) => (!pre || x.path === pre || x.path.startsWith(pre + '/')) && x.size < 200000);
        const limit = ws.kind === 'github' ? 60 : 400;
        for (const f of files.slice(0, limit)) {
          if (re.test(f.path)) out.push(`${f.path}: (path match)`);
          let t;
          try {
            t = await ws.read(f.path);
          } catch {
            continue;
          }
          scanned++;
          t.split('\n').forEach((l: any, i: any) => {
            if (out.length < 120 && re.test(l)) out.push(`${f.path}:${i + 1}: ${l.trim().slice(0, 160)}`);
          });
          if (out.length >= 120) break;
        }
        return (
          (out.join('\n') || 'No matches') +
          (files.length > limit ? `\n[searched ${scanned} of ${files.length} files]` : '')
        );
      },
    });
    T.push({
      name: 'update_todos',
      description: 'Replace your todo list. Use for multi-step work and keep statuses current.',
      input_schema: {
        type: 'object',
        properties: {
          todos: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                content: { type: 'string' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
              },
              required: ['content', 'status'],
            },
          },
        },
        required: ['todos'],
      },
      run: async ({ todos }: any, agent?: any) => {
        self.todos[agent] = (todos || []).slice(0, 30);
        self.emit({ type: 'todos', agent, todos: self.todos[agent] });
        const open = self.todos[agent].filter((t: any) => t.status !== 'completed').length;
        return `Todos updated · ${open} open`;
      },
    });
    if (this.s.askUser === true) T.push(askUserTool(this));

    T.push(...workspaceTools(this, access, { owns, qa, guard }), ...hostTools(this), subagentTool(this));
    const web = ws.list().some((f) => /\.html?$/i.test(f.path)) || ws.kind === 'cloud';
    if (web && this.preview) {
      // A page that draws the frame at the size a check asks for (onViewport) gives the agent a desktop or phone
      // viewport. Elsewhere, as on the classic pages, the page has the size of the person's preview, and width does nothing.
      const sized = typeof this.preview.onViewport === 'function';
      const reports =
        'Returns console errors/warnings (linked stylesheets, scripts and images missing from the workspace among the errors), the dialogs (alert, confirm, prompt) the page opened while loading, which get the browser\'s answer (confirm false, prompt null), and a DOM snapshot (title, headings, buttons, inputs, visible text, viewport). What the page it replaced reported after your last preview call, such as a dialog a timer opened, comes under "earlier".';
      T.push({
        name: 'check_preview',
        description: sized
          ? `Load an HTML page from the workspace in the live preview, in a 1280×800 desktop viewport unless width asks for another. ${reports} run_in_preview runs in the page at the same viewport.`
          : `Load an HTML page from the workspace in the live preview, at the size the preview has on screen. ${reports} run_in_preview runs in the page it loaded.`,
        input_schema: {
          type: 'object',
          properties: {
            entry: { type: 'string', description: 'HTML file, default index.html' },
            ...(sized ? { width: { type: 'number', description: 'Viewport width in CSS pixels, 320 to 1920. Default 1280 (desktop, 1280×800); use 390 to check the phone layout (390×844).' } } : {}),
          },
        },
        run: async ({ entry, width }: any, agent?: any) => {
          self.checkAbort();
          const revision = ws.revision;
          const built = await buildPreview(ws, entry);
          self.checkAbort();
          if (revision !== ws.revision) throw new Error('Workspace changed while loading the preview. Check it again.');
          if (!built.html) return 'No HTML entry point in this workspace. Review the code by reading files instead.';
          self.emit({ type: 'preview', agent, entry: built.entry, html: built.html, driving: true });
          // What the page in the preview reported after the last report: loading the new page clears it.
          const earlier = takeUnread(self.preview);
          // The agent's viewport, not the size of the person's preview card (workspaces/src/preview.ts DESKTOP_VIEWPORT).
          const res = await self.preview.load(built.html, undefined, revision, previewViewport(width));
          self.checkAbort();
          if (revision !== ws.revision) throw new Error('Workspace changed while loading the preview. Check it again.');
          if (!res.ok) throw new Error((res.error || 'Preview was replaced.') + ' Check it again.');
          // The iframe can also be replaced or the files edited while the
          // snapshot is pending. Only verify a completed, current observation.
          const snap = JSON.parse(String(await self.preview.evaluate('return window.__opendevv.snapshot()', 5000, revision)));
          self.checkAbort();
          if (revision !== ws.revision) throw new Error('Workspace changed while inspecting the preview. Check it again.');
          // The new page's console and dialogs, the snapshot's included; what comes later goes into the next report.
          const page = takeUnread(self.preview);
          const report = loadReport(built.entry, { ok: res.ok, logs: page.logs, dialogs: page.dialogs }, snap, earlier, built.missing);
          self.emit({ type: 'verify', agent, errors: report.errors.length, entry: built.entry });
          return JSON.stringify(report);
        },
      });
      T.push({
        name: 'run_in_preview',
        description:
          'Run an async JavaScript function body inside the loaded preview page and return its result. Helpers: window.__opendevv.click(sel), .type(sel, text), .key(key, sel?), .text(sel?), .all(sel), .exists(sel), .wait(ms), .snapshot(), .answer(...answers). Dialogs never open in the preview. While this script runs, confirm answers true and prompt its default text, unless .answer() queued answers in this script before the action: true or false for confirm, text or null for prompt, or {confirm: false} / {prompt: "text"}. Timers that fire while the script runs count as the script\'s, the page\'s own included, so await .wait(ms) before returning when a click opens a dialog later. Outside a script (page load, timers after it returned, a person\'s clicks) dialogs get the browser\'s answer: confirm false, prompt null. The reply lists the dialogs the script caused under "dialogs" and at most 20 console errors and warnings under "console", and what came after your last preview call but before this script, such as a dialog a timer opened after an earlier script returned, under "earlier". Use `return` to send a value back. Call check_preview first.',
        input_schema: { type: 'object', properties: { script: { type: 'string' } }, required: ['script'] },
        run: async ({ script }: any, agent?: any) => {
          self.checkAbort();
          const revision = ws.revision;
          // A page that draws the frame at the agent's viewport keeps the size check_preview asked for until the live
          // preview reloads the frame with the person's page, at the size of their card: the script would run there.
          if (self.preview.onViewport && !self.preview.viewport)
            throw new Error('The preview shows the live page, not one check_preview loaded. Run check_preview first.');
          // The log keeps its last 300 entries, so a position in it moves; a sequence number does not.
          const mark = self.preview.seq;
          self.emit({ type: 'probe', agent, script });
          let result: unknown;
          try {
            result = await self.preview.evaluate(script, 15000, revision);
          } catch (e) {
            self.checkAbort();
            // A script that throws or times out still shows the dialogs and console lines the page reported.
            throw new Error(scriptFailure(String(e?.message || e), self.preview, mark));
          }
          self.checkAbort();
          if (revision !== ws.revision) throw new Error('Workspace changed while running the preview script. Check it again.');
          return JSON.stringify(scriptReport(tryJSON(result), self.preview, mark));
        },
      });
    }

    if (access === 'write' && !qa) {
      T.push({
        name: 'write_file',
        description: 'Create or overwrite a file with complete content.',
        input_schema: {
          type: 'object',
          properties: { path: { type: 'string' }, content: { type: 'string' } },
          required: ['path', 'content'],
        },
        run: async ({ path, content }: any, agent?: any) => {
          const p = normPath(path);
          guard(p);
          const before = ws.has(p) ? await ws.read(p) : null;
          await self.gate(agent, { tool: 'write_file', path: p, before, after: content });
          self.checkAbort();
          await ws.write(p, content);
          const st = diffStats(before, content);
          return {
            output: `${before == null ? 'Created' : 'Wrote'} ${p} (${content.split('\n').length} lines, +${st.add} −${st.del})`,
            diff: { path: p, before, after: content },
          };
        },
      });
      T.push({
        name: 'edit_file',
        description: 'Replace an exact string in a file. old_string must be unique unless replace_all is true.',
        input_schema: {
          type: 'object',
          properties: {
            path: { type: 'string' },
            old_string: { type: 'string' },
            new_string: { type: 'string' },
            replace_all: { type: 'boolean' },
          },
          required: ['path', 'old_string', 'new_string'],
        },
        run: async ({ path, old_string, new_string, replace_all }: any, agent?: any) => {
          const p = normPath(path);
          guard(p);
          const before = await ws.read(p);
          if (!old_string) throw new Error('old_string is empty. Use write_file to create a file.');
          const count = before.split(old_string).length - 1;
          // The nearest text, numbered as read_file shows it, so the next call can copy it exactly.
          if (!count) throw new Error(`old_string not found in ${p}.\n${missHint(before, old_string)}`);
          if (count > 1 && !replace_all)
            throw new Error(
              `old_string occurs ${count} times in ${p}. Include more surrounding context or set replace_all.`,
            );
          const after = replace_all
            ? before.split(old_string).join(new_string)
            : before.replace(old_string, () => new_string);
          await self.gate(agent, { tool: 'edit_file', path: p, before, after });
          self.checkAbort();
          await ws.write(p, after);
          const st = diffStats(before, after);
          return { output: `Edited ${p} (+${st.add} −${st.del})`, diff: { path: p, before, after } };
        },
      });
      T.push({
        name: 'delete_file',
        description: 'Delete a file.',
        input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
        run: async ({ path }: any, agent?: any) => {
          const p = normPath(path);
          guard(p);
          const before = await ws.read(p).catch(() => '');
          await self.gate(agent, { tool: 'delete_file', path: p, before, after: null });
          self.checkAbort();
          await ws.remove(p);
          return { output: `Deleted ${p}`, diff: { path: p, before, after: null } };
        },
      });
      const project = nativeProject(ws);
      if (project && this.native === project.bridge) {
        T.push({
          name: 'run_command',
          description:
            "Run a shell command in the project folder (desktop app only). Always needs the user's approval. Returns exit code, stdout and stderr; long output comes back as its start and end with the path of a file that holds all of it. A command that runs out of time returns its output so far with exit timeout. For servers, watchers and other long-running commands set background: true, then poll with job_read and stop with job_kill; background jobs stop when the run ends.",
          input_schema: {
            type: 'object',
            properties: {
              command: { type: 'string' },
              background: { type: 'boolean', description: 'Start the command as a background job and return its id at once.' },
            },
            required: ['command'],
          },
          run: async ({ command, background }: any, agent?: any) => {
            const requestId = crypto.randomUUID();
            // The card here and the host's own prompt both ask: the host cannot trust an approval given in this page,
            // and the card keeps the request visible in the run. Both show the same request reference.
            await self.gate(agent, { tool: 'run_command', command, label: 'Request ' + requestId.slice(0, 8) });
            self.checkAbort();
            const cancel = () => { void project.bridge.cancel?.(requestId).catch(() => {}); };
            self.signal.addEventListener('abort', cancel, { once: true });
            let r: CommandReply;
            try {
              if (background === true || background === 'true') return await startJob(self, project, command, requestId);
              r = await project.bridge.exec(project.root, command, requestId);
              self.checkAbort();
            } catch (e) {
              throw hostRejection(e);
            } finally {
              self.signal.removeEventListener('abort', cancel);
              await ws.scan().catch(() => {});
            }
            return commandOutput(r);
          },
        });
      }
      T.push(...jobTools(self, project), ...webTools(self));
    }
    for (const srv of this.mcp) {
      // Run servers come from records.runServers: stable names, per-workspace trust and whether hints count.
      const names = srv.names as Map<string, string> | undefined;
      const trusted = srv.trusted as ((tool: string) => boolean) | undefined;
      for (const t of srv.tools || []) {
        // A read-only hint counts only while the server's hints are trusted. A tool the user trusted in this
        // workspace runs without asking; every other tool asks on each call.
        const ro = isReadOnlyMcpTool(t) && srv.trustHints !== false;
        const skipGate = ro || !!trusted?.(t.name);
        if (access !== 'write' && !ro) continue;
        T.push({
          name: names?.get(t.name) || `mcp__${srv.slug}__${t.name}`.slice(0, 64),
          readOnly: ro,
          description: `[MCP · ${srv.name}] ${t.description || t.name}`.slice(0, 1000),
          input_schema: t.inputSchema || { type: 'object', properties: {} },
          run: async (input?: any, agent?: any) => {
            if (!skipGate)
              await self.gate(agent, {
                tool: 'mcp',
                label: `${srv.name} · ${t.name}`,
                command: JSON.stringify(input).slice(0, 400),
              });
            self.checkAbort();
            try {
              // The server's images go beside its text (mcp/client.ts toolReply); the model client sends what it can.
              const reply = await (srv.client as McpClient).reply(t.name, input, { signal: self.signal });
              return { output: wrapUntrusted(srv.name, t.name, reply.text), images: reply.images };
            } catch (e) {
              // A tool error carries the server's own text, so the model sees it marked the same way.
              if (!e?.toolError) throw e;
              throw Object.assign(new Error(wrapUntrusted(srv.name, t.name, e.message)), { toolError: true });
            }
          },
        });
      }
    }
    // OpenDevv-Graph tools (Settings → OpenDevv-Graph → Give agents graph tools), once the repository is indexed
    const graph = graphConfig.enabled && graphConfig.tools ? graphFor(ws) : null;
    if (graph && graph.status === 'ready') {
      T.push(...graphAgentTools(graph).map((t) => ({ ...t, readOnly: true })));
      // graph_rename: plan by default; apply sends every file through the usual approval first, then writes them all
      if (access === 'write' && !qa)
        T.push({
          name: 'graph_rename',
          description:
            'Rename a function, class, method or component everywhere OpenDevv-Graph sees it: the definition, calls, renders, heritage and imports, plus whole-word references in files that import it. Without apply it returns the plan (every edit as file:line). With apply: true every touched file goes through the usual approval, then all are written and the graph is refreshed. Strings and comments are never changed; refuses names that already exist.',
          input_schema: { type: 'object', properties: { symbol: { type: 'string' }, new_name: { type: 'string' }, apply: { type: 'boolean' } }, required: ['symbol', 'new_name'] },
          run: async (input: any, agent?: any) => {
            const { symbol, new_name } = input;
            const apply = Object.hasOwn(input, 'apply') ? input.apply : false;
            if (typeof apply !== 'boolean') throw new Error('graph_rename: apply must be a boolean.');
            const plan = await planRename(graph, (p) => ws.read(p), String(symbol || ''), String(new_name || ''), { texts: knowledgeOf(graph)?.texts });
            if (!apply || !plan.ok) return { output: renameText(plan) + (plan.ok ? '\nCall graph_rename again with apply: true to write it.' : '') };
            // approvals first (nothing is written if one is refused), file by file with the exact new text
            for (const f of plan.files) {
              guard(f);
              const before = await ws.read(f);
              const ls = before.split('\n');
              for (const e of plan.edits) if (e.file === f && ls[e.line - 1] === e.before) ls[e.line - 1] = e.after;
              await self.gate(agent, { tool: 'graph_rename', path: f, before, after: ls.join('\n') });
            }
            const r = await applyRename(plan, { read: (p) => ws.read(p), write: (p, t) => ws.write(p, t) }, self.signal);
            self.checkAbort();
            if (r.status === 'applied') await graph.refresh(ws, r.written).catch(() => {});
            return { output: renameText(plan, r) };
          },
        });
      // code graph hook: plain-text searches also get the graph's answer for the same words
      const s = T.find((t: any) => t.name === 'search');
      if (s) {
        const plain = s.run;
        s.run = async (a: any) => (await plain(a)) + graphSearchHint(graph, String((a && a.pattern) || ''));
      }
    }
    // Small-model profile: only the tools this phase needs, with short descriptions (context/profile.ts).
    if (!this.small) return T;
    return fitTools(T, phase || (qa ? 'verify' : access === 'write' ? 'edit' : 'explore'));
  },
};

/** Signatures of these methods, merged into the Engine instance type. */
export type ToolbeltMethods = typeof toolbeltMethods;
