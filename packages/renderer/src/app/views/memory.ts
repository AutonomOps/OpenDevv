/**
 * opendevv/app/views/memory.ts
 *
 * The Memory page: what OpenDevv remembers about the project, with add, edit in place, keep or dismiss for rows
 * suggested by runs, delete and forget-all. Split out of view.ts; reads the shared view context and writes template
 * values onto ctx.out. It also refreshes the context meter (contextMeter.ts), which this render pass shares.
 */
import { buildView } from '../../classic/buildView';
import { DOCK, PAGES, PROP, ROBOT, STATE, truncate, usd } from '../constants';
import { fmtMs, graphModel, nodeView, toolKind } from '../graph';
import { hoverCard, inspector } from '../inspector';
import { MEMORY_KINDS } from '../../../../harness/src/context/memory';
import { MODEL_LABEL, priceOf, vsOpus } from '../../../../providers/src/pricing';
import { PROVIDERS, providerById } from '../../../../providers/src/providers';
import { fetchOriginalSkill, matchSkills } from '../../../../harness/src/context/skills';
import { skillDocView } from '../skillDoc';
import { extrasView } from '../extras';
import * as H from '../../../../harness/src/context';
import type { ViewCtx } from './ctx';
import { contextMeterSection } from './contextMeter';

export function memorySection(ctx: ViewCtx): void {
  const { st, s, e, v, out, page, dark, R } = ctx;
  // view.ts runs this section on every render; the meter replaces the classic 200K-window value here.
  contextMeterSection(ctx);
  /* memory page */
  const mem = st.mem;
  // One row at a time is edited; e.memEditId names it and e.memEditText holds the draft.
  const stopEditing = () => {
    e.memEditId = '';
    e.memEditText = '';
    st.changed();
  };
  const saveEdit = (id: string) => {
    if (mem) mem.update(id, e.memEditText);
    stopEditing();
  };
  out.memWhere = mem ? mem.where : '';
  out.memCount = mem ? mem.items.length : 0;
  out.memItems = mem
    ? mem.items.map((m: any) => ({
        key: m.id,
        kind: (H.MEMORY_KINDS as any)[m.kind] || m.kind,
        text: m.text,
        uses: m.uses ? `used ${m.uses}×` : 'not used yet',
        when: new Date(m.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        source: m.suggested ? 'suggested by a run' : m.source === 'run' ? 'learned from a run' : 'added by you',
        suggested: !!m.suggested,
        editing: e.memEditId === m.id,
        editText: e.memEditId === m.id ? e.memEditText : '',
        onDelete: () => {
          mem.remove(m.id);
          st.changed();
        },
        onKeep: () => {
          mem.keep(m.id);
          st.changed();
        },
        onDismiss: () => {
          mem.dismiss(m.id);
          st.changed();
        },
        onEdit: () => {
          e.memEditId = m.id;
          e.memEditText = m.text;
          st.changed();
        },
        onEditText: (ev?: any) => {
          e.memEditText = ev.target.value;
          st.changed();
        },
        onEditSave: () => saveEdit(m.id),
        onEditCancel: stopEditing,
        onEditKey: (ev?: any) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            saveEdit(m.id);
          } else if (ev.key === 'Escape') {
            ev.preventDefault();
            ev.stopPropagation();
            stopEditing();
          }
        },
      }))
    : [];
  out.memEmpty = out.memCount === 0;
  out.memSuggested = mem ? mem.items.filter((m: any) => m.suggested).length : 0;
  out.memHasSuggested = out.memSuggested > 0;
  out.memSuggestedText = `${out.memSuggested} ${out.memSuggested === 1 ? 'suggestion' : 'suggestions'} from runs to review`;
  out.memDraft = e.memDraft;
  out.onMemDraft = (ev?: any) => {
    e.memDraft = ev.target.value;
    st.changed();
  };
  out.onMemAdd = () => {
    if (mem && e.memDraft.trim()) {
      mem.add('note', e.memDraft);
      e.memDraft = '';
      st.changed();
    }
  };
  out.onMemKey = (ev?: any) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      out.onMemAdd();
    }
  };
  out.onMemClear = () => {
    if (mem && confirm('Forget everything OpenDevv remembers about this project?')) {
      mem.clear();
      st.changed();
    }
  };
}
