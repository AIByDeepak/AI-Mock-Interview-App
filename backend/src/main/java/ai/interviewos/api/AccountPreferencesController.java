package ai.interviewos.api;

import java.util.UUID;

import ai.interviewos.api.AccountPreferencesService.AccountPreferences;
import ai.interviewos.api.AccountPreferencesService.PreferenceRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/profile/preferences")
public class AccountPreferencesController {
    private final AccountPreferencesService preferences;

    public AccountPreferencesController(AccountPreferencesService preferences) {
        this.preferences = preferences;
    }

    @GetMapping
    public AccountPreferences read(@AuthenticationPrincipal Jwt jwt) {
        return preferences.read(ownerId(jwt));
    }

    @PutMapping
    public AccountPreferences save(@AuthenticationPrincipal Jwt jwt, @RequestBody PreferenceRequest request) {
        return preferences.save(ownerId(jwt), request);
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
