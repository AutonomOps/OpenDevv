import { TrialError, unavailable } from '../trial/src/errors.js'
import { fail, json } from '../trial/src/http.js'
import type { TrialHandler } from '../trial/src/index.js'
import { disabled } from '../trial/src/status.js'

// The launcher bundles the web server without the operator trial and its
// PostgreSQL driver. Trial routes answer exactly as they do on a server whose
// operator has not configured the trial: status reports it disabled and every
// other trial route is not found.
const prefix = '/api/trial'

export async function createTrialHandler(): Promise<TrialHandler> {
  let closed = false
  const handler: TrialHandler = async (req, res) => {
    if (!req.url?.startsWith(prefix + '/') && req.url !== prefix) return false
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const path = new URL(req.url, 'http://localhost').pathname.slice(prefix.length)
    if (!closed && req.method === 'GET' && path === '/status') {
      json(res, disabled)
    } else {
      req.resume()
      fail(res, closed ? unavailable() : new TrialError(404, 'trial_not_found', 'Trial route unavailable.'))
    }
    return true
  }
  handler.close = async () => { closed = true }
  return handler
}
