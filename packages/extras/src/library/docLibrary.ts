/**
 * extras/library/docLibrary.ts
 *
 * Two small Extras pages built on what the Studio tools already store in this browser:
 *   DocLibraryController       "Extras - Document Library.dc.html": every saved run of Blueprint, DocForge, What's
 *                              on Your Mind, CodeWhisper and CodeInsights (their Recent history), searchable across
 *                              title, request and answer, with your own tags, a project filter (Workspaces name)
 *                              and Open (restores the run in its tool), copy and download
 *   TemplateGalleryController  "Extras - Templates.dc.html": every built-in Studio template and your own, with a
 *                              live preview of the text and its [fields], and Use (opens the tool with it filled in)
 */
import { FEATURES, featureById } from '../registry';
import { STUDIOS } from '../studio';
import { loadHistory, copyText, downloadText } from '../state';

const read = <T>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : (v as T); } catch { return d; } };
const TAGS_KEY = 'opendevv.extras.library.tags';
export const LIB_TOOLS = ['blueprint', 'docforge', 'mind', 'whisper', 'insights'];
const chip = (on: boolean) => ({ bg: on ? 'var(--e-accent)' : 'var(--e-card)', fg: on ? 'var(--e-on-accent)' : 'var(--e-text-2)', border: on ? 'var(--e-accent)' : 'var(--e-line)', on });
const pageOf = (tool: string) => (featureById(tool) || FEATURES[0]).file;

interface Entry { key: string; tool: string; id: string; at: number; title: string; input: string; output: string; project: string; action: string }

