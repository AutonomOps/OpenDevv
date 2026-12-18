/**
 * opendevv/app/views/memory.ts
 *
 * The Memory page: what OpenDevv remembers about the project, with add, edit in place, keep or dismiss for rows
 * suggested by runs, delete and forget-all, a filter by kind, and a mark on the rows requests recalled in the current
 * session (the store-free parts are in memoryModel.ts). Split out of view.ts; reads the shared view context and writes
 * template values onto ctx.out. It also refreshes the context meter (contextMeter.ts), which this render pass shares.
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
import {
  ALL,
  RECALLED,
  activeMemoryFilter,
  filterMemories,
  matchesMemoryFilter,
  memoryFilterChips,
  recallBadge,
} from './memoryModel';

/** Template values of a row's recall mark (memoryModel.ts recallBadge); `recalled` is false for an unmarked row. */
const recallMark = (hit?: { count: number; at: number }) => {
  const badge = recallBadge(hit);
  return {
    recalled: !!badge,
    recallLabel: badge ? badge.label : '',
    recallTitle: badge ? badge.title : '',
    recallCount: hit ? String(hit.count) : '',
  };
};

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
  /* kind filter and recall marks */
  const rows: any[] = mem ? mem.items : [];
  const hits = st.recallHits.of(s && s.id);
  const chips = memoryFilterChips(rows, hits);
  // A chosen chip can go (its last row deleted, or a new session recalled nothing yet): the list returns to All and
  // stays there when the chip comes back.
  const filter = (e.memFilter = activeMemoryFilter(e.memFilter, chips));
  out.memHasChips = rows.length > 0;
  out.memChips = chips.map((chip) => {
    const on = chip.id === filter;
    const what = chip.id === RECALLED ? 'Recalled in this session' : chip.label;
    return {
      key: chip.id,
      label: chip.label,
      count: String(chip.count),
      // Read aloud as "Goal, 1 memory" rather than the label and count run together.
      name: `${what}, ${chip.count} ${chip.count === 1 ? 'memory' : 'memories'}`,
      on,
      recalled: chip.id === RECALLED,
      title: chip.id === RECALLED ? 'Memories recalled for requests in this session' : '',
      // Chosen, a chip takes the theme's inverse pair, which reads in light and dark (as on the MCP page).
      bg: on ? 'var(--surface-inverse)' : 'var(--e-card)',
      fg: on ? 'var(--on-inverse)' : 'var(--e-text-2)',
      border: on ? 'transparent' : 'var(--e-line)',
      onClick: () => {
        e.memFilter = chip.id;
        st.changed();
      },
    };
  });
  out.memItems = mem
    ? filterMemories(rows, filter, hits).map((m: any) => ({
        key: m.id,
        kind: (H.MEMORY_KINDS as any)[m.kind] || m.kind,
        text: m.text,
        uses: m.uses ? `used ${m.uses}×` : 'not used yet',
        when: new Date(m.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        source: m.suggested ? 'suggested by a run' : m.source === 'run' ? 'learned from a run' : 'added by you',
        suggested: !!m.suggested,
        ...recallMark(hits.get(m.id)),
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
      const item = mem.add('note', e.memDraft);
      // A filter that would hide the new row returns to All, so the note shows up where it was typed.
      if (item && !matchesMemoryFilter(item, filter, hits)) e.memFilter = ALL;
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
