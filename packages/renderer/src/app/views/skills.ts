/**
 * opendevv/app/views/skills.ts
 *
 * The Skills page: catalog stats, category colours, ranking preview, pinned skills and the SKILL.md drawer.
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

export function skillsSection(ctx: ViewCtx): void {
  const { st, s, e, v, out, page, dark, R, turns } = ctx;
  /* skills page */
  const SK = window.OPENDEVV_SKILLS;
  out.skillsLoaded = !!SK;
  out.skillsTotal = SK ? SK.total.toLocaleString() : '\u2026';
  // one colour per category, stable across renders (Roveo-style signal palette)
  const PAL = [
    '#2F6BFF',
    '#12B5A5',
    '#F2711C',
    '#E5484D',
    '#18A957',
    '#F5A524',
    '#0EA5E9',
    '#E45FA8',
    '#5B5BF0',
    '#64748B',
    '#0F766E',
    '#B45309',
    '#7C3AED',
    '#DB2777',
    '#0891B2',
    '#65A30D',
    '#9333EA',
    '#475569',
  ];
  const catIdx = SK ? Object.fromEntries(SK.categories.map((c, i) => [c.id, i])) : {};
  const colorOf = (cid?: any) => PAL[(catIdx[cid] || 0) % PAL.length];
  const labelOf = SK ? Object.fromEntries(SK.categories.map((c) => [c.id, c.label])) : {};
  const pinned = st.es.pinnedSkills || [];
  const togglePin = (name?: any) => {
    const p = new Set(st.es.pinnedSkills || []);
    p.has(name) ? p.delete(name) : p.add(name);
    st.setE('pinnedSkills', [...p]);
  };
  const srcCount: Record<string, any> = {};
  if (SK)
    SK.skills.forEach((x) => {
      srcCount[x.source] = (srcCount[x.source] || 0) + 1;
    });
  out.skillSources = SK
    ? SK.sources.map((x) => ({ key: x.id, repo: x.repo, url: x.url, count: (srcCount[x.id] || 0).toLocaleString() }))
    : [];
  out.skillCats = SK
    ? [{ id: 'all', label: 'All skills', count: SK.total }, ...SK.categories].map((c) => {
        const on = e.skillsCat === c.id;
        const col = c.id === 'all' ? 'var(--e-text)' : colorOf(c.id);
        // "All skills" has no category colour. Chosen, it takes the theme's inverse pair, which reads in light and dark.
        const ink = c.id === 'all' ? 'var(--on-inverse)' : '#fff';
        return {
          key: c.id,
          label: c.label,
          count: c.count.toLocaleString(),
          dot: col,
          bg: on ? (c.id === 'all' ? 'var(--surface-inverse)' : col) : 'var(--e-card)',
          fg: on ? ink : 'var(--e-text-2)',
          cfg: on ? (c.id === 'all' ? ink : 'rgba(255,255,255,.8)') : 'var(--e-text-4)',
          border: on ? 'transparent' : 'var(--e-line)',
          onClick: () => {
            e.skillsCat = c.id;
            e.skillsN = 60;
            st.changed();
          },
        };
      })
    : [];
  const skQ = (e.skillsQ || '').trim();
  // what the harness itself would load for this text: the same ranker, the same pins
  const ranked = SK && skQ ? H.matchSkills(skQ, 4, { prefer: pinned }) : [];
  const top = ranked.length ? ranked[0].score || 1 : 1;
  out.skillPicks = ranked.map((r, i) => ({
    key: r.skill.id,
    rank: String(i + 1),
    name: r.skill.name,
    owner: r.skill.owner || r.skill.source,
    cat: labelOf[r.skill.category] || r.skill.category,
    color: colorOf(r.skill.category),
    pct: Math.max(8, Math.round(((r.score || 0) / top) * 100)) + '%',
    score: (r.score || 0).toFixed(1),
    why: [...new Set(r.why || [])].slice(0, 5).map((w) => ({ key: w, w })),
    pinned: pinned.includes(r.skill.name),
    onOpen: () => {
      e.skillOpen = r.skill.id;
      st.changed();
    },
  }));
  out.hasSkillPicks = out.skillPicks.length > 0;
  out.skillsQueryOn = !!skQ;
  let sk = [];
  if (SK) {
    sk = skQ ? H.matchSkills(skQ, 120).map((r) => r.skill) : SK.skills;
    sk = sk.filter((x) => e.skillsCat === 'all' || x.category === e.skillsCat);
  }
  out.skillsShown = sk.length.toLocaleString();
  const N = e.skillsN || 60;
  out.skillsMore = sk.length > N;
  out.onSkillsMore = () => {
    e.skillsN = N + 60;
    st.changed();
  };
  out.skillRows = sk.slice(0, N).map((x, i) => {
    const col = colorOf(x.category);
    const pin = pinned.includes(x.name);
    return {
      key: x.id,
      name: x.name,
      owner: x.owner || x.source,
      desc: x.desc || 'No description in the catalog.',
      cat: labelOf[x.category] || x.category,
      url: x.url || '#',
      color: col,
      soft: col + '1A',
      initial: String(x.name || '?')
        .replace(/[^a-z0-9]/gi, '')
        .slice(0, 2)
        .toUpperCase(),
      pinned: pin,
      pinFill: pin ? col : 'none',
      pinStroke: pin ? col : 'var(--e-text-4)',
      delay: Math.min(i, 18) * 18 + 'ms',
      onOpen: () => {
        e.skillOpen = x.id;
        st.changed();
      },
      onPin: (ev?: any) => {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        togglePin(x.name);
      },
    };
  });
  out.skillsQ = e.skillsQ;
  out.onSkillsQ = (ev?: any) => {
    e.skillsQ = ev.target.value;
    e.skillsN = 60;
    // Controlled fields must render the new value before the next key.
    st.onChange();
  };
  out.skillTry = [
    'react dashboard with charts',
    'pdf report generator',
    'playwright end-to-end tests',
    'stripe checkout',
    'terraform aws deploy',
  ].map((t) => ({
    key: t,
    text: t,
    onClick: () => {
      e.skillsQ = t;
      e.skillsN = 60;
      st.changed();
    },
  }));
  out.onSkillsClear = () => {
    e.skillsQ = '';
    st.changed();
  };
  out.skillPinned = pinned.map((n: any) => ({ key: n, name: n, onUnpin: () => togglePin(n) }));
  out.hasSkillPinned = pinned.length > 0;
  const used = turns.flatMap((t: any) => t.skills);
  out.skillsUsed = [...new Map(used.map((k: any) => [k.id, k])).values()].map((k: any) => ({
    key: k.id,
    name: k.name,
    onOpen: () => {
      e.skillOpen = k.id;
      st.changed();
    },
  }));
  out.hasSkillsUsed = out.skillsUsed.length > 0;
  // detail drawer: full entry, pin, and the live SKILL.md when the catalog knows a raw URL
  const so = SK && e.skillOpen ? SK.skills.find((x) => x.id === e.skillOpen) : null;
  if (so) {
    const col = colorOf(so.category);
    const body = e.skillBody && e.skillBody.id === so.id ? e.skillBody : null;
    const pin = pinned.includes(so.name);
    out.sd = {
      has: true,
      name: so.name,
      owner: so.owner || so.source,
      cat: labelOf[so.category] || so.category,
      color: col,
      soft: col + '1A',
      desc: so.desc || 'No description in the catalog.',
      url: so.url || '#',
      hasUrl: !!so.url,
      initial: String(so.name || '?')
        .replace(/[^a-z0-9]/gi, '')
        .slice(0, 2)
        .toUpperCase(),
      source: (SK!.sources.find((x) => x.id === so.source) || {}).repo || so.source,
      pinLabel: pin ? 'Pinned \u00b7 loads every run' : 'Pin for every run',
      pinBg: pin ? col : 'var(--e-card)',
      pinFg: pin ? '#fff' : 'var(--e-text)',
      onPin: () => togglePin(so.name),
      // The full skill: composed from the catalog entry, its category playbook and matching technology facets.
      ...skillDocView(st, so, col),
      // The upstream SKILL.md, when the catalog links a raw file.
      canLoad: !!so.raw && !body,
      loading: !!(body && body.loading),
      hasBody: !!(body && body.text),
      body: body && body.text ? body.text.slice(0, 12000) : '',
      err: body && body.error ? body.error : '',
      hasErr: !!(body && body.error),
      onLoad: () => {
        e.skillBody = { id: so.id, loading: true };
        st.changed();
        fetchOriginalSkill(so).then((t) => {
          e.skillBody = t ? { id: so.id, text: t } : { id: so.id, error: 'The source did not return the file. Open it on GitHub instead.' };
          st.changed();
        });
      },
      onClose: () => {
        e.skillOpen = null;
        st.changed();
      },
    };
  } else out.sd = { has: false };
}
