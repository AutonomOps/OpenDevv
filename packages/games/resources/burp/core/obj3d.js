/* =====================================================================================================
 * burp/core/obj3d.js — on-demand loading of the glossy 3D objects, and a React component that shows one.
 *
 * The 3D engine (assets/3d/engine/explainer-gl.js, three.js r184) draws every object through one shared WebGL
 * renderer into plain 2D canvases, so a page can show hundreds of them. The object definitions live in 35 files
 * (about 1 MB together), so they are fetched only when an object is first shown:
 *
 *   BURP.obj.load(['bomb', 'gm-stack', 'st-007']) → Promise   loads the engine and the files those ids live in
 *   <x-import component-from-global-scope="BurpObj" from="./burp/core/obj3d.js" obj="bomb" play="{{ hover }}">
 *   BURP.obj.snapshot(id, sizePx, { t, p, yaw, zoom }) → Promise<canvas>   a still frame (share cards, posters)
 * ===================================================================================================== */
(function () {
var BURP = window.BURP = window.BURP || {};
if (BURP.obj) return;
var me = document.currentScript && document.currentScript.src;
var BASE = me && !/^(blob|data):/.test(me) ? me.replace(/burp\/core\/obj3d\.js(\?.*)?$/, '') : './';
// A published (single-file) page has no project files to fetch. Burp.dc.html names every file loaded at run time in a
// <script type="text/x-burp-res" data-res> list, which the bundler packs; BURP.res(name) gives the packed (or real) URL.
function res(rel) {
  var u = BURP.res ? BURP.res(rel) : null;
  if (!u && window.__resources && !res.warned) { res.warned = 1; console.warn('[burp] not listed for publishing: ' + rel + ' (add it to the text/x-burp-res list in Burp.dc.html)'); }
  return u || BASE + rel;
}

var P = {
  engine: res('assets/3d/engine/explainer-gl.js'),
  catalog: res('assets/3d/glossy-300/explainer-gl-catalog.js'),
  rewards: res('assets/3d/rewards/explainer-gl-rewards.js'),
  streak: res('assets/3d/streak-365/explainer-gl-streak.js'),
  medals: res('assets/3d/burp/burp-gl-medals.js'),
};
var loading = {};
function script(url) {
  if (loading[url]) return loading[url];
  // OpenDevv (beat-boredom): the host page already loads the X3G engine (and maybe some object files) in <helmet>.
  // Running explainer-gl.js twice would build a second renderer, so a file that is already on the page is reused.
  if (/explainer-gl\.js(\?|$)/.test(url) && window.X3G && window.X3G.view) return (loading[url] = Promise.resolve(true));
  try { var abs = new URL(url, document.baseURI).href; for (var si = 0; si < document.scripts.length; si++) if (document.scripts[si].src === abs && document.scripts[si].type !== 'text/x-burp-res') return (loading[url] = Promise.resolve(true)); } catch (e) {}
  return (loading[url] = new Promise(function (res) {
    var s = document.createElement('script'); s.src = url; s.async = false;
    s.onload = function () { res(true); }; s.onerror = function () { console.error('BURP.obj could not load ' + url); res(false); };
    document.head.appendChild(s);
  }));
}
function fileFor(id) {
  if (!id) return null;
  if (/^(gm|rw|pg)-/.test(id)) return P.rewards;
  if (/^st-\d{3}$/.test(id)) return P.streak;
  if (/^bm-/.test(id)) return P.medals;
  // Per-game objects live in their own folder: an id "rope-rescue/hero" is defined in
  // assets/3d/games/rope-rescue/objects.js (one file per game or game family, loaded only when the game needs it).
  var slash = id.indexOf('/'); if (slash > 0) return res('assets/3d/games/' + id.slice(0, slash) + '/objects.js');
  var rows = window.X3G_CATALOG || [];
  for (var i = 0; i < rows.length; i++) if (rows[i][0] === id) return res('assets/3d/glossy-300/' + rows[i][5]);
  return null;
}
function load(ids) {
  ids = [].concat(ids || []);
  return script(P.engine).then(function () { return script(P.catalog); }).then(function () {
    var urls = {}; ids.forEach(function (id) { var f = fileFor(id); if (f) urls[f] = 1; });
    return Promise.all(Object.keys(urls).map(script));
  }).then(function () { return window.X3G; });
}
function ready() { return new Promise(function (res) { if (window.X3G && X3G.onReady) X3G.onReady(function () { res(window.X3G); }); else res(null); }); }
function snapshot(id, size, o) {
  o = o || {}; size = size || 320;
  return load([id]).then(ready).then(function (X) {
    if (!X || !X.defs[id] || !X.view) return null;
    var c = document.createElement('canvas'); c.style.cssText = 'position:fixed; left:-12000px; top:0; width:' + size + 'px; height:' + size + 'px; pointer-events:none;';
    document.body.appendChild(c);
    try {
      var v = X.view(id, { yaw: o.yaw || 0, zoom: o.zoom || 1 }); if (o.shadow === false && v.shadow) v.shadow.visible = false; X.render(v, c, o.t == null ? 0.8 : o.t, o.p || 0);
      var out = document.createElement('canvas'); out.width = c.width; out.height = c.height; out.getContext('2d').drawImage(c, 0, 0); v.dispose(); c.remove(); return out;
    } catch (e) { console.error('BURP.obj snapshot ' + id, e); c.remove(); return null; }
  });
}
// Still frames of several objects for canvas games: returns a map that fills in as each frame renders, so a game can
// draw the sprite when it is there and a vector fallback until then (and in headless tests, where WebGL is absent).
function sprites(ids, size, o) {
  var out = {}; ids = [].concat(ids || []);
  if (!window.WebGLRenderingContext) return out;
  load(ids).then(ready).then(function () {
    ids.reduce(function (p, id) { return p.then(function () { return snapshot(id, size, o).then(function (c) { if (c) out[id] = c; }); }); }, Promise.resolve());
  }).catch(function () {});
  return out;
}
BURP.obj = { load: load, ready: ready, snapshot: snapshot, sprites: sprites, fileFor: fileFor, paths: P };

// React component (used through x-import). Renders an empty box until the object's file has loaded, then the
// engine's own Tile (static beauty pose, plays its emotion while `play` is true).
window.BurpObj = function BurpObj(props) {
  var R = window.React, id = props.obj, force = R.useState(0)[1];
  R.useEffect(function () {
    var alive = true; if (!id) return;
    load([id]).then(ready).then(function () { if (alive) force(function (n) { return n + 1; }); });
    return function () { alive = false; };
  }, [id]);
  var X = window.X3G, ok = id && X && X.defs && X.defs[id] && X.Tile;
  var box = { position: 'relative', width: '100%', height: '100%' };
  if (!ok) return R.createElement('div', { style: box, 'data-obj-loading': id || '' });
  return R.createElement('div', { style: box }, R.createElement(X.Tile, { key: id, obj: id, play: !!props.play, yaw: props.yaw, zoom: props.zoom }));
};
})();
