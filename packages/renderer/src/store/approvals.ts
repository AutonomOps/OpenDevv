/**
 * OpenDevv-v0/store/approvals.ts
 *
 * Approval requests from the permission gates, answered with yes, yes-to-all or no (hold to approve). A question from
 * ask_user (kind 'question') takes the same path and is answered with { answer } or skipped with no.
 */
import type { Store } from './Store';
import { uid } from './constants';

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
  holdStart(this: Store, id?: any) {
    this.ui.hold = { id, start: Date.now() };
    const step = () => {
      const h = this.ui.hold;
      if (!h || h.id !== id) return;
      if (Date.now() - h.start >= 1100) {
        this.answer(id, 'yes');
        return;
      }
      this.changed();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  },
  holdEnd(this: Store) {
    if (this.ui.hold) {
      this.ui.hold = null;
      this.changed();
    }
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type ApprovalsMethods = typeof approvalsMethods;
