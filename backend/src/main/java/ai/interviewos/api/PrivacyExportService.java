package ai.interviewos.api;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Builds an account-scoped JSON export without exporting credential ciphertext. */
@Service
public class PrivacyExportService {
    private static final int MAX_SESSIONS = 1_000;
    // Cap pre-serialization input conservatively because JSON escaping can expand text substantially.
    private static final long MAX_TRANSCRIPT_BYTES = 2L * 1024 * 1024;
    private static final int MAX_EXPORT_BYTES = 16 * 1024 * 1024;

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    public PrivacyExportService(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public byte[] export(UUID ownerId) {
        try {
            Map<String, Object> account = jdbc.queryForMap(
                "SELECT id,email,role,created_at FROM app_user WHERE id=?", ownerId);
            Long sessionCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM interview_session WHERE owner_id=?", Long.class, ownerId);
            Long transcriptBytes = jdbc.queryForObject(
                "SELECT COALESCE(SUM(OCTET_LENGTH(t.content)),0) FROM interview_turn t " +
                    "JOIN interview_session s ON s.id=t.session_id WHERE s.owner_id=?", Long.class, ownerId);
            if (sessionCount == null || sessionCount > MAX_SESSIONS || transcriptBytes == null || transcriptBytes > MAX_TRANSCRIPT_BYTES)
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                    "This account export exceeds the supported size. Contact support for assistance.");

            List<Map<String, Object>> providers = jdbc.queryForList(
                "SELECT provider,model,active,created_at,updated_at FROM user_ai_provider WHERE owner_id=? ORDER BY provider", ownerId);
            List<Map<String, Object>> consentRows = jdbc.queryForList(
                "SELECT consent_version,granted,updated_at FROM user_resume_context_consent WHERE owner_id=?", ownerId);
            List<Map<String, Object>> atsResumeDraft = jdbc.queryForList(
                "SELECT draft_json::text AS draft_json,updated_at FROM user_ats_resume_draft WHERE owner_id=?", ownerId);
            List<Map<String, Object>> profilePreferences = jdbc.queryForList(
                "SELECT default_interview_language,updated_at FROM user_profile_preferences WHERE owner_id=?", ownerId);
            Map<String, Object> contextConsent = consentRows.isEmpty()
                ? Map.of("consentVersion", ContextConsentService.CURRENT_VERSION, "granted", false)
                : Map.of("consentVersion", consentRows.getFirst().get("consent_version"),
                    "granted", consentRows.getFirst().get("granted"),
                    "updatedAt", consentRows.getFirst().get("updated_at"));
            List<Map<String, Object>> sessionRows = jdbc.queryForList(
                "SELECT s.id,s.mode,s.target_role AS role,s.difficulty,s.language,s.status,s.created_at,s.ended_at, " +
                    "e.overall_score AS evaluation_score,e.report_json::text AS evaluation_report,e.created_at AS evaluation_created_at " +
                    "FROM interview_session s LEFT JOIN interview_evaluation e ON e.session_id=s.id AND e.owner_id=s.owner_id " +
                    "WHERE s.owner_id=? ORDER BY s.created_at,s.id", ownerId);
            List<Map<String, Object>> sessions = new ArrayList<>(sessionRows.size());
            for (Map<String, Object> session : sessionRows) {
                UUID sessionId = (UUID) session.get("id");
                List<Map<String, Object>> turns = jdbc.queryForList(
                    "SELECT t.id,t.turn_index AS index,t.speaker,t.content,t.created_at FROM interview_turn t " +
                        "JOIN interview_session s ON s.id=t.session_id " +
                        "WHERE t.session_id=? AND s.owner_id=? ORDER BY t.turn_index", sessionId, ownerId);
                sessions.add(Map.of("session", session, "turns", turns));
            }
            byte[] result = json.writeValueAsBytes(Map.of("account", account, "providers", providers,
                "contextConsent", contextConsent, "profilePreferences", profilePreferences,
                "atsResumeDraft", atsResumeDraft, "sessions", sessions));
            if (result.length > MAX_EXPORT_BYTES)
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,
                    "This account export exceeds the supported size. Contact support for assistance.");
            return result;
        } catch (EmptyResultDataAccessException exception) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found");
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not create account data export", exception);
        }
    }
}
