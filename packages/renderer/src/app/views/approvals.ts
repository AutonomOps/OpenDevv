/**
 * opendevv/app/views/approvals.ts
 *
 * Approval cards in the activity stream, on top of the OpenDevv-v0 card. A command card names its request: the same
 * eight characters the desktop app and the companion print in their own prompt for that command, so the operator can
 * match the two before anything runs. A question from ask_user becomes an answer card: its options as buttons, a
 * field for a typed answer, Send and Skip, then the answer once it is given.
 */

/** A question longer than this does not fit the card's one-line title, so the card shows it whole as well. */
const TITLE_CHARS = 70;

/** Typed answers not sent yet, per store and question. They are not saved with the session. */
const drafts = new WeakMap<object, Record<string, string>>();

function questionCard(st: any, b: any, vb: any) {
  const r = b.req;
  const pending = b.state === 'pending';
  const typed = drafts.get(st) || {};
  drafts.set(st, typed);
  const send = (text: string) => {
    const answer = String(text || '').trim();
    if (!answer || b.state !== 'pending') return;
    delete typed[b.id];
    st.answer(b.id, { answer });
  };
  const question = String(r.question || '');
  const options: string[] = Array.isArray(r.options) ? r.options : [];
  Object.assign(vb, {
    isQuestion: true,
    // The answer row replaces the approve and reject buttons.
    pending: false,
    asking: pending,
    isCmd: false,
    hasDiff: false,
    diffRows: [],
    headerLabel: vb.agentLabel + (pending ? ' has a question' : ' asked'),
    title: question,
    questionText: question,
    questionMore: question.length > TITLE_CHARS || question.includes('\n'),
    questionOptions: options.map((label, i) => ({ key: i, label, onPick: () => send(label) })),
    hasQuestionOptions: options.length > 0,
    answerDraft: typed[b.id] || '',
    onAnswerInput: (ev?: any) => {
      typed[b.id] = String(ev?.target?.value ?? '');
      st.changed();
    },
    onAnswerKey: (ev?: any) => {
      if (ev?.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
      ev.preventDefault?.();
      send(typed[b.id] || '');
    },
    onAnswerSend: () => send(typed[b.id] || ''),
    onAnswerSkip: () => {
      if (b.state === 'pending') st.answer(b.id, 'no');
    },
    resolved: !pending,
    resolvedLabel: b.state === 'expired' ? 'Expired' : b.answer ? 'Answered: ' + b.answer : 'Skipped',
    resolvedColor: b.answer ? 'var(--ok-ink)' : 'var(--text-3)',
  });
}

export function approvalCards(st: any, s: any, vblocks: any[]) {
  s.blocks.forEach((b: any, i: number) => {
    const vb = vblocks[i];
    if (b.type !== 'approval' || !vb) return;
    const r = b.req || {};
    if (r.tool === 'run_command' && r.label) vb.title = 'Run a command · ' + r.label;
    if (r.kind === 'question') questionCard(st, b, vb);
  });
}
