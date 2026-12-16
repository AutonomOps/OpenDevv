/** The trial is a same-origin web capability. Neither API keys nor native fetch
 * belong on this path. Only the operator service can select an upstream. */
export interface TrialStatus {
  enabled: boolean;
  authenticated: boolean;
  githubLinked: boolean;
  requiresInvite: boolean;
  modes: ('invite' | 'github')[];
  models: string[];
  consent?: string;
  remainingTokens?: number;
  remainingMicros?: number;
  expiresAt?: string;
}

const consentKey = 'opendevv.trial.consent';
const disabled: TrialStatus = {
  enabled: false, authenticated: false, githubLinked: false, requiresInvite: false, models: [], modes: [],
};
const root = '/api/trial/';
const browser = () => typeof location !== 'undefined' && /^(https?:)$/.test(location.protocol);

export function forgetConsent() {
  try { sessionStorage.removeItem(consentKey); } catch { /* Storage may be disabled. */ }
}

function consentFor(status: TrialStatus) {
  return JSON.stringify({ model: status.models[0], consent: status.consent, expiresAt: status.expiresAt });
}

export function eligible(status?: TrialStatus): status is TrialStatus {
  return !!status?.enabled && status.authenticated && !!status.models[0] && !!status.consent &&
    Date.parse(status.expiresAt || '') > Date.now() && (status.remainingTokens ?? 0) > 0 &&
    (status.remainingMicros ?? 0) > 0;
}

/** Store a tab-scoped policy acknowledgement only. The session itself is an HttpOnly cookie. */
export function acceptTrial(status: TrialStatus) {
  if (!eligible(status)) throw new Error('The trial has expired or has no available credit.');
  try { sessionStorage.setItem(consentKey, consentFor(status)); }
  catch { throw new Error('Allow session storage to use the trial.'); }
}

export function trialApproved(model?: string, status?: TrialStatus): boolean {
  if (!model || !browser()) return false;
  try {
    const raw = sessionStorage.getItem(consentKey);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    return saved.model === model && Date.parse(saved.expiresAt) > Date.now() &&
      (!status || (eligible(status) && raw === consentFor(status)));
  } catch { return false; }
}

async function send(path: string, body?: object, signal?: AbortSignal) {
  if (!browser()) throw new Error('Open the web app to use an operator trial.');
  const completion = path === 'v1/chat/completions';
  const headers: Record<string, string> = {};
  if (body) {
    headers['Content-Type'] = 'application/json';
    headers['X-OpenDevv-Trial'] = '1';
  }
  if (completion) {
    headers['X-OpenDevv-Consent'] = '1';
    headers['Idempotency-Key'] = crypto.randomUUID();
  }
  let result: Response;
  try {
    result = await fetch(root + path, {
      mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
      method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
      signal: completion ? signal : AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])]),
    });
  } catch {
    signal?.throwIfAborted();
    throw new Error('Cannot reach the trial service. Check your connection or choose another provider.');
  }
  if (!result.ok) {
    if (result.status === 401) forgetConsent();
    const problem = await result.json().catch(() => null);
    throw new Error(typeof problem?.error?.message === 'string' ? problem.error.message.slice(0, 240) :
      'Trial access is unavailable. Choose another provider.');
  }
  return result;
}

export async function trialStatus(signal?: AbortSignal): Promise<TrialStatus> {
  if (!browser()) return disabled;
  const state = await (await send('status', undefined, signal)).json() as TrialStatus;
  if (!state?.enabled) {
    forgetConsent();
    return disabled;
  }
  if (!Array.isArray(state.models) || typeof state.models[0] !== 'string' ||
      !Array.isArray(state.modes) || typeof state.consent !== 'string') {
    throw new Error('The trial service returned an invalid status.');
  }
  if (!trialApproved(state.models[0], state)) forgetConsent();
  return state;
}

export async function redeemTrial(code: string) {
  if (!code.trim()) throw new Error('Paste your invitation code first.');
  await send('invite', { code: code.trim() });
  forgetConsent();
}

export async function logoutTrial() {
  forgetConsent();
  await send('logout', {});
}

export async function trialCompletion(body: Record<string, unknown>, signal?: AbortSignal) {
  const model = typeof body.model === 'string' ? body.model : undefined;
  const message = 'Open Connect a model and review the trial terms before sending messages.';
  if (!trialApproved(model)) throw new Error(message);
  // Check for a switched account, changed destination or expired session before sending workspace data.
  if (!trialApproved(model, await trialStatus(signal))) throw new Error(message);
  return send('v1/chat/completions', body, signal);
}
