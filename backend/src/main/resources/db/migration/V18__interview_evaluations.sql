CREATE TABLE interview_evaluation (
    session_id UUID PRIMARY KEY REFERENCES interview_session(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    overall_score SMALLINT NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
    report_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT interview_evaluation_report_size CHECK (OCTET_LENGTH(report_json::text) <= 16000)
);

CREATE INDEX interview_evaluation_owner_created_idx
    ON interview_evaluation(owner_id, created_at DESC);
