/* burp/core/flags.js — feature flags. Override in the console with BURP.setFlag('vipBanner', true) (kept in
 * localStorage 'burp:flags') or with ?flags=vipBanner:1,ads:0 in the URL.
 *   ads        master switch for every ad on the site
 *   vipBanner  the "Go ad-free with Burp VIP" promo bar (off by default: it interrupted play)
 *   theme      default theme when the player has not picked one ('dark' | 'light')
 *   premium    the v10 premium layer for the overhauled games (glossy 3D pieces, play-screen pause); on by default */
(function () {
  var B = window.BURP = window.BURP || {}; if (B.flags) return;
  var F = { ads: true, vipBanner: false, theme: 'dark', premium: true };
  try { Object.assign(F, JSON.parse(localStorage.getItem('burp:flags') || '{}')); } catch (e) {}
  try { var q = new URLSearchParams(location.search).get('flags'); if (q) q.split(',').forEach(function (p) { var kv = p.split(':'); F[kv[0]] = kv[1] === '1' || kv[1] === 'true' ? true : kv[1] === '0' || kv[1] === 'false' ? false : kv[1]; }); } catch (e) {}
  B.flags = F;
  B.setFlag = function (k, v) { F[k] = v; var o = {}; try { o = JSON.parse(localStorage.getItem('burp:flags') || '{}'); } catch (e) {} o[k] = v; try { localStorage.setItem('burp:flags', JSON.stringify(o)); } catch (e) {} window.dispatchEvent(new CustomEvent('burp-ads', { detail: { type: 'flags' } })); };
})();
