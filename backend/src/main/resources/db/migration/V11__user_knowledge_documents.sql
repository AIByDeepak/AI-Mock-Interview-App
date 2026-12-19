CREATE TABLE user_knowledge_document (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    filename VARCHAR(160) NOT NULL,
    content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 30000),
    character_count INTEGER NOT NULL CHECK (character_count BETWEEN 1 AND 30000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (character_count = char_length(content))
);

CREATE INDEX idx_user_knowledge_document_owner_created
    ON user_knowledge_document(owner_id, created_at DESC, id DESC);
