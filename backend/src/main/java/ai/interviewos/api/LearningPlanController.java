package ai.interviewos.api;

import java.util.UUID;

import ai.interviewos.api.LearningPlanService.LearningPlan;
import ai.interviewos.api.LearningPlanService.LearningPlanRequest;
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
@RequestMapping("/api/learning-plan")
public class LearningPlanController {
    private final LearningPlanService plans;

    public LearningPlanController(LearningPlanService plans) {
        this.plans = plans;
    }

    @GetMapping
    public LearningPlan read(@AuthenticationPrincipal Jwt jwt) {
        return plans.read(ownerId(jwt));
    }

    @PutMapping
    public LearningPlan save(@AuthenticationPrincipal Jwt jwt, @RequestBody LearningPlanRequest request) {
        return plans.save(ownerId(jwt), request);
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
