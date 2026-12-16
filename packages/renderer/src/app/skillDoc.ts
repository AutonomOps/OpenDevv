/**
 * opendevv/app/skillDoc.ts
 *
 * View values for the skill drawer's SKILL.md panel: the composed document as sections of numbered steps,
 * checklists and bullet lists, plus copy and download of the Markdown file.
 */
import type { Skill } from '../../../protocol/src/domain';
import { composeSkill, docStats, toMarkdown } from '../../../skills/src';
import { sourceRepo } from '../../../harness/src/context/skills';
import { download } from '../../../workspaces/src/zip';

/** Dot colour per section kind (steps use the category colour). */
const KIND_DOT = { checks: 'var(--e-green)', list: 'var(--e-text-4)', text: 'var(--e-text-4)' };

export function skillDocView(st: any, so: Skill, color: string) {
  const e = st.eui;
  const doc = composeSkill(so, sourceRepo(so));
  const stats = docStats(doc);
  const md = () => toMarkdown(doc);
  const copied = e.skillCopied === so.id;
  return {
    summary: doc.summary,
    stats: `${stats.steps} steps \u00b7 ${stats.checks} checks \u00b7 about ${stats.tokens.toLocaleString()} tokens`,
    curated: doc.curated,
    facets: doc.facets.map((f) => ({ key: f, label: f })),
    hasFacets: doc.facets.length > 0,
    sections: doc.sections.map((sec) => ({
      key: sec.id,
      title: sec.title,
      count: sec.kind === 'steps' ? `${sec.items.length} steps` : sec.kind === 'checks' ? `${sec.items.length} checks` : '',
      dot: sec.kind === 'steps' ? color : KIND_DOT[sec.kind],
      items: sec.items.map((text, i) => ({
        key: i,
        text,
        mark: sec.kind === 'steps' ? String(i + 1) : sec.kind === 'checks' ? '\u2713' : '\u2022',
        badgeBg: sec.kind === 'steps' ? color + '1F' : sec.kind === 'checks' ? 'var(--e-green-soft)' : 'transparent',
        badgeFg: sec.kind === 'steps' ? color : sec.kind === 'checks' ? 'var(--e-green-ink)' : 'var(--e-text-4)',
      })),
    })),
    copyLabel: copied ? 'Copied' : 'Copy SKILL.md',
    onCopy: async () => {
      try {
        await navigator.clipboard.writeText(md());
        e.skillCopied = so.id;
        st.changed();
        setTimeout(() => {
          if (e.skillCopied === so.id) {
            e.skillCopied = null;
            st.changed();
          }
        }, 1600);
      } catch {
        st.notify('Clipboard is blocked here. Use Download instead.');
      }
    },
    onDownload: () => download(new Blob([md()], { type: 'text/markdown' }), `${so.name || 'skill'}-SKILL.md`),
  };
}
