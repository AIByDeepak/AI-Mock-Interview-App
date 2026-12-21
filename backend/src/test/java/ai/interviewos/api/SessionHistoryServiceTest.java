package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class SessionHistoryServiceTest {
    private static final String FIRST_PAGE_SQL = "SELECT s.id,s.mode,s.target_role AS role,s.difficulty,s.language,s.status,s.created_at,s.ended_at," +
        "CASE WHEN s.ended_at IS NULL THEN NULL ELSE GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (s.ended_at-s.created_at))))::BIGINT END AS duration_seconds," +
        "e.overall_score AS evaluation_score,e.created_at AS evaluation_created_at " +
        "FROM interview_session s LEFT JOIN interview_evaluation e ON e.session_id=s.id AND e.owner_id=s.owner_id WHERE s.owner_id=? ORDER BY s.created_at DESC,s.id DESC LIMIT ?";
    private static final String CURSOR_SQL = "SELECT s.id,s.mode,s.target_role AS role,s.difficulty,s.language,s.status,s.created_at,s.ended_at," +
        "CASE WHEN s.ended_at IS NULL THEN NULL ELSE GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (s.ended_at-s.created_at))))::BIGINT END AS duration_seconds," +
        "e.overall_score AS evaluation_score,e.created_at AS evaluation_created_at " +
        "FROM interview_session s LEFT JOIN interview_evaluation e ON e.session_id=s.id AND e.owner_id=s.owner_id WHERE s.owner_id=? AND (s.created_at < ? OR (s.created_at = ? AND s.id < ?)) ORDER BY s.created_at DESC,s.id DESC LIMIT ?";

    @Test
    void firstPageIsOwnerScopedAndReturnsStableKeysetCursor() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        Instant at = Instant.parse("2026-12-20T10:00:00Z");
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        when(jdbc.queryForList(eq(FIRST_PAGE_SQL), eq(owner), eq(3)))
            .thenReturn(List.of(row(first, at), row(second, at.minusSeconds(1)), row(UUID.randomUUID(), at.minusSeconds(2))));

        var result = new SessionHistoryService(jdbc).list(owner, null, null, 2);

        assertEquals(2, result.items().size());
        assertTrue(result.hasMore());
        assertEquals(new SessionHistoryService.Cursor(at.minusSeconds(1), second), result.nextCursor());
        verify(jdbc).queryForList(eq(FIRST_PAGE_SQL), eq(owner), eq(3));
    }

    @Test
    void cursorQueryUsesOwnerAndTimestampIdTupleForStableTiedTimestamps() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        UUID cursorId = UUID.randomUUID();
        Instant at = Instant.parse("2026-12-20T10:00:00.123Z");
        when(jdbc.queryForList(eq(CURSOR_SQL), eq(owner), eq(Timestamp.from(at)), eq(Timestamp.from(at)), eq(cursorId), eq(51)))
            .thenReturn(List.of(row(UUID.randomUUID(), at.minusMillis(1))));

        var result = new SessionHistoryService(jdbc).list(owner, at, cursorId, 50);

        assertEquals(1, result.items().size());
        assertTrue(!result.hasMore());
        assertEquals(null, result.nextCursor());
        verify(jdbc).queryForList(eq(CURSOR_SQL), eq(owner), eq(Timestamp.from(at)), eq(Timestamp.from(at)), eq(cursorId), eq(51));
    }

    private static Map<String, Object> row(UUID id, Instant createdAt) {
        return Map.of("id", id, "mode", "Java", "role", "Engineer", "difficulty", "Intermediate", "language", "English",
            "status", "COMPLETED", "created_at", Timestamp.from(createdAt));
    }
}
