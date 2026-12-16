CREATE TABLE interview_session (
    id UUID PRIMARY KEY,
    mode VARCHAR(100) NOT NULL,
    target_role VARCHAR(180) NOT NULL,
    difficulty VARCHAR(32) NOT NULL,
    language VARCHAR(32) NOT NULL DEFAULT 'English',
    status VARCHAR(24) NOT NULL DEFAULT 'IN_PROGRESS',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ
);
CREATE TABLE interview_turn (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES interview_session(id) ON DELETE CASCADE,
    turn_index INTEGER NOT NULL,
    speaker VARCHAR(24) NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(session_id, turn_index)
);
