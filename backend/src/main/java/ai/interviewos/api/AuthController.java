package ai.interviewos.api;

import java.util.Map;
import java.util.UUID;

import ai.interviewos.security.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService auth;
    private final JdbcTemplate jdbc;
    public AuthController(AuthService auth, JdbcTemplate jdbc) { this.auth = auth; this.jdbc = jdbc; }

    public record Credentials(String email, String password) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> register(@RequestBody Credentials credentials) {
        if (credentials == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email and password are required");
        return auth.register(credentials.email(), credentials.password());
    }

    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody Credentials credentials) {
        if (credentials == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email and password are required");
        return auth.login(credentials.email(), credentials.password());
    }

    @org.springframework.web.bind.annotation.GetMapping("/me")
    public Map<String, Object> me(@AuthenticationPrincipal Jwt jwt) {
        return jdbc.queryForMap("SELECT id,email,role,created_at FROM app_user WHERE id=?", UUID.fromString(jwt.getSubject()));
    }
}
