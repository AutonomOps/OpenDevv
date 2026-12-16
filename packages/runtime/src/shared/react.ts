/**
 * shared/react.ts
 *
 * The bundles never ship their own React: Design Component pages provide window.React, and every component here
 * renders through it. TSX files opt in with the `@jsx h` pragma:
 *
 *   /** @jsx h *\/
 *   import { h, react } from '../../shared/react';
 *   export function Badge(p: { text: string }) { return <span className="badge">{p.text}</span>; }
 */

/** The page's React namespace. Throws a clear error if a page forgot to provide it. */
export function react(): any {
  const R = (window as any).React;
  if (!R) throw new Error('OpenDevv: window.React is not available on this page');
  return R;
}

/** JSX factory used by the `@jsx h` pragma. */
export function h(type: any, props?: any, ...children: any[]): any {
  return react().createElement(type, props, ...children);
}
