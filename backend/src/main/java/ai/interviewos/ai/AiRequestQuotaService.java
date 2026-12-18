package ai.interviewos.ai;

import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
public class AiRequestQuotaService {
    private final JdbcTemplate jdbc;
    private final int dailyLimit;

    public AiRequestQuotaService(JdbcTemplate jdbc, @Value("${ai.request-quota.daily-limit:100}") int dailyLimit) {
        if (dailyLimit < 1) throw new IllegalArgumentException("AI daily request limit must be at least 1");
        this.jdbc = jdbc;
        this.dailyLimit = dailyLimit;
    }

    /** Atomically reserves one AI request for this account's UTC day. */
    public void reserve(UUID ownerId) {
        var reserved = jdbc.query("""
            INSERT INTO user_ai_daily_usage(owner_id, usage_date, request_count)
            VALUES (?, (now() AT TIME ZONE 'UTC')::date, 1)
            ON CONFLICT (owner_id, usage_date) DO UPDATE
                SET request_count = user_ai_daily_usage.request_count + 1
                WHERE user_ai_daily_usage.request_count < ?
            RETURNING request_count
            """, (rs, rowNum) -> rs.getInt(1), ownerId, dailyLimit);
        if (reserved.isEmpty()) {
            throw new LimitExceededException();
        }
    }

    public Map<String, Integer> usage(UUID ownerId) {
        Integer count = jdbc.queryForObject("""
            SELECT COALESCE((SELECT request_count FROM user_ai_daily_usage
                WHERE owner_id = ? AND usage_date = (now() AT TIME ZONE 'UTC')::date), 0)
            """, Integer.class, ownerId);
        int used = count == null ? 0 : count;
        return Map.of("dailyLimit", dailyLimit, "requestsUsed", used, "requestsRemaining", Math.max(0, dailyLimit - used));
    }

    public static class LimitExceededException extends ResponseStatusException {
        public LimitExceededException() {
            super(HttpStatus.TOO_MANY_REQUESTS, "Daily AI request limit reached. Try again after the UTC day resets.");
        }
    }
}
