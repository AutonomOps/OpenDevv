/**
 * extras/studio/index.ts
 *
 * Every Studio configuration by feature id.
 */
import type { StudioConfig } from './types';
import { CREATE_STUDIOS } from './create';
import { CODE_STUDIOS, PAIN_POINTS } from './code';

export const STUDIOS: Record<string, StudioConfig> = Object.fromEntries([...CREATE_STUDIOS, ...CODE_STUDIOS].map((s) => [s.id, s]));
export { PAIN_POINTS };
export { StudioController } from './controller';
export type { StudioConfig, StudioPersona } from './types';
