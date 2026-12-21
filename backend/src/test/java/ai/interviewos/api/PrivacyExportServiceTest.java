package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class PrivacyExportServiceTest {
    @Mock JdbcTemplate jdbc;
    PrivacyExportService exports;

    @BeforeEach
    void createService() { exports = new PrivacyExportService(jdbc, new ObjectMapper()); }

    @Test
    void exportsOnlyOwnerDataAndNeverSelectsEncryptedProviderKey() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        when(jdbc.queryForMap(contains("FROM app_user WHERE id=?"), eq(owner)))
            .thenReturn(Map.of("id", owner, "email", "candidate@example.test", "role", "USER", "created_at", java.sql.Timestamp.from(Instant.EPOCH)));
        when(jdbc.queryForObject(contains("COUNT(*) FROM interview_session"), eq(Long.class), eq(owner))).thenReturn(1L);
        when(jdbc.queryForObject(contains("OCTET_LENGTH(t.content)"), eq(Long.class), eq(owner))).thenReturn(12L);
        when(jdbc.queryForList(contains("SELECT provider,model,active"), eq(owner)))
            .thenReturn(List.of(Map.of("provider", "openai", "model", "gpt-test", "active", true)));
        when(jdbc.queryForList(contains("FROM user_resume_context_consent WHERE owner_id=?"), eq(owner)))
            .thenReturn(List.of(Map.of("consent_version", ContextConsentService.CURRENT_VERSION,
                "granted", true, "updated_at", java.sql.Timestamp.from(Instant.EPOCH))));
        when(jdbc.queryForList(contains("FROM user_ats_resume_draft WHERE owner_id=?"), eq(owner)))
            .thenReturn(List.of(Map.of("draft_json", Map.of("fullName", "Ada"), "updated_at", java.sql.Timestamp.from(Instant.EPOCH))));
        when(jdbc.queryForList(contains("FROM user_profile_preferences WHERE owner_id=?"), eq(owner)))
            .thenReturn(List.of(Map.of("default_interview_language", "Hinglish", "updated_at", java.sql.Timestamp.from(Instant.EPOCH))));
        when(jdbc.queryForList(contains("FROM interview_session s LEFT JOIN interview_evaluation"), eq(owner)))
            .thenReturn(List.of(Map.of("id", sessionId, "mode", "Java Interview", "role", "Engineer")));
        when(jdbc.queryForList(contains("WHERE t.session_id=? AND s.owner_id=?"), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("id", UUID.randomUUID(), "index", 1, "speaker", "candidate", "content", "my answer")));

        String json = new String(exports.export(owner), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue(json.contains("candidate@example.test"));
        assertTrue(json.contains("my answer"));
        assertTrue(json.contains("gpt-test"));
        assertTrue(json.contains("contextConsent"));
        assertTrue(json.contains(ContextConsentService.CURRENT_VERSION));
        assertTrue(json.contains("\"granted\":true"));
        assertTrue(json.contains("atsResumeDraft"));
        assertTrue(json.contains("Ada"));
        assertTrue(json.contains("profilePreferences"));
        assertTrue(json.contains("Hinglish"));
        assertFalse(json.contains("encrypted_api_key"));
        assertFalse(json.contains("secret"));
        verify(jdbc).queryForMap(contains("WHERE id=?"), eq(owner));
        verify(jdbc).queryForList(contains("s.owner_id=? ORDER BY s.created_at,s.id"), eq(owner));
        verify(jdbc).queryForList(contains("s.owner_id=?"), eq(sessionId), eq(owner));
        verify(jdbc).queryForList(contains("FROM user_profile_preferences WHERE owner_id=?"), eq(owner));
    }

    @Test
    void exportRecordsDefaultConsentStateWithoutPersistingResumeOrJobDescription() throws Exception {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForMap(contains("FROM app_user WHERE id=?"), eq(owner)))
            .thenReturn(Map.of("id", owner, "email", "candidate@example.test", "role", "USER"));
        when(jdbc.queryForObject(contains("COUNT(*)"), eq(Long.class), eq(owner))).thenReturn(0L);
        when(jdbc.queryForObject(contains("OCTET_LENGTH"), eq(Long.class), eq(owner))).thenReturn(0L);
        when(jdbc.queryForList(contains("SELECT provider,model,active"), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(contains("FROM user_resume_context_consent WHERE owner_id=?"), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(contains("FROM user_ats_resume_draft WHERE owner_id=?"), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(contains("FROM user_profile_preferences WHERE owner_id=?"), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(contains("FROM interview_session s LEFT JOIN interview_evaluation"), eq(owner))).thenReturn(List.of());

        String json = new String(exports.export(owner), java.nio.charset.StandardCharsets.UTF_8);

        assertTrue(json.contains("\"granted\":false"));
        assertTrue(json.contains(ContextConsentService.CURRENT_VERSION));
        assertFalse(json.contains("resumeText"));
        assertFalse(json.contains("jobDescription"));
        verify(jdbc).queryForList(contains("FROM user_resume_context_consent WHERE owner_id=?"), eq(owner));
    }

    @Test
    void rejectsAnExportThatExceedsTranscriptSizeBeforeFetchingContent() {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForMap(contains("FROM app_user"), eq(owner))).thenReturn(Map.of("id", owner));
        when(jdbc.queryForObject(contains("COUNT(*)"), eq(Long.class), eq(owner))).thenReturn(1L);
        when(jdbc.queryForObject(contains("OCTET_LENGTH"), eq(Long.class), eq(owner))).thenReturn(20L * 1024 * 1024);
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> exports.export(owner));
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, error.getStatusCode());
    }

    @Test
    void rejectsMoreThanTheSupportedSessionCount() {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForMap(contains("FROM app_user"), eq(owner))).thenReturn(Map.of("id", owner));
        when(jdbc.queryForObject(contains("COUNT(*)"), eq(Long.class), eq(owner))).thenReturn(1_001L);
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> exports.export(owner));
        assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, error.getStatusCode());
    }

    @Test
    void unknownAccountDoesNotReturnAnotherUsersData() {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForMap(contains("FROM app_user WHERE id=?"), eq(owner)))
            .thenThrow(new EmptyResultDataAccessException(1));
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> exports.export(owner));
        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
    }
}
