CREATE TABLE user_ai_daily_usage (
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    usage_date DATE NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0),
    PRIMARY KEY (owner_id, usage_date)
);
