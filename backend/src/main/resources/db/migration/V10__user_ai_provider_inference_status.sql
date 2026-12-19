CREATE TABLE user_ai_provider_inference_status (
    owner_id UUID NOT NULL,
    provider VARCHAR(32) NOT NULL,
    inference_state VARCHAR(32) NOT NULL CHECK (inference_state IN ('verified', 'unavailable', 'rate_limited', 'billing_blocked')),
    tested_model VARCHAR(160) NOT NULL,
    tested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, provider),
    FOREIGN KEY (owner_id, provider) REFERENCES user_ai_provider(owner_id, provider) ON DELETE CASCADE
);
