/* ====================================================================================================
 * burp/games/_lib/gl.js — shared three.js (r184) access for the 3D game families.
 *   BURP.gl.three() → Promise<THREE>   loads the module build once locally and shares it with the
 *                                      glossy-object engine (window.__X3G_THREE)
 *   BURP.gl.tex(THREE, w, h, draw(g, w, h), { rep }) → CanvasTexture in sRGB (repeat wrapping when rep is true)
 *   BURP.gl.ok()  → whether this browser can make a WebGL context
 * ===================================================================================================== */
(function () {
var B = window.BURP = window.BURP || {}; if (B.gl) return;
var p = null, okv = null;
// Game scripts may be served from a blob. Resolve the module from the page so
// they share Three's ES module cache with the mascot and gallery.
function three() {
  if (window.__X3G_THREE) return Promise.resolve(window.__X3G_THREE);
  if (!p) {
    window.__X3G_LOADING = true;
    var url = new URL('/vendor/three.js', document.baseURI).href;
    p = import(url).then(function (T) {
      window.__X3G_THREE = T;
      return T;
    }).catch(function (error) {
      p = null;
      window.__X3G_LOADING = false;
      throw error;
    }).finally(function () { window.dispatchEvent(new Event('x3g-three')); });
  }
  return p;
}
function tex(T, w, h, draw, o) {
  var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  if (o && o.rep) { t.wrapS = t.wrapT = T.RepeatWrapping; }
  return t;
}
function ok() { if (okv == null) { try { var c = document.createElement('canvas'); okv = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { okv = false; } } return okv; }
B.gl = { three: three, tex: tex, ok: ok };
})();
