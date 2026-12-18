/**
 * OpenDevv-v0/store/approvals.ts
 *
 * Approval requests from the permission gates, answered with yes, yes-to-all or no (hold to approve). A question from
 * ask_user (kind 'question') takes the same path and is answered with { answer } or skipped with no.
 */
import type { Store } from './Store';
import { uid } from './constants';

/** How long a command or deletion must be held before it is approved. */
const HOLD_MS = 1100;

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const approvalsMethods = {
  /* ------------------------------------------------------------ approvals */
  requestApproval(this: Store, s?: any, req?: any) {
    return new Promise((resolve) => {
      const id = uid('a_');
      const blk = this.push(s, {
        id,
        type: 'approval',
        agent: req.agent,
        req: {
          tool: req.tool,
          path: req.path,
          before: req.before,
          after: req.after,
          command: req.command,
          label: req.label,
          ...(req.kind === 'question' && { kind: 'question', question: req.question, options: req.options }),
        },
        state: 'pending',
      });
      this.approvals[id] = (ans?: any) => {
        delete this.approvals[id];
        blk.state = ans === 'no' ? 'rejected' : ans === 'all' ? 'approved-all' : 'approved';
        if (ans && typeof ans === 'object') blk.answer = String(ans.answer);
        this.ui.hold = null;
        this.changed();
        resolve(ans);
      };
      this.trace(s, req.agent, 'approval', `${req.tool} ${req.path || req.command || req.question || ''}`);
      if (s.id !== this.activeId)
        this.notify(req.kind === 'question' ? 'A run in another session has a question for you' : 'A run in another session needs your approval');
    });
  },
  answer(this: Store, id?: any, ans?: any) {
    if (!this.session?.blocks.some((b: any) => b.type === 'approval' && b.id === id && b.state === 'pending')) return;
    const fn = this.approvals[id];
    if (fn) fn(ans);
  },
  /** Start holding the approve button. `at` is when the press happened (the pointer event's time), so a press the page
   * handled late still counts from the moment the button went down. */
  holdStart(this: Store, id?: any, at?: number) {
    const start = at ?? Date.now();
    this.ui.hold = { id, start };
    const holding = () => this.ui.hold?.id === id && this.ui.hold?.start === start;
    // Time held approves, not animation frames: a busy or throttled window can stop producing frames, and a hold that
    // waited for one was released without ever being approved. Frames only move the progress bar.
    setTimeout(() => {
      if (holding()) this.answer(id, 'yes');
    }, Math.max(0, start + HOLD_MS - Date.now()));
    const step = () => {
      if (!holding()) return;
      this.changed();
      if (Date.now() - start < HOLD_MS) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  /** Stop holding. A release at least HOLD_MS after the press approves, even when no timer or frame ran in between. */
  holdEnd(this: Store, at?: number) {
    const hold = this.ui.hold;
    if (!hold) return;
    this.ui.hold = null;
    if ((at ?? Date.now()) - hold.start >= HOLD_MS) this.answer(hold.id, 'yes');
    this.changed();
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type ApprovalsMethods = typeof approvalsMethods;
