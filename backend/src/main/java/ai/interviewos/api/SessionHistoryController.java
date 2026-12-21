package ai.interviewos.api;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/sessions/history")
public class SessionHistoryController {
    private final SessionHistoryService history;

    public SessionHistoryController(SessionHistoryService history) {
        this.history = history;
    }

    @GetMapping
    public SessionHistoryService.HistoryPage list(
        @RequestParam(required = false) String beforeCreatedAt,
        @RequestParam(required = false) UUID beforeId,
        @RequestParam(defaultValue = "50") int limit,
        @AuthenticationPrincipal Jwt jwt
    ) {
        UUID owner = ownerId(jwt);
        if ((beforeCreatedAt == null) != (beforeId == null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Both history cursor fields are required");
        }
        Instant cursor = null;
        if (beforeCreatedAt != null) {
            try {
                cursor = Instant.parse(beforeCreatedAt);
            } catch (DateTimeParseException invalid) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "History cursor timestamp is invalid");
            }
        }
        if (limit < 1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "History page size must be positive");
        return history.list(owner, cursor, beforeId, limit);
    }

    private static UUID ownerId(Jwt jwt) {
        if (jwt == null || jwt.getSubject() == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        try {
            return UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException invalidSubject) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication subject is invalid");
        }
    }
}
