package ai.interviewos.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.web.server.ResponseStatusException;

class AuthServiceTest {
    private JdbcTemplate jdbc;
    private JwtEncoder jwtEncoder;
    private AuthService auth;

    @BeforeEach
    void setUp() {
        jdbc = org.mockito.Mockito.mock(JdbcTemplate.class);
        jwtEncoder = org.mockito.Mockito.mock(JwtEncoder.class);
        Jwt jwt = org.mockito.Mockito.mock(Jwt.class);
        when(jwt.getTokenValue()).thenReturn("test.jwt.value");
        when(jwtEncoder.encode(any(JwtEncoderParameters.class))).thenReturn(jwt);
        auth = new AuthService(jdbc, new BCryptPasswordEncoder(4), jwtEncoder);
    }

    @Test
    void registrationNormalizesEmailAndStoresOnlyPasswordHash() {
        when(jdbc.update(anyString(), any(), any(), any())).thenReturn(1);

        Map<String, Object> result = auth.register("  Candidate@Example.com ", "Long-Strong-Pass-2026!");

        assertEquals("candidate@example.com", ((Map<?, ?>) result.get("user")).get("email"));
        assertEquals("test.jwt.value", result.get("accessToken"));
        var hash = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(anyString(), any(), eq("candidate@example.com"), hash.capture());
        assertNotEquals("Long-Strong-Pass-2026!", hash.getValue());
        assertTrue(new BCryptPasswordEncoder(4).matches("Long-Strong-Pass-2026!", hash.getValue()));
    }

    @Test
    void registrationRejectsDuplicateEmail() {
        when(jdbc.update(anyString(), any(), any(), any())).thenThrow(new DuplicateKeyException("duplicate"));

        var exception = assertThrows(ResponseStatusException.class,
            () -> auth.register("candidate@example.com", "Long-Strong-Pass-2026!"));

        assertEquals(409, exception.getStatusCode().value());
    }

    @Test
    void registrationRequiresStrongPasswordBeforeDatabaseWrite() {
        var exception = assertThrows(ResponseStatusException.class,
            () -> auth.register("candidate@example.com", "short"));

        assertEquals(400, exception.getStatusCode().value());
        verify(jdbc, never()).update(anyString(), any(), any(), any());
    }

    @Test
    void loginRejectsUnknownAccountWithoutIssuingToken() {
        when(jdbc.queryForList(anyString(), eq("nobody@example.com"))).thenReturn(java.util.List.of());

        var exception = assertThrows(ResponseStatusException.class,
            () -> auth.login("Nobody@Example.com", "Long-Strong-Pass-2026!"));

        assertEquals(401, exception.getStatusCode().value());
        verify(jwtEncoder, never()).encode(any(JwtEncoderParameters.class));
    }
}
