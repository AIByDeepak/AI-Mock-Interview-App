package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.inOrder;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.mockito.InOrder;
import org.springframework.web.server.ResponseStatusException;

class AiRequestQuotaServiceTest {
    @Test
    void reservesWithOwnerScopedAtomicDailyLimit() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner), eq(12), eq(12))).thenReturn(List.of(1));
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 12);

        quota.reserve(owner);

        InOrder order = inOrder(jdbc);
        order.verify(jdbc).query(contains("SELECT id FROM app_user WHERE id=? FOR UPDATE"),
            any(RowMapper.class), eq(owner));
        order.verify(jdbc).query(contains("ON CONFLICT (owner_id, usage_date) DO UPDATE"),
            any(RowMapper.class), eq(owner), eq(12), eq(12));
        verify(jdbc).query(contains("user_ai_request_limit"), any(RowMapper.class), eq(owner), eq(12), eq(12));
    }

    @Test
    void rejectsAtLimitWith429AndDoesNotReturnCredentials() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner), eq(1), eq(1))).thenReturn(List.of());
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 1);

        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> quota.reserve(owner));

        assertEquals(429, error.getStatusCode().value());
        assertFalse(error.getReason().toLowerCase().contains("key"));
    }

    @Test
    void usageOnlyReturnsCountsForTheRequestedOwnerAndNeverCredentials() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForObject(contains("request_count FROM user_ai_daily_usage"), eq(Integer.class), eq(owner))).thenReturn(4);
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        var usage = quota.usage(owner);

        assertEquals(10, usage.get("dailyLimit"));
        assertEquals(10, usage.get("serverMax"));
        assertEquals(4, usage.get("requestsUsed"));
        assertEquals(6, usage.get("requestsRemaining"));
        assertEquals(4, usage.size());
        verify(jdbc).queryForList(contains("user_ai_request_limit WHERE owner_id=?"), eq(Integer.class), eq(owner));
    }

    @Test
    void accountOverrideLowersEffectiveLimitAndReportsOwnerScopedUsage() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForObject(contains("request_count FROM user_ai_daily_usage"), eq(Integer.class), eq(owner))).thenReturn(4);
        when(jdbc.queryForList(contains("user_ai_request_limit WHERE owner_id=?"), eq(Integer.class), eq(owner))).thenReturn(List.of(6));
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        var usage = quota.setDailyLimit(owner, 6);

        assertEquals(6, usage.get("dailyLimit"));
        assertEquals(10, usage.get("serverMax"));
        assertEquals(4, usage.get("requestsUsed"));
        assertEquals(2, usage.get("requestsRemaining"));
        InOrder order = inOrder(jdbc);
        order.verify(jdbc).query(contains("SELECT id FROM app_user WHERE id=? FOR UPDATE"),
            any(RowMapper.class), eq(owner));
        order.verify(jdbc).update(contains("ON CONFLICT (owner_id) DO UPDATE"), eq(owner), eq(6));
        verify(jdbc).queryForList(contains("user_ai_request_limit WHERE owner_id=?"), eq(Integer.class), eq(owner));
    }

    @Test
    void accountCannotSetCapAboveServerMaximumOrBelowOne() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        assertEquals(400, assertThrows(ResponseStatusException.class, () -> quota.setDailyLimit(owner, 11)).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class, () -> quota.setDailyLimit(owner, 0)).getStatusCode().value());
        verify(jdbc, never()).update(anyString(), eq(owner), eq(11));
        verify(jdbc, never()).update(anyString(), eq(owner), eq(0));
    }
}
