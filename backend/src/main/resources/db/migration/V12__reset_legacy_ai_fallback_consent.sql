-- Existing consent predates the free-tier-only fallback wording. Require owners to opt in again.
UPDATE user_ai_provider
SET allow_fallback = FALSE,
    updated_at = now()
WHERE allow_fallback = TRUE;
