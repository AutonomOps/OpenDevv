/**
 * OpenDevv-v0/store/theme.ts
 *
 * Theme and accent: light, dark or system, applied with a view transition when the browser supports it.
 */
import type { Store } from './Store';
/** Store methods in this group; mixed into Store.prototype by Store.ts. */
export const themeMethods = {
  /* ------------------------------------------------------------ theme */
  resolvedTheme(this: Store) {
    const p = this.settings.themePref || 'light';
    return p === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p;
  },
  applyTheme(this: Store, t?: any) {
    document.documentElement.setAttribute('data-theme', t);
    // This key only helps the next page paint the right background. A
    // storage quota must not abort startup or reject a view transition.
    try {
      localStorage.setItem('opendevv-v0.theme', t);
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
    }
  },
  applyAccent(this: Store) {
    const a = this.settings.accent;
    if (!a || a === 'aqua') document.documentElement.removeAttribute('data-accent');
    else document.documentElement.setAttribute('data-accent', a);
    document.documentElement.setAttribute('data-motion', this.settings.motion === 'reduced' ? 'reduced' : 'full');
    // The 3D objects read this global (visuals/src/mascot/scheduler.ts), so the in-app setting also stops their loops;
    // the OS preference still applies on its own. Refresh live mascots only when the value changes.
    const reduced = this.settings.motion === 'reduced';
    const w = window as any;
    if (w.OPENDEVV_REDUCED_MOTION !== reduced) {
      w.OPENDEVV_REDUCED_MOTION = reduced;
      if (w.OpenDevvMascot && typeof w.OpenDevvMascot.refresh === 'function') w.OpenDevvMascot.refresh();
    }
  },
  setThemePref(this: Store, pref?: any, e?: any) {
    this.settings.themePref = pref;
    try {
      this.saveSettings();
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      this.notify('Theme changed for this session. Could not save your preference.');
    }
    const next = this.resolvedTheme();
    const apply = () => this.applyTheme(next);
    const reduced = this.settings.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !reduced && next !== document.documentElement.getAttribute('data-theme')) {
      const x = e && e.clientX != null ? e.clientX : innerWidth / 2;
      const y = e && e.clientY != null ? e.clientY : 40;
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = document.startViewTransition(apply);
      vt.ready
        .then(() =>
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
            { duration: 680, easing: 'cubic-bezier(0.65,0,0.35,1)', pseudoElement: '::view-transition-new(root)' },
          ),
        )
        .catch(() => {});
    } else apply();
    this.changed();
  },
  toggleTheme(this: Store, e?: any) {
    this.setThemePref(this.resolvedTheme() === 'dark' ? 'light' : 'dark', e);
  },
};

/** Signatures of these methods, merged into the Store instance type. */
export type ThemeMethods = typeof themeMethods;
