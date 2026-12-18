-- Server-side purchase entitlements, idempotent payment event ledger, and learner-owned checkout sessions.
-- Additive schema compatible with SQLite 3 and PostgreSQL; zero changes to existing tables.

CREATE TABLE IF NOT EXISTS learner_entitlements (
    user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'none' CHECK (
        status IN ('none', 'pending', 'active', 'past_due', 'refunded', 'revoked')
    ),
    offer_id TEXT,
    provider TEXT,
    provider_customer_id TEXT,
    provider_reference TEXT,
    grandfathered INTEGER NOT NULL DEFAULT 0 CHECK (grandfathered IN (0, 1)),
    granted_at TEXT,
    updated_at TEXT NOT NULL,
    last_event_id TEXT
);

CREATE TABLE IF NOT EXISTS payment_events (
    event_row_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL,
    provider_event_id TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'checkout_created',
            'payment_succeeded',
            'payment_failed',
            'payment_refunded',
            'access_revoked',
            'subscription_canceled'
        )
    ),
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    offer_id TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    currency TEXT NOT NULL,
    provider_reference TEXT,
    occurred_at TEXT NOT NULL,
    applied INTEGER NOT NULL DEFAULT 0 CHECK (applied IN (0, 1)),
    recorded_at TEXT NOT NULL,
    UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS checkout_sessions (
    checkout_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    offer_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    provider_session_id TEXT,
    status TEXT NOT NULL DEFAULT 'created' CHECK (
        status IN ('created', 'completed', 'expired', 'canceled')
    ),
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
    currency TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_events_user
    ON payment_events(user_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_user
    ON checkout_sessions(user_id, created_at);
