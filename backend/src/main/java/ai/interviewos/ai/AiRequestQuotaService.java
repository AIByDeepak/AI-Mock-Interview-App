package ai.interviewos.ai;

import java.util.Map;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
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
    @Transactional
    public void reserve(UUID ownerId) {
        requireOwner(ownerId);
        lockAccountQuota(ownerId);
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
        requireOwner(ownerId);
        UsageSnapshot snapshot = jdbc.queryForObject("""
            SELECT
                COALESCE((SELECT request_count FROM user_ai_daily_usage
                    WHERE owner_id=? AND usage_date=(now() AT TIME ZONE 'UTC')::date), 0) AS requests_used,
                LEAST(?, COALESCE((SELECT daily_limit FROM user_ai_request_limit WHERE owner_id=?), ?)) AS effective_limit
            """, (rs, rowNum) -> new UsageSnapshot(rs.getInt("requests_used"), rs.getInt("effective_limit")),
            ownerId, dailyLimit, ownerId, dailyLimit);
        return Map.of("dailyLimit", snapshot.effectiveLimit(), "serverMax", dailyLimit,
            "requestsUsed", snapshot.used(), "requestsRemaining", Math.max(0, snapshot.effectiveLimit() - snapshot.used()));
    }

    @Transactional
    public Map<String, Integer> setDailyLimit(UUID ownerId, int requestedLimit) {
        requireOwner(ownerId);
        if (requestedLimit < 1 || requestedLimit > dailyLimit) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Daily request limit must be between 1 and the server maximum of " + dailyLimit);
        }
        lockAccountQuota(ownerId);
        jdbc.update("""
            INSERT INTO user_ai_request_limit(owner_id, daily_limit)
            VALUES (?, ?)
            ON CONFLICT (owner_id) DO UPDATE
                SET daily_limit=EXCLUDED.daily_limit, updated_at=now()
            """, ownerId, requestedLimit);
        return usage(ownerId);
    }

    /**
     * Serialize cap changes with request reservations for this account. The lock is held only
     * during the short quota transaction, never during the provider network request.
     */
    private void lockAccountQuota(UUID ownerId) {
        var account = jdbc.query("SELECT id FROM app_user WHERE id=? FOR UPDATE",
            (rs, rowNum) -> rs.getObject(1, UUID.class), ownerId);
        if (account == null || account.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found");
        }
    }

    private static void requireOwner(UUID ownerId) {
        if (ownerId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
    }

    static record UsageSnapshot(int used, int effectiveLimit) {}

    public static class LimitExceededException extends ResponseStatusException {
        public LimitExceededException() {
            super(HttpStatus.TOO_MANY_REQUESTS, "Daily AI request limit reached. Try again after the UTC day resets.");
        }
    }
}
