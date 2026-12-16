/**
 * opendevv/app/views/memory.ts
 *
 * The Memory page: what OpenDevv remembers about the project, with add, delete and forget-all.
 * Split out of view.ts; reads the shared view context and writes template values onto ctx.out.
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

export function memorySection(ctx: ViewCtx): void {
  const { st, s, e, v, out, page, dark, R } = ctx;
  /* memory page */
  const mem = st.mem;
  out.memWhere = mem ? mem.where : '';
  out.memCount = mem ? mem.items.length : 0;
  out.memItems = mem
    ? mem.items.map((m: any) => ({
        key: m.id,
        kind: (H.MEMORY_KINDS as any)[m.kind] || m.kind,
        text: m.text,
        uses: m.uses ? `used ${m.uses}×` : 'not used yet',
        when: new Date(m.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        source: m.source === 'run' ? 'learned from a run' : 'added by you',
        onDelete: () => {
          mem.remove(m.id);
          st.changed();
        },
      }))
    : [];
  out.memEmpty = out.memCount === 0;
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
