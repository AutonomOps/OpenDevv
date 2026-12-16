/**
 * extras/studio/whisper3.ts
 *
 * studioWhisper3(ctl): CodeWhisper additions of round 16g, merged into ExtrasStudio.dc.html's values.
 *   editor     the code input becomes <OpenDevvCodeEditor> (highlighting, line numbers) for code tools
 *   inline     "Explain line by line": notes per line, shown in the gutter and on hover
 *   sections   answers fold by "## " section (<OpenDevvSections>)
 *   share      copy the explanation as Markdown (code + answer), with a download when the clipboard is blocked
 *   tests      in the OpenDevv desktop app, run your test command in the project folder after applying a change
 */
import type { StudioController } from './controller';
import { askJSON } from '../ai';
import { copyText, downloadText } from '../state';

type AnyObj = any;
interface W3 { notes: Record<string, string>; busy: boolean; cmd: string; out: string; running: boolean }

/** A light language guess for highlighting (the model prompt has its own detector). */
export function guessLang(code: string): string {
  if (/^\s*(def |class \w+(\(.*\))?:|import \w+$|from \w+ import)/m.test(code)) return 'py';
  if (/\bfunc \w*\(|^package \w+/m.test(code)) return 'go';
  if (/\bfn \w+\(|\blet mut\b|impl\b/.test(code)) return 'rs';
  if (/\bpublic (static |final )*(class|void|int|String)\b/.test(code)) return 'java';
  if (/<\?php/.test(code)) return 'php';
  if (/^\s*(SELECT|CREATE TABLE|INSERT INTO)\b/im.test(code)) return 'sql';
  return 'ts';
}

/** Markdown of one explanation: the code, its language and the answer. */
export function explanationMarkdown(code: string, answer: string, action: string, lang: string): string {
  return `# ${action || 'Explanation'}\n\n\`\`\`${lang}\n${code.trim()}\n\`\`\`\n\n${answer.trim()}\n\n_Written with OpenDevv CodeWhisper._\n`;
}

export function studioWhisper3(c: StudioController) {
  const isCode = !!(c.studioCfg as AnyObj).codeInput;
  const x = ((c as AnyObj).__w3 ||= { notes: {}, busy: false, cmd: 'npm test', out: '', running: false }) as W3;
  const ch = () => c.changedNow();
  const lang = guessLang(c.input);
  const native = (window as AnyObj).opendevvNative;
  const project = c.proj.project as AnyObj;
  const root = project && (project.root || project.path || '');
  return {
    codeEditor: isCode, plainEditor: !isCode,
    cwLang: lang, cwNotes: x.notes,
    answerComponent: c.featureId === 'whisper' ? 'OpenDevvSections' : 'OpenDevvMarkdown',
    cwShow: isCode,
    cwHasNotes: Object.keys(x.notes).length > 0, cwNotesCount: `${Object.keys(x.notes).length} lines explained: rest the pointer on a marked line number or line`,
    cwExplainLabel: x.busy ? 'Explaining…' : 'Explain line by line',
    onCwExplainLines: async () => {
      if (x.busy || !c.input.trim()) return;
      x.busy = true; ch();
      try {
        const numbered = c.input.split('\n').slice(0, 400).map((l, i) => `${i + 1}: ${l}`).join('\n');
        const r = await askJSON<{ notes: { line: number; note: string }[] }>({ system: 'You explain code to a developer who is new to it. For the lines that matter (at most 40), say in one plain sentence what the line does and why. Skip blank lines, braces and trivial imports.', prompt: numbered, shape: '{"notes": [{"line": 1, "note": "…"}]}', maxTokens: 2500 });
        x.notes = {};
        (r.data && Array.isArray(r.data.notes) ? r.data.notes : []).forEach((n) => { if (n && n.line > 0 && n.note) x.notes[String(n.line)] = String(n.note).slice(0, 300); });
        c.flash(`${Object.keys(x.notes).length} lines explained`);
      } catch (e) {
        c.flash('Explain line by line failed: ' + String((e as Error).message || e));
      } finally { x.busy = false; ch(); }
    },
    onCwClearNotes: () => { x.notes = {}; ch(); },
    cwCanShare: isCode && !!c.currentText().trim(),
    onCwShareMd: async () => {
      const md = explanationMarkdown(c.input, c.currentText(), (c.studioCfg.actions.find((a) => a.id === c.lastAction) || { label: 'Explanation' }).label, lang);
      if (await copyText(md)) c.flash('Copied as Markdown'); else { downloadText('codewhisper.md', md, 'text/markdown'); c.flash('Clipboard blocked: downloaded instead'); }
    },
    cwDesktop: isCode && !!(native && native.exec),
    cwCmd: x.cmd, onCwCmd: (e: AnyObj) => { x.cmd = String(e.target.value || ''); ch(); },
    cwTestOut: x.out, cwHasTestOut: !!x.out, cwRunLabel: x.running ? 'Running…' : 'Run tests',
    onCwRunTests: async () => {
      if (!native || !native.exec || x.running) return;
      if (!root) return c.flash('Open the project folder in the desktop app first');
      x.running = true; x.out = ''; ch();
      try { const r = await native.exec(root, x.cmd); x.out = String((r && (r.stdout || '') + (r.stderr ? '\n' + r.stderr : '')) || r || '').slice(-6000) + `\n\nexit code ${r && r.code != null ? r.code : '?'}`; }
      catch (e) { x.out = String((e as Error).message || e); }
      finally { x.running = false; ch(); }
    },
  };
}
