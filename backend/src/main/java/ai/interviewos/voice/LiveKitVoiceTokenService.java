package ai.interviewos.voice;

import java.time.Duration;
import java.net.URI;
import java.util.Map;
import java.util.UUID;

import io.livekit.server.AccessToken;
import io.livekit.server.RoomJoin;
import io.livekit.server.RoomName;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class LiveKitVoiceTokenService {
    static final long TOKEN_TTL_SECONDS = 10 * 60;
    private final JdbcTemplate jdbc;
    private final String serverUrl;
    private final String apiKey;
    private final String apiSecret;
    private final String activeProfiles;

    @Autowired
    public LiveKitVoiceTokenService(
        JdbcTemplate jdbc,
        @Value("${LIVEKIT_URL:}") String serverUrl,
        @Value("${LIVEKIT_API_KEY:}") String apiKey,
        @Value("${LIVEKIT_API_SECRET:}") String apiSecret,
        @Value("${spring.profiles.active:}") String activeProfiles
    ) {
        this.jdbc = jdbc;
        this.serverUrl = serverUrl == null ? "" : serverUrl.trim();
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.apiSecret = apiSecret == null ? "" : apiSecret.trim();
        this.activeProfiles = activeProfiles == null ? "" : activeProfiles;
    }

    LiveKitVoiceTokenService(JdbcTemplate jdbc, String serverUrl, String apiKey, String apiSecret) {
        this(jdbc, serverUrl, apiKey, apiSecret, "");
    }

    public Map<String, Object> readiness() {
        boolean configured = validConfiguration();
        return Map.of("configured", configured, "status", configured ? "ready" : "not_configured");
    }

    public Map<String, Object> issueJoinToken(UUID ownerId, UUID sessionId) {
        Integer owned = jdbc.queryForObject(
            "SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?",
            Integer.class,
            sessionId,
            ownerId
        );
        if (owned == null || owned == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Interview session not found");
        }
        if (!validConfiguration()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "LiveKit voice rooms are not configured");
        }

        // Derive room identity solely from the owned session. Neither a client room name
        // nor personally identifying data is included in LiveKit's room or participant identity.
        String roomName = "interviewos-" + sessionId.toString().replace("-", "");
        String identity = "candidate-" + ownerId;
        AccessToken token = new AccessToken(apiKey, apiSecret);
        token.setIdentity(identity);
        token.setTtl(Duration.ofSeconds(TOKEN_TTL_SECONDS).toMillis());
        token.addGrants(new RoomJoin(true), new RoomName(roomName));
        return Map.of(
            "serverUrl", serverUrl,
            "roomName", roomName,
            "participantToken", token.toJwt(),
            "expiresInSeconds", TOKEN_TTL_SECONDS
        );
    }

    private boolean validConfiguration() {
        return validCredential(apiKey, 256) && validCredential(apiSecret, 1024) && validServerUrl(serverUrl, activeProfiles);
    }

    private static boolean validCredential(String value, int maxLength) {
        return value != null && !value.isBlank() && value.length() <= maxLength
            && value.chars().noneMatch(Character::isISOControl);
    }

    private static boolean validServerUrl(String value, String profiles) {
        if (value == null || value.isBlank() || value.length() > 2048) return false;
        try {
            URI uri = URI.create(value);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (host == null || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) return false;
            if ("wss".equalsIgnoreCase(scheme)) return true;
            if (!"ws".equalsIgnoreCase(scheme)) return false;
            String normalizedHost = host.replace("[", "").replace("]", "").toLowerCase(java.util.Locale.ROOT);
            boolean loopback = normalizedHost.equals("localhost") || normalizedHost.equals("127.0.0.1") || normalizedHost.equals("::1");
            boolean production = java.util.Arrays.stream(profiles.split(",")).map(String::trim).anyMatch("prod"::equalsIgnoreCase);
            return loopback && !production;
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }
}
