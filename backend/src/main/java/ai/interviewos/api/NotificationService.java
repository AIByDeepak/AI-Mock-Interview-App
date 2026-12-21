package ai.interviewos.api;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class NotificationService {
    private static final int MAX_NOTIFICATIONS = 100;
    private final JdbcTemplate jdbc;

    public NotificationService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UUID owner) {
        List<Map<String, Object>> items = jdbc.queryForList("""
            SELECT id, notification_type AS type, title, message, created_at, read_at
            FROM app_notification WHERE owner_id=? ORDER BY created_at DESC, id DESC LIMIT ?
            """, owner, MAX_NOTIFICATIONS);
        Long unread = jdbc.queryForObject("SELECT COUNT(*) FROM app_notification WHERE owner_id=? AND read_at IS NULL", Long.class, owner);
        return Map.of("items", items, "unreadCount", unread == null ? 0L : unread);
    }

    @Transactional
    public Map<String, Object> markRead(UUID owner, UUID notificationId) {
        int updated = jdbc.update("UPDATE app_notification SET read_at=COALESCE(read_at,now()) WHERE id=? AND owner_id=?",
            notificationId, owner);
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Notification not found");
        return jdbc.queryForMap("SELECT id, read_at FROM app_notification WHERE id=? AND owner_id=?", notificationId, owner);
    }

    @Transactional
    public Map<String, Object> markAllRead(UUID owner) {
        int updated = jdbc.update("UPDATE app_notification SET read_at=now() WHERE owner_id=? AND read_at IS NULL", owner);
        return Map.of("updated", updated);
    }
}
