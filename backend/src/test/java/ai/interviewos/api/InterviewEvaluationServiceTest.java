package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import ai.interviewos.ai.AiRuntimeService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class InterviewEvaluationServiceTest {
    private static final String SESSION_SQL = "SELECT mode,target_role,status FROM interview_session WHERE id=? AND owner_id=?";
    private static final String CACHED_SQL = "SELECT overall_score,report_json::text AS report FROM interview_evaluation WHERE session_id=? AND owner_id=?";
    private static final String TURNS_SQL = "SELECT t.speaker,t.content FROM interview_turn t JOIN interview_session s ON s.id=t.session_id WHERE t.session_id=? AND s.owner_id=? ORDER BY t.turn_index DESC LIMIT 40";
    private static final String VALID_REPORT = """
        {"overallScore":82,"dimensions":[
          {"name":"answer_quality","score":4,"evidence":"I cut latency by 30%","feedback":"Good measured result."},
          {"name":"role_relevance","score":4,"evidence":"I owned the API","feedback":"Relevant ownership."},
          {"name":"communication","score":3,"evidence":"I explained the trade-off","feedback":"State the impact earlier."}],
          "strengths":["Measured outcome"],"improvements":["Add a concise summary"],"nextSteps":["Practice a STAR answer"]}
        """;

    @Test
    void evaluatesOnlyCompletedOwnerTranscriptAndPersistsGroundedScore() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AiRuntimeService ai = mock(AiRuntimeService.class);
        UUID owner = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        when(jdbc.queryForList(eq(SESSION_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("mode", "Backend Engineering", "target_role", "Engineer", "status", "COMPLETED")));
        when(jdbc.queryForList(eq(CACHED_SQL), eq(sessionId), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(eq(TURNS_SQL), eq(sessionId), eq(owner))).thenReturn(List.of(
            Map.of("speaker", "interviewer", "content", "Tell me about your API."),
            Map.of("speaker", "candidate", "content", "I cut latency by 30%. I owned the API. I explained the trade-off.")));
        when(ai.generate(eq(owner), anyString(), anyString())).thenReturn(VALID_REPORT);
        when(jdbc.update(anyString(), any(Object[].class))).thenReturn(1);

        Map<String, Object> result = new InterviewEvaluationService(jdbc, ai, new ObjectMapper()).evaluate(owner, sessionId);

        assertEquals(82, result.get("overallScore"));
        assertEquals(false, result.get("cached"));
        assertEquals(3, ((List<?>) result.get("dimensions")).size());
        verify(jdbc).queryForList(eq(TURNS_SQL), eq(sessionId), eq(owner));
        verify(jdbc).update(anyString(), any(Object[].class));
    }

    @Test
    void reusesSavedEvaluationWithoutMakingAnotherProviderRequest() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AiRuntimeService ai = mock(AiRuntimeService.class);
        UUID owner = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        when(jdbc.queryForList(eq(SESSION_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("mode", "Backend Engineering", "target_role", "Engineer", "status", "COMPLETED")));
        when(jdbc.queryForList(eq(CACHED_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("overall_score", 82, "report", VALID_REPORT)));

        Map<String, Object> result = new InterviewEvaluationService(jdbc, ai, new ObjectMapper()).evaluate(owner, sessionId);

        assertEquals(true, result.get("cached"));
        assertEquals(82, result.get("overallScore"));
        verify(ai, never()).generate(any(), anyString(), anyString());
        verify(jdbc, never()).queryForList(eq(TURNS_SQL), eq(sessionId), eq(owner));
    }

    @Test
    void rejectsEvidenceNotPresentInCandidateTranscriptWithoutPersisting() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AiRuntimeService ai = mock(AiRuntimeService.class);
        UUID owner = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        String ungrounded = VALID_REPORT.replace("I owned the API", "I led a 40 person team");
        when(jdbc.queryForList(eq(SESSION_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("mode", "Backend Engineering", "target_role", "Engineer", "status", "COMPLETED")));
        when(jdbc.queryForList(eq(CACHED_SQL), eq(sessionId), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(eq(TURNS_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("speaker", "candidate", "content", "I cut latency by 30%. I owned the API. I explained the trade-off.")));
        when(ai.generate(eq(owner), anyString(), anyString())).thenReturn(ungrounded);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> new InterviewEvaluationService(jdbc, ai, new ObjectMapper()).evaluate(owner, sessionId));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        verify(jdbc, never()).update(anyString(), any(Object[].class));
    }

    @Test
    void rejectsSerializedReportThatExceedsTheDatabaseUtf8ByteLimit() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AiRuntimeService ai = mock(AiRuntimeService.class);
        UUID owner = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        String manyUnicodeItems = "\"" + "中".repeat(360) + "\"";
        String oversized = VALID_REPORT
            .replace("[\"Measured outcome\"]", "[" + String.join(",", java.util.Collections.nCopies(5, manyUnicodeItems)) + "]")
            .replace("[\"Add a concise summary\"]", "[" + String.join(",", java.util.Collections.nCopies(5, manyUnicodeItems)) + "]")
            .replace("[\"Practice a STAR answer\"]", "[" + String.join(",", java.util.Collections.nCopies(5, manyUnicodeItems)) + "]");
        when(jdbc.queryForList(eq(SESSION_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("mode", "Backend Engineering", "target_role", "Engineer", "status", "COMPLETED")));
        when(jdbc.queryForList(eq(CACHED_SQL), eq(sessionId), eq(owner))).thenReturn(List.of());
        when(jdbc.queryForList(eq(TURNS_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("speaker", "candidate", "content", "I cut latency by 30%. I owned the API. I explained the trade-off.")));
        when(ai.generate(eq(owner), anyString(), anyString())).thenReturn(oversized);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> new InterviewEvaluationService(jdbc, ai, new ObjectMapper()).evaluate(owner, sessionId));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        verify(jdbc, never()).update(anyString(), any(Object[].class));
    }

    @Test
    void rejectsIncompleteOrForeignSessionsBeforeLoadingTranscript() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AiRuntimeService ai = mock(AiRuntimeService.class);
        UUID owner = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        when(jdbc.queryForList(eq(SESSION_SQL), eq(sessionId), eq(owner)))
            .thenReturn(List.of(Map.of("mode", "Backend Engineering", "target_role", "Engineer", "status", "IN_PROGRESS")));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> new InterviewEvaluationService(jdbc, ai, new ObjectMapper()).evaluate(owner, sessionId));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(ai, never()).generate(any(), anyString(), anyString());
        verify(jdbc, never()).queryForList(eq(TURNS_SQL), eq(sessionId), eq(owner));
    }
}