export class DocLibraryController {
  q = '';
  tool = '';
  tag = '';
  project = new URLSearchParams(location.search).get('project') || '';
  open = '';
  tagDraft = '';
  entries: Entry[] = [];
  constructor(private changed: () => void) { this.reload(); }
  reload(): void {
    this.entries = LIB_TOOLS.flatMap((tool) => loadHistory<any>(tool).map((h) => ({ key: tool + ':' + h.id, tool, id: h.id, at: h.at, title: h.title, input: String((h.data && h.data.input) || ''), output: String((h.data && h.data.output) || ''), project: String((h.data && h.data.project) || ''), action: String((h.data && h.data.action) || '') }))).filter((e) => e.output.trim()).sort((a, b) => b.at - a.at);
  }
  tags(): Record<string, string[]> { return read<Record<string, string[]>>(TAGS_KEY, {}); }
  setTags(key: string, tags: string[]): void { const t = this.tags(); if (tags.length) t[key] = tags; else delete t[key]; try { localStorage.setItem(TAGS_KEY, JSON.stringify(t)); } catch { /* blocked */ } this.changed(); }
  view() {
    const tags = this.tags();
    const words = this.q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = this.entries.filter((e) => (!this.tool || e.tool === this.tool) && (!this.project || e.project === this.project) && (!this.tag || (tags[e.key] || []).includes(this.tag)) && words.every((w) => (e.title + ' ' + e.input + ' ' + e.output + ' ' + (tags[e.key] || []).join(' ')).toLowerCase().includes(w)));
    const allTags = [...new Set(Object.values(tags).flat())].sort();
    const projects = [...new Set(this.entries.map((e) => e.project).filter(Boolean))];
    const snippet = (e: Entry) => { if (!words.length) return e.output.replace(/[#*`>|-]+/g, ' ').replace(/\s+/g, ' ').slice(0, 220); const t = e.output; const i = t.toLowerCase().indexOf(words[0]); return (i > 80 ? '…' : '') + t.slice(Math.max(0, i - 80), i + 160).replace(/[#*`>|]+/g, ' ').replace(/\s+/g, ' ') + '…'; };
    const cur = list.find((e) => e.key === this.open) || null;
    return {
      total: `${this.entries.length} saved documents`, count: `${list.length} shown`, q: this.q,
      onQ: (ev: any) => { this.q = String(ev.target.value || ''); this.changed(); },
      tools: [{ id: '', label: 'All tools' }, ...LIB_TOOLS.map((t) => ({ id: t, label: (featureById(t) || { label: t }).label }))].map((t) => ({ key: t.id || 'all', label: t.label, n: String(t.id ? this.entries.filter((e) => e.tool === t.id).length : this.entries.length), ...chip(this.tool === t.id), onClick: () => { this.tool = t.id; this.changed(); } })),
      hasProjects: projects.length > 0,
      projects: [{ id: '', label: 'Every project' }, ...projects.map((p) => ({ id: p, label: p }))].map((p) => ({ key: p.id || 'all', label: p.label, ...chip(this.project === p.id), onClick: () => { this.project = p.id; this.changed(); } })),
      hasTags: allTags.length > 0,
      tagChips: allTags.map((t) => ({ key: t, label: '#' + t, ...chip(this.tag === t), onClick: () => { this.tag = this.tag === t ? '' : t; this.changed(); } })),
      empty: !list.length, emptyText: this.entries.length ? 'Nothing matches. Try another word or clear the filters.' : 'Documents you write in Blueprint, DocForge, What\'s on Your Mind, CodeWhisper or CodeInsights appear here.',
      items: list.slice(0, 120).map((e) => ({
        key: e.key, title: e.title, tool: (featureById(e.tool) || { label: e.tool }).label, date: new Date(e.at).toLocaleString(), project: e.project, hasProject: !!e.project, words: `${(e.output.match(/\S+/g) || []).length.toLocaleString('en-US')} words`, snippet: snippet(e),
        tags: (tags[e.key] || []).map((t) => ({ key: t, label: '#' + t })), href: `${encodeURI(pageOf(e.tool)).replace(/'/g, '%27')}?restore=${encodeURIComponent(e.id)}`,
        onPreview: () => { this.open = e.key; this.changed(); },
        onCopy: async () => { await copyText(e.output); },
        onDownload: () => downloadText(`${e.tool}-${new Date(e.at).toISOString().slice(0, 10)}.md`, e.output, 'text/markdown'),
      })),
      hasOpen: !!cur, openTitle: cur ? cur.title : '', openText: cur ? cur.output : '', openHref: cur ? `${encodeURI(pageOf(cur.tool)).replace(/'/g, '%27')}?restore=${encodeURIComponent(cur.id)}` : '#',
      openTags: cur ? (tags[cur.key] || []).map((t) => ({ key: t, label: '#' + t, onRemove: () => this.setTags(cur.key, (tags[cur.key] || []).filter((x) => x !== t)) })) : [],
      tagDraft: this.tagDraft, onTagDraft: (ev: any) => { this.tagDraft = String(ev.target.value || ''); this.changed(); },
      onTagAdd: () => { if (!cur || !this.tagDraft.trim()) return; this.setTags(cur.key, [...new Set([...(tags[cur.key] || []), ...this.tagDraft.split(',').map((x) => x.trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '')).filter(Boolean)])]); this.tagDraft = ''; this.changed(); },
      onClose: () => { this.open = ''; this.changed(); },
    };
  }
}

export class TemplateGalleryController {
  q = '';
  tool = '';
  open = '';
  constructor(private changed: () => void) {}
  all() {
    return LIB_TOOLS.concat(['experts']).flatMap((tool) => {
      const cfg = (STUDIOS as Record<string, any>)[tool];
      const builtIn = ((cfg && cfg.templates) || []).map((t: any) => ({ key: tool + ':' + t.id, tool, id: t.id, label: t.label, group: t.group || 'Templates', text: String(t.text || ''), own: false }));
      const own = read<any[]>(`opendevv.extras.${tool}.userTemplates`, []).map((t) => ({ key: tool + ':' + t.id, tool, id: t.id, label: t.label || t.name || 'My template', group: 'My templates', text: String(t.text || ''), own: true }));
      return [...builtIn, ...own];
    });
  }
  view() {
    const all = this.all();
    const words = this.q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = all.filter((t) => (!this.tool || t.tool === this.tool) && words.every((w) => (t.label + ' ' + t.group + ' ' + t.text).toLowerCase().includes(w)));
    const cur = all.find((t) => t.key === this.open) || null;
    const fields = (t: string) => [...new Set([...t.matchAll(/\[([^\]]{2,60})\]/g)].map((m) => m[1]))];
    const href = (t: { tool: string; id: string }) => `${encodeURI(pageOf(t.tool)).replace(/'/g, '%27')}?template=${encodeURIComponent(t.id)}`;
    const tools = [...new Set(all.map((t) => t.tool))];
    return {
      total: `${all.length} templates in ${tools.length} tools`, q: this.q, onQ: (ev: any) => { this.q = String(ev.target.value || ''); this.changed(); },
      tools: [{ id: '', label: 'All tools' }, ...tools.map((t) => ({ id: t, label: (featureById(t) || { label: t }).label }))].map((t) => ({ key: t.id || 'all', label: t.label, n: String(t.id ? all.filter((x) => x.tool === t.id).length : all.length), ...chip(this.tool === t.id), onClick: () => { this.tool = t.id; this.changed(); } })),
      empty: !list.length,
      cards: list.map((t) => ({ key: t.key, label: t.label, group: t.group, tool: (featureById(t.tool) || { label: t.tool }).label, own: t.own, preview: t.text.slice(0, 260) + (t.text.length > 260 ? '…' : ''), fields: fields(t.text).slice(0, 6).map((f) => ({ key: f, label: f })), href: href(t), onOpen: () => { this.open = t.key; this.changed(); } })),
      hasOpen: !!cur, openLabel: cur ? cur.label : '', openTool: cur ? (featureById(cur.tool) || { label: cur.tool }).label : '', openText: cur ? cur.text : '', openFields: cur ? fields(cur.text).map((f) => ({ key: f, label: f })) : [], openHref: cur ? href(cur) : '#',
      onClose: () => { this.open = ''; this.changed(); },
    };
  }
}
