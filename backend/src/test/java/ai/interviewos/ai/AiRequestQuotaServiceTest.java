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
import static org.mockito.Mockito.verifyNoInteractions;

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
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner))).thenReturn(List.of(owner));
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner), eq(12), eq(12))).thenReturn(List.of(1));
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 12);

        quota.reserve(owner);

        InOrder order = inOrder(jdbc);
        order.verify(jdbc).query(contains("SELECT id FROM app_user WHERE id=? FOR UPDATE"),
            any(RowMapper.class), eq(owner));
        order.verify(jdbc).query(org.mockito.ArgumentMatchers.argThat(sql ->
                sql.contains("(now() AT TIME ZONE 'UTC')::date")
                    && sql.contains("ON CONFLICT (owner_id, usage_date) DO UPDATE")),
            any(RowMapper.class), eq(owner), eq(12), eq(12));
        verify(jdbc).query(contains("user_ai_request_limit"), any(RowMapper.class), eq(owner), eq(12), eq(12));
    }

    @Test
    void rejectsAtLimitWith429AndDoesNotReturnCredentials() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner))).thenReturn(List.of(owner));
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
        when(jdbc.queryForObject(contains("requests_used"), any(RowMapper.class), eq(owner), eq(10), eq(owner), eq(10)))
            .thenReturn(new AiRequestQuotaService.UsageSnapshot(4, 10));
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        var usage = quota.usage(owner);

        assertEquals(10, usage.get("dailyLimit"));
        assertEquals(10, usage.get("serverMax"));
        assertEquals(4, usage.get("requestsUsed"));
        assertEquals(6, usage.get("requestsRemaining"));
        assertEquals(4, usage.size());
        verify(jdbc).queryForObject(contains("usage_date=(now() AT TIME ZONE 'UTC')::date"), any(RowMapper.class),
            eq(owner), eq(10), eq(owner), eq(10));
    }

    @Test
    void accountOverrideLowersEffectiveLimitAndReportsOwnerScopedUsage() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner))).thenReturn(List.of(owner));
        when(jdbc.queryForObject(contains("requests_used"), any(RowMapper.class), eq(owner), eq(10), eq(owner), eq(10)))
            .thenReturn(new AiRequestQuotaService.UsageSnapshot(4, 6));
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
        order.verify(jdbc).queryForObject(contains("requests_used"), any(RowMapper.class), eq(owner), eq(10), eq(owner), eq(10));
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

    @Test
    void rejectsMissingOwnerBeforeAnyDatabaseReadOrWrite() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        assertEquals(401, assertThrows(ResponseStatusException.class, () -> quota.reserve(null)).getStatusCode().value());
        assertEquals(401, assertThrows(ResponseStatusException.class, () -> quota.usage(null)).getStatusCode().value());
        assertEquals(401, assertThrows(ResponseStatusException.class, () -> quota.setDailyLimit(null, 5)).getStatusCode().value());

        verifyNoInteractions(jdbc);
    }

    @Test
    void rejectsDeletedAccountBeforeQuotaReservationOrLimitMutation() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner))).thenReturn(List.of());
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        assertEquals(404, assertThrows(ResponseStatusException.class, () -> quota.reserve(owner)).getStatusCode().value());
        assertEquals(404, assertThrows(ResponseStatusException.class, () -> quota.setDailyLimit(owner, 5)).getStatusCode().value());

        verify(jdbc, never()).query(contains("INSERT INTO user_ai_daily_usage"), any(RowMapper.class), eq(owner), eq(10), eq(10));
        verify(jdbc, never()).update(contains("INSERT INTO user_ai_request_limit"), eq(owner), eq(5));
    }

    @Test
    void requiresPositiveServerMaximumAtConstruction() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);

        assertThrows(IllegalArgumentException.class, () -> new AiRequestQuotaService(jdbc, 0));
        assertThrows(IllegalArgumentException.class, () -> new AiRequestQuotaService(jdbc, -1));
        verifyNoInteractions(jdbc);
    }
}
