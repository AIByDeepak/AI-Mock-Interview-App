package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.verifyNoInteractions;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class AtsResumeDraftServiceTest {
    private final JdbcTemplate jdbc = org.mockito.Mockito.mock(JdbcTemplate.class);
    private final AtsResumeDraftService drafts = new AtsResumeDraftService(jdbc, new ObjectMapper());

    @Test
    void rejectsMissingOrUnexpectedFieldsBeforePersistence() {
        UUID owner = UUID.randomUUID();
        Map<String, String> missing = new HashMap<>(validDraft());
        missing.remove("experience");
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class, () -> drafts.save(owner, missing)).getStatusCode());
        Map<String, String> extra = new HashMap<>(validDraft());
        extra.put("resumeText", "unexpected");
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class, () -> drafts.save(owner, extra)).getStatusCode());
        verifyNoInteractions(jdbc);
    }

    @Test
    void rejectsOversizedFieldsBeforePersistence() {
        UUID owner = UUID.randomUUID();
        Map<String, String> oversized = new HashMap<>(validDraft());
        oversized.put("experience", "x".repeat(8001));
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class, () -> drafts.save(owner, oversized)).getStatusCode());
        verifyNoInteractions(jdbc);
    }

    private static Map<String, String> validDraft() {
        return Map.of("fullName", "", "headline", "", "contact", "", "summary", "", "skills", "",
            "experience", "", "education", "", "certifications", "");
    }
}
