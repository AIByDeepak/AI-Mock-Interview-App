package ai.interviewos.api;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class SessionHistoryService {
    public static final int DEFAULT_PAGE_SIZE = 50;
    public static final int MAX_PAGE_SIZE = 100;
    private final JdbcTemplate jdbc;

    public SessionHistoryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public HistoryPage list(UUID owner, Instant beforeCreatedAt, UUID beforeId, int requestedLimit) {
        int limit = Math.max(1, Math.min(requestedLimit, MAX_PAGE_SIZE));
        String select = "SELECT s.id,s.mode,s.target_role AS role,s.difficulty,s.language,s.status,s.created_at,s.ended_at," +
            "CASE WHEN s.ended_at IS NULL THEN NULL ELSE GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (s.ended_at-s.created_at))))::BIGINT END AS duration_seconds," +
            "e.overall_score AS evaluation_score,e.created_at AS evaluation_created_at " +
            "FROM interview_session s LEFT JOIN interview_evaluation e ON e.session_id=s.id AND e.owner_id=s.owner_id WHERE s.owner_id=?";
        List<Map<String, Object>> rows = beforeCreatedAt == null
            ? jdbc.queryForList(select + " ORDER BY s.created_at DESC,s.id DESC LIMIT ?", owner, limit + 1)
            : jdbc.queryForList(select + " AND (s.created_at < ? OR (s.created_at = ? AND s.id < ?)) ORDER BY s.created_at DESC,s.id DESC LIMIT ?",
                owner, Timestamp.from(beforeCreatedAt), Timestamp.from(beforeCreatedAt), beforeId, limit + 1);

        boolean hasMore = rows.size() > limit;
        List<Map<String, Object>> pageItems = new ArrayList<>(rows.subList(0, Math.min(rows.size(), limit)));
        Cursor nextCursor = hasMore && !pageItems.isEmpty() ? cursorFrom(pageItems.getLast()) : null;
        return new HistoryPage(pageItems, hasMore, nextCursor);
    }

    private static Cursor cursorFrom(Map<String, Object> row) {
        Object created = row.get("created_at");
        Instant timestamp = created instanceof Timestamp value ? value.toInstant()
            : created instanceof java.util.Date value ? value.toInstant() : Instant.parse(String.valueOf(created));
        Object id = row.get("id");
        UUID sessionId = id instanceof UUID value ? value : UUID.fromString(String.valueOf(id));
        return new Cursor(timestamp, sessionId);
    }

    public record Cursor(Instant createdAt, UUID id) {}
    public record HistoryPage(List<Map<String, Object>> items, boolean hasMore, Cursor nextCursor) {}
}
