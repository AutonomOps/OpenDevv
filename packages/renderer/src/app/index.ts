/**
 * opendevv/app/index.ts: public surface of this module family.
 *

 */
export * from './constants';
export * from './OpenDevvStore';
export * from './graph';
export * from './inspector';
export * from './view';
// Connect window: the in-page self-test for the four routes (mocked servers) and the connection doctor.
export { connectSelfTest } from '../../../providers/src/diagnostics/selftest';
export { runDoctor, listModels } from '../../../providers/src/diagnostics/doctor';
// Local folder writes: OPFS-backed end-to-end self-test (workspace, engine, toolbelt, disk).
export { localFsSelfTest, harnessLiveTest } from '../../../providers/src/diagnostics/localfs-selftest';
