/**
 * OpenDevv-v0/engine/clients/makeClient.ts
 *
 * Picks the model client for the current settings: the optional web trial, Anthropic Messages, the
 * OpenAI-compatible client (every key provider, the GLM Coding Plan and every hosted engine) or a CLI runtime.
 */
import { anthropicClient } from './anthropic';
import { builtinClient } from './builtin';
import { OPENAI_COMPAT, openaiClient } from './openai';
import { responsesClient } from './responses';
import { runtimeClient } from './runtime';
import { SMALL_TEMPERATURE, smallModel } from '../../../harness/src/context/profile';
import type { NativeProject } from '../../../workspaces/src/sources';

export function makeClient(s?: any, project?: NativeProject, singleAttempt = false) {
  if (!s?.provider || s.provider === 'none') throw new Error('Connect a model before starting a run.');
  if (s.provider === 'builtin') return builtinClient(s.model);
  const model = s.model === 'custom' ? s.customModel || 'claude-haiku-4-5' : s.model;
  if (s.provider === 'anthropic') return anthropicClient(s.apiKey, model, singleAttempt ? 1 : undefined, { singleAttempt });
  if (s.provider === 'openai' && s.openaiResponses === true) return responsesClient(s.apiKey, model, s.baseUrl, undefined, { singleAttempt });
  if (s.provider === 'claude-code' || s.provider === 'codex')
    return runtimeClient(s.provider, project);
  const compat = OPENAI_COMPAT[s.provider];
  // The small-model profile (harness/src/context/profile.ts) asks for a lower temperature and the short JSON tool prompt.
  const small = smallModel(s) ? { lean: true, temperature: SMALL_TEMPERATURE } : {};
  // Hosted engines carry their base URL in the settings; key providers fall back to the registry's default.
  if (compat) return openaiClient(s.provider, s.baseUrl || compat.base, s.apiKey, model, singleAttempt ? 1 : 14, { keyOptional: compat.keyOptional, toolMode: s.toolMode, singleAttempt, ...small });
  throw new Error('This provider is unavailable. Open Connect a model and select another route.');
}
