/** Only messages defined by this service are safe to return to a client. */
export class TrialError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message)
  }
}

export function unauthorized() {
  return new TrialError(401, 'trial_auth_required', 'Sign in to an active trial.')
}

export function unavailable() {
  return new TrialError(503, 'trial_unavailable', 'Trial access is unavailable.')
}

export function invalid() {
  return new TrialError(400, 'invalid_request', 'Invalid trial request.')
}

export function upstreamError() {
  return new TrialError(502, 'upstream_failed', 'The model did not complete this request.')
}
