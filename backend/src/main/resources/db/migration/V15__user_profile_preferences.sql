CREATE TABLE user_profile_preferences (
    owner_id UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    default_interview_language VARCHAR(30) NOT NULL DEFAULT 'English',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT user_profile_preferences_language_check
        CHECK (default_interview_language IN ('English', 'Hindi', 'Hinglish'))
);
