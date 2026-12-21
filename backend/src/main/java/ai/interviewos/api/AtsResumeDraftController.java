package ai.interviewos.api;

import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/resume/ats-draft")
public class AtsResumeDraftController {
    private final AtsResumeDraftService drafts;

    public AtsResumeDraftController(AtsResumeDraftService drafts) { this.drafts = drafts; }

    @GetMapping
    public AtsResumeDraftService.SavedDraft read(@AuthenticationPrincipal Jwt jwt) {
        return drafts.read(ownerId(jwt));
    }

    @PostMapping
    public AtsResumeDraftService.SavedDraft save(@RequestBody SaveRequest request, @AuthenticationPrincipal Jwt jwt) {
        if (request == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "An ATS resume draft is required.");
        return drafts.save(ownerId(jwt), request.draft());
    }

    public record SaveRequest(Map<String, String> draft) {}

    private static UUID ownerId(Jwt jwt) {
        if (jwt == null || jwt.getSubject() == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required.");
        try { return UUID.fromString(jwt.getSubject()); }
        catch (IllegalArgumentException invalidSubject) { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated account identifier is invalid."); }
    }
}
