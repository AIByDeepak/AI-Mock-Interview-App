package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class NotificationServiceTest {
    private static final String LIST_SQL = """
        SELECT id, notification_type AS type, title, message, created_at, read_at
        FROM app_notification WHERE owner_id=? ORDER BY created_at DESC, id DESC LIMIT ?
        """;

    @Test
    void listAndUnreadCountAreScopedToTheCurrentOwnerAndBounded() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        var rows = List.<Map<String, Object>>of(Map.of("id", UUID.randomUUID(), "type", "INTERVIEW_COMPLETED"));
        when(jdbc.queryForList(eq(LIST_SQL), eq(owner), eq(100))).thenReturn(rows);
        when(jdbc.queryForObject("SELECT COUNT(*) FROM app_notification WHERE owner_id=? AND read_at IS NULL", Long.class, owner)).thenReturn(1L);

        Map<String, Object> result = new NotificationService(jdbc).list(owner);

        assertEquals(rows, result.get("items"));
        assertEquals(1L, result.get("unreadCount"));
        verify(jdbc).queryForList(eq(LIST_SQL), eq(owner), eq(100));
    }

    @Test
    void markingForeignNotificationReadDoesNotUpdateAnotherOwnersRow() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        UUID notification = UUID.randomUUID();
        when(jdbc.update("UPDATE app_notification SET read_at=COALESCE(read_at,now()) WHERE id=? AND owner_id=?", notification, owner))
            .thenReturn(0);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> new NotificationService(jdbc).markRead(owner, notification));

        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
    }
}
