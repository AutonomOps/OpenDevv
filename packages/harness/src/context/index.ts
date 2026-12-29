/**
 * opendevv/harness/index.ts: public surface of this module family.
 *
 * opendevv/harness.js: OpenDevv's harness layer on top of the OpenDevv-v0 engine (src/OpenDevv-v0/engine).
 *
 * Framework-free ES module, shared by the app (opendevv/app.js), the landing page and the docs.
 *   PROVIDERS       connection catalog behind the provider cards: test mode, API keys, native subscriptions
 *   OPUS / costOf   list prices and the "same tokens at Opus 5.5" comparison the meters and the landing page show
 *   matchSkills     ranks the 1,756-skill catalog (assets/data/skills.js → window.OPENDEVV_SKILLS) against a request
 *   loadSkillBody   composes an agent brief from a bundled skill playbook without network access
 *   pickMethod      the working method for a request: debugging, design and test first, phases, or none
 *   Memory          project memory: localStorage in the browser, mirrored to ~/.opendevv/projects/<id>/memory.json on desktop
 *   enhancePrompt   one model call that turns a short request into a build brief; deterministic fallback when it fails
 *   buildContext    brief + skills + memory → the text the engine appends to the project instructions
 *
 * Nothing here invents results: costs are list price × counted (or, on the built-in helper, estimated) tokens,
 * and every estimate is labelled as one where it is shown.
 */
export * from '../../../providers/src/providers';
export * from '../../../providers/src/pricing';
export * from './skills';
export * from './methods';
export * from './memory';
export * from './enhancer';
export * from './context';
