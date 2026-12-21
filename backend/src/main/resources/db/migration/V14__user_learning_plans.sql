CREATE TABLE user_learning_plan (
    owner_id UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    daily_target SMALLINT NOT NULL DEFAULT 1 CHECK (daily_target BETWEEN 1 AND 5),
    weekly_target SMALLINT NOT NULL DEFAULT 3 CHECK (weekly_target BETWEEN 1 AND 10),
    practice_goal VARCHAR(32) NOT NULL DEFAULT 'balanced'
        CHECK (practice_goal IN ('balanced', 'coding', 'system-design', 'communication', 'technical-depth')),
    target_role VARCHAR(100) NOT NULL DEFAULT '',
    completed_topics JSONB NOT NULL DEFAULT '[]'::jsonb
        CHECK (jsonb_typeof(completed_topics) = 'array' AND jsonb_array_length(completed_topics) <= 100),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
