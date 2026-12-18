/**
 * opendevv/app/views/connectModal.ts
 *
 * View values for the Connect window (ConnectModel.dc.html, mounted by OpenDevv.dc.html as `c`).
 *
 *   Graph view (default): the four-arrow rail on the left (Test mode, Bring your API key, Subscription, Hosted),
 *     the route map for the selected arrow (connectGraph.ts) and that route's cards.
 *   Classic view: every route's cards stacked in one scroll, the original layout.
 *
 * Both views render the same `sections → groups → cards` list, so a card's markup exists once in the template.
 * Hosted cards stay compact until selected; the selected one spans the row with its setup commands, server
 * fields, Load models, Test (doctor.ts) and Connect.
 */
import { ENGINES, withOrigin } from '../../../../providers/src/engines';
import { MODEL_LABEL, priceOf } from '../../../../providers/src/pricing';
import { PROVIDERS, ROUTES, TIERS, needsKey, normalizeBase, routeFor, type Provider, type ProviderGroup, type ProviderTier } from '../../../../providers/src/providers';
import { needsJsonTools } from '../../../../providers/src/diagnostics/capabilities';
import type { CheckState } from '../../../../providers/src/diagnostics/doctor';
import type { TrialStatus } from '../../../../providers/src/trial';
import { routeGraph } from './connectGraph';
import type { ViewCtx } from './ctx';

/** Brand marks in assets/logos/logos.js are data URIs; mono marks are inverted on dark grounds. */
function logoOf(p: Provider, dark: boolean): { src: string; filter: string } | null {
  const lr = p.logo ? ((window.OPENDEVV_LOGOS || {}) as Record<string, any>)[p.logo] : null;
  return lr && lr.src ? { src: lr.src, filter: lr.mono && dark ? 'invert(1)' : 'none' } : null;
}

const STATE_STYLE: Record<CheckState, { icon: string; fg: string; bg: string }> = {
  ok: { icon: 'M5 12.5l4.2 4.2L19 7', fg: 'var(--e-green-ink)', bg: 'var(--e-green-soft)' },
  warn: { icon: 'M12 7v6M12 16.5h.01', fg: 'var(--e-amber-ink)', bg: 'var(--e-amber-soft)' },
  fail: { icon: 'M7 7l10 10M17 7L7 17', fg: 'var(--e-red-ink)', bg: 'var(--e-red-soft)' },
  info: { icon: 'M12 11v6M12 7.5h.01', fg: 'var(--e-blue-ink)', bg: 'var(--e-blue-soft)' },
};

/** Share the template's masked input and secondary actions. The invitation
 * draft lives only in the open dialog and never enters saved provider keys. */
function trialCard(ctx: ViewCtx, on: boolean) {
  const { st, e } = ctx;
  const trial: TrialStatus | undefined = e.trial;
  const linked = !!trial?.githubLinked;
  const signed = !!trial?.authenticated;
  const github = trial?.modes.includes('github') && !linked && !signed;
  const invite = !signed && trial?.modes.includes('invite') && !(github && trial.requiresInvite);
  const allowance = signed && trial?.expiresAt
    ? `${trial.remainingTokens?.toLocaleString()} tokens · $${((trial.remainingMicros ?? 0) / 1e6).toFixed(4)} left · Expires ${new Date(trial.expiresAt).toLocaleString()}`
    : '';
  const detail = !trial?.enabled
    ? 'This installation does not offer a trial. Connect your own key, subscription or inference server.'
    : signed ? trial.consent : linked ? 'GitHub verified. Enter your invitation to continue.'
    : github && invite ? 'Sign in with GitHub or enter your invitation code.'
    : github ? (trial.requiresInvite ? 'Sign in with GitHub, then redeem your invitation.' : 'Sign in with GitHub to review trial access.')
    : 'Enter a single-use invitation from the operator.';
  const action = !trial?.enabled ? 'Use my own key' : signed ? on ? 'Done' : 'Agree and use trial'
    : invite ? 'Redeem invitation' : 'Sign in with GitHub';
  return {
    vendor: trial?.models[0] || 'Operator funded',
    blurb: e.trialBusy ? 'Checking trial access…' : detail,
    isKey: !!invite,
    keyLabel: 'Invitation code',
    keyHint: 'Paste your single-use code',
    hasModels: false,
    hasDiscoverError: !!e.trialError,
    discoverError: e.trialError,
    hasToolNote: !!allowance,
    toolNote: allowance,
    canDiscover: signed || linked || (github && invite),
    discoverLabel: linked || signed ? 'Sign out' : 'Sign in with GitHub',
    onDiscover: () => linked || signed ? st.refreshTrial('logout') : st.trialSignIn(),
    testLabel: e.trialBusy ? 'Checking…' : 'Refresh status',
    onTest: () => st.refreshTrial(),
    cta: e.trialBusy ? 'Please wait…' : action,
  };
}

