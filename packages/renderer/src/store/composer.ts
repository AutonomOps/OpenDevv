/**
 * OpenDevv-v0/store/composer.ts
 *
 * The composer: slash-command and @file menus, keyboard handling, modes, strategies and the follow-up queue.
 */
import type { Store } from './Store';
import type { Settings } from '../../../protocol/src/domain';
import { COMMANDS } from './constants';
import { mentionBlock, mentionBudget, modelProfile } from '../../../harness/src/context/profile';

/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const composerMethods = {
  /* ------------------------------------------------------------ composer */
  setComposer(this: Store, v?: any) {
    this.composer = v;
    this.ui.menuOff = false;
    this.ui.menuIdx = 0;
    // React restores a controlled textarea at the end of each input event.
    // A frame-delayed update lets the next keystroke overwrite the last one.
    if (!this.disposed) this.onChange();
  },
  menu(this: Store) {
    if (this.ui.menuOff) return null;
    const t = this.composer;
    if (/^\/\S*$/.test(t)) {
      const q = t.slice(1).toLowerCase();
      const items = [
        ...COMMANDS.filter((c) => c.cmd.startsWith(q)),
        ...COMMANDS.filter((c) => q && !c.cmd.startsWith(q) && c.desc.toLowerCase().includes(q)),
      ];
      return items.length ? { kind: 'slash', items } : null;
    }
    const m = t.match(/(?:^|\s)@([\w./-]*)$/);
    if (m && this.ws) {
      const q = m[1].toLowerCase();
      const items = this.ws
        .list()
        .filter((f) => f.path.toLowerCase().includes(q))
        .slice(0, 8)
        .map((f) => ({ path: f.path }));
      return items.length ? { kind: 'mention', items, q: m[1] } : null;
    }
    return null;
  },
  pickMenu(this: Store, i?: any) {
    const m = this.menu();
    if (!m) return;
    const it: { cmd?: string; path?: string } = m.items[Math.max(0, Math.min(i, m.items.length - 1))];
    if (m.kind === 'slash') {
      if (this.savingFile) return this.notify('Wait for the file to finish saving');
      this.composer = '';
      this.changed();
      this.command('/' + it.cmd);
    } else {
      this.composer = this.composer.replace(/@([\w./-]*)$/, '@' + it.path + ' ');
      this.ui.menuOff = true;
      this.changed();
    }
    setTimeout(() => this.inputRef.current && this.inputRef.current.focus(), 0);
  },
  onKeyDown(this: Store, e?: any) {
    const m = this.menu();
    if (m) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.ui.menuIdx = (this.ui.menuIdx + 1) % m.items.length;
        this.changed();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.ui.menuIdx = (this.ui.menuIdx - 1 + m.items.length) % m.items.length;
        this.changed();
        return;
      }
      if (
        e.key === 'Tab' ||
        (e.key === 'Enter' && !e.shiftKey && (m.kind === 'mention' || this.composer.length > 1 || true))
      ) {
        e.preventDefault();
        this.pickMenu(this.ui.menuIdx);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.ui.menuOff = true;
        this.changed();
        return;
      }
    }
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const order = ['plan', 'ask', 'auto'];
      this.setMode(order[(order.indexOf(this.mode) + 1) % 3]);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      this.submitComposer();
    }
  },
  setMode(this: Store, m?: any) {
    this.mode = m;
    this.changed();
  },
  setStrategy(this: Store, s?: any) {
    this.strategy = s;
    this.changed();
  },
  submitComposer(this: Store) {
    if (this.savingFile) return this.notify('Wait for the file to finish saving');
    if (this.restoring) return this.notify('Wait for the restore to finish');
    const t = this.composer.trim();
    if (!t) return;
    this.composer = '';
    this.changed();
    if (t.startsWith('/')) return this.command(t);
    if (this.running) {
      this.enqueue(t);
      this.notify('Queued — runs when the current one finishes');
      this.changed();
      return;
    }
    this.submit(t);
  },
  removeQueued(this: Store, id?: any) {
    this.queue = this.queue.filter((q) => q.id !== id);
    this.changed();
  },
  useExample(this: Store, ex?: any) {
    const starter = `${ex.title}: ${ex.desc}`;
    const input = this.inputRef.current;
    const focus = input?.ownerDocument.activeElement;
    this.composer = starter;
    this.strategy = ex.strategy;
    if (this.mode === 'plan') this.mode = 'ask';
    this.changed();
    setTimeout(() => {
      const el = this.inputRef.current;
      // Selecting text, editing it or moving to another control takes
      // precedence over the starter's deferred focus request.
      if (
        el && el === input && !this.disposed && this.composer === starter &&
        el !== focus && el.ownerDocument.activeElement === focus
      ) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 30);
  },
  async expandMentions(this: Store, text?: any) {
    const ws = this.ws!;
    const generation = this.requestGeneration;
    const paths = [...new Set([...text.matchAll(/(?:^|\s)@([\w./-]+)/g)].map((m) => m[1]))].filter((p) =>
      ws.has(p),
    );
    // Mentioned files share one budget sized to the model's window (six files of 20,000 characters at the default).
    // A file that does not fit is cut with a marker that tells the agent to read the rest with read_file.
    const hooks = this as Store & { runSettings?: () => Settings };
    const budget = mentionBudget(modelProfile(hooks.runSettings ? hooks.runSettings() : this.settings));
    let left = budget.total;
    let ctx = '';
    for (const p of paths.slice(0, 6)) {
      if (this.ws !== ws || this.requestGeneration !== generation) break;
      try {
        const cap = Math.min(budget.perFile, left);
        const block = mentionBlock(p, cap > 0 ? await ws.read(p) : null, cap);
        left -= block.shown;
        ctx += block.text;
      } catch {}
    }
    return { prompt: text + ctx, mentions: paths };
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type ComposerMethods = typeof composerMethods;
