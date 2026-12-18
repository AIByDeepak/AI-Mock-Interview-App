package ai.interviewos.api;

import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private final JdbcTemplate jdbc;
    private final MeterRegistry metrics;
    public AdminController(JdbcTemplate jdbc, MeterRegistry metrics) {
        this.jdbc = jdbc;
        this.metrics = metrics;
    }

    @GetMapping("/summary")
    public Map<String, Object> summary() {
        metrics.counter("interviewos.admin.summary.requests").increment();
        Timer.Sample sample = Timer.start(metrics);
        try {
            return Map.of(
                "users", jdbc.queryForObject("SELECT COUNT(*) FROM app_user", Long.class),
                "sessions", jdbc.queryForObject("SELECT COUNT(*) FROM interview_session", Long.class),
                "roles", jdbc.queryForList("SELECT role,COUNT(*) AS count FROM app_user GROUP BY role ORDER BY role")
            );
        } catch (RuntimeException exception) {
            metrics.counter("interviewos.admin.summary.errors").increment();
            throw exception;
        } finally {
            sample.stop(metrics.timer("interviewos.admin.summary.duration"));
        }
    }
}
