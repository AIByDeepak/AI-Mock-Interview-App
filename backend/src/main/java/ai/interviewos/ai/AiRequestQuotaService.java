package ai.interviewos.ai;

import java.util.Map;
import java.util.List;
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
                WHERE user_ai_daily_usage.request_count < LEAST(?, COALESCE(
                    (SELECT daily_limit FROM user_ai_request_limit WHERE owner_id = EXCLUDED.owner_id), ?))
            RETURNING request_count
            """, (rs, rowNum) -> rs.getInt(1), ownerId, dailyLimit, dailyLimit);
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
        List<Integer> configuredLimits = jdbc.queryForList(
            "SELECT daily_limit FROM user_ai_request_limit WHERE owner_id=?", Integer.class, ownerId);
        Integer configuredLimit = configuredLimits.isEmpty() ? null : configuredLimits.getFirst();
        int effectiveLimit = configuredLimit == null ? dailyLimit : Math.min(configuredLimit, dailyLimit);
        return Map.of("dailyLimit", effectiveLimit, "serverMax", dailyLimit, "requestsUsed", used,
            "requestsRemaining", Math.max(0, effectiveLimit - used));
    }

    public Map<String, Integer> setDailyLimit(UUID ownerId, int requestedLimit) {
        if (requestedLimit < 1 || requestedLimit > dailyLimit) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Daily request limit must be between 1 and the server maximum of " + dailyLimit);
        }
        jdbc.update("""
            INSERT INTO user_ai_request_limit(owner_id, daily_limit)
            VALUES (?, ?)
            ON CONFLICT (owner_id) DO UPDATE
                SET daily_limit=EXCLUDED.daily_limit, updated_at=now()
            """, ownerId, requestedLimit);
        return usage(ownerId);
    }

    public static class LimitExceededException extends ResponseStatusException {
        public LimitExceededException() {
            super(HttpStatus.TOO_MANY_REQUESTS, "Daily AI request limit reached. Try again after the UTC day resets.");
        }
    }
}
