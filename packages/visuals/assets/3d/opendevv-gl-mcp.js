/* opendevv-gl-mcp.js: MCP server tiles for the X3G engine (explainer-gl.js): one data-driven glossy body per server in
 * the OpenDevv MCP catalog, ids 'm-<slug>', group 'mcp'. A white lacquer tile with a category rim stands plugged into
 * a steel dock whose status light shows the connection. The face carries the vendor mark from window.OPENDEVV_LOGOS
 * (assets/logos; load logos.js before this file to show marks) or, when there is no mark, a monogram on the rim colour.
 * Marks belong to their owners. Rows: [slug, name, category, accent (null = category colour), mark, use]; a mark
 * written '=XY' is a monogram. Five shared emotions, picked by category: plug (lifts out, clicks back in), glint (turns
 * to the light), hop, scan (a scan line runs down the face) and pulse. Rest pose = plugged in, status light green;
 * impact lands at 36-40 % of the take; deterministic in (t, p). Loaded after opendevv-gl-stage.js. */
(function () {
const ST = window.OPENDEVV_STAGE;
if (!ST) { console.error('opendevv-gl-mcp.js: load opendevv-gl-stage.js first'); return; }
const { SIG, hex } = ST;
const PI = Math.PI;
const FILE = 'opendevv-gl-mcp.js';
// Marks given by path are relative to the site root, which is two folders above this file (assets/3d/).
const HERE = (document.currentScript && document.currentScript.src) || location.href;
const CATS = {
  builtin: ['Built-in and reference', 0x6366F1, 'pulse'], source: ['Source control', 0xF2711C, 'plug'], data: ['Databases', 0x2563EB, 'pulse'],
  cloud: ['Cloud', 0x0EA5E9, 'hop'], deploy: ['Deploy', 0x334155, 'hop'], infra: ['Containers and IaC', 0x7C3AED, 'plug'], ci: ['CI/CD', 0xC026D3, 'hop'],
  observe: ['Observability', 0xDB2777, 'scan'], security: ['Security', 0x1E3A8A, 'scan'], work: ['Work and docs', 0x0D9488, 'glint'],
  browser: ['Browsers', 0x0891B2, 'plug'], docs: ['Docs and search', 0x9333EA, 'scan'], api: ['APIs', 0x4F46E5, 'glint'],
  health: ['Health', 0x15803D, 'pulse'],
};
const EMO = { plug: 'lifts out and clicks back into its dock', glint: 'turns to the light and glints', hop: 'hops and lands back on its dock', scan: 'a scan line runs down the face', pulse: 'sends out a live pulse' };
const ROWS = [
  ['opendevv-graph', 'OpenDevv Graph', 'builtin', null, '=OG', 'Query the code graph, built in'],
  ['filesystem', 'Filesystem', 'builtin', null, '=FS', 'Read and write files in allowed folders'],
  ['git', 'Git', 'builtin', null, '=Git', 'Read history, diffs and branches'],
  ['memory', 'Memory', 'builtin', null, '=M', 'Keep facts across sessions'],
  ['fetch', 'Fetch', 'builtin', null, '=F', 'Fetch a page as text'],
  ['sequential-thinking', 'Sequential Thinking', 'builtin', null, '=ST', 'Work through a problem step by step'],
  ['github', 'GitHub', 'source', null, 'github', 'Issues, pull requests and code search'],
  ['gitlab', 'GitLab', 'source', null, 'gitlab', 'Merge requests, issues and pipelines'],
  ['supabase', 'Supabase', 'data', null, 'supabase', 'Projects, tables and SQL'],
  ['neon', 'Neon', 'data', null, '=N', 'Serverless Postgres and branches'],
  ['mongodb', 'MongoDB', 'data', null, 'mongodb', 'Collections, queries and indexes'],
  ['postgres-pro', 'Postgres MCP Pro', 'data', null, 'postgresql', 'Query plans, health checks and tuning'],
  ['redis', 'Redis', 'data', null, 'redis', 'Keys, streams and search'],
  ['db-toolbox', 'MCP Toolbox for Databases', 'data', null, '=TB', 'One toolbox for many databases'],
  ['aws', 'AWS MCP Server', 'cloud', null, '=AWS', 'Work with AWS services'],
  ['aws-knowledge', 'AWS Knowledge', 'cloud', null, '=AK', 'AWS docs and guidance'],
  ['azure', 'Azure', 'cloud', null, '=Az', 'Azure resources and services'],
  ['google-cloud', 'Google Cloud', 'cloud', null, '=GC', 'Google Cloud resources and services'],
  ['cloudflare', 'Cloudflare', 'cloud', null, 'cloudflare', 'Workers, DNS and storage'],
  ['vercel', 'Vercel', 'deploy', null, 'vercel', 'Deployments, logs and domains'],
  ['netlify', 'Netlify', 'deploy', null, '=N', 'Sites, deploys and forms'],
  ['render', 'Render', 'deploy', null, '=R', 'Services, deploys and logs'],
  ['docker', 'Docker MCP Toolkit', 'infra', null, 'docker', 'Run MCP servers in containers'],
  ['kubernetes', 'Kubernetes', 'infra', null, 'kubernetes', 'Clusters, pods and logs'],
  ['terraform', 'Terraform', 'infra', null, '=Tf', 'Providers, modules and plans'],
  ['pulumi', 'Pulumi', 'infra', null, '=P', 'Stacks, resources and previews'],
  ['circleci', 'CircleCI', 'ci', null, '=CI', 'Pipelines, builds and test results'],
  ['buildkite', 'Buildkite', 'ci', null, '=Bk', 'Pipelines, builds and agents'],
  ['sentry', 'Sentry', 'observe', null, 'sentry', 'Issues, traces and releases'],
  ['datadog', 'Datadog', 'observe', null, '=Dd', 'Metrics, logs and monitors'],
  ['grafana', 'Grafana', 'observe', null, '=G', 'Dashboards, queries and alerts'],
  ['pagerduty', 'PagerDuty', 'observe', null, '=PD', 'Incidents, on-call and services'],
  ['honeycomb', 'Honeycomb', 'observe', null, '=H', 'Traces and queries'],
  ['sonarqube', 'SonarQube', 'security', null, '=SQ', 'Code quality and security issues'],
  ['semgrep', 'Semgrep', 'security', null, '=Sg', 'Scan code for security issues'],
  ['snyk', 'Snyk', 'security', null, '=Sk', 'Scan dependencies and code'],
  ['linear', 'Linear', 'work', null, 'linear', 'Issues, projects and cycles'],
  ['atlassian', 'Atlassian', 'work', null, '=A', 'Jira issues and Confluence pages'],
  ['notion', 'Notion', 'work', null, 'notion', 'Pages, databases and search'],
  ['slack', 'Slack', 'work', null, 'slack', 'Channels, threads and messages'],
  ['figma', 'Figma', 'work', null, 'figma', 'Frames, components and styles'],
  ['playwright', 'Playwright', 'browser', null, 'playwright', 'Drive a browser and test pages'],
  ['chrome-devtools', 'Chrome DevTools', 'browser', null, 'googlechrome', 'Inspect, trace and debug pages'],
  ['context7', 'Context7', 'docs', null, '=C7', 'Current library docs'],
  ['deepwiki', 'DeepWiki', 'docs', null, '=DW', 'Ask about a public repository'],
  ['brave-search', 'Brave Search', 'docs', null, '=B', 'Web and news search'],
  ['exa', 'Exa', 'docs', null, '=Exa', 'Web search for code and docs'],
  ['tavily', 'Tavily', 'docs', null, '=T', 'Search and extract web pages'],
  ['stripe', 'Stripe', 'api', null, 'stripe', 'Payments, customers and products'],
  ['huggingface', 'Hugging Face', 'api', null, 'huggingface', 'Models, datasets and Spaces'],
  ['health-vietnam', 'Health Vietnam', 'health', null, 'health-vietnam', 'Medical guides and clinical calculators'],
];

/* ───────────── vendor marks: one Image per mark, shared by every view; late marks ask for a redraw ───────────── */
const IMG = {};
// A mark that fails stays failed: the scheduler rebuilds a tile's scene to re-bake it, so dropping the entry would
// request the missing mark again on every rebuild. Its faces show the monogram instead.
const image = (key, src) => { let e = IMG[key]; if (e) return e; e = IMG[key] = { img: new Image(), ok: false, failed: false, subs: [] };
  e.img.onload = () => { e.ok = true; e.subs.splice(0).forEach((f) => f()); }; e.img.onerror = () => { e.failed = true; e.subs.splice(0).forEach((f) => f()); };
  e.img.src = /^data:/.test(src) ? src : new URL('../../' + src, HERE).href; return e; };
const MONO_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const monogram = (text, color) => (g, w, h) => { const size = text.length > 2 ? 92 : text.length > 1 ? 118 : 150;
  g.fillStyle = color; g.font = `800 ${size}px ${MONO_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 8); };
// Face texture: the vendor mark (drawn when its image has loaded) or the monogram in white. Returns { tex, mono }.
// A mark that cannot load falls back to the server's initial in the rim colour (`alt`), on the white plate.
const face = (K, mark, id, alt) => {
  const L = mark && mark[0] !== '=' && window.OPENDEVV_LOGOS && window.OPENDEVV_LOGOS[mark];
  if (!L) return { mono: true, tex: K.canvasTex(256, 256, monogram(mark && mark[0] === '=' ? mark.slice(1) : '?', '#ffffff')) };
  const tex = K.canvasTex(256, 256, () => {}), e = image(mark, L.src);
  const paint = () => tex.redraw(e.ok ? (g, w, h) => { const iw = e.img.naturalWidth || 1, ih = e.img.naturalHeight || 1, k = 204 / Math.max(iw, ih); g.drawImage(e.img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k); } : monogram(alt.text, alt.color));
  if (e.ok || e.failed) paint(); else e.subs.push(() => { paint(); window.dispatchEvent(new CustomEvent('x3g-asset-ready', { detail: { id } })); });
  return { mono: false, tex };
};

/* ───────────── the shared tile body and its five emotions ───────────── */
const TILE_Y = 0.265;
const build = (row) => (S) => { const { K, obj, fx, T } = S; const [slug, name, cat, , mark] = row, emo = CATS[cat][2];
  const ledMat = K.M.emit(SIG.ok, 1.8, 0x0a1a10);
  const dock = K.grp('dock', [K.mesh(K.box(0.3, 0.056, 0.17, 0.026), S.m.steel, 'dock'), K.mesh(K.box(0.18, 0.008, 0.07, 0.004), K.M.gloss(0x2a3242, { roughness: 0.4 }), 'socket', [0, 0.028, 0]),
    K.mesh(new T.SphereGeometry(0.014, 16, 12), ledMat, 'status-light', [0.112, 0, 0.086])], [0, 0.028, 0]);
  const { tex, mono } = face(K, mark, 'm-' + slug, { text: name.charAt(0).toUpperCase(), color: hex(S.accent) }); const decal = K.decal(tex, 0.22, 0.22, 'mark'); decal.position.z = 0.054;
  const tile = K.grp('tile', [K.mesh(K.box(0.355, 0.355, 0.06, 0.095), S.m.accent, 'rim', [0, 0, -0.022]), K.mesh(K.box(0.34, 0.34, 0.09, 0.085), S.m.white, 'tile'),
    K.mesh(K.box(0.27, 0.27, 0.012, 0.06), mono ? S.m.accent : K.M.gloss(0xffffff, { roughness: 0.22 }), 'plate', [0, 0, 0.045]), decal,
    K.mesh(K.box(0.024, 0.07, 0.024, 0.006), S.m.chrome, 'prong', [-0.055, -0.2, 0]), K.mesh(K.box(0.024, 0.07, 0.024, 0.006), S.m.chrome, 'prong', [0.055, -0.2, 0])], [0, TILE_Y, 0]);
  obj.add(dock, tile);
  let beam = null;
  if (emo === 'scan') { const band = K.mesh(new T.PlaneGeometry(0.3, 0.06), new T.MeshBasicMaterial({ color: S.accent, transparent: true, opacity: 0.3, depthWrite: false }), 'scan-band', [0, 0.03, -0.004]); band.material.name = 'scan-band';
    beam = K.grp('scanner', [K.mesh(K.box(0.36, 0.014, 0.014, 0.006), K.M.emit(S.accent, 2.2, 0x111111), 'scan-line'), band], [0, 0, 0.066]); tile.add(beam); }
  return (t, p, v) => { const { E, seg, bump, wob, lerp } = K; let y = 0, sq = 1, rotY = 0, led = 'ok';
    if (emo === 'plug') { const up = E.out(seg(p, 0.04, 0.2)), down = E.in(seg(p, 0.24, 0.36)); y = 0.09 * up * (1 - down); rotY = 0.1 * Math.sin(p * PI * 8) * bump(p, 0.1, 0.3); sq = 1 - 0.08 * bump(p, 0.36, 0.46);
      led = p > 0.06 && p < 0.36 ? 'idle' : 'ok'; fx.ok.position.set(0, 0.06, 0); fx.ok.at(seg(p, 0.37, 0.7)); S.burst(p, 0.36, [0, 0.08, 0.08]); const q = seg(p, 0.36, 0.42); if (q > 0 && q < 1) v.shake = [0, Math.sin(q * 30) * 0.003 * (1 - q)]; }
    else if (emo === 'hop') { const crouch = bump(p, 0.04, 0.14), air = seg(p, 0.14, 0.36), up = air > 0 && air < 1; y = up ? 4 * air * (1 - air) * 0.12 : 0; sq = 1 - 0.1 * crouch - 0.1 * bump(p, 0.36, 0.48) + (up ? 0.05 : 0);
      rotY = E.io(air) * PI * 2; led = up ? 'idle' : 'ok'; fx.ring.at(seg(p, 0.37, 0.68)); S.burst(p, 0.36, [0, 0.1, 0.08]); }
    else if (emo === 'glint') { rotY = -0.55 * bump(p, 0.04, 0.34) + 0.1 * wob(p, 0.34, 0.74, 2); sq = 1 + 0.05 * bump(p, 0.32, 0.46); S.glint(bump(p, 0.34, 0.64), [0.13, 0.43, 0.1]); fx.ring.at(seg(p, 0.38, 0.68)); }
    else if (emo === 'scan') { const k = E.io(seg(p, 0.06, 0.38)); beam.visible = p > 0.04 && p < 0.42; beam.position.y = beam.visible ? lerp(0.16, -0.14, k) : 0.16; sq = 1 - 0.05 * bump(p, 0.38, 0.48); led = p > 0.04 && p < 0.38 ? 'run' : 'ok';
      fx.ring.at(seg(p, 0.4, 0.7)); S.burst(p, 0.38, [0.12, 0.12, 0.1]); }
    else { sq = 1 + 0.07 * bump(p, 0.3, 0.42) - 0.04 * bump(p, 0.42, 0.52); fx.pulse.position.set(0, TILE_Y, 0.07); fx.pulse.rotation.set(0, 0, 0); fx.pulse.at(seg(p, 0.38, 0.72)); fx.halo.material.opacity = 0.35 * bump(p, 0.3, 0.72); }
    tile.position.y = TILE_Y + y; tile.rotation.y = rotY; K.sq(tile, sq);
    ledMat.emissive.setHex(led === 'ok' ? SIG.ok : led === 'run' ? SIG.warn : SIG.idle); ledMat.emissiveIntensity = led === 'idle' ? 0.4 : 1.8 + (emo === 'pulse' ? 1.2 * bump(p, 0.36, 0.52) : 0); }; };

/* ───────────── publish ───────────── */
const CAT = (window.OPENDEVV_3D = window.OPENDEVV_3D || { robots: [], utility: [], collections: {} });
CAT.mcpCategories = Object.fromEntries(Object.entries(CATS).map(([k, [label, c, emotion]]) => [k, { label, color: hex(c), emotion }]));
CAT.mcp = ROWS.map(([slug, name, cat, , mark, use], i) => ({ id: 'm-' + slug, n: i + 1, name, cat, mark: mark && mark[0] !== '=' ? mark : null, monogram: mark && mark[0] === '=' ? mark.slice(1) : null, use }));
// Tile id for a server: exact slug, then a case-insensitive name match; null when the catalog has no tile for it.
CAT.mcpTile = (key) => { const k = String(key || '').toLowerCase(); const r = ROWS.find((x) => x[0] === k || x[1].toLowerCase() === k); return r ? 'm-' + r[0] : null; };
ROWS.forEach((row) => { const [slug, name, cat, accent, , use] = row; ST.object('m-' + slug, { name, group: 'mcp', cat, accent: accent || CATS[cat][1], dur: 2.6, fit: [0.31, 0.22, 0.1], emotion: EMO[CATS[cat][2]], use, build: build(row) }); });
ST.catalog(ROWS.map(([slug, name, cat, , , use]) => ['m-' + slug, name, 'mcp', EMO[CATS[cat][2]], use, FILE]));
})();

/* Kit stamp: read by the 3D Studio's About panel (version per kit file). */
(window.X3G = window.X3G || { defs: {}, order: [] }).kits = Object.assign(window.X3G.kits || {}, { mcp: { name: "MCP server tiles", file: "opendevv-gl-mcp.js", version: '1.1.0', date: '2026-12-22', count: 51, note: "One tile body for 51 MCP servers: vendor mark or monogram, five shared emotions" } });
