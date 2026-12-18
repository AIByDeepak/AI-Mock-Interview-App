package ai.interviewos.voice;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import io.livekit.server.AccessToken;
import io.livekit.server.RoomJoin;
import io.livekit.server.RoomName;
import org.springframework.beans.factory.annotation.Value;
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

    public LiveKitVoiceTokenService(
        JdbcTemplate jdbc,
        @Value("${LIVEKIT_URL:}") String serverUrl,
        @Value("${LIVEKIT_API_KEY:}") String apiKey,
        @Value("${LIVEKIT_API_SECRET:}") String apiSecret
    ) {
        this.jdbc = jdbc;
        this.serverUrl = serverUrl;
        this.apiKey = apiKey;
        this.apiSecret = apiSecret;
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
        if (isBlank(serverUrl) || isBlank(apiKey) || isBlank(apiSecret)) {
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

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
