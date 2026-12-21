CREATE TABLE user_ats_resume_draft (
    owner_id UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    draft_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT user_ats_resume_draft_size CHECK (OCTET_LENGTH(draft_json::text) <= 24000)
);
