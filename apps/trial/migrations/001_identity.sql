CREATE TABLE trial_accounts (
  id uuid PRIMARY KEY,
  github_hash text UNIQUE,
  granted boolean NOT NULL DEFAULT false,
  revoked boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  used_tokens bigint NOT NULL DEFAULT 0 CHECK (used_tokens >= 0),
  used_micros bigint NOT NULL DEFAULT 0 CHECK (used_micros >= 0)
);

CREATE TABLE trial_invites (
  id uuid PRIMARY KEY,
  digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked boolean NOT NULL DEFAULT false,
  account_id uuid REFERENCES trial_accounts,
  redeemed_at timestamptz,
  CHECK ((account_id IS NULL) = (redeemed_at IS NULL))
);

CREATE TABLE trial_sessions (
  digest text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES trial_accounts,
  mode text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX trial_sessions_expiry ON trial_sessions(expires_at);
CREATE INDEX trial_sessions_account ON trial_sessions(account_id);

CREATE TABLE trial_signins (
  state_digest text PRIMARY KEY,
  browser_digest text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX trial_signins_expiry ON trial_signins(expires_at);
