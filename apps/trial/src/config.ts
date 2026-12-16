export type Mode = 'invite' | 'github' | 'either' | 'both'
export type Env = Record<string, string | undefined>

export function databaseURL(env: Env) {
  const url = env.OPENDEVV_TRIAL_DATABASE_URL
  if (!url || !/^postgres(ql)?:\/\//.test(url)) throw new Error('Set OPENDEVV_TRIAL_DATABASE_URL')
  return url
}

/** Nothing outside this package needs to know the database URL or upstream credential. */
export function readConfig(env: Env) {
  const enabled = env.OPENDEVV_TRIAL_ENABLED
  if (enabled === undefined || enabled === '0') return null
  if (enabled !== '1') throw new Error('OPENDEVV_TRIAL_ENABLED must be 0 or 1')

  function required(key: string) {
    const value = env['OPENDEVV_TRIAL_' + key]
    if (!value || /[\r\n]/.test(value) || value.trim() !== value) {
      throw new Error('Invalid OPENDEVV_TRIAL_' + key)
    }
    return value
  }

  function integer(key: string, maximum: number, fallback?: number) {
    const raw = env['OPENDEVV_TRIAL_' + key] ?? String(fallback ?? '')
    const value = Number(raw)
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(value) || value > maximum) {
      throw new Error('Invalid OPENDEVV_TRIAL_' + key)
    }
    return value
  }

  const mode = required('MODE') as Mode
  if (!['invite', 'github', 'either', 'both'].includes(mode)) throw new Error('Invalid OPENDEVV_TRIAL_MODE')
  const origin = required('ORIGIN')
  const site = new URL(origin)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)
  if (site.origin !== origin || !(site.protocol === 'https:' || (local && site.protocol === 'http:'))) {
    throw new Error('Use an HTTPS origin without a trailing slash or local loopback for development')
  }
  const endpoint = new URL(required('ENDPOINT'))
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search ||
      endpoint.hash || !endpoint.pathname.endsWith('/chat/completions') || endpoint.origin === origin) {
    throw new Error('Configure an HTTPS provider chat completions URL')
  }
  const model = required('MODEL')
  if (!/^[a-zA-Z0-9._:/-]{1,200}$/.test(model)) throw new Error('Invalid OPENDEVV_TRIAL_MODEL')

  const context = integer('CONTEXT_TOKENS', 10_000_000)
  const output = integer('OUTPUT_TOKENS', context)
  const outputField = env.OPENDEVV_TRIAL_OUTPUT_FIELD ?? 'max_tokens'
  if (outputField !== 'max_tokens' && outputField !== 'max_completion_tokens') {
    throw new Error('Invalid OPENDEVV_TRIAL_OUTPUT_FIELD')
  }
  const inputRate = integer('INPUT_MICROS_PER_MILLION', 1_000_000_000)
  const outputRate = integer('OUTPUT_MICROS_PER_MILLION', 1_000_000_000)
  const accountMicros = integer('ACCOUNT_MICROS', 1e12)
  const globalMicros = integer('GLOBAL_MICROS', 1e13)
  const accountTokens = integer('ACCOUNT_TOKENS', 1e12)
  const maxCost = price(context, inputRate) + price(output, outputRate)
  if (accountTokens < context + output || accountMicros < maxCost || globalMicros < maxCost) {
    throw new Error('Trial limits must cover at least one maximum reservation')
  }

  return {
    mode, origin, endpoint, model, context, output, outputField, inputRate, outputRate,
    accountMicros, accountTokens, globalMicros,
    database: databaseURL(env),
    apiKey: required('API_KEY'),
    github: mode === 'invite' ? undefined : {
      id: required('GITHUB_CLIENT_ID'),
      secret: required('GITHUB_CLIENT_SECRET')
    },
    lifetimeHours: integer('ACCOUNT_HOURS', 720, 24),
    perMinute: integer('REQUESTS_PER_MINUTE', 600, 12),
    concurrent: integer('CONCURRENCY', 32, 1),
    globalConcurrent: integer('GLOBAL_CONCURRENCY', 1024, 8),
    timeoutMs: integer('TIMEOUT_SECONDS', 600, 120) * 1000
  }
}

export type Config = NonNullable<ReturnType<typeof readConfig>>

// Round each leg up independently. Intermediate products can exceed Number.MAX_SAFE_INTEGER.
export function price(tokens: number, microsPerMillion: number) {
  return Number((BigInt(tokens) * BigInt(microsPerMillion) + 999_999n) / 1_000_000n)
}