export function connectModal(ctx: ViewCtx) {
  const { st, e } = ctx;
  if (!e.connect) return null;
  const es = st.es;
  const hasRuntime = !!(st.native && st.native.runtime);
  const dark = st.resolvedTheme() === 'dark';
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const activeId = st.connected() ? (es.testMode ? 'test' : es.provider) : '';
  const active = PROVIDERS.find((p) => p.id === activeId) || null;
  const mode: ProviderGroup = (e.connectMode as ProviderGroup) || (active ? active.group : 'test');
  const focusP = PROVIDERS.find((p) => p.id === e.connectFocus) || null;
  const isGraph = es.connectView !== 'classic';
  // A pending task can open this window directly, bypassing the toolbar action.
  // Schedule one availability check per dialog, including the stacked view.
  if ((!isGraph || mode === 'test') && !e.connect.trialChecked) {
    const dialog = e.connect;
    dialog.trialChecked = true;
    queueMicrotask(() => { if (e.connect === dialog) void st.refreshTrial(); });
  }
  const focusId = focusP && (!isGraph || focusP.group === mode) ? focusP.id : active && active.group === mode ? active.id : '';
  const copied = e.connectCopied || '';
  const bases = es.bases || {};

  /** A provider is ready when Connect would succeed right now. */
  const ready = (p: Provider) => p.group !== 'test' && !!routeFor(p, es, hasRuntime);

  const copyBtn = (text: string, key: string) => ({
    onCopy: (ev?: any) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      st.copyConnect(text, key);
    },
    copyLabel: copied === key ? 'Copied' : 'Copy',
    copyFg: copied === key ? 'var(--e-green-ink)' : 'var(--e-text-2)',
  });

  function card(p: Provider) {
    const on = p.id === activeId;
    const focus = p.id === focusId;
    const saved = !!es.keys[p.id];
    const hosted = p.group === 'hosted';
    const expanded = !hosted || focus || on;
    const lg = logoOf(p, dark);
    const g = ENGINES[p.id];
    const doc = e.doctor[p.id] || null;
    const jsonTools = needsJsonTools(es, p.id, es.models[p.id] || p.defaultModel || '');
    const disc = e.discover[p.id] || null;
    const curModel = es.models[p.id] || p.defaultModel || '';
    const keyField = p.api === 'openai' || p.api === 'anthropic';
    const draft = e.keyDraft[p.id];
    const discovered: string[] = (disc && disc.ids) || [];
    const cta =
      p.group === 'test'
        ? 'Check trial'
        : p.api === 'runtime'
          ? hasRuntime ? (on ? 'In use' : 'Use subscription') : 'Desktop app only'
          : on ? 'Connected' : hosted ? 'Connect' : saved ? 'Use this key' : 'Connect';
    const ctaMuted = p.api === 'runtime' && !hasRuntime;
    const doctorRows = doc && doc.checks
      ? doc.checks.map((c: any, i: number) => {
          const s = STATE_STYLE[c.state as CheckState] || STATE_STYLE.info;
          const fix = c.fix || '';
          return { key: c.id + i, label: c.label, detail: c.detail, icon: s.icon, fg: s.fg, bg: s.bg, hasFix: !!fix, fix, ...copyBtn(fix, `fix-${p.id}-${i}`) };
        })
      : [];
    const tierInfo = TIERS[p.tier];
    return {
      key: p.id,
      id: p.id,
      name: p.name,
      vendor: p.vendor,
      hasLogo: !!lg,
      noLogo: !lg,
      logo: lg ? lg.src : '',
      logoFilter: lg ? lg.filter : 'none',
      mark: p.mark,
      color: p.color,
      blurb: hosted && g ? `${p.blurb}` : p.blurb,
      on,
      focus,
      border: on ? 'var(--e-green)' : focus ? 'var(--e-accent)' : 'var(--e-line)',
      ring: on ? '0 0 0 3px var(--e-green-soft)' : focus ? '0 0 0 3px var(--e-blue-soft)' : 'none',
      span: hosted && expanded ? '1 / -1' : 'auto',
      // Selected hosted cards put the setup commands beside the connection form (wraps on narrow windows).
      cols: hosted && expanded ? 'repeat(auto-fit,minmax(300px,1fr))' : 'minmax(0,1fr)',
      onFocus: () => st.focusProvider(p.id),
      // badges
      hasRank: !!p.rank,
      rank: p.rank ? `#${p.rank} ${p.tier === 'personal' ? 'personal' : 'enterprise'}` : '',
      hasTag: !!p.tag && !on,
      tag: p.tag || '',
      stateLabel: on ? 'Active' : ready(p) ? (hosted ? 'Configured' : 'Key saved') : '',
      hasState: on || ready(p),
      stateBg: on ? 'var(--e-green-soft)' : 'var(--e-blue-soft)',
      stateFg: on ? 'var(--e-green-ink)' : 'var(--e-blue-ink)',
      desktopOnly: p.api === 'runtime' && !hasRuntime,
      // compact hosted card
      collapsed: !expanded,
      expanded,
      facts: hosted && g
        ? [
            g.port ? `Port ${g.port}` : 'Any port',
            g.runsOn,
            p.cors === 'setup' ? 'Browser needs a CORS setting' : p.cors === 'open' ? 'CORS open by default' : 'CORS depends on the server',
          ].map((t, i) => ({ key: i, t }))
        : [],
      hasFacts: hosted && !!g,
      why: g ? g.why : '',
      hasWhy: !!(g && g.why && p.rank),
      // setup commands (hosted, expanded)
      hasSetup: hosted && expanded && !!g,
      steps: hosted && g
        ? g.steps.map((s, i) => {
            const cmd = withOrigin(s.cmd, origin);
            return { key: i, n: String(i + 1), label: s.label, cmd, note: s.note || '', hasNote: !!s.note, ...copyBtn(cmd, `cmd-${p.id}-${i}`) };
          })
        : [],
      know: hosted && g
        ? [
            ['Browser access', g.cors],
            ['Tool calls', g.tools],
            ['Context', g.context],
            ['Key', g.auth],
          ].map(([k, v]) => ({ key: k, k, v }))
        : [],
      docsUrl: (g && g.docsUrl) || p.docsUrl || '',
      hasDocs: !!((g && g.docsUrl) || p.docsUrl),
      // server URL (hosted)
      hasBase: (hosted || !!p.endpointHint) && expanded,
      baseValue: bases[p.id] != null ? bases[p.id] : p.base || '',
      basePlaceholder: p.endpointHint || p.base || 'http://host:port/v1',
      onBase: (ev?: any) => st.setBase(p.id, ev.target.value),
      baseNorm: normalizeBase(bases[p.id] || p.base),
      // key
      isKey: keyField && expanded,
      keyLabel: p.keyOptional ? 'API key (optional)' : 'API key',
      // A saved key never goes back into the field (no partial key in the DOM); the placeholder says it is there.
      keyHint: saved ? 'Key saved · paste a new key to replace it' : p.keyOptional ? 'only if the server was started with a key' : p.keyHint || '',
      keyUrl: p.keyUrl || '#',
      hasKeyUrl: !!p.keyUrl && !p.keyOptional,
      keyValue: draft != null ? draft : '',
      onKey: (ev?: any) => {
        e.keyDraft[p.id] = String(ev.target.value).trim();
        st.onChange();
      },
      saved,
      canForget: saved && keyField,
      onForget: () => st.forgetKey(p.id),
      // curated models
      hasModels: expanded && (p.models || []).length > 0,
      models: (p.models || []).map((m) => {
        const pr = priceOf(m);
        return {
          key: m,
          label: (MODEL_LABEL as Record<string, string>)[m] || m,
          price: pr ? `$${pr[0]} / $${pr[1]}` : '',
          bg: curModel === m ? 'var(--e-blue-soft)' : 'var(--e-chip)',
          fg: curModel === m ? 'var(--e-blue-ink)' : 'var(--e-text-2)',
          onClick: () => st.setModel(p.id, m),
        };
      }),
      // free model id + discovery
      hasOpenAIProtocol: p.id === 'openai',
      protocol: es.openaiResponses === true ? 'responses' : 'chat',
      onProtocol: (ev: Event) => st.setOpenAIResponses((ev.target as HTMLSelectElement).value === 'responses'),
      // Load models can list more ids than the chips show; the field (and its list) is how the rest are picked.
      freeModel: expanded && (!!p.freeModel || discovered.length > 14),
      modelValue: es.models[p.id] || '',
      modelHint: p.modelHint || 'model id',
      onModel: (ev?: any) => st.setModel(p.id, ev.target.value),
      dlId: 'cm-models-' + p.id,
      canDiscover: expanded && !!p.discover,
      onDiscover: () => st.discoverModels(p.id),
      discoverLabel: disc && disc.busy ? 'Loading…' : discovered.length ? `Reload (${discovered.length})` : 'Load models',
      discovered: discovered.slice(0, 400).map((id) => ({ key: id, id })),
      chips: discovered.slice(0, 14).map((id) => ({
        key: id,
        label: id.length > 34 ? '…' + id.slice(-33) : id,
        title: id,
        bg: curModel === id ? 'var(--e-blue-soft)' : 'var(--e-chip)',
        fg: curModel === id ? 'var(--e-blue-ink)' : 'var(--e-text-2)',
        onClick: () => st.setModel(p.id, id),
      })),
      hasChips: expanded && discovered.length > 0,
      moreChips: discovered.length > 14 ? `+${discovered.length - 14} more in the model field` : '',
      hasMoreChips: expanded && discovered.length > 14,
      hasDiscoverError: !!(disc && disc.error && !disc.busy),
      discoverError: (disc && disc.error) || '',
      // connection test
      canTest: expanded && p.api !== 'runtime',
      onTest: () => st.testProvider(p.id),
      testLabel: doc && doc.busy ? 'Testing…' : doc && doc.checks ? 'Test again' : 'Test',
      hasDoctor: !!(doc && (doc.busy || doc.checks)),
      doctorBusy: !!(doc && doc.busy),
      doctorDone: !!(doc && doc.checks && !doc.busy),
      doctorSummary: doc && doc.summary ? doc.summary : 'Checking the route…',
      doctorFg: doc && doc.checks ? (doc.ok ? 'var(--e-green-ink)' : 'var(--e-red-ink)') : 'var(--e-text-3)',
      doctor: doctorRows,
      toolNote: jsonTools ? 'JSON tool mode (the server has no native tool calls)' : '',
      hasToolNote: jsonTools,
      // primary action
      cta,
      ctaBg: on ? 'var(--e-green-soft)' : ctaMuted ? 'var(--e-chip)' : 'var(--e-accent)',
      ctaFg: on ? 'var(--e-green-ink)' : ctaMuted ? 'var(--e-text-3)' : '#fff',
      onPick: () => st.pickProvider(p.id),
      expandLabel: 'Set up and connect',
      tierTitle: tierInfo ? tierInfo.title : '',
      ...(p.group === 'test' ? trialCard(ctx, on) : {}),
    };
  }

  const sectionOf = (route: (typeof ROUTES)[number]) => {
    const inRoute = PROVIDERS.filter((p) => p.group === route.id);
    const tiers = Array.from(new Set(inRoute.map((p) => p.tier))) as ProviderTier[];
    return {
      key: route.id,
      n: route.n,
      title: route.title,
      blurb: route.blurb,
      showHead: !isGraph,
      groups: tiers.map((t) => ({
        key: t,
        title: TIERS[t].title,
        sub: TIERS[t].sub,
        hasTitle: tiers.length > 1 || route.id === 'hosted',
        cols: route.id === 'test' ? '1fr' : 'repeat(auto-fill,minmax(270px,1fr))',
        cards: inRoute.filter((p) => p.tier === t).map(card),
      })),
    };
  };

  const savedKeys = PROVIDERS.filter((p) => p.group === 'key' && es.keys[p.id]).length;
  // Keys connected in the browser before pairing with the companion, which keeps its own (OpenDevvStore.loadSecrets).
  const tabOnly: Provider[] = (st.providerSecrets ? st.providerSecrets.tabOnly() : []).map((id: string) => PROVIDERS.find((p) => p.id === id)).filter(Boolean);
  const rail = ROUTES.map((r) => {
    const sel = r.id === mode;
    const live = !!active && active.group === r.id;
    const count = PROVIDERS.filter((p) => p.group === r.id).length;
    const status = live
      ? `Live · ${active!.group === 'test' ? 'Trial' : active!.name}`
      : r.id === 'test'
        ? e.trialBusy ? 'Checking…' : e.trial?.authenticated ? 'Signed in' : e.trial?.enabled ? 'Sign in' : e.trial ? 'Unavailable' : 'Check access'
        : r.id === 'key'
          ? savedKeys ? `${savedKeys} key${savedKeys > 1 ? 's' : ''} saved · ${count} providers` : `${count} providers`
          : r.id === 'sub'
            ? hasRuntime ? 'Desktop app found' : 'Claude, ChatGPT, GLM plan'
            : '6 engines + any server';
    return {
      key: r.id,
      n: r.n,
      title: r.title,
      sub: r.sub,
      status,
      live,
      sel,
      bg: sel ? 'var(--e-accent)' : 'var(--e-card)',
      fg: sel ? '#fff' : 'var(--e-text)',
      subFg: sel ? 'rgba(255,255,255,.82)' : 'var(--e-text-3)',
      numBg: sel ? 'rgba(255,255,255,.18)' : 'var(--e-chip)',
      numFg: sel ? '#fff' : 'var(--e-text-2)',
      statusBg: live ? (sel ? 'rgba(255,255,255,.2)' : 'var(--e-green-soft)') : sel ? 'rgba(255,255,255,.14)' : 'var(--e-chip)',
      statusFg: live ? (sel ? '#fff' : 'var(--e-green-ink)') : sel ? '#fff' : 'var(--e-text-3)',
      dot: live ? 'var(--e-green)' : 'transparent',
      filter: sel ? 'drop-shadow(0 10px 16px rgba(47,107,255,.30))' : 'none',
      onClick: () => st.setConnectMode(r.id),
    };
  });

  const nowModel = active ? (active.group === 'test' ? es.models.test : (MODEL_LABEL as Record<string, string>)[es.models[active.id]] || es.models[active.id] || active.vendor) : '';
  const routeNow = ROUTES.find((r) => r.id === mode)!;
  const seg = (on: boolean) => ({ bg: on ? 'var(--e-card)' : 'transparent', fg: on ? 'var(--e-text)' : 'var(--e-text-3)', shadow: on ? 'var(--e-node-shadow)' : 'none' });
  // Keep the ref stable across model discovery and input changes. Focus
  // belongs to the dialog for its lifetime, then returns to the opener.
  if (!e.connect.dialogRef) {
    let opener: HTMLElement | null = null;
    e.connect.dialogRef = (node: HTMLElement | null) => {
      if (!node) {
        opener?.focus({ preventScroll: true });
        return;
      }
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      node.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.focus({ preventScroll: true });
    };
  }
  return {
    dialogRef: e.connect.dialogRef,
    stop: (ev?: any) => ev && ev.stopPropagation && ev.stopPropagation(),
    onClose: () => st.closeConnect(),
    // Escape closes the window; on the rail, arrow keys move between the four routes.
    onKey: (ev?: any) => {
      if (!ev) return;
      if (ev.key === 'Tab') {
        const dialog: HTMLElement = ev.currentTarget;
        const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]'))
          .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
        const first = controls[0];
        const last = controls.at(-1);
        if (first && last && ev.target === (ev.shiftKey ? first : last)) {
          ev.preventDefault();
          (ev.shiftKey ? last : first).focus();
        }
        return;
      }
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        st.closeConnect();
        return;
      }
      const onRail = ev.target && ev.target.closest && ev.target.closest('nav[aria-label="Routes"]');
      if (!onRail || (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp')) return;
      ev.preventDefault();
      const ids = ROUTES.map((r) => r.id);
      const next = ids[(ids.indexOf(mode) + (ev.key === 'ArrowDown' ? 1 : ids.length - 1)) % ids.length];
      st.setConnectMode(next);
      setTimeout(() => {
        const btns = document.querySelectorAll('nav[aria-label="Routes"] button');
        const b = btns[ids.indexOf(next)] as HTMLElement | undefined;
        if (b) b.focus();
      }, 30);
    },
    pending: e.connect.pending ? String(e.connect.pending).slice(0, 140) : '',
    hasPending: !!e.connect.pending,
    hasTabKeys: tabOnly.length > 0,
    tabKeys: tabOnly.map((p) => ({ key: p.id, name: p.name, onClick: () => st.focusProvider(p.id) })),
    onDismissTabKeys: () => st.dismissTabKeys(),
    isGraph,
    isClassic: !isGraph,
    onGraph: () => st.setConnectView('graph'),
    onClassic: () => st.setConnectView('classic'),
    segGraph: seg(isGraph),
    segClassic: seg(!isGraph),
    rail,
    graph: isGraph ? routeGraph({ width: e.connectGraphW || 880, mode, activeId, focusId, models: { ...es.models, test: e.trial?.models[0] }, ready, logo: (p) => logoOf(p, dark), onFocus: (id) => st.focusProvider(id) }) : null,
    // Measures the route map so its SVG edges and HTML nodes share one pixel space (connect.ts connectGraphRefFn).
    graphRef: st.connectGraphRefFn(),
    routeTitle: routeNow.title,
    routeBlurb: routeNow.blurb,
    routeN: routeNow.n,
    sections: (isGraph ? ROUTES.filter((r) => r.id === mode) : ROUTES).map(sectionOf),
    nowLabel: active ? (active.group === 'test' ? 'OpenDevv trial' : active.name) : 'Nothing connected',
    nowModel,
    nowDot: active ? (active.group === 'test' ? 'var(--e-amber)' : 'var(--e-green)') : 'var(--e-red)',
    // "How each route works" opens the explainer on the tab of the route on screen.
    docsHref: 'Model_integrations.dc.html#' + (isGraph ? mode : 'test'),
    origin,
    isDesktop: hasRuntime,
    keyCount: PROVIDERS.filter((p) => p.group === 'key').length,
    needsKey: (p: Provider) => needsKey(p),
  };
}
