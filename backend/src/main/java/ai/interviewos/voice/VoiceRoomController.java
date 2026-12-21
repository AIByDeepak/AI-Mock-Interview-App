package ai.interviewos.voice;

import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/voice/sessions")
public class VoiceRoomController {
    private final LiveKitVoiceTokenService tokens;

    public VoiceRoomController(LiveKitVoiceTokenService tokens) {
        this.tokens = tokens;
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status(@AuthenticationPrincipal Jwt jwt) {
        Map<String, Object> readiness = tokens.readiness();
        HttpStatus status = Boolean.TRUE.equals(readiness.get("configured")) ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
        return ResponseEntity.status(status).body(readiness);
    }

    @PostMapping("/{sessionId}/token")
    public Map<String, Object> createJoinToken(@PathVariable UUID sessionId, @AuthenticationPrincipal Jwt jwt) {
        return tokens.issueJoinToken(ownerId(jwt), sessionId);
    }

    private static UUID ownerId(Jwt jwt) {
        if (jwt == null || jwt.getSubject() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        }
        try {
            return UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException invalidSubject) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication subject is invalid");
        }
    }
}
