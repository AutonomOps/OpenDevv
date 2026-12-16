/**
 * OpenDevv-v0/index.ts
 *
 * Public surface of the OpenDevv-v0 engine (formerly "Keel"): the store that the legacy design mounts, its view
 * builder, the engine and the workspace layer. OpenDevv's own store (src/opendevv/app) extends this Store.
 */
export { Store } from '../store/Store';
export { COMMANDS, EXAMPLES, DEFAULT_SETTINGS, uid, slug, summarizeInput } from '../store/constants';
export { buildView } from '../classic/buildView';
export { Engine } from '../../../harness/src/Engine';
export { makeClient } from '../../../providers/src/clients/makeClient';
export { McpClient } from '../../../harness/src/mcp';
export { MODELS, CONTEXT_WINDOW, priceFor } from '../../../harness/src/models';
export * from '../../../workspaces/src';
