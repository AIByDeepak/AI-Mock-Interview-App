package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.when;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class ContextConsentServiceTest {
    @Mock JdbcTemplate jdbc;
    ContextConsentService consents;

    @BeforeEach void setup() { consents = new ContextConsentService(jdbc); }

    @Test
    void consentIsScopedToTheAuthenticatedOwner() {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        when(jdbc.queryForList(contains("FROM user_resume_context_consent WHERE owner_id=?"), eq(first)))
            .thenReturn(List.of(Map.of("consent_version", ContextConsentService.CURRENT_VERSION, "granted", true,
                "updated_at", Timestamp.from(Instant.parse("2026-12-18T00:00:00Z")))));
        when(jdbc.queryForList(contains("FROM user_resume_context_consent WHERE owner_id=?"), eq(second))).thenReturn(List.of());
        assertTrue(consents.read(first).granted());
        assertFalse(consents.read(second).granted());
        verify(jdbc).queryForList(contains("WHERE owner_id=?"), eq(first));
        verify(jdbc).queryForList(contains("WHERE owner_id=?"), eq(second));
    }

    @Test
    void grantReconsentAndRevokePersistOnlyVersionAndTimestamp() {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForList(contains("FROM user_resume_context_consent WHERE owner_id=?"), eq(owner)))
            .thenReturn(List.of(Map.of("consent_version", ContextConsentService.CURRENT_VERSION, "granted", true,
                "updated_at", Timestamp.from(Instant.parse("2026-12-18T00:00:00Z")))))
            .thenReturn(List.of(Map.of("consent_version", ContextConsentService.CURRENT_VERSION, "granted", true,
                "updated_at", Timestamp.from(Instant.parse("2026-12-18T00:01:00Z")))))
            .thenReturn(List.of(Map.of("consent_version", ContextConsentService.CURRENT_VERSION, "granted", false,
                "updated_at", Timestamp.from(Instant.parse("2026-12-18T00:02:00Z")))));

        var granted = consents.grant(owner, ContextConsentService.CURRENT_VERSION);
        var renewed = consents.grant(owner, ContextConsentService.CURRENT_VERSION);
        var revoked = consents.revoke(owner);

        assertTrue(granted.granted());
        assertTrue(renewed.granted());
        assertFalse(revoked.granted());
        assertEquals(ContextConsentService.CURRENT_VERSION, revoked.consentVersion());
        assertEquals(Instant.parse("2026-12-18T00:02:00Z"), revoked.updatedAt());
        verify(jdbc, times(3)).update(contains("INSERT INTO user_resume_context_consent(owner_id,consent_version,granted,updated_at)"),
            eq(owner), eq(ContextConsentService.CURRENT_VERSION));
        verify(jdbc).update(contains("DO UPDATE SET consent_version=EXCLUDED.consent_version,granted=FALSE"),
            eq(owner), eq(ContextConsentService.CURRENT_VERSION));
    }

    @Test
    void unsupportedConsentVersionIsRejectedWithoutWriting() {
        assertThrows(ResponseStatusException.class, () -> consents.grant(UUID.randomUUID(), "old-version"));
        verifyNoInteractions(jdbc);
    }
}
