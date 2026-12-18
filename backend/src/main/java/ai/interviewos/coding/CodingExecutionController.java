package ai.interviewos.coding;

import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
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
    public Map<String, Object> status() {
        return execution.status();
    }

    @PostMapping
    public Map<String, Object> execute(@RequestBody CodingExecutionService.ExecutionRequest request,
                                       @AuthenticationPrincipal Jwt jwt) {
        return execution.execute(UUID.fromString(jwt.getSubject()), request);
    }
}
