/**
 * OpenDevv-v0/workspace/index.ts: public surface of this module family.
 *
 * OpenDevv-v0 · workspace layer
 * One interface over three kinds of workspace:
 *   cloud  – in-browser virtual file system, persisted to IndexedDB (Bolt / Lovable style)
 *   local  – a folder on disk (File System Access API, <input webkitdirectory> fallback, or Electron native fs)
 *   github – a repository read through the GitHub REST API; edits are staged and shipped as one commit + PR
 * Plus: line diff (Myers), preview builder + sandboxed preview host, zip export, IndexedDB key-value store.
 */
export * from './kv';
export * from './paths';
export * from './net';
export * from './templates';
export * from './Workspace';
export * from './sources';
export * from './github';
export * from './diff';
export * from './preview';
export * from './zip';
