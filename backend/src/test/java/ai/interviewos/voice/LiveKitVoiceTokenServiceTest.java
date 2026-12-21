package ai.interviewos.voice;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class LiveKitVoiceTokenServiceTest {
    private static final String API_KEY = "test-api-key";
    private static final String API_SECRET = "test_livekit_secret_0123456789abcdef";
    private static final String SERVER_URL = "wss://voice.example.test";

    @Mock JdbcTemplate jdbc;
    private UUID ownerId;
    private UUID sessionId;

    @BeforeEach
    void setUp() {
        ownerId = UUID.randomUUID();
        sessionId = UUID.randomUUID();
    }

    @Test
    void issuesShortLivedSignedRoomJoinTokenForOwnedSessionOnly() throws Exception {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class),
            eq(sessionId),
            eq(ownerId)
        )).thenReturn(1);

        Map<String, Object> response = service(SERVER_URL, API_KEY, API_SECRET).issueJoinToken(ownerId, sessionId);
        String token = (String) response.get("participantToken");
        SignedJWT jwt = SignedJWT.parse(token);
        assertEquals(true, jwt.verify(new MACVerifier(API_SECRET.getBytes(StandardCharsets.UTF_8))));
        Map<String, Object> claims = jwt.getJWTClaimsSet().getClaims();
        Map<String, Object> grant = (Map<String, Object>) claims.get("video");
        String expectedRoom = "interviewos-" + sessionId.toString().replace("-", "");

        assertEquals(SERVER_URL, response.get("serverUrl"));
        assertEquals(expectedRoom, response.get("roomName"));
        assertEquals(expectedRoom, grant.get("room"));
        assertEquals(Boolean.TRUE, grant.get("roomJoin"));
        assertEquals("candidate-" + ownerId, claims.get("sub"));
        long secondsUntilExpiry = jwt.getJWTClaimsSet().getExpirationTime().toInstant().getEpochSecond() - Instant.now().getEpochSecond();
        org.junit.jupiter.api.Assertions.assertTrue(secondsUntilExpiry >= 590 && secondsUntilExpiry <= 600);
        assertEquals(600L, response.get("expiresInSeconds"));
        assertNotNull(claims.get("iss"));
    }

    @Test
    void foreignSessionIsNotFoundAndDoesNotIssueToken() {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class),
            eq(sessionId),
            eq(ownerId)
        )).thenReturn(0);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service(SERVER_URL, API_KEY, API_SECRET).issueJoinToken(ownerId, sessionId));
        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
    }

    @Test
    void foreignSessionDoesNotRevealWhetherLiveKitIsConfigured() {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class),
            eq(sessionId),
            eq(ownerId)
        )).thenReturn(0);

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service("", "", "").issueJoinToken(ownerId, sessionId));

        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains("LIVEKIT_URL"));
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains("LIVEKIT_API_KEY"));
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains("LIVEKIT_API_SECRET"));
    }

    @Test
    void missingLiveKitApiKeyOrSecretFailsClosedWith503() {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class),
            eq(sessionId),
            eq(ownerId)
        )).thenReturn(1);

        Map<LiveKitVoiceTokenService, String> cases = Map.of(
            service(SERVER_URL, "", API_SECRET), "LIVEKIT_API_KEY",
            service(SERVER_URL, API_KEY, " "), "LIVEKIT_API_SECRET",
            service("", API_KEY, API_SECRET), "LIVEKIT_URL"
        );
        for (Map.Entry<LiveKitVoiceTokenService, String> entry : cases.entrySet()) {
            ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> entry.getKey().issueJoinToken(ownerId, sessionId));
            assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
            org.junit.jupiter.api.Assertions.assertTrue(error.getReason().contains(entry.getValue()));
            org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains(API_KEY));
            org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains(API_SECRET));
        }
    }

    @Test
    void identifiesAnInvalidLiveKitUrlWithoutEchoingItsValue() {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class), eq(sessionId), eq(ownerId))).thenReturn(1);

        String privateBadUrl = "wss://hidden-secret.example.test?api_key=do-not-echo";
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service(privateBadUrl, API_KEY, API_SECRET).issueJoinToken(ownerId, sessionId));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        org.junit.jupiter.api.Assertions.assertTrue(error.getReason().contains("LIVEKIT_URL"));
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains("hidden-secret"));
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains("do-not-echo"));
    }

    @Test
    void rejectsInsecureRemoteOrCredentialBearingServerUrls() {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class), eq(sessionId), eq(ownerId))).thenReturn(1);

        for (String invalidUrl : new String[] {
            "http://voice.example.test",
            "ws://voice.example.test",
            "wss://user:password@voice.example.test",
            "wss://voice.example.test?api_key=secret",
            "wss://voice.example.test#fragment",
            "not-a-url"
        }) {
            ResponseStatusException error = assertThrows(ResponseStatusException.class,
                () -> service(invalidUrl, API_KEY, API_SECRET).issueJoinToken(ownerId, sessionId));
            assertEquals(HttpStatus.SERVICE_UNAVAILABLE, error.getStatusCode());
        }
    }

    @Test
    void permitsInsecureWebsocketOnlyForLoopbackOutsideProductionProfile() {
        when(jdbc.queryForObject(
            eq("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?"),
            eq(Integer.class), eq(sessionId), eq(ownerId))).thenReturn(1);

        Map<String, Object> response = service("ws://localhost:7880", API_KEY, API_SECRET).issueJoinToken(ownerId, sessionId);
        assertEquals("ws://localhost:7880", response.get("serverUrl"));

        ResponseStatusException productionError = assertThrows(ResponseStatusException.class,
            () -> service("ws://localhost:7880", API_KEY, API_SECRET, "prod").issueJoinToken(ownerId, sessionId));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, productionError.getStatusCode());

        ResponseStatusException productionNamedError = assertThrows(ResponseStatusException.class,
            () -> service("ws://localhost:7880", API_KEY, API_SECRET, "production").issueJoinToken(ownerId, sessionId));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, productionNamedError.getStatusCode());
        assertEquals(java.util.List.of("LIVEKIT_URL"), service("ws://localhost:7880", API_KEY, API_SECRET, "production").readiness().get("invalidConfiguration"));
    }

    @Test
    void readinessExposesOnlyBooleanAndStatusAndRejectsControlCharactersInSecrets() {
        LiveKitVoiceTokenService valid = service(SERVER_URL, API_KEY, API_SECRET);
        assertEquals(Map.of("configured", true, "status", "ready"), valid.readiness());
        Map<String, Object> missing = service("", "", "").readiness();
        assertEquals(false, missing.get("configured"));
        assertEquals("not_configured", missing.get("status"));
        assertEquals(java.util.List.of("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"), missing.get("missingConfiguration"));
        assertEquals(java.util.List.of(), missing.get("invalidConfiguration"));
        Map<String, Object> invalid = service(SERVER_URL, API_KEY, API_SECRET + "\nforged", "prod").readiness();
        assertEquals(java.util.List.of("LIVEKIT_API_SECRET"), invalid.get("invalidConfiguration"));
        assertEquals(java.util.List.of(), invalid.get("missingConfiguration"));
        org.junit.jupiter.api.Assertions.assertFalse(valid.readiness().containsKey("apiSecret"));
        org.junit.jupiter.api.Assertions.assertFalse(valid.readiness().containsKey("apiKey"));
        org.junit.jupiter.api.Assertions.assertFalse(missing.toString().contains(API_KEY));
        org.junit.jupiter.api.Assertions.assertFalse(missing.toString().contains(API_SECRET));
    }

    private LiveKitVoiceTokenService service(String url, String key, String secret) {
        return new LiveKitVoiceTokenService(jdbc, url, key, secret);
    }

    private LiveKitVoiceTokenService service(String url, String key, String secret, String profiles) {
        return new LiveKitVoiceTokenService(jdbc, url, key, secret, profiles);
    }
}
