package ai.interviewos.api;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Owner-scoped persistence for the explicit-save ATS resume builder. */
@Service
public class AtsResumeDraftService {
    private static final int MAX_JSON_BYTES = 24_000;
    private static final Map<String, Integer> FIELD_LIMITS = Map.of(
        "fullName", 120, "headline", 160, "contact", 240, "summary", 1500,
        "skills", 1200, "experience", 8000, "education", 4000, "certifications", 2000);

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    public AtsResumeDraftService(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Transactional(readOnly = true)
    public SavedDraft read(UUID ownerId) {
        return jdbc.query("SELECT draft_json::text, updated_at FROM user_ats_resume_draft WHERE owner_id=?",
            (rs, rowNum) -> new SavedDraft(readDraft(rs.getString(1)), rs.getTimestamp(2).toInstant()), ownerId)
            .stream().findFirst().orElse(new SavedDraft(null, null));
    }

    @Transactional
    public SavedDraft save(UUID ownerId, Map<String, String> draft) {
        if (draft == null || !draft.keySet().equals(FIELD_LIMITS.keySet())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Provide every ATS resume field before saving.");
        }
        for (Map.Entry<String, Integer> field : FIELD_LIMITS.entrySet()) {
            String value = draft.get(field.getKey());
            if (value == null || value.length() > field.getValue()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "The " + field.getKey() + " field is missing or exceeds its supported length.");
            }
        }
        try {
            String serialized = json.writeValueAsString(draft);
            if (serialized.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_JSON_BYTES)
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "The ATS resume draft is too large to save.");
            jdbc.update("INSERT INTO user_ats_resume_draft(owner_id,draft_json,updated_at) VALUES (?,?::jsonb,now()) "
                + "ON CONFLICT(owner_id) DO UPDATE SET draft_json=EXCLUDED.draft_json,updated_at=now()", ownerId, serialized);
            return read(ownerId);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not store the ATS resume draft", exception);
        }
    }

    private Map<String, String> readDraft(String serialized) {
        try {
            return json.readValue(serialized, json.getTypeFactory().constructMapType(Map.class, String.class, String.class));
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("The saved ATS resume draft is invalid", exception);
        }
    }

    public record SavedDraft(Map<String, String> draft, Instant updatedAt) {}
}
