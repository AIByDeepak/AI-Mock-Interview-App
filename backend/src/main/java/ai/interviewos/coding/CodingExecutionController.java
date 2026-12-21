package ai.interviewos.coding;

import java.util.Map;
import java.util.UUID;
import java.util.Collection;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/coding/execution")
public class CodingExecutionController {
    private final CodingExecutionService execution;

    public CodingExecutionController(CodingExecutionService execution) {
        this.execution = execution;
    }

    @GetMapping("/status")
    public Map<String, Object> status(Authentication authentication) {
        requireApplicationRole(authentication);
        return execution.status();
    }

    @PostMapping
    public Map<String, Object> execute(@RequestBody CodingExecutionService.ExecutionRequest request,
                                       @AuthenticationPrincipal Jwt jwt, Authentication authentication) {
        requireApplicationRole(authentication);
        if (jwt == null || jwt.getSubject() == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        UUID owner;
        try {
            owner = UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException invalidSubject) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication subject is invalid");
        }
        return execution.execute(owner, request);
    }

    private static void requireApplicationRole(Authentication authentication) {
        Collection<? extends GrantedAuthority> authorities = authentication == null ? java.util.List.of() : authentication.getAuthorities();
        boolean allowed = authorities.stream().map(GrantedAuthority::getAuthority)
            .anyMatch(authority -> "ROLE_USER".equals(authority) || "ROLE_ADMIN".equals(authority));
        if (!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "A signed-in user role is required");
    }
}
