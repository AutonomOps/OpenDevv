/**
 * ============================================================================
 *  app/aiminds-3d.js                                             window.AIM_3D
 * ============================================================================
 *  Relevant glossy 3D icons for AIMinds: chat answers, documents, slides, websites and research reports.
 *
 *  The 3D library itself lives in app/3d/ (window.Sheroo3D: 3,000 models, 300 WinKraft glossy objects and the
 *  3,000-icon kit, drawn by one shared WebGL renderer into ordinary 2D canvases). This file is the thin product
 *  layer on top of it:
 *
 *   1. load()      Loads the library on first use only. Nothing is fetched while every "3D icons" setting is off.
 *   2. PROMPT      The one-line tag the chat model is asked to add when objects would illustrate its answer:
 *                  [[3d:rocket]] at the start of a point. strip() removes the tags and returns where each one was.
 *   3. place()     The objects for an answer, each with its place: the points the model tagged first, then points
 *                  whose opening words name an object (POINT), so an untagged or older answer still gets its objects.
 *      pick()      Turns concepts (or, as a fallback, the user's own words) into catalog entries. Matching is
 *                  deliberate about precision: whole-word name matches first, then stems and prefixes, a synonym
 *                  map from everyday words to the library's words, and a typo-tolerant (edit distance) pass.
 *                  A match must clear a confidence bar or nothing is shown; sensitive topics never get an icon.
 *   4. scan()      Paints every <canvas data-aim3d="id"> in the page when it scrolls into view, plays its hero
 *                  performance once (data-play="once"), and replays on hover. Honours prefers-reduced-motion.
 *   5. toImage()   A PNG <img> copy of a painted canvas, so exports (HTML, PDF) keep the object.
 *
 *  Design rules this layer enforces (docs/3d-port-notes.md has the sources):
 *   - 3D is for moments people look at, never for controls: icons are 56 px or larger and never replace a button icon.
 *   - A small budget per surface: at most four in a chat answer, each beside the point it belongs to, one cover object in a document, report, deck or site.
 *   - One finish per surface (AIMinds azure in chat, the theme accent in the studios) so objects read as one set.
 *   - Decorative canvases are aria-hidden; the caption next to them carries the name.
 *   - One shared WebGL context for every icon on the page (browsers allow about 16 on desktop and 8 on phones).
 * ============================================================================
 */
