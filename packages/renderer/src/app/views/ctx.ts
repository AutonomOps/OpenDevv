/**
 * opendevv/app/views/ctx.ts
 *
 * The values every section of the OpenDevv view shares: the store, the current session, the OpenDevv UI state, the
 * OpenDevv-v0 view it extends, the output object the template binds to, and a few derived flags.
 */
export interface ViewCtx {
  st: any;
  s: any;
  e: any;
  v: any;
  out: Record<string, any>;
  page: string;
  dark: boolean;
  R: any;
  [extra: string]: any;
}
