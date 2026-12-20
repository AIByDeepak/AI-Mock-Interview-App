package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.server.ResponseStatusException;

class InterviewTurnPersistenceServiceTest {
    private static final String LOCK_SESSION = "SELECT status FROM interview_session WHERE id=? AND owner_id=? FOR UPDATE";
    private static final String LATEST_TURN = "SELECT id,turn_index,speaker,content FROM interview_turn WHERE session_id=? ORDER BY turn_index DESC LIMIT 1";
    private static final String MAX_TURN = "SELECT COALESCE(MAX(turn_index),0)+1 FROM interview_turn WHERE session_id=?";
    private static final String INSERT_TURN = "INSERT INTO interview_turn(id,session_id,turn_index,speaker,content) VALUES (?,?,?,?,?)";

    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final InterviewTurnPersistenceService service = new InterviewTurnPersistenceService(jdbc);

    @Test
    void retryAfterCommittedFollowUpReturnsSavedQuestionWithoutAnotherInsert() {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        ownSession(owner, session);
        when(jdbc.queryForList(eq(LATEST_TURN), eq(session))).thenReturn(List.of(
            Map.of("id", UUID.randomUUID(), "turn_index", 5, "speaker", "interviewer", "content", "How did you handle retries?")));

        String response = service.persistFollowUp(owner, session, "A different generated question");

        assertEquals("How did you handle retries?", response);
        verify(jdbc, never()).queryForObject(eq(MAX_TURN), eq(Integer.class), eq(session));
        verify(jdbc, never()).update(eq(INSERT_TURN), any(), any(), any(), any(), any());
    }

    @Test
    void persistsGeneratedFollowUpAfterCandidateTurn() {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        ownSession(owner, session);
        when(jdbc.queryForList(eq(LATEST_TURN), eq(session))).thenReturn(List.of(
            Map.of("id", UUID.randomUUID(), "turn_index", 4, "speaker", "candidate", "content", "I built an API")));
        when(jdbc.queryForObject(eq(MAX_TURN), eq(Integer.class), eq(session))).thenReturn(5);

        assertEquals("How did you handle retries?", service.persistFollowUp(owner, session, "How did you handle retries?"));

        verify(jdbc).update(eq(INSERT_TURN), any(UUID.class), eq(session), eq(5), eq("interviewer"), eq("How did you handle retries?"));
    }

    @Test
    void refusesPersistenceWhenSessionDoesNotBelongToCaller() {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        when(jdbc.query(eq(LOCK_SESSION), any(RowMapper.class), eq(session), eq(owner))).thenReturn(List.of());

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.persistFollowUp(owner, session, "How did you handle retries?"));

        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
        verify(jdbc, never()).queryForList(eq(LATEST_TURN), eq(session));
        verify(jdbc, never()).update(eq(INSERT_TURN), any(), any(), any(), any(), any());
    }

    @Test
    void refusesPersistenceAfterSessionCompletionUnderTheSessionLock() {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        when(jdbc.query(eq(LOCK_SESSION), any(RowMapper.class), eq(session), eq(owner))).thenReturn(List.of("COMPLETED"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.persistFollowUp(owner, session, "A follow-up"));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(jdbc, never()).queryForList(eq(LATEST_TURN), eq(session));
        verify(jdbc, never()).update(eq(INSERT_TURN), any(), any(), any(), any(), any());
    }

    @Test
    void openingRetryReturnsExistingQuestionWithoutInsertingAgain() {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        ownSession(owner, session);
        when(jdbc.queryForList(eq("SELECT content FROM interview_turn WHERE session_id=? AND speaker='interviewer' ORDER BY turn_index LIMIT 1"), eq(session)))
            .thenReturn(List.of(Map.of("content", "Tell me about your recent project.")));

        assertEquals("Tell me about your recent project.", service.persistOpening(owner, session, "A different opening"));
        verify(jdbc, never()).queryForObject(eq(MAX_TURN), eq(Integer.class), eq(session));
        verify(jdbc, never()).update(eq(INSERT_TURN), any(), any(), any(), any(), any());
    }

    @SuppressWarnings("unchecked")
    private void ownSession(UUID owner, UUID session) {
        when(jdbc.query(eq(LOCK_SESSION), any(RowMapper.class), eq(session), eq(owner))).thenReturn(List.of("IN_PROGRESS"));
    }
}
