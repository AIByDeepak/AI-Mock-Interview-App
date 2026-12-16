CREATE TABLE app_user (
    id UUID PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE interview_session
    ADD COLUMN owner_id UUID REFERENCES app_user(id) ON DELETE CASCADE;

CREATE INDEX interview_session_owner_created_idx ON interview_session(owner_id, created_at DESC);
