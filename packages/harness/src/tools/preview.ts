/**
 * OpenDevv-v0/engine/tools/preview.ts
 *
 * check_preview and run_in_preview: load a workspace page in the live preview and run scripts in it. Offered when the
 * workspace has an HTML page (or is a cloud workspace) and the engine has a preview.
 */
import type { Engine } from '../Engine';
import { tryJSON } from '../json';
import { buildPreview, previewViewport } from '../../../workspaces/src/preview';
import { defineTool, type ToolSpec } from '../registry';
import { loadReport, scriptFailure, scriptReport, takeUnread } from './previewReport';

export function previewTools(self: Engine): ToolSpec[] {
  const ws = self.ws;
  const web = ws.list().some((f) => /\.html?$/i.test(f.path)) || ws.kind === 'cloud';
  if (!web || !self.preview) return [];
  // A page that draws the frame at the size a check asks for (onViewport) gives the agent a desktop or phone
  // viewport. Elsewhere, as on the classic pages, the page has the size of the person's preview, and width does nothing.
  const sized = typeof self.preview.onViewport === 'function';
  const reports =
    'Returns console errors/warnings (linked stylesheets, scripts and images missing from the workspace among the errors), the dialogs (alert, confirm, prompt) the page opened while loading, which get the browser\'s answer (confirm false, prompt null), and a DOM snapshot (title, headings, buttons, inputs, visible text, viewport). What the page it replaced reported after your last preview call, such as a dialog a timer opened, comes under "earlier".';
  const check = defineTool({
    name: 'check_preview',
    kind: 'preview',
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
  const script = defineTool({
    name: 'run_in_preview',
    kind: 'preview',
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
  return [check, script];
}