(function () {
  'use strict';
  if (window.AIM_3D) return;

  /** Folder of the ported library, resolved from this script's own URL so it works from any page depth.
   *  A host that loads this file another way (a bundler, a script loader) sets window.AIM_3D_BASE = '/…/3d/' first. */
  var BASE = window.AIM_3D_BASE || ((document.currentScript && document.currentScript.src) || 'app/aiminds-3d.js').replace(/[^\/]*$/, '') + '3d/';
  /** AIMinds azure as a custom library finish ("x" + hex). Studios pass their theme accent instead. */
  var DEFAULT_FINISH = 'x3f7ef6';
  /** What device models (laptop, phone, monitor…) show on their screens. */
  var SCREEN = { title: 'AIMinds', color: '#3F7EF6' };
  var noop = function () {};

  /* ---------------------------------------------------------------- settings surfaces
   * One row per place a relevant 3D icon can appear. The app stores state.i3d[key] and the Settings page renders
   * these rows as switches, so labels live in exactly one place. */
  var SURFACES = [
    { key: 'chat', label: 'Display relevant 3D icons in chat', text: 'Chat, Omni Chat and Compare answers. Up to four key points open with a matching object from the 3D icons library, set beside the words it belongs to.' },
    { key: 'sites', label: 'Display relevant 3D icons in websites', text: 'One glossy object beside the hero of a generated site, tinted with the theme accent.' },
    { key: 'docs', label: 'Display relevant 3D icons in documents', text: 'One cover object beside the title of a generated document.' },
    { key: 'slides', label: 'Display relevant 3D icons in slides', text: 'One object on the title slide of a generated deck. Drag, resize or delete it like any block.' },
    { key: 'research', label: 'Display relevant 3D icons in deep research', text: 'One cover object beside the title of a research report.' }
  ];
  /** Stored settings → a complete { chat, sites, docs, slides, research } object (every surface defaults to on). */
  function normalize(v) { var o = {}; SURFACES.forEach(function (s) { o[s.key] = !(v && v[s.key] === false); }); return o; }

  /* ---------------------------------------------------------------- loading (first use only) */
  var loading = null, ready = false;
  function script(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = function () { rej(new Error('Could not load ' + src)); }; document.head.appendChild(s); }); }
  function waitFor(test, ms) { return new Promise(function (res) { var t0 = Date.now(), iv = setInterval(function () { if (test() || Date.now() - t0 > ms) { clearInterval(iv); res(); } }, 60); }); }
  /**
   * Loads app/3d/sheroo-3d.js, waits for its model packs, the icon kit and the WinKraft catalog, then resolves with
   * window.Sheroo3D. three.js itself is fetched by the library on the first render, not here. A failed load can be
   * retried: the promise is dropped so the next call starts again.
   */
  function load() {
    if (loading) return loading;
    if (!window.SHEROO_GLOSSY_BASE) window.SHEROO_GLOSSY_BASE = BASE + 'glossy/';
    loading = (window.Sheroo3D ? Promise.resolve() : script(BASE + 'sheroo-3d.js'))
      .then(function () { var S = window.Sheroo3D; if (!S) throw new Error('The 3D library did not start'); return S.packs(); })
      .then(function () { return Promise.resolve(window.Sheroo3D.iconsReady).catch(noop); })
      .then(function () { return waitFor(function () { return !!window.X3G_CATALOG; }, 4000); })
      .then(function () { INDEX = null; ready = true; try { window.dispatchEvent(new CustomEvent('aim3d:ready')); } catch (e) { /* old browsers */ } return window.Sheroo3D; });
    loading.catch(function (e) { loading = null; console.warn('[AIM_3D]', e && e.message); });
    return loading;
  }

  /* ---------------------------------------------------------------- the model's tag: [[3d:rocket]] at the start of a point
   * The model opens a paragraph, list item or heading with one tag that names an object for that point. The tag is
   * removed from the text and its place is remembered, so the object can be drawn exactly where the point begins.
   * An older form, one line of several names at the end ([[3d: rocket; chart]]), is still removed and read for names. */
  var PROMPT = '3D ICONS ARE ON. Mark the main points of the answer with objects: start two to four of its list items, steps, section headings or key paragraphs with one tag that names a matching object, like this:\n- [[3d:target]] **Set one goal.** Decide what the launch must achieve.\n[[3d:rocket]] Launch day needs one clear goal.\n## [[3d:calendar]] Timeline\nRules: at most four tags in an answer, each a different object, placed only at the very start of a list item, paragraph or heading (after the "-", "1." or "##"). Tag the points themselves, never a sentence that only opens or closes the answer. Choose the object a reader would expect for that point: goal → target, team or audience → users, timeline → calendar, cost → coins, risk → shield, idea → bulb, launch → rocket. Prefer one or two plain nouns from this list: rocket, target, users, calendar, clock, coins, wallet, chart, shield, lock, key, bulb, brain, robot, cloud, database, code, map, globe, compass, heart, trophy, flag, gift, camera, music, phone, laptop, mail, message, book, puzzle, microscope, flask, briefcase, building, home, shopping cart, leaf, bolt. When no object clearly fits a point, give it no tag. Use no tags at all for greetings, small talk, answers shorter than three sentences, answers that are mostly code, math or a table, and sad or sensitive topics. Never mention the tags.';
  var TAG = /\[\[\s*3d\s*:\s*([^\]\n]*)\]\]/ig;                              // a complete tag
  var TAG_OPEN = /\n?[ \t]*\[\[(?:\s*3(?:d(?:\s*:[^\]\n]*\]?)?)?)?\s*$/i;    // a tag that is still being typed (streaming)
  var BLOCK_MARK = /^(?:#{1,6}[ \t]+|[-*+][ \t]+|\d{1,3}[.)][ \t]+|>[ \t]+)/;   // "## ", "- ", "1. ", "> "
  /**
   * Removes every tag (also one half-typed at the end of a streaming answer) and returns
   *   text      the answer without tags (the same string when there was none, so memoised parsing keeps working);
   *   concepts  up to four object names, in order, without repeats;
   *   marks     [{ concept, pos }] for tags that open a point: pos is where that point's words begin in text.
   * A tag inside a code fence or a table row gets no mark.
   */
  function strip(text) {
    var t = String(text == null ? '' : text), concepts = [], marks = [];
    if (t.indexOf('[[') < 0) return { text: t, concepts: concepts, marks: marks };
    var out = '', last = 0, m; TAG.lastIndex = 0;
    while ((m = TAG.exec(t))) {
      var names = [];
      String(m[1]).split(/[;,|]/).forEach(function (c) { c = c.trim().toLowerCase().replace(/["'`*_.]/g, ''); if (c && c.length <= 40 && names.indexOf(c) < 0) names.push(c); });
      names.forEach(function (c) { if (concepts.indexOf(c) < 0) concepts.push(c); });
      out += t.slice(last, m.index);
      var rest = t.slice(m.index + m[0].length);
      // Alone on its line: the whole line goes. Otherwise the tag and the one space after it.
      var alone = /(^|\n)[ \t]*$/.test(out) && /^[ \t]*(\n|$)/.test(rest);
      var skip = alone ? (/^[ \t]*\n?/.exec(rest) || [''])[0].length : (rest.charAt(0) === ' ' ? 1 : 0);
      if (alone) out = out.replace(/[ \t]*$/, '');
      last = m.index + m[0].length + skip;
      if (names.length === 1 && /\S/.test(t.slice(last))) marks.push({ concept: names[0], pos: out.length });
    }
    out += t.slice(last);
    out = out.replace(TAG_OPEN, '');
    if (out === t) return { text: t, concepts: concepts, marks: marks };
    // A mark belongs to the words of its point: step over blank space and over the "- " or "## " that opens the block.
    marks.forEach(function (mk) {
      var p = mk.pos; while (p < out.length && /\s/.test(out.charAt(p))) p++;
      var ls = out.lastIndexOf('\n', p - 1) + 1;
      if (/^[ \t]*$/.test(out.slice(ls, p))) { var bm = BLOCK_MARK.exec(out.slice(p)); if (bm) p += bm[0].length; }
      mk.pos = p;
    });
    marks = marks.filter(function (mk) {
      var head = out.slice(0, mk.pos), ls = head.lastIndexOf('\n') + 1;
      return (head.match(/```/g) || []).length % 2 === 0 && out.slice(ls).replace(/^[ \t]+/, '').charAt(0) !== '|';
    });
    return { text: out.replace(/\s+$/, ''), concepts: concepts.slice(0, 4), marks: marks };
  }

  /* ---------------------------------------------------------------- drawing an object where its point begins
   * weave() puts an invisible token into the clean text at each object's place; the markdown renderer carries it through;
   * dress() turns each token in the rendered HTML into the object. In a paragraph or list item the object sits at the
   * start and the words run beside it (two lines tall); in a heading it sits on the heading's line. */
  var TOK_A = '\uE000', TOK_B = '\uE001';
  function weave(text, icons) {
    var t = String(text || ''); if (!icons || !icons.length) return t;
    icons.map(function (x, k) { return { k: k, pos: x.pos }; })
      .filter(function (x) { var ic = icons[x.k]; return x.pos >= 0 && x.pos < t.length && (ic.at == null || t.substr(x.pos, ic.at.length) === ic.at.slice(0, t.length - x.pos)); })
      .sort(function (p, q) { return q.pos - p.pos; })
      .forEach(function (x) { t = t.slice(0, x.pos) + TOK_A + x.k + TOK_B + t.slice(x.pos); });
    return t;
  }
  var escAttr = function (s) { return String(s || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  /** o.live: the answer is still being written, so a still image stands in for the canvas (a canvas would be rebuilt on every tick). */
  function iconHtml(ic, mode, o) {
    o = o || {};
    var finish = o.finish || DEFAULT_FINISH, size = o.size || 54, name = escAttr(ic.name);
    var box = mode === 'head'
      ? 'display:inline-block; width:1.9em; height:1.9em; margin-inline-end:.42em; vertical-align:-.56em;'
      : 'float:inline-start; width:' + size + 'px; height:' + size + 'px; margin:0 0 2px; margin-inline-end:14px;';
    var inner = '';
    if (o.live) { var src = still(ic.id, finish); if (src) inner = '<img src="' + src + '" alt="" style="width:100%;height:100%;display:block">'; }
    else inner = '<canvas data-aim3d="' + escAttr(ic.id) + '" data-finish="' + finish + '" data-play="once" data-name="' + name + '" style="width:100%;height:100%;display:block"></canvas>';
    return '<span data-i3d="' + mode + '" aria-hidden="true" title="' + name + '" style="' + box + '">' + inner + '</span>';
  }
  var addStyle = function (attrs, css) { return /style="/.test(attrs) ? attrs.replace(/style="/, 'style="' + css + ';') : attrs + ' style="' + css + '"'; };
  function dress(html, icons, o) {
    html = String(html || ''); if (html.indexOf(TOK_A) < 0) return html;
    var used = {}, size = (o && o.size) || 54;
    var put = function (k, mode) { var ic = icons && icons[+k]; if (!ic || used[k]) return ''; used[k] = 1; return iconHtml(ic, mode, o); };
    // A heading that also carries a flat icon (documents put one before each section) keeps only the 3D object.
    html = html.replace(/<(h[1-6])([^>]*)>\s*(<span[^>]*data-ph[^>]*>\s*<\/span>\s*)?\uE000(\d+)\uE001[ \t]*(<span[^>]*data-ph[^>]*>\s*<\/span>\s*)?/g, function (_, tag, attrs, flatA, k, flatB) { var ic = put(k, 'head'); return '<' + tag + attrs + '>' + (ic || (flatA || '') + (flatB || '')); });
    // A paragraph or list item: the object goes where the point's words begin. The renderer may open wrappers first
    // (its own marker span, a content span, bold), so those are stepped over and kept. The marker span of a bullet is
    // empty; the one of a numbered item holds its number ("7"), so a few characters of text are allowed inside it.
    html = html.replace(/<(p|li)([^>]*)>((?:\s*<(?:span|strong|b|em)[^>]*>(?:[^<\uE000]{0,8}<\/span>)?)*\s*)\uE000(\d+)\uE001[ \t]*/g, function (_, tag, attrs, lead, k) { var ic = put(k, 'lead'); return '<' + tag + (ic ? addStyle(attrs, 'min-height:' + (size + 4) + 'px') : attrs) + '>' + lead + ic; });
    return html.replace(/\uE000\d+\uE001[ \t]?/g, '');
  }
  /** A PNG of an object's rest frame, for places a canvas cannot live. '' until it has been drawn once; then 'aim3d:still' fires. */
  var stills = {}, stillBusy = {};
  function still(id, finish) {
    var key = id + '|' + (finish || DEFAULT_FINISH); if (stills[key]) return stills[key];
    var S = window.Sheroo3D; if (!S || stillBusy[key] || !document.body) return '';
    stillBusy[key] = 1;
    var c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed; left:-9999px; top:0; width:108px; height:108px; pointer-events:none;';
    document.body.appendChild(c);
    var tries = 0, drawn = 0;
    (function go() {
      var ok = false; try { ok = S.render(id, c, 0, 0, { finish: finish || DEFAULT_FINISH }) !== false; } catch (e) { ok = false; }
      tries++; if (ok) drawn++;
      // Drawn twice, a moment apart: textures and late model packs can land after the first frame.
      if (drawn >= 2) { try { stills[key] = c.toDataURL('image/png'); } catch (e) { /* tainted canvas: keep the canvas path only */ } c.remove(); delete stillBusy[key]; if (stills[key]) { try { window.dispatchEvent(new CustomEvent('aim3d:still')); } catch (e) { /* old browsers */ } } }
      else if (tries < 10) setTimeout(go, 320);
      else { c.remove(); delete stillBusy[key]; }
    })();
    return '';
  }

  /* ---------------------------------------------------------------- matching: words
   * STOP words carry no object. SYN maps everyday words to the library's own vocabulary (checked against the catalog:
   * every target on the right is a word that appears in an object name). STRONG is the short list of words that may
   * trigger an icon without the model asking for one (the fallback); everything ambiguous is left out on purpose. */
  var STOP = {}; ('a an the and or but if then so of in on at to for from by with without into onto over under about as is are was were be been being am do does did done have has had having will would can could should may might must shall this that these those it its their there here what which who whom whose when where why how i you he she we they me him her us them my your his our mine yours all any both each few more most other some such no nor not only own same than too very just also etc via per vs using use used make made get got one two three first second new best good great better top need needs want wants like please thanks thank hello hi hey explain tell give show write create help me').split(' ').forEach(function (w) { STOP[w] = 1; });
  var SYN = {
    // launches, growth, business
    launch: 'rocket', launching: 'rocket', startup: 'rocket', startups: 'rocket', spaceship: 'rocket', growth: 'growth trending chart', grow: 'growth seedling', scale: 'growth trending', revenue: 'coins cash chart', sales: 'chart cash receipt', profit: 'coins moneybag', money: 'coins cash wallet', finance: 'coins wallet chart', financial: 'coins wallet chart', budget: 'wallet coins', budgeting: 'wallet coins', investing: 'chart coins', investment: 'chart coins', invest: 'chart coins', stocks: 'candlestick chart trending', stock: 'candlestick chart trending', market: 'chart storefront', pricing: 'price tag', price: 'price tag', payment: 'payment credit wallet', payments: 'payment credit wallet', bank: 'building coins', banking: 'building coins', tax: 'receipt invoice', taxes: 'receipt invoice', ecommerce: 'shopping cart', shop: 'shopping cart storefront', store: 'storefront shopping', retail: 'storefront shopping', marketing: 'megaphone speakerphone', advertising: 'megaphone ad', campaign: 'megaphone flag', brand: 'badge palette', business: 'briefcase building', company: 'building briefcase', strategy: 'target chess compass', goal: 'target flag', goals: 'target flag', objective: 'target', okr: 'target', kpi: 'gauge chart', metrics: 'gauge chart', analytics: 'chart dashboard', data: 'database chart', statistics: 'chart', report: 'report chart', forecast: 'trending chart', award: 'trophy medal', win: 'trophy', winner: 'trophy medal', success: 'trophy', competition: 'trophy podium', leadership: 'crown flag', productivity: 'checklist stopwatch', project: 'kanban checklist', roadmap: 'roadmap timeline', plan: 'calendar checklist', planning: 'calendar checklist', schedule: 'calendar', deadline: 'hourglass alarm', time: 'clock', meeting: 'calendar users', negotiation: 'handshake scale', contract: 'contract certificate', legal: 'scales gavel scale', law: 'scales gavel scale', compliance: 'shield checklist', hiring: 'users briefcase', career: 'briefcase ladder', job: 'briefcase', resume: 'id file',
    // technology
    ai: 'robot brain sparkles', llm: 'robot brain', chatbot: 'robot message', agent: 'robot', agents: 'robot', automation: 'automation robot', machine: 'robot circuit', learning: 'brain book', neural: 'brain network', software: 'brackets browser', code: 'brackets braces terminal', programming: 'brackets terminal', coding: 'brackets terminal', developer: 'brackets terminal', javascript: 'braces brackets', python: 'terminal brackets', typescript: 'braces brackets', react: 'components braces', algorithm: 'graph brackets', api: 'api webhook', backend: 'server database', frontend: 'browser components', website: 'browser world', web: 'browser world', internet: 'world wifi', app: 'app device', mobile: 'phone device', cloud: 'cloud', devops: 'server git', kubernetes: 'server cloud', docker: 'box server', server: 'server', database: 'database', sql: 'sql database', security: 'shield lock', cybersecurity: 'shield lock', privacy: 'lock shield', password: 'password lock key', encryption: 'lock key', authentication: 'fingerprint key', hacking: 'bug shield', bug: 'bug', debugging: 'bug', testing: 'test flask', git: 'git', github: 'git', network: 'network topology', hardware: 'circuit chip', chip: 'chip circuit', computer: 'laptop monitor', laptop: 'laptop', search: 'search magnifier', seo: 'seo search', design: 'palette brush', ux: 'palette pointer', ui: 'palette components', email: 'mail envelope', newsletter: 'mail news', notification: 'bell notification', video: 'video camera', photo: 'photo camera', photography: 'camera photo', music: 'music headphones', podcast: 'microphone headphones', audio: 'headphones microphone', game: 'controller dice', gaming: 'controller', blockchain: 'cube coin', crypto: 'coin currency', bitcoin: 'coin currency',
    // learning and science
    education: 'school book', school: 'school backpack', study: 'book notebook', studying: 'book notebook', exam: 'exam certificate', course: 'graduation book', university: 'graduation school', college: 'graduation school', teaching: 'chalkboard school', teacher: 'chalkboard', student: 'backpack book', writing: 'pencil notebook', essay: 'pencil file', reading: 'book', language: 'world message', math: 'math', mathematics: 'math', science: 'flask atom', physics: 'atom', quantum: 'atom', chemistry: 'flask', biology: 'dna microscope', genetics: 'dna', research: 'microscope search', experiment: 'flask', space: 'rocket planet', astronomy: 'telescope planet', history: 'hourglass scroll', idea: 'bulb', ideas: 'bulb', lightbulb: 'bulb', creativity: 'bulb palette', innovation: 'bulb rocket', brainstorm: 'bulb brain', knowledge: 'book brain', puzzle: 'puzzle', problem: 'puzzle', solution: 'key bulb', quiz: 'quiz question',
    // health, life, places
    health: 'heart checkup', medical: 'stethoscope hospital', medicine: 'stethoscope aid', doctor: 'stethoscope', hospital: 'hospital', fitness: 'barbell run', workout: 'barbell dumbbell', exercise: 'barbell run', running: 'run stopwatch', nutrition: 'apple', diet: 'apple', coffee: 'coffee', sleep: 'moon', meditation: 'leaf heart', mindfulness: 'leaf heart', wellbeing: 'heart leaf', love: 'heart', relationship: 'heart users', family: 'home users', friends: 'friends users', team: 'users team', teamwork: 'users puzzle', community: 'users world', customer: 'users headset', customers: 'users headset', support: 'headset lifebuoy', feedback: 'message rating', review: 'rating star', travel: 'map compass', trip: 'map route', vacation: 'map sun', flight: 'jet plane', airplane: 'jet plane', plane: 'jet plane', aviation: 'jet', hotel: 'hotel', navigation: 'compass gps', location: 'location pin', city: 'building', house: 'home', home: 'home', moving: 'truck box', shipping: 'truck package', delivery: 'truck package', logistics: 'truck route', environment: 'leaf world', climate: 'world leaf', sustainability: 'leaf recycle', energy: 'bolt battery', solar: 'sun bolt', electricity: 'bolt plug', nature: 'leaf tree', garden: 'garden plant', weather: 'sun cloud', celebration: 'party balloon firework', party: 'balloon cake', birthday: 'cake gift', holiday: 'gift balloon', gift: 'gift', news: 'news newspaper', event: 'calendar ticket', sport: 'trophy whistle', sports: 'trophy whistle', film: 'movie clapperboard film', movie: 'movie clapperboard film', art: 'palette brush', fashion: 'shopping tag', voting: 'poll checklist', election: 'poll flag', safety: 'shield lifebuoy', emergency: 'sos lifebuoy', tools: 'tools wrench', repair: 'wrench tools', construction: 'hammer wrench', manufacturing: 'gears conveyor', settings: 'settings gears'
  };
  /** Words that can stand for an object on their own. The fallback (no tag from the model) only fires on these. */
  var STRONG = {}; ('rocket launch startup growth revenue money finance budget investing stocks payment ecommerce marketing strategy goal goals analytics award trophy roadmap deadline ai chatbot automation programming coding algorithm api database security cybersecurity privacy password encryption cloud server email podcast music photography blockchain crypto education exam university science physics chemistry biology research astronomy idea ideas innovation health fitness workout nutrition coffee travel trip vacation flight hotel shipping delivery climate sustainability energy solar birthday celebration calendar shield lock chart wallet coin bulb brain robot globe heart target gift camera laptop puzzle microscope flask briefcase').split(' ').forEach(function (w) { STRONG[w] = 1; });
  /** Topics where a playful object would be wrong, checked against the user's words and the answer. Whole words only:
   *  the pattern once matched word beginnings, so "deadline", "kills momentum" and "dead simple" hid every object. */
  var SENSITIVE = /\b(deaths?|died|dying|funerals?|grief|griev(?:e|es|ed|ing)|bereave\w*|condolences?|suicid\w*|self[- ]harm\w*|murder\w*|homicides?|killed|killings?|abus(?:e|es|ed|ing|ive)|assault\w*|rap(?:e|ed|es|ist)|cancers?|tumou?rs?|terminal illness|miscarriages?|stillbirth|overdos(?:e|es|ed)|war crimes?|genocide|massacres?|mass shooting|shot dead|terroris[mt]s?|bombings?|hostages?|trafficking|eating disorders?|depress(?:ed|ion)|trauma\w*|ptsd|tragedy|tragedies|tragic|victims?)\b/i;

  /** Light stemmer: plurals and -ing only, so "charts" finds "chart" without merging unrelated words. */
  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
    if (w.length > 4 && /(sses|shes|ches|xes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function words(text) { return String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }
  /** Optimal string alignment distance (insert, delete, substitute, transpose), cut off above `max`. */
  function editDistance(a, b, max) {
    var la = a.length, lb = b.length; if (Math.abs(la - lb) > max) return max + 1;
    var prev2 = null, prev = [], cur = [], i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur = [i]; var best = cur[0];
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (prev2 && i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, prev2[j - 2] + 1);
        cur[j] = v; if (v < best) best = v;
      }
      if (best > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[lb];
  }

  /* ---------------------------------------------------------------- matching: the index
   * Built once from the library's catalog (6,300 entries) and rebuilt when the catalog changes. Each entry keeps its
   * name words (and stems); two inverted maps go from a word to the entries that carry it in their name or in their
   * tags. Badges, keycaps and device screens are browsable in the library but never offered automatically. */
  var INDEX = null, MEMO = {};
  function buildIndex() {
    var S = window.Sheroo3D; if (!S) return null;
    var list = S.search('', {}), metas = [], name = {}, tag = {}, bestForm = {};
    // The icon kit lists a glyph once per team, each time in another form (ik.<team>.<glyph>.<form>). One is kept: the form
    // that reads best beside text. Floating glyph first, then tile, hex and coin; seals, shields and bubbles last, since their
    // frame says something of its own (a "user" on a seal reads as an award).
    var FORM_RANK = 'FTHCPBSX';
    list.forEach(function (e) { if (e.id.indexOf('ik.') !== 0) return; var p = e.id.split('.'), r = FORM_RANK.indexOf(p[3]); if (r < 0) r = 99; if (!bestForm[p[2]] || r < bestForm[p[2]].r) bestForm[p[2]] = { id: e.id, r: r }; });
    var put = function (map, w, i) { (map[w] || (map[w] = [])).push(i); };
    list.forEach(function (e) {
      if (/^(bp|bs|kc)\./.test(e.id)) return;
      var glyph = e.id.indexOf('ik.') === 0 ? e.id.split('.')[2] : '';
      if (glyph && bestForm[glyph].id !== e.id) return;
      var label = String(e.name).replace(/ \([a-z ]+\)$/i, '');
      var nt = words(label), i = metas.length, hand = e.kind === 'sheroo' && e.id.indexOf('fg-') !== 0;
      metas.push({ e: e, name: label, nt: nt, n: nt.length || 1, group: glyph ? 'icon' : hand ? 'model' : e.kind === 'glossy' ? 'glossy' : e.id.indexOf('dv.') === 0 ? 'device' : 'forge' });
      var seen = {};
      nt.forEach(function (w) { [w, stem(w)].forEach(function (x) { if (!seen['n' + x]) { seen['n' + x] = 1; put(name, x, i); } }); });
      words(e.tags).forEach(function (w) { [w, stem(w)].forEach(function (x) { if (!seen['n' + x] && !seen['t' + x]) { seen['t' + x] = 1; put(tag, x, i); } }); });
    });
    MEMO = {};
    return (INDEX = { metas: metas, name: name, tag: tag, vocab: Object.keys(name), size: list.length });
  }
  function index() { var S = window.Sheroo3D; if (!S) return null; if (!INDEX || INDEX.size !== S.count) buildIndex(); return INDEX; }
  if (typeof window.addEventListener === 'function') window.addEventListener('sheroo3d:catalog', function () { INDEX = null; });

  /** How much each kind of object is preferred on a surface: icons first in chat, hand-built models first as covers. */
  var PREF = {
    chat: { icon: 1, model: 0.97, glossy: 0.93, device: 0.85, forge: 0.75 },
    cover: { model: 1, icon: 0.97, glossy: 0.94, device: 0.85, forge: 0.75 }
  };
  /**
   * The closest vocabulary word for a word the library does not know (typos, near spellings). Same first letter,
   * one edit for words of 4–7 letters, two for longer ones. Returns '' when nothing is close enough.
   */
  function fuzzyWord(w, ix) {
    if (w.length < 4 || ix.name[w]) return '';
    var max = w.length >= 8 ? 2 : 1, best = '', bd = max + 1, c0 = w.charCodeAt(0);
    for (var i = 0; i < ix.vocab.length; i++) {
      var v = ix.vocab[i]; if (v.charCodeAt(0) !== c0 || v.length < 4) continue;
      var d = editDistance(w, v, max); if (d < bd || (d === bd && v.length < best.length)) { bd = d; best = v; }
    }
    return bd <= max ? best : '';
  }
  /**
   * The best catalog entry for one concept ("rocket", "bar chart", "security").
   * Every query word earns its best evidence on an entry: a whole name word (1), a name prefix or stem (0.8), a
   * typo-corrected name word (0.72), a synonym in the name (0.9: "security" should find Shield before a generated
   * "Security app" card), the entry's tags (0.5), a synonym in the tags (0.3).
   * confidence = (0.6 × strongest word + 0.4 × average word) × (0.7 + 0.3 × share of the name explained) × kind preference.
   * So "rocket" → Rocket scores 1.0, "security" → Shield 0.9, and a tag-only hit can never clear the 0.5 bar alone.
   */
  function bestFor(concept, surface) {
    var ix = index(); if (!ix) return null;
    // The same concept is asked for again on every tick of a streaming answer: remember the result.
    var memoKey = (surface === 'chat' ? 'c|' : 'v|') + concept;
    if (MEMO[memoKey] !== undefined) return MEMO[memoKey];
    var found = bestForUncached(concept, surface, ix);
    MEMO[memoKey] = found;
    return found;
  }
  function bestForUncached(concept, surface, ix) {
    var q = words(concept).filter(function (w) { return (w.length > 2 || w === 'ai' || w === 'ui' || w === 'ux') && !STOP[w]; }).slice(0, 4);
    if (!q.length) return null;
    var pref = PREF[surface === 'chat' ? 'chat' : 'cover'], cand = {}, fuzzed = '';
    // For each query word: the vocabulary words that count as evidence, with their weight.
    var Q = q.map(function (w) {
      var s = stem(w), ev = {}; ev[w] = 1; ev[s] = 1;
      if (s.length >= 4) ix.vocab.forEach(function (v) { if (!ev[v] && v.length > s.length && v.indexOf(s) === 0 && v.length - s.length <= 3) ev[v] = 0.8; });
      if (!ix.name[w] && !ix.name[s] && !ix.tag[w] && !ix.tag[s] && !SYN[w] && !SYN[s]) { var f = fuzzyWord(w, ix); if (f) { ev[f] = 0.72; fuzzed = f; } }
      var syn = (SYN[w] || SYN[s] || '').split(' ').filter(Boolean);
      // Synonyms are listed best first: 0.9 for the first, a little less for each one after it.
      syn.forEach(function (x, k) { if (!ev[x]) ev[x] = Math.max(0.78, 0.9 - k * 0.04); });
      Object.keys(ev).forEach(function (v) { (ix.name[v] || []).forEach(function (i) { cand[i] = 1; }); });
      return { w: w, s: s, ev: ev, syn: syn };
    });
    var best = null;
    Object.keys(cand).forEach(function (k) {
      var m = ix.metas[k], hit = {}, total = 0, head = 0;
      Q.forEach(function (qq) {
        var b = 0;
        m.nt.forEach(function (nw) { var wv = qq.ev[nw] || qq.ev[stem(nw)] || 0; if (wv > 0) { hit[nw] = 1; if (wv > b) b = wv; } });
        if (!b) { var tg = ix.tag[qq.w] || ix.tag[qq.s]; if (tg && tg.indexOf(+k) >= 0) b = 0.5; else if (qq.syn.some(function (x) { var t2 = ix.tag[x]; return t2 && t2.indexOf(+k) >= 0; })) b = 0.3; }
        total += b; if (b > head) head = b;
      });
      var conf = (0.6 * head + 0.4 * (total / Q.length)) * (0.7 + 0.3 * (Object.keys(hit).length / m.n)) * (pref[m.group] || 0.8);
      if (!best || conf > best.conf || (conf === best.conf && m.e.name.length < best.m.e.name.length)) best = { m: m, conf: conf };
    });
    if (!best) return null;
    var e = best.m.e;
    return { id: e.id, name: best.m.name, kind: e.kind, group: best.m.group, score: Math.round(best.conf * 100) / 100, concept: concept, fuzzy: fuzzed };
  }

  /**
   * Objects for a surface. o = { concepts: [from the model's tag], text: the user's own words, context: generated
   * copy such as a title, surface, limit }.
   * Concepts are trusted (bar 0.5). Without any, the fallback looks for STRONG words only (bar 0.6), first in the
   * user's words and then in the context, so what the user asked for outranks a word the copy happens to contain
   * (a travel site whose hero mentions "a budget" gets a map, not a wallet). It offers at most two.
   * Sensitive text returns nothing. Synchronous: returns [] until the library has loaded.
   */
  function pick(o) {
    o = o || {}; var out = [], seen = {}, limit = Math.max(1, o.limit || 3), surface = o.surface || 'chat';
    if (!index() || SENSITIVE.test(String(o.text || '') + ' ' + String(o.context || ''))) return out;
    var take = function (concept, bar) {
      if (out.length >= limit) return; var b = bestFor(concept, surface);
      if (!b || b.score < bar || seen[b.id] || seen['n:' + b.name]) return;
      seen[b.id] = seen['n:' + b.name] = 1; out.push(b);
    };
    (o.concepts || []).slice(0, 4).forEach(function (c) { take(c, 0.5); });
    if (!out.length && (o.text || o.context)) {
      limit = Math.min(limit, 2); var used = {};
      [o.text, o.context].forEach(function (src) {
        words(String(src || '').slice(0, 600)).forEach(function (w) { var s = stem(w); if ((STRONG[w] || STRONG[s]) && !used[s]) { used[s] = 1; take(STRONG[w] ? w : s, 0.6); } });
      });
    }
    return out;
  }
  /**
   * Candidates for a piece of text (a slide's own words), best first: the surgical picks, then the library's own
   * sentence matcher. Used by the Slides "3D icon" block, where the user asked for an object and can cycle through these.
   */
  function options(text, limit) {
    var S = window.Sheroo3D, out = [], seen = {};
    if (!S || !index()) return out;
    var add = function (id, name) { if (seen[id] || seen['n:' + name] || /^(bp|bs|kc|dv)\./.test(id)) return; seen[id] = seen['n:' + name] = 1; out.push({ id: id, name: name }); };
    pick({ text: text, surface: 'cover', limit: 2 }).forEach(function (x) { add(x.id, x.name); });
    try { S.match(String(text || ''), { limit: 24 }).forEach(function (e) { add(e.id, e.name); }); } catch (e) { /* the matcher needs the catalog only */ }
    return out.slice(0, limit || 8);
  }
  /**
   * Objects for the points the model tagged. marks come from strip(); o = { text: the user's words, answer: the clean
   * answer, limit, avoid: [ids already used on the page] }. Stricter than pick(): a point gets an object only when the
   * tag names it outright or through a direct synonym (0.8 or better), so a loose match is left out, never guessed.
   * Nothing for sensitive topics or for an answer too short to carry an object. Returns [{ id, name, pos, concept }].
   */
  function pickMarks(marks, o) {
    o = o || {}; var out = [], seen = {}, limit = Math.max(1, o.limit || 4);
    if (!marks || !marks.length || !index()) return out;
    if (SENSITIVE.test(String(o.text || '')) || SENSITIVE.test(String(o.answer || '').slice(0, 4000))) return out;
    if (o.answer != null && String(o.answer).length < 160) return out;
    (o.avoid || []).forEach(function (id) { seen[id] = 1; });
    marks.forEach(function (mk) {
      if (out.length >= limit) return;
      var b = bestFor(mk.concept, 'chat');
      if (!b || b.score < 0.8 || seen[b.id] || seen['n:' + b.name]) return;
      seen[b.id] = seen['n:' + b.name] = 1;
      // `at` is the first words of the point: weave() checks them, so an object never lands in text that has since changed.
      out.push({ id: b.id, name: b.name, pos: mk.pos, concept: mk.concept, at: o.answer != null ? String(o.answer).substr(mk.pos, 16) : undefined });
    });
    return out;
  }
  /* ---------------------------------------------------------------- objects from the answer's own words
   * The model does not tag every answer, agents and teams are never asked to, and answers saved before tags had
   * places carry none. So the points of an answer are also read here. A heading, a top-level list item or a
   * paragraph gets an object when its opening words (the heading, a bold lead, or the first clause) contain a word
   * from POINT: a short list of words that each name one obvious object. Words that are often used in another sense
   * ("lock down", "book a call", "in-house", "key point", "at the same time", "it supports") are left out on purpose. */
  var POINT = {};
  [
    ['target', 'goal goals objective objectives target targets'], ['rocket', 'launch launches launching launched startup startups'],
    ['users', 'team teams people audience audiences customer customers user users community member members hire hiring recruit recruiting'],
    ['message', 'message messages messaging feedback'], ['price tag', 'price prices pricing'], ['wallet', 'budget budgets budgeting'],
    ['coins', 'cost costs revenue profit profits income spending'], ['cash', 'money cash sales'], ['money bag', 'funding fundraising investor investors'],
    ['timeline', 'timeline timelines'], ['roadmap', 'roadmap'], ['flag', 'milestone milestones'],
    ['calendar', 'plan plans planning schedule schedules calendar date dates week weeks weekly month months monthly'], ['hourglass', 'deadline deadlines'],
    ['shield', 'risk risks security safety protect protection'], ['lock', 'privacy encryption'], ['password', 'password passwords login'],
    ['gauge', 'metric metrics measure measuring kpi kpis'], ['bar chart', 'analytics results track tracking'], ['database', 'database databases'],
    ['flask', 'test tests testing experiment experiments'], ['search', 'research search'], ['bulb', 'idea ideas'],
    ['puzzle', 'problem problems challenge challenges'], ['chess knight', 'strategy strategies'], ['focus', 'focus priority priorities'],
    ['growth', 'growth grow growing scale scaling'], ['megaphone', 'marketing press announce announcement announcements promotion'],
    ['mail', 'email emails newsletter inbox'], ['browser', 'website websites landing'], ['video', 'video videos'],
    ['presentation', 'demo demos pitch presentation presentations slides'], ['heart handshake', 'partner partners partnership partnerships'],
    ['contract', 'contract contracts'], ['scales', 'legal'], ['graduation cap', 'training course courses onboarding'],
    ['book', 'learn learning reading docs documentation guide handbook'], ['checklist', 'checklist checklists tasks'], ['tools', 'tools tooling'],
    ['automation', 'automation automate'], ['ai', 'ai'], ['robot', 'chatbot chatbots bot bots'], ['code brackets', 'code coding programming'],
    ['api', 'api apis'], ['server', 'server servers'], ['cloud', 'cloud'], ['palette', 'design'], ['package', 'product products'],
    ['trophy', 'win wins success'], ['party popper', 'celebrate celebration'],
    ['gift', 'reward rewards incentive incentives bonus gift gifts'], ['discount', 'discount discounts coupon coupons'],
    ['truck', 'shipping delivery logistics'], ['box', 'inventory'], ['location', 'location locations'], ['map', 'travel trip map'],
    ['route', 'route routes'], ['jet', 'flight flights'], ['hotel', 'hotel hotels'], ['heart', 'health'], ['moon', 'sleep'],
    ['barbell', 'workout workouts fitness'], ['apple', 'diet nutrition'], ['leaf', 'sustainability meditation mindfulness'],
    ['bolt', 'energy electricity'], ['sun', 'solar'], ['battery', 'battery batteries'], ['globe', 'climate'], ['piggy bank', 'savings'],
    ['receipt', 'tax taxes'], ['school', 'school'], ['exam', 'exam exams'], ['math', 'math maths mathematics'], ['atom', 'physics'],
    ['dna', 'biology genetics'], ['pencil', 'writing draft drafts'], ['notebook', 'notes'],
    ['phone', 'phone mobile'], ['camera', 'photo photos camera'], ['music', 'music'], ['microphone', 'podcast interview interviews'],
    ['news', 'news'], ['ticket', 'events conference webinar'], ['clipboard', 'survey surveys'], ['signpost', 'decision decisions decide'],
    ['compass', 'direction'], ['telescope', 'vision'], ['stopwatch', 'speed'], ['funnel', 'funnel'], ['briefcase', 'career job jobs'],
    ['shopping cart', 'shopping'], ['payment card', 'payment payments'], ['invoice', 'invoice invoices billing'],
    ['certificate', 'certificate certification'], ['plant', 'garden gardening plants'], ['stethoscope', 'doctor medical']
  ].forEach(function (r) { r[1].split(' ').forEach(function (w) { POINT[w] = r[0]; }); });
  /**
   * The blocks of an answer that can carry an object: headings, top-level list items and paragraphs, outside code
   * fences, tables and quotes. Each one has
   *   pos    where its words begin (the place strip() gives a tag in the same block);
   *   kind   'head' | 'item' | 'para';   len  the length of its first line;
   *   intro  a paragraph that only introduces what follows: a short one ending in a colon, or the first paragraph
   *          of the answer when a list or a heading comes straight after it;
   *   first  object names found in its opening words (the heading, a bold lead, or the first clause), in order.
   */
  function points(text) {
    var t = String(text || ''), out = [], at = 0, fence = false, blank = true;
    // A hyphenated compound ("by-product", "cost-effective", "data-driven") describes something else, so it names no object.
    var found = function (s) { var list = []; words(String(s).replace(/[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+/g, ' ')).forEach(function (w) { var c = POINT[w] || POINT[stem(w)]; if (c && list.indexOf(c) < 0) list.push(c); }); return list; };
    t.split('\n').forEach(function (line) {
      var start = at, body = line.replace(/^[ \t]+/, ''), indent = line.length - body.length, m = null, kind = '';
      at += line.length + 1;
      if (/^(```|~~~)/.test(body)) { fence = !fence; blank = false; return; }
      if (fence) return;
      if (!body) { blank = true; return; }
      if ((m = /^#{1,6}[ \t]+/.exec(body))) kind = 'head';
      else if ((m = /^(?:[-*+]|\d{1,3}[.)])[ \t]+/.exec(body))) kind = indent < 2 ? 'item' : '';
      else if (blank && !/^[|>!<]/.test(body) && !/^([-*_=])\1{2,}[ \t]*$/.test(body)) kind = 'para';
      blank = kind === 'head';   // the line under a heading starts a paragraph; the line under a list item continues it
      if (!kind) return;
      var s = body.slice(m ? m[0].length : 0), bold = /^(\*\*|__)(.{2,90}?)\1/.exec(s), first = s;
      if (bold) first = bold[2];
      else if (kind !== 'head') {
        // The first clause. A lead-in of a few words before a comma ("First,", "At the same time,") is read past.
        var cut = 0, from = 0;
        do { var r = s.slice(from).search(/[.,:;!?(\u2013\u2014]/); cut = r < 0 ? s.length : from + r; from = cut + 1; } while (cut < s.length && s.charAt(cut) === ',' && words(s.slice(0, cut)).length < 5);
        first = s.slice(0, Math.min(cut, 110));
      }
      out.push({ pos: start + indent + (m ? m[0].length : 0), kind: kind, len: s.length, intro: kind === 'para' && s.length < 100 && /[:\uFF1A][ \t*_]*$/.test(s), first: found(first) });
    });
    // The first paragraph, when a list or a heading follows it directly, only opens the answer.
    if (out.length > 1 && out[0].kind === 'para' && out[1].kind !== 'para') out[0].intro = true;
    return out;
  }
  /**
   * The objects for an answer, each with its place. o = { marks: tags from strip(), keep: objects already saved with
   * the answer, text: the user's words, limit, avoid: [ids already used on the page] }.
   *   1. What was saved with the answer, then what the model tagged (matched as in pickMarks: an outright name or a
   *      direct synonym, 0.8 or better).
   *   2. Then the answer's own words (points), in reading order, up to the limit. Only the opening words of a point
   *      count; a word further into the sentence is not what the point is about.
   * In an answer with several headings, a heading with an object speaks for its section, so nothing is added under
   * it; a single heading is a title and the points under it still get theirs. A line that only introduces a list
   * is not a point. Nothing for sensitive topics or short answers; nothing from step 2 when the answer is mostly code
   * or a table. Returns [{ id, name, pos, concept, at }] in reading order; [] until the library has loaded.
   */
  function place(text, o) {
    o = o || {}; var t = String(text == null ? '' : text), out = [], seen = {}, limit = Math.max(1, o.limit || 4);
    if (!index() || t.length < 160) return out;
    if (SENSITIVE.test(String(o.text || '')) || SENSITIVE.test(t.slice(0, 4000))) return out;
    var pts = points(t), busy = {}, shut = {}, heads = pts.filter(function (p) { return p.kind === 'head'; }).length;
    var owner = function (pos) { var k = -1; for (var i = 0; i < pts.length && pts[i].pos <= pos; i++) k = i; return k; };            // the point a place belongs to
    var headOf = function (k) { for (var i = k; i >= 0; i--) if (pts[i].kind === 'head') return i; return -1; };                    // the heading it sits under
    var claim = function (k) { if (k >= 0) { busy[k] = 1; if (pts[k].kind === 'head' && heads > 1) shut[k] = 1; } };
    var free = function (k) { return !busy[k] && !pts[k].intro && (pts[k].kind === 'head' || !shut[headOf(k)]); };
    var add = function (concept, pos) {
      var b = bestFor(concept, 'chat');
      if (!b || b.score < 0.8 || seen[b.id] || seen['n:' + b.name]) return false;
      seen[b.id] = seen['n:' + b.name] = 1;
      out.push({ id: b.id, name: b.name, pos: pos, concept: concept, at: t.substr(pos, 16) });
      return true;
    };
    (o.avoid || []).forEach(function (id) { seen[id] = 1; });
    (o.keep || []).forEach(function (ic) {
      if (out.length >= limit || !ic || ic.pos == null || seen[ic.id] || seen['n:' + ic.name] || (ic.at != null && t.substr(ic.pos, ic.at.length) !== ic.at)) return;
      var k = owner(ic.pos); if (k >= 0 && (busy[k] || pts[k].intro)) return;
      seen[ic.id] = seen['n:' + ic.name] = 1; out.push(ic); claim(k);
    });
    (o.marks || []).forEach(function (mk) {
      var k = owner(mk.pos);
      if (out.length >= limit || (k >= 0 && (busy[k] || pts[k].intro))) return;
      if (add(mk.concept, mk.pos)) claim(k);
    });
    var code = 0, rows = 0, full = 0;
    t.split('```').forEach(function (part, i) { if (i % 2) code += part.length; });
    t.split('\n').forEach(function (l) { if (/\S/.test(l)) { full++; if (/^\s*\|/.test(l)) rows++; } });
    if (code <= t.length * 0.4 && rows <= full * 0.4) {
      pts.forEach(function (p, k) {
        if (out.length >= limit || !free(k) || (p.kind === 'para' && p.len < 80) || (p.kind === 'item' && p.len < 40)) return;
        for (var i = 0; i < p.first.length; i++) if (add(p.first[i], p.pos)) { claim(k); break; }
      });
    }
    return out.sort(function (a, b) { return a.pos - b.pos; });
  }

  /** pick() after the library has loaded. Never rejects: a failed load resolves with []. */
  function pickAsync(o) { return load().then(function () { return pick(o); }).catch(function () { return []; }); }

  /**
   * Library search with a typo-tolerant second pass, for the 3D assets page: when the plain search finds nothing,
   * each word is corrected to its nearest vocabulary word and the search runs again.
   * Returns { list, corrected } where corrected is the query that was actually used ('' when unchanged).
   */
  function find(q, opt) {
    var S = window.Sheroo3D; if (!S) return { list: [], corrected: '' };
    var list = S.search(q, opt || {}); if (list.length || !String(q || '').trim()) return { list: list, corrected: '' };
    var ix = index(); if (!ix) return { list: list, corrected: '' };
    var changed = false, fixed = words(q).map(function (w) { var s = stem(w); if (ix.name[w] || ix.name[s] || ix.tag[w] || ix.tag[s]) return w; var f = fuzzyWord(w, ix) || (SYN[w] || SYN[s] || '').split(' ')[0]; if (f) { changed = true; return f; } return w; }).join(' ');
    if (!changed) return { list: list, corrected: '' };
    list = S.search(fixed, opt || {});
    return { list: list, corrected: list.length ? fixed : '' };
  }

  /* ---------------------------------------------------------------- painting canvases
   * Any <canvas data-aim3d="<catalog id>" data-finish="x3f7ef6" data-play="once"> is painted by scan().
   * The canvas needs a CSS size; the library sizes its backing store from it (device pixel ratio capped at 2). */
  var io = null, players = [];
  function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function finishOf(el) { return el.getAttribute('data-finish') || DEFAULT_FINISH; }
  /** A theme colour (#RRGGBB) as a library finish id; anything else falls back to AIMinds azure. */
  function finishFor(hex) { var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim()); return m ? 'x' + m[1].toLowerCase() : DEFAULT_FINISH; }
  function stopPlayer(el) { for (var i = players.length - 1; i >= 0; i--) if (players[i].el === el) { players[i].h.stop(); players.splice(i, 1); } }
  /** Draws the rest frame. Textures and late model packs can land a moment later, so it is drawn again twice. */
  function rest(el) {
    var S = window.Sheroo3D, id = el.getAttribute('data-aim3d'); if (!S || !id) return;
    // data-oid lets the library drop a late texture or WinKraft redraw that was queued for a previous object.
    el.dataset.oid = id;
    var go = function () { if (el.isConnected && el.getAttribute('data-aim3d') === id && !players.some(function (p) { return p.el === el; })) { try { S.render(id, el, 0, 0, { finish: finishOf(el), screen: SCREEN }); } catch (e) { /* a broken model must not break the page */ } } };
    go(); setTimeout(go, 350); setTimeout(go, 1200);
  }
  /** Plays the object's hero performance once (or loops it while hovered). At most three play at a time. */
  function play(el, loop) {
    var S = window.Sheroo3D, id = el.getAttribute('data-aim3d'); if (!S || !id || reduced()) return;
    stopPlayer(el);
    while (players.length >= 3) { var old = players.shift(); old.h.stop(); rest(old.el); }
    el.dataset.oid = id;
    var h = S.play(id, el, { finish: finishOf(el), loop: !!loop, screen: SCREEN });
    players.push({ el: el, h: h });
    if (!loop) { var dur = ((S.get(id) || {}).dur || 2.6) * 1000 + 400; setTimeout(function () { if (players.some(function (p) { return p.h === h; })) { stopPlayer(el); rest(el); } }, dur); }
  }
  function paint(el) {
    var id = el.getAttribute('data-aim3d'); if (!id) return;
    var key = id + '|' + finishOf(el);
    if (el._aim3d === key) return;
    if (!window.Sheroo3D) { load().then(function () { paint(el); }).catch(noop); return; }
    // A reused canvas still shows the previous object: clear it before the new one draws.
    if (el._aim3d) { stopPlayer(el); try { el.getContext('2d').clearRect(0, 0, el.width, el.height); } catch (e) { /* not painted yet */ } }
    el._aim3d = key;
    if (el.getAttribute('data-play') === 'once' && !reduced()) play(el, false); else rest(el);
  }
  function observer() {
    if (!io) io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) paint(e.target); }); }, { rootMargin: '200px' });
    return io;
  }
  /** On screen (or within 200 px of it) and laid out. */
  function inView(el) {
    var r = el.getBoundingClientRect(), vh = window.innerHeight || 800, vw = window.innerWidth || 1200;
    return r.width > 0 && r.height > 0 && r.bottom > -200 && r.top < vh + 200 && r.right > -200 && r.left < vw + 200;
  }
  // IntersectionObserver does not report inside frames the browser is not presenting (a preloaded, hidden frame), so
  // scrolling and resizing also trigger a throttled scan. Bound once, on the first scan.
  var bound = false, scanT = 0, pollT = 0;
  function onMove() { if (scanT) return; scanT = setTimeout(function () { scanT = 0; scan(); }, 140); }
  /**
   * Finds every 3D canvas under `root` (default: the document) and paints the ones that are new or whose object or
   * finish changed. Cheap enough to call after every render: painted canvases are skipped by a key on the element.
   */
  function scan(root) {
    var list = (root || document).querySelectorAll('canvas[data-aim3d]'), waiting = 0;
    for (var i = 0; i < list.length; i++) {
      var el = list[i], key = el.getAttribute('data-aim3d') + '|' + finishOf(el);
      if (!el._aim3dBound) {
        el._aim3dBound = true;
        el.addEventListener('mouseenter', function () { if (this._aim3d) play(this, true); });
        el.addEventListener('mouseleave', function () { stopPlayer(this); rest(this); });
      }
      // Tiles already on screen paint now; the rest wait for the observer (or the next scroll).
      if (el._aim3d !== key) { if (inView(el)) paint(el); else { waiting++; observer().unobserve(el); observer().observe(el); } }
    }
    if (!bound && list.length) { bound = true; window.addEventListener('scroll', onMove, { capture: true, passive: true }); window.addEventListener('resize', onMove, { passive: true }); }
    // Canvases that are still off screen are checked again every 1.5 s (layout can move them into view without a
    // scroll event: a panel opening, content above collapsing). The timer stops once nothing is waiting.
    if (waiting && !pollT) pollT = setInterval(function () { scan(); }, 1500);
    else if (!waiting && pollT) { clearInterval(pollT); pollT = 0; }
    // Players whose canvas left the page are stopped so their animation frames do not keep running.
    for (var j = players.length - 1; j >= 0; j--) if (!players[j].el.isConnected) { players[j].h.stop(); players.splice(j, 1); }
    return list.length;
  }
  /** A PNG <img> that looks like the painted canvas (same box), for exports that cannot carry a live canvas. */
  function toImage(canvas) {
    var img = document.createElement('img');
    try { img.src = canvas.toDataURL('image/png'); } catch (e) { return null; }
    img.alt = canvas.getAttribute('data-name') || ''; img.setAttribute('style', canvas.getAttribute('style') || ''); img.width = canvas.clientWidth || 96; img.height = canvas.clientHeight || 96;
    return img;
  }
  /** Canvas markup for HTML strings (document covers). The canvas is decorative: its caption carries the name. */
  function canvasHtml(id, finish, style) { return '<canvas data-aim3d="' + String(id).replace(/"/g, '') + '" data-finish="' + (finish || DEFAULT_FINISH) + '" data-play="once" aria-hidden="true" style="' + (style || 'width:96px;height:96px;display:block') + '"></canvas>'; }

  window.AIM_3D = {
    BASE: BASE, DEFAULT_FINISH: DEFAULT_FINISH, SURFACES: SURFACES, PROMPT: PROMPT,
    normalize: normalize, load: load, isReady: function () { return ready; },
    strip: strip, weave: weave, dress: dress, still: still, pick: pick, pickMarks: pickMarks, place: place, pickAsync: pickAsync, bestFor: bestFor, find: find, options: options,
    scan: scan, paint: paint, play: play, rest: rest, toImage: toImage, canvasHtml: canvasHtml, finishFor: finishFor,
    /** Test hooks (tests/aiminds-3d.test.html): pure helpers with no DOM or WebGL. */
    _test: { stem: stem, words: words, editDistance: editDistance, fuzzyWord: function (w) { var ix = index(); return ix ? fuzzyWord(w, ix) : ''; }, SENSITIVE: SENSITIVE, STRONG: STRONG, SYN: SYN, POINT: POINT, points: points }
  };
})();
