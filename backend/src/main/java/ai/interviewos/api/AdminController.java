package ai.interviewos.api;

import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private final JdbcTemplate jdbc;
    public AdminController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/summary")
    public Map<String, Object> summary() {
        return Map.of(
            "users", jdbc.queryForObject("SELECT COUNT(*) FROM app_user", Long.class),
            "sessions", jdbc.queryForObject("SELECT COUNT(*) FROM interview_session", Long.class),
            "roles", jdbc.queryForList("SELECT role,COUNT(*) AS count FROM app_user GROUP BY role ORDER BY role")
        );
    }
}
