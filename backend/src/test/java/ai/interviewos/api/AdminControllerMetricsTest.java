package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;

import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

class AdminControllerMetricsTest {
    @Test
    void recordsAdminSummaryRequestsAndDurationWithoutHighCardinalityTags() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM app_user"), eq(Long.class))).thenReturn(3L);
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM interview_session"), eq(Long.class))).thenReturn(8L);
        when(jdbc.queryForList("SELECT role,COUNT(*) AS count FROM app_user GROUP BY role ORDER BY role"))
            .thenReturn(List.of(Map.of("role", "USER", "count", 3L)));
        SimpleMeterRegistry registry = new SimpleMeterRegistry();
        AdminController controller = new AdminController(jdbc, registry);

        Map<String, Object> result = controller.summary();

        assertEquals(3L, result.get("users"));
        assertEquals(8L, result.get("sessions"));
        assertEquals(1.0, registry.get("interviewos.admin.summary.requests").counter().count());
        assertEquals(1L, registry.get("interviewos.admin.summary.duration").timer().count());
        assertTrue(registry.find("interviewos.admin.summary.errors").counter() == null);
        for (Meter meter : registry.getMeters()) assertTrue(meter.getId().getTags().isEmpty());
    }

    @Test
    void recordsFailuresAndStillTimesTheRequest() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM app_user"), eq(Long.class)))
            .thenThrow(new IllegalStateException("database unavailable"));
        SimpleMeterRegistry registry = new SimpleMeterRegistry();
        AdminController controller = new AdminController(jdbc, registry);

        assertThrows(IllegalStateException.class, controller::summary);

        assertEquals(1.0, registry.get("interviewos.admin.summary.requests").counter().count());
        assertEquals(1.0, registry.get("interviewos.admin.summary.errors").counter().count());
        assertEquals(1L, registry.get("interviewos.admin.summary.duration").timer().count());
        for (Meter meter : registry.getMeters()) assertTrue(meter.getId().getTags().isEmpty());
    }
}
