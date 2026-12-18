package ai.interviewos.api;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Stores only the user's consent state and version, never their resume/JD content. */
@Service
public class ContextConsentService {
    public static final String CURRENT_VERSION = "resume-jd-context-v1";
    private final JdbcTemplate jdbc;

    public ContextConsentService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Transactional(readOnly = true)
    public ConsentStatus read(UUID ownerId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
            "SELECT consent_version,granted,updated_at FROM user_resume_context_consent WHERE owner_id=?", ownerId);
        if (rows.isEmpty()) return new ConsentStatus(CURRENT_VERSION, false, null);
        Map<String, Object> row = rows.getFirst();
        Object updated = row.get("updated_at");
        Instant updatedAt = updated instanceof Timestamp timestamp ? timestamp.toInstant() : null;
        return new ConsentStatus((String) row.get("consent_version"), Boolean.TRUE.equals(row.get("granted")), updatedAt);
    }

    @Transactional
    public ConsentStatus grant(UUID ownerId, String requestedVersion) {
        if (!CURRENT_VERSION.equals(requestedVersion))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The consent version is unsupported. Refresh and review the current consent notice.");
        jdbc.update("INSERT INTO user_resume_context_consent(owner_id,consent_version,granted,updated_at) VALUES (?,?,TRUE,now()) " +
                "ON CONFLICT(owner_id) DO UPDATE SET consent_version=EXCLUDED.consent_version,granted=TRUE,updated_at=now()",
            ownerId, CURRENT_VERSION);
        return read(ownerId);
    }

    @Transactional
    public ConsentStatus revoke(UUID ownerId) {
        jdbc.update("INSERT INTO user_resume_context_consent(owner_id,consent_version,granted,updated_at) VALUES (?,?,FALSE,now()) " +
                "ON CONFLICT(owner_id) DO UPDATE SET consent_version=EXCLUDED.consent_version,granted=FALSE,updated_at=now()",
            ownerId, CURRENT_VERSION);
        return read(ownerId);
    }

    public record ConsentStatus(String consentVersion, boolean granted, Instant updatedAt) {}
}
