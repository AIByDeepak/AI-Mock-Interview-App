-- The retired Haiku 3.5 convenience alias was InterviewOS's former catalog default.
-- Preserve explicitly selected Claude models; update only rows that still have that exact app default.
UPDATE user_ai_provider
SET model = 'claude-haiku-5-5', updated_at = now()
WHERE provider = 'anthropic' AND model = 'claude-3-5-haiku-latest';
