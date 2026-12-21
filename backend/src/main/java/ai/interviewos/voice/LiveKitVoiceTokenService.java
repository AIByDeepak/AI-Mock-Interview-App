package ai.interviewos.voice;

import java.time.Duration;
import java.net.URI;
import java.util.Map;
import java.util.ArrayList;
import java.util.List;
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
        List<String> missing = new ArrayList<>();
        List<String> invalid = new ArrayList<>();
        inspectSetting("LIVEKIT_URL", serverUrl, 2048, missing, invalid);
        inspectSetting("LIVEKIT_API_KEY", apiKey, 256, missing, invalid);
        inspectSetting("LIVEKIT_API_SECRET", apiSecret, 1024, missing, invalid);
        if (!serverUrl.isBlank() && !validServerUrl(serverUrl, activeProfiles)) {
            missing.remove("LIVEKIT_URL");
            if (!invalid.contains("LIVEKIT_URL")) invalid.add("LIVEKIT_URL");
        }
        boolean configured = missing.isEmpty() && invalid.isEmpty();
        if (configured) return Map.of("configured", true, "status", "ready");
        return Map.of(
            "configured", false,
            "status", "not_configured",
            "missingConfiguration", List.copyOf(missing),
            "invalidConfiguration", List.copyOf(invalid),
            "message", "Configure the listed LiveKit settings in the backend environment, then restart or redeploy the backend."
        );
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
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                configurationFailureMessage());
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

    private String configurationFailureMessage() {
        Map<String, Object> status = readiness();
        List<String> names = new ArrayList<>();
        for (String field : List.of("missingConfiguration", "invalidConfiguration")) {
            Object value = status.get(field);
            if (value instanceof List<?> items) {
                for (Object item : items) {
                    if (item instanceof String name && List.of("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET").contains(name)
                        && !names.contains(name)) names.add(name);
                }
            }
        }
        if (names.isEmpty()) return "LiveKit voice rooms are unavailable. Ask an administrator to review the backend LiveKit settings.";
        return "LiveKit voice rooms are unavailable. Configure or correct these backend setting names: "
            + String.join(", ", names) + ". Values are not returned; redeploy the backend after updating them.";
    }

    private static void inspectSetting(String name, String value, int maxLength, List<String> missing, List<String> invalid) {
        if (value == null || value.isBlank()) missing.add(name);
        else if (value.length() > maxLength || value.chars().anyMatch(Character::isISOControl)) invalid.add(name);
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
            boolean production = java.util.Arrays.stream(profiles.split(","))
                .map(String::trim)
                .anyMatch(profile -> profile.equalsIgnoreCase("prod") || profile.equalsIgnoreCase("production"));
            return loopback && !production;
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }
}
