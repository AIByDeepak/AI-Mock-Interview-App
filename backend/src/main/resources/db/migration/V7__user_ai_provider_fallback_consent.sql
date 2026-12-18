ALTER TABLE user_ai_provider
    ADD COLUMN allow_fallback BOOLEAN NOT NULL DEFAULT FALSE;
