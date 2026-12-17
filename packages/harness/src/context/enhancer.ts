/**
 * opendevv/harness/enhancer.ts
 *
 * Prompt enhancement: one model call turns the request into a brief with acceptance checks; a deterministic
 * template brief is used when the call fails, so a run never blocks on the enhancer.
 */
import { tokens } from './skills';
import { failureKind } from '../../../protocol/src/errors';

/* ───────────── prompt enhancement ───────────── */
const ENHANCER = `You are OpenDevv's prompt enhancer. Rewrite the user's coding request as a precise brief for an autonomous coding agent.
Keep the user's intent and scope. Add only what a senior engineer would treat as table stakes for this kind of work (states, edge cases, accessibility, persistence when it is an app). Never add unrelated features.
Reply with JSON only:
{"title":"3-6 words","goal":"one sentence","enhanced":"the brief, 80-180 words, imperative, concrete","acceptance":["3-6 testable checks"],"stack":"files/tech to use, short","risks":["0-3 short risks"],"keywords":["4-8 search words for skills"]}`;

/** Deterministic brief used when the model call fails or returns something unparseable. */
export function templateBrief(prompt?: any, wsKind?: any) {
  const words = String(prompt).replace(/\s+/g, ' ').trim();
  const title = words
    .split(' ')
    .slice(0, 6)
    .join(' ')
    .replace(/[.,:;]$/, '');
  const cloud = wsKind === 'cloud';
  return {
    title: title || 'Task',
    goal: words.slice(0, 200),
    fallback: true,
    stack: cloud ? 'index.html, style.css, app.js (no build step)' : 'the project\u2019s existing stack',
    enhanced: `${words}\n\nDo the work end to end: explore first, then implement with clear structure and readable names. Handle empty, loading and error states. Keep it keyboard accessible with visible focus. ${cloud ? 'Use plain HTML, CSS and JavaScript loaded by relative paths, and persist user data in localStorage when the app has any.' : 'Follow the conventions already in the repository.'} Verify the result before you finish.`,
    acceptance: [
      'The requested behaviour works end to end',
      'No errors in the console or the build',
      'Empty and error states are handled',
      'Works with keyboard only',
    ],
    risks: [],
    keywords: tokens(words).slice(0, 8),
  };
}

/**
 * One model call: request → brief. `client` is a src/OpenDevv-v0/engine client (builtin, Anthropic, OpenAI-compatible).
 * `onWait` hears each rate-limit pause the client makes (seconds, reason), so the step can show it.
 * @returns {Promise<{ brief: object, usage: { in: number, out: number, estimated: boolean }, ms: number }>}
 */
export async function enhancePrompt(client?: any, prompt?: any, { wsKind, files = [], memories = [], signal, onWait }: any = {}) {
  const t0 = Date.now();
  const ctx = [
    `Workspace: ${wsKind === 'cloud' ? 'buildless browser sandbox (index.html + css + js, live preview)' : wsKind === 'github' ? 'GitHub repository' : 'local project folder'}`,
    files.length ? `Files (${files.length}): ${files.slice(0, 40).join(', ')}` : 'Files: none yet',
    memories.length ? `Project memory:\n${memories.map((m: any) => '- ' + m.text).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const usage = { in: 0, out: 0, estimated: false };
  try {
    // one model call; rate limits and overloads are retried twice (8 s, then 16 s), a reply that is not JSON once
    let brief, lastErr;
    for (let attempt = 0; attempt < 3 && !brief; attempt++) {
      signal?.throwIfAborted();
      try {
        const r = await client.complete({
          system: ENHANCER,
          messages: [{ role: 'user', content: `${ctx}\n\nRequest:\n${prompt}` }],
          max_tokens: 1400,
          signal,
          onWait,
        });
        // A reply that fails validation still consumed tokens. Keep its usage
        // even when a retry succeeds or we eventually use a template brief.
        usage.in += r.usage?.in ?? Math.ceil((ENHANCER.length + ctx.length + prompt.length) / 4);
        usage.out += r.usage?.out ?? Math.ceil(String(r.text || '').length / 4);
        usage.estimated ||= r.usage?.in == null || r.usage?.out == null;
        brief = parseBrief(r.text);
      } catch (e) {
        if (e && (e.name === 'AbortError' || e.aborted)) throw e;
        lastErr = e;
        const msg = String((e && e.message) || e);
        // A 429 the client already paused for and resent (clients/rateLimit.ts) is not retried, nor is what the engine
        // and ask() treat as final: a used-up quota, a 429 asking for more than a minute, any other permanent refusal.
        const busy = failureKind(e) !== 'permanent' && !e?.retried && /rate|429|limit|overload|busy|529|quota/i.test(msg);
        const bad = e instanceof SyntaxError || /enhanced|JSON/i.test(msg);
        if (!busy && !(bad && attempt === 0)) break;
        if (busy && attempt < 2)
          await new Promise((res, rej) => {
            signal?.throwIfAborted();
            const stop = () => {
              clearTimeout(tm);
              rej(Object.assign(new Error('Run stopped by user'), { aborted: true }));
            };
            const tm = setTimeout(() => {
              signal?.removeEventListener('abort', stop);
              res(undefined);
            }, 8000 * (attempt + 1));
            signal?.addEventListener('abort', stop, { once: true });
          });
      }
    }
    if (!brief) throw lastErr || new Error('no brief');
    return { brief, usage, ms: Date.now() - t0 };
  } catch (e) {
    if (signal?.aborted || (e && (e.name === 'AbortError' || e.aborted))) throw e;
    return {
      brief: { ...templateBrief(prompt, wsKind), error: String((e && e.message) || e).slice(0, 160) },
      usage,
      ms: Date.now() - t0,
    };
  }
}

function parseBrief(text?: any) {
  const s = String(text || '');
  const i = s.indexOf('{');
  const j = s.lastIndexOf('}');
  const o = JSON.parse(s.slice(i, j + 1));
  if (!o || !o.enhanced) throw new Error('brief without "enhanced"');
  return {
    title: String(o.title || '').slice(0, 60),
    goal: String(o.goal || '').slice(0, 240),
    enhanced: String(o.enhanced).slice(0, 1600),
    acceptance: (o.acceptance || []).map(String).slice(0, 6),
    stack: String(o.stack || '').slice(0, 120),
    risks: (o.risks || []).map(String).slice(0, 3),
    keywords: (o.keywords || []).map(String).slice(0, 8),
  };
}

/* ───────────── context assembly ───────────── */
/** The prompt the agents receive: the user's words first, then the brief they approved implicitly by sending. */
export function composePrompt(original?: any, brief?: any) {
  if (!brief) return original;
  return `${original}\n\nOpenDevv brief (enhanced from the request above):\n${brief.enhanced}${brief.acceptance && brief.acceptance.length ? `\n\nAcceptance checks:\n${brief.acceptance.map((a: any) => '- ' + a).join('\n')}` : ''}`;
}
