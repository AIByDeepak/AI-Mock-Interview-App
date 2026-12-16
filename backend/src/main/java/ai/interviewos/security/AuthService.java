package ai.interviewos.security;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {
    private static final long TOKEN_TTL_SECONDS = 8 * 60 * 60;
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwords;
    private final JwtEncoder tokens;
    private final String dummyPasswordHash;

    public AuthService(JdbcTemplate jdbc, PasswordEncoder passwords, JwtEncoder tokens) {
        this.jdbc = jdbc;
        this.passwords = passwords;
        this.tokens = tokens;
        this.dummyPasswordHash = passwords.encode(UUID.randomUUID().toString());
    }

    public Map<String, Object> register(String rawEmail, String password) {
        String email = normalizeEmail(rawEmail);
        validatePassword(password);
        UUID id = UUID.randomUUID();
        try {
            jdbc.update("INSERT INTO app_user(id,email,password_hash,role) VALUES (?,?,?,'USER')",
                id, email, passwords.encode(password));
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists");
        }
        return tokenResponse(id, email, "ROLE_USER");
    }

    public Map<String, Object> login(String rawEmail, String password) {
        String email = normalizeEmail(rawEmail);
        if (password == null || password.isBlank()) throw unauthorized();
        List<Map<String, Object>> users = jdbc.queryForList("SELECT id,password_hash,role FROM app_user WHERE email=?", email);
        if (users.isEmpty()) {
            passwords.matches(password, dummyPasswordHash);
            throw unauthorized();
        }
        Map<String, Object> user = users.getFirst();
        if (!passwords.matches(password, (String) user.get("password_hash"))) throw unauthorized();
        return tokenResponse((UUID) user.get("id"), email, "ROLE_" + user.get("role"));
    }

    private Map<String, Object> tokenResponse(UUID id, String email, String role) {
        Instant issued = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer("interviewos")
            .subject(id.toString())
            .issuedAt(issued)
            .expiresAt(issued.plusSeconds(TOKEN_TTL_SECONDS))
            .claim("email", email)
            .claim("roles", List.of(role))
            .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).keyId("interviewos-hs256").build();
        String accessToken = tokens.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return Map.of("accessToken", accessToken, "tokenType", "Bearer", "expiresIn", TOKEN_TTL_SECONDS,
            "user", Map.of("id", id, "email", email, "role", role.substring("ROLE_".length())));
    }

    private static String normalizeEmail(String rawEmail) {
        if (rawEmail == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid email is required");
        String email = rawEmail.trim().toLowerCase(Locale.ROOT);
        if (email.length() > 254 || !email.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A valid email is required");
        return email;
    }

    private static void validatePassword(String password) {
        if (password == null || password.length() < 12 || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at least 12 characters and no more than 72 UTF-8 bytes");
    }

    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
    }
}
