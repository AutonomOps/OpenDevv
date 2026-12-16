/**
 * AIMinds reveal: elements marked data-reveal ("rise" | "pop" | "fade") animate in as they enter the viewport, on first
 * paint, for every lazily added batch and inside nested scroll areas (the Design library panes).
 *   - A MutationObserver hides new [data-reveal] elements before they paint (it runs as a microtask after the DOM change).
 *   - An IntersectionObserver plays a staggered Web Animations entrance, ordered top-to-bottom then left-to-right.
 *   - AIM_REVEAL.replay(root) re-staggers what is on screen after a filter change (lists keep their DOM nodes).
 *   - AIM_REVEAL.lookahead(el, margin, onNear) / near(el, margin): infinite-scroll lookahead that also works inside
 *     nested scroll containers. rootMargin only grows the observer's own root, so the observer is rooted at the
 *     sentinel's nearest scrolling ancestor, and a passive capture scroll/resize check backs it up.
 * Reduced motion: nothing is hidden or animated.
 */
(function () {
  "use strict";
  if (window.AIM_REVEAL) return;
  const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const KF = {
    rise: [{ opacity: 0, transform: "translateY(22px) scale(.985)" }, { opacity: 1, transform: "none" }],
    pop: [{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }],
    fade: [{ opacity: 0 }, { opacity: 1 }],
  };
  const EASE = "cubic-bezier(.16,1,.3,1)";
  const seen = new WeakSet();
  let queue = [], raf = 0;
  const kindOf = (el) => (KF[el.getAttribute("data-reveal")] ? el.getAttribute("data-reveal") : "rise");
  const play = (el, i, quick) => {
    el.style.opacity = "";
    if (!el.animate) return;
    const k = kindOf(el);
    el.animate(KF[k], { duration: k === "fade" ? 420 : quick ? 480 : 640, delay: Math.min(i, 14) * (quick ? 34 : 42), easing: EASE, fill: "backwards" });
  };
  const io = !reduce && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); queue.push(e.target); } });
    if (queue.length && !raf) raf = requestAnimationFrame(flush);
  }, { rootMargin: "0px 0px -5% 0px", threshold: 0.01 }) : null;
  function flush() {
    raf = 0;
    queue.splice(0).map((el) => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).forEach(({ el }, i) => play(el, i, false));
  }
  function add(el) {
    if (seen.has(el)) return;
    seen.add(el);
    if (!io) return;
    el.style.opacity = "0";
    io.observe(el);
  }
  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.hasAttribute("data-reveal")) add(node);
    const list = node.querySelectorAll("[data-reveal]");
    for (let i = 0; i < list.length; i++) add(list[i]);
  }
  function drop(node) {
    if (!io || !node || node.nodeType !== 1) return;
    if (node.hasAttribute("data-reveal")) io.unobserve(node);
    const list = node.querySelectorAll("[data-reveal]");
    for (let i = 0; i < list.length; i++) io.unobserve(list[i]);
  }
  /**
   * Nearest ancestor that actually scrolls vertically (overflow auto/scroll and taller content), or null for the page.
   * A wrapper with overflow:auto that grows with its content never scrolls, so it is skipped.
   */
  function scroller(el) {
    for (let p = el && el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === "auto" || o === "scroll" || o === "overlay") && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return null;
  }
  /** What of el's ancestors is visible: the window clipped by every ancestor that clips vertically. */
  function band(el) {
    let top = 0, bottom = window.innerHeight || 800;
    for (let p = el && el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === "visible") continue;
      const b = p.getBoundingClientRect();
      if (!b.width && !b.height) return { top: 0, bottom: -1, shown: false };
      if (b.top > top) top = b.top;
      if (b.bottom < bottom) bottom = b.bottom;
    }
    return { top, bottom, shown: bottom > top };
  }
  /** True when el is displayed and its top is less than margin px below the visible bottom of its scroll area. */
  function near(el, margin) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return false;
    const b = band(el);
    return b.shown && r.top < b.bottom + (margin || 0);
  }
  /**
   * Calls onNear whenever el comes within margin px of the visible bottom of its scroll area. The observer is rooted
   * at the element that scrolls (rootMargin only grows the observer's own root); a passive capture scroll/resize
   * check covers containers that start scrolling later. Returns a disposer.
   */
  function lookahead(el, margin, onNear) {
    if (!el) return () => {};
    const sc = scroller(el);
    let raf = 0, alive = true;
    const io2 = sc && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => { if (alive && es.some((e) => e.isIntersecting) && near(el, margin)) onNear(); }, { root: sc, rootMargin: `${margin || 0}px 0px` }) : null;
    if (io2) io2.observe(el);
    const check = () => { raf = 0; if (alive && near(el, margin)) onNear(); };
    const on = () => { if (!raf) raf = requestAnimationFrame(check); };
    window.addEventListener("scroll", on, { passive: true, capture: true });
    window.addEventListener("resize", on, { passive: true });
    return () => { alive = false; if (io2) io2.disconnect(); if (raf) cancelAnimationFrame(raf); window.removeEventListener("scroll", on, { capture: true }); window.removeEventListener("resize", on); };
  }
  /** Re-stagger visible elements under root (after a filter or category change); off-screen ones reveal on scroll. */
  function replay(root) {
    if (!io || !root || !root.querySelectorAll) return;
    const b = band(root.firstElementChild || root);
    let i = 0;
    root.querySelectorAll("[data-reveal]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      if (el.getAnimations) el.getAnimations().forEach((a) => a.cancel());
      if (r.bottom > b.top && r.top < b.bottom) play(el, i++, true);
      else { el.style.opacity = "0"; io.observe(el); }
    });
  }
  const mo = typeof MutationObserver !== "undefined" ? new MutationObserver((ms) => {
    for (const m of ms) { m.addedNodes.forEach(scan); if (m.removedNodes.length) m.removedNodes.forEach(drop); }
  }) : null;
  function start() { if (!document.body) return; scan(document.body); if (mo) mo.observe(document.body, { childList: true, subtree: true }); }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  window.AIM_REVEAL = { scan, replay, reduce, scroller, near, lookahead };
})();
