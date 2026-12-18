package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.server.ResponseStatusException;

class AiRequestQuotaServiceTest {
    @Test
    void reservesWithOwnerScopedAtomicDailyLimit() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner), eq(12))).thenReturn(List.of(1));
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 12);

        quota.reserve(owner);

        verify(jdbc).query(org.mockito.ArgumentMatchers.contains("ON CONFLICT (owner_id, usage_date) DO UPDATE"),
            any(RowMapper.class), eq(owner), eq(12));
    }

    @Test
    void rejectsAtLimitWith429AndDoesNotReturnCredentials() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner), eq(1))).thenReturn(List.of());
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 1);

        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> quota.reserve(owner));

        assertEquals(429, error.getStatusCode().value());
        assertFalse(error.getReason().toLowerCase().contains("key"));
    }

    @Test
    void usageOnlyReturnsCountsForTheRequestedOwnerAndNeverCredentials() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(owner))).thenReturn(4);
        AiRequestQuotaService quota = new AiRequestQuotaService(jdbc, 10);

        var usage = quota.usage(owner);

        assertEquals(10, usage.get("dailyLimit"));
        assertEquals(4, usage.get("requestsUsed"));
        assertEquals(6, usage.get("requestsRemaining"));
        assertEquals(3, usage.size());
        verify(jdbc).queryForObject(org.mockito.ArgumentMatchers.contains("WHERE owner_id = ?"), eq(Integer.class), eq(owner));
    }
}
