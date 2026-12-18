package ai.interviewos.api;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import ai.interviewos.ai.AiProviderService;
import ai.interviewos.ai.AiRequestQuotaService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ai")
public class AiProviderController {
    private final AiProviderService providers;
    private final AiRequestQuotaService quota;
    public AiProviderController(AiProviderService providers, AiRequestQuotaService quota) { this.providers = providers; this.quota = quota; }

    public record CredentialInput(String apiKey, String model) {}
    public record ActiveInput(boolean active) {}
    public record ModelInput(String model) {}

    @GetMapping("/status")
    public Map<String,Object> status(@AuthenticationPrincipal Jwt jwt) { return providers.status(owner(jwt)); }

    @GetMapping("/usage")
    public Map<String,Integer> usage(@AuthenticationPrincipal Jwt jwt) { return quota.usage(owner(jwt)); }

    @GetMapping("/providers")
    public List<Map<String,Object>> list(@AuthenticationPrincipal Jwt jwt) { return providers.list(owner(jwt)); }

    @PostMapping("/providers/{provider}")
    public Map<String,Object> save(@PathVariable String provider, @RequestBody CredentialInput input, @AuthenticationPrincipal Jwt jwt) {
        providers.save(owner(jwt), provider, input.apiKey(), input.model());
        return Map.of("saved", true, "provider", provider.toLowerCase());
    }

    @PostMapping("/providers/{provider}/test")
    public Map<String,Object> test(@PathVariable String provider, @AuthenticationPrincipal Jwt jwt) {
        List<String> models = providers.discoverModels(owner(jwt), provider);
        if (models.isEmpty()) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_GATEWAY, "The provider returned no models for this credential");
        return Map.of("connected", true, "models", models);
    }

    @PutMapping("/providers/{provider}/model")
    public Map<String,Object> model(@PathVariable String provider, @RequestBody ModelInput input, @AuthenticationPrincipal Jwt jwt) {
        providers.selectModel(owner(jwt), provider, input.model());
        return Map.of("saved", true);
    }

    @PutMapping("/providers/{provider}/active")
    public Map<String,Object> active(@PathVariable String provider, @RequestBody ActiveInput input, @AuthenticationPrincipal Jwt jwt) {
        providers.activate(owner(jwt), provider, input.active());
        return Map.of("active", input.active());
    }

    @DeleteMapping("/providers/{provider}")
    public Map<String,Object> delete(@PathVariable String provider, @AuthenticationPrincipal Jwt jwt) {
        providers.delete(owner(jwt), provider);
        return Map.of("deleted", true);
    }

    private static UUID owner(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
}
