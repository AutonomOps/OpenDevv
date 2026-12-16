import type { ModelClient } from '../../../protocol/src/domain';
import { trialCompletion } from '../trial';
import { openaiClient } from './openai';

/** Reuse the normal function-call loop while keeping the trial transport fixed
 * to this web origin. No user credential or custom base URL is accepted. */
export function builtinClient(model: string): ModelClient {
  return openaiClient('builtin', '/api/trial/v1', '', model, 8, {
    keyOptional: true,
    transport: trialCompletion,
  });
}
