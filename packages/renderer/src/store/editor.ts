import type { Store } from './Store';

type Draft = {
  base: string;
  text: string;
  conflict?: string;
  error?: string;
  discard?: boolean;
};

// Keep unsaved source out of persistent storage. Reopening a project in this
// window restores its drafts, but a new access grant must still pass the
// content check below. Display names are never used as identity.
const drafts = new WeakMap<Store, Map<string, Map<string, Draft>>>();

// A textarea always returns LF. Restore raw line endings on save without
// changing the editor's cursor offsets or the live folder encoding policy.
function sourceText({ base, text }: Draft) {
  if (!base.includes('\r') || text === base) return text;
  const ends = base.match(/\r\n?|\n/g)!;
  let index = 0;
  return text.replace(/\r\n?|\n/g, () => ends[index++] ?? ends[0]);
}

export function forgetDrafts(store: Store, id: string) {
  drafts.get(store)?.delete(id);
}

export function editorValues(st: Store) {
  const ws = st.ws;
  const path = st.ui.openFile;
  if (!ws || !path) return {};
  const draft = drafts.get(st)?.get(ws.id)?.get(path);
  const active = () => !st.disposed && st.ws === ws && st.ui.openFile === path;
  const current = () => active() && drafts.get(st)?.get(ws.id)?.get(path) === draft;
  const busy = () => !!(st.savingFile || st.running || st.restoring || st.ship?.busy);
  const readable = () => st.fileCache.path === path && !st.fileCache.failed && !st.fileCache.text.includes('\0');

  function begin() {
    if (!current() || draft || !readable() || busy()) return;
    const files = drafts.get(st) ?? new Map<string, Map<string, Draft>>();
    const project = files.get(ws!.id) ?? new Map<string, Draft>();
    const base = st.fileCache.text;
    project.set(path, { base, text: base });
    files.set(ws!.id, project);
    drafts.set(st, files);
    st.changed();
  }

  async function save() {
    if (!ws || !draft || !current() || busy() || draft.conflict !== undefined) return;
    const revision = ws.revision;
    st.savingFile = true;
    draft.error = undefined;
    draft.discard = false;
    st.changed();
    try {
      // Ask inside the click gesture. Recheck the owner after every prompt
      // and read, before dispatching a write to the originally selected file.
      if (ws.live && ws.source.ensureAccess && !(await ws.source.ensureAccess(true))) {
        throw new Error('Write access denied. Allow access and try saving again.');
      }
      if (!current()) return;
      const latest = await ws.read(path);
      if (!current()) return;
      if (latest !== draft.base) {
        draft.conflict = latest;
        return;
      }
      if (ws.revision !== revision || st.running || st.restoring || st.ship?.busy) {
        throw new Error('The workspace changed. Review your draft and try again.');
      }
      const text = sourceText(draft);
      await ws.saveDraft(path, text, draft.base);
      drafts.get(st)?.get(ws.id)?.delete(path);
      if (active()) {
        st.fileCache = { path, text };
        st.notify(ws.live ? 'Saved to disk' : ws.kind === 'cloud' ? 'Saved in this sandbox' : 'Saved in Changes');
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'ConflictError' && typeof (error as { disk?: unknown }).disk === 'string') {
        draft.conflict = (error as Error & { disk: string }).disk;
      } else draft.error = error instanceof Error ? error.message : 'Could not save. Your draft is still here.';
    } finally {
      st.savingFile = false;
      if (st.queueWaitingForSave) {
        st.queueWaitingForSave = false;
        const next = st.queue[0];
        if (next?.workspace === ws && next.session === st.session && st.ws === ws) st.drainQueue();
      }
      if (!st.disposed) st.changed();
    }
  }

  return {
    canEditFile: !draft && readable() && !busy(),
    onEditFile: begin,
    editingFile: !!draft,
    viewingFile: !draft,
    editText: draft?.text ?? '',
    editConflict: draft?.conflict !== undefined,
    editLatest: draft?.conflict ?? '',
    editStatus: draft?.error || (draft?.conflict !== undefined ? 'File changed. Compare the current version below and merge into your draft.' :
      ws.live ? 'Save writes to disk.' : ws.kind === 'cloud' ? 'Save in this sandbox.' : 'Save in Changes. The original stays untouched.'),
    editLocked: !!st.savingFile,
    editSaveDisabled: busy() || draft?.conflict !== undefined,
    editSaveLabel: st.savingFile ? 'Saving…' : 'Save',
    editDiscardLabel: draft?.discard ? 'Confirm discard' : 'Discard',
    onEditText(event: Event) {
      if (!draft || !current() || st.savingFile) return;
      draft.text = (event.target as HTMLTextAreaElement).value;
      draft.discard = false;
      // A frame-delayed render lets React restore the previous keystroke.
      st.onChange();
    },
    onEditMerge() {
      if (!draft || draft.conflict === undefined || !current() || st.savingFile) return;
      draft.base = draft.conflict;
      draft.conflict = undefined;
      st.changed();
    },
    onEditDiscard() {
      if (!draft || !current() || st.savingFile) return;
      if (sourceText(draft) !== draft.base && !draft.discard) draft.discard = true;
      else {
        drafts.get(st)?.get(ws.id)?.delete(path);
        void st.openFile(path);
      }
      st.changed();
    },
    onEditSave: save,
  };
}
