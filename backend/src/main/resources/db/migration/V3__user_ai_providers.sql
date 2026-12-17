CREATE TABLE user_ai_provider (
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    provider VARCHAR(32) NOT NULL,
    encrypted_api_key TEXT NOT NULL,
    model VARCHAR(160) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, provider)
);

CREATE UNIQUE INDEX user_ai_provider_one_active_idx
    ON user_ai_provider(owner_id) WHERE active = TRUE;
