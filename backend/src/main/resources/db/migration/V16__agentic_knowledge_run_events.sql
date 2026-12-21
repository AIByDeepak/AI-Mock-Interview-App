CREATE TABLE agentic_knowledge_run (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    state VARCHAR(16) NOT NULL CHECK (state IN ('RUNNING','COMPLETED','FAILED')),
    initial_source_count SMALLINT NOT NULL DEFAULT 0 CHECK (initial_source_count BETWEEN 0 AND 8),
    retrieval_count SMALLINT NOT NULL DEFAULT 0 CHECK (retrieval_count BETWEEN 0 AND 3),
    planning_query_count SMALLINT NOT NULL DEFAULT 0 CHECK (planning_query_count BETWEEN 0 AND 2),
    final_source_count SMALLINT NOT NULL DEFAULT 0 CHECK (final_source_count BETWEEN 0 AND 8),
    grounded BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_agentic_knowledge_run_owner_created ON agentic_knowledge_run(owner_id, created_at DESC);

CREATE TABLE agentic_knowledge_run_event (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id UUID NOT NULL REFERENCES agentic_knowledge_run(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('STARTED','INITIAL_RETRIEVAL','PLAN_READY','ADDITIONAL_RETRIEVAL','COMPLETED','FAILED')),
    source_count SMALLINT NOT NULL DEFAULT 0 CHECK (source_count BETWEEN 0 AND 8),
    retrieval_iteration SMALLINT NOT NULL DEFAULT 0 CHECK (retrieval_iteration BETWEEN 0 AND 3),
    grounded BOOLEAN,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_agentic_knowledge_run_event_owner_run ON agentic_knowledge_run_event(owner_id, run_id, id);
