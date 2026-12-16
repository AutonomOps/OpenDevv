-- Lock this row before an account when charging or refunding. The counters
-- include outstanding reservations so a process restart cannot restore credit.
CREATE TABLE trial_budget (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  paused boolean NOT NULL DEFAULT false,
  used_micros bigint NOT NULL DEFAULT 0 CHECK (used_micros >= 0)
);
INSERT INTO trial_budget DEFAULT VALUES;

CREATE TABLE trial_requests (
  account_id uuid NOT NULL REFERENCES trial_accounts,
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease_until timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'reserved'
    CHECK (state IN ('reserved', 'billed', 'uncertain', 'rejected', 'overrun')),
  tokens bigint NOT NULL CHECK (tokens >= 0),
  micros bigint NOT NULL CHECK (micros >= 0),
  PRIMARY KEY (account_id, request_id)
);
CREATE INDEX trial_leases ON trial_requests(lease_until) WHERE state = 'reserved';
CREATE INDEX trial_account_activity ON trial_requests(account_id, created_at);
