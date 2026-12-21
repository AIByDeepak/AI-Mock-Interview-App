package ai.interviewos.api;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Stores account-scoped preferences only; no profile or interview content is written here. */
@Service
public class AccountPreferencesService {
    public static final String DEFAULT_INTERVIEW_LANGUAGE = "English";
    public static final Set<String> ALLOWED_INTERVIEW_LANGUAGES = Set.of("English", "Hindi", "Hinglish");

    private final JdbcTemplate jdbc;

    public AccountPreferencesService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public AccountPreferences read(UUID ownerId) {
        requireOwner(ownerId);
        List<Map<String, Object>> rows = jdbc.queryForList(
            "SELECT default_interview_language,updated_at FROM user_profile_preferences WHERE owner_id=?", ownerId);
        if (rows.isEmpty()) return AccountPreferences.defaults();
        Map<String, Object> row = rows.getFirst();
        Object rawLanguage = row.get("default_interview_language");
        if (!(rawLanguage instanceof String language) || !ALLOWED_INTERVIEW_LANGUAGES.contains(language)) {
            throw new IllegalStateException("Stored account interview language is invalid");
        }
        return new AccountPreferences(language, instant(row.get("updated_at")));
    }

    @Transactional
    public AccountPreferences save(UUID ownerId, PreferenceRequest request) {
        requireOwner(ownerId);
        if (request == null || request.defaultInterviewLanguage() == null
            || !ALLOWED_INTERVIEW_LANGUAGES.contains(request.defaultInterviewLanguage())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Choose English, Hindi, or Hinglish for the default interview language.");
        }
        Timestamp updatedAt = jdbc.queryForObject("""
            INSERT INTO user_profile_preferences(owner_id,default_interview_language,updated_at)
            VALUES (?,?,now())
            ON CONFLICT(owner_id) DO UPDATE SET
                default_interview_language=EXCLUDED.default_interview_language,
                updated_at=now()
            RETURNING updated_at
            """, Timestamp.class, ownerId, request.defaultInterviewLanguage());
        return new AccountPreferences(request.defaultInterviewLanguage(), updatedAt == null ? null : updatedAt.toInstant());
    }

    private static void requireOwner(UUID ownerId) {
        if (ownerId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
    }

    private static Instant instant(Object value) {
        if (value instanceof Timestamp timestamp) return timestamp.toInstant();
        if (value instanceof java.util.Date date) return date.toInstant();
        if (value instanceof Instant instant) return instant;
        if (value == null) return null;
        throw new IllegalStateException("Stored account preference timestamp is invalid");
    }

    public record PreferenceRequest(String defaultInterviewLanguage) {}
    public record AccountPreferences(String defaultInterviewLanguage, Instant updatedAt) {
        public static AccountPreferences defaults() {
            return new AccountPreferences(DEFAULT_INTERVIEW_LANGUAGE, null);
        }
    }
}
