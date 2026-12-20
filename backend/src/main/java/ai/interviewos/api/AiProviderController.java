package ai.interviewos.api;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import ai.interviewos.ai.AiProviderService;
import ai.interviewos.ai.AiProviderCircuitBreaker;
import ai.interviewos.ai.AiRequestQuotaService;
import ai.interviewos.ai.AiRuntimeService;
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
    private final AiRuntimeService runtime;
    private final AiProviderCircuitBreaker circuitBreaker;
    public AiProviderController(AiProviderService providers, AiRequestQuotaService quota, AiRuntimeService runtime,
                               AiProviderCircuitBreaker circuitBreaker) {
        this.providers = providers; this.quota = quota; this.runtime = runtime; this.circuitBreaker = circuitBreaker;
    }

    public record CredentialInput(String apiKey, String model) {}
    public record ActiveInput(boolean active) {}
    public record FallbackInput(boolean allowed) {}
    public record ModelInput(String model) {}
    public record QuotaLimitInput(int dailyLimit) {}

    @GetMapping("/status")
    public Map<String,Object> status(@AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = owner(jwt);
        Map<String,Object> result = new java.util.HashMap<>(providers.status(ownerId));
        Object provider = result.get("id");
        if (provider == null) provider = result.get("provider");
        if (provider != null) result.put("circuitState", safeCircuitStatus(ownerId, provider.toString()));
        return Map.copyOf(result);
    }

    @GetMapping("/usage")
    public Map<String,Integer> usage(@AuthenticationPrincipal Jwt jwt) { return quota.usage(owner(jwt)); }

    @PutMapping("/usage/limit")
    public Map<String,Integer> quotaLimit(@RequestBody QuotaLimitInput input, @AuthenticationPrincipal Jwt jwt) {
        return quota.setDailyLimit(owner(jwt), input.dailyLimit());
    }

    @GetMapping("/providers")
    public List<Map<String,Object>> list(@AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = owner(jwt);
        return providers.list(ownerId).stream().map(provider -> {
            java.util.HashMap<String,Object> status = new java.util.HashMap<>(provider);
            status.put("circuitState", safeCircuitStatus(ownerId, String.valueOf(provider.get("id"))));
            return Map.copyOf(status);
        }).toList();
    }

    @PostMapping("/providers/{provider}")
    public Map<String,Object> save(@PathVariable String provider, @RequestBody CredentialInput input, @AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = owner(jwt);
        providers.save(ownerId, provider, input.apiKey(), input.model());
        circuitBreaker.resetAccountProvider(ownerId, provider);
        return Map.of("saved", true, "provider", provider.toLowerCase());
    }

    @PostMapping("/providers/{provider}/test")
    public Map<String,Object> test(@PathVariable String provider, @AuthenticationPrincipal Jwt jwt) {
        List<String> models = providers.discoverModels(owner(jwt), provider);
        if (models.isEmpty()) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_GATEWAY, "The provider returned no models for this credential");
        return Map.of("connected", true, "models", models);
    }

    @PostMapping("/providers/{provider}/inference-test")
    public Map<String,Object> inferenceTest(@PathVariable String provider, @AuthenticationPrincipal Jwt jwt) {
        String ownerId = jwt.getSubject();
        var active = providers.activeProvider(UUID.fromString(ownerId));
        if (active == null || !active.provider().equalsIgnoreCase(provider)) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
                "Activate this provider before running its inference test");
        }
        UUID owner = UUID.fromString(ownerId);
        String testedProvider;
        try {
            testedProvider = runtime.testPrimaryProvider(owner);
        } catch (AiRequestQuotaService.LimitExceededException quotaExceeded) {
            // The quota guard runs before the provider request. Preserve any previous test result
            // because no new inference attempt occurred.
            throw quotaExceeded;
        } catch (org.springframework.web.server.ResponseStatusException failure) {
            var confirmedActive = providers.activeProvider(owner);
            if (!sameCredentialSelection(active, confirmedActive)) throw selectionChanged();
            if (!providers.recordInferenceStatus(owner, active.provider(), active.model(), active.encryptedApiKey(), inferenceFailureState(failure))) {
                throw selectionChanged();
            }
            throw failure;
        }
        var confirmedActive = providers.activeProvider(owner);
        if (!provider.equalsIgnoreCase(testedProvider) || confirmedActive == null
            || !confirmedActive.provider().equalsIgnoreCase(testedProvider) || !sameCredentialSelection(active, confirmedActive)) {
            throw selectionChanged();
        }
        if (!providers.recordInferenceStatus(owner, testedProvider, confirmedActive.model(), confirmedActive.encryptedApiKey(), "verified")) {
            throw selectionChanged();
        }
        return Map.of("inferenceSucceeded", true, "provider", testedProvider, "state", "verified");
    }

    @PutMapping("/providers/{provider}/model")
    public Map<String,Object> model(@PathVariable String provider, @RequestBody ModelInput input, @AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = owner(jwt);
        providers.selectModel(ownerId, provider, input.model());
        circuitBreaker.resetAccountProvider(ownerId, provider);
        return Map.of("saved", true);
    }

    @PutMapping("/providers/{provider}/active")
    public Map<String,Object> active(@PathVariable String provider, @RequestBody ActiveInput input, @AuthenticationPrincipal Jwt jwt) {
        providers.activate(owner(jwt), provider, input.active());
        return Map.of("active", input.active());
    }

    @PutMapping("/providers/{provider}/fallback")
    public Map<String,Object> fallback(@PathVariable String provider, @RequestBody FallbackInput input, @AuthenticationPrincipal Jwt jwt) {
        providers.setFallbackAllowed(owner(jwt), provider, input.allowed());
        return Map.of("allowFallback", input.allowed());
    }

    @DeleteMapping("/providers/{provider}")
    public Map<String,Object> delete(@PathVariable String provider, @AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = owner(jwt);
        providers.delete(ownerId, provider);
        circuitBreaker.resetAccountProvider(ownerId, provider);
        return Map.of("deleted", true);
    }

    private static UUID owner(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }

    private static boolean sameCredentialSelection(AiProviderService.StoredProvider expected,
                                                   AiProviderService.StoredProvider actual) {
        return actual != null && actual.provider().equalsIgnoreCase(expected.provider())
            && actual.model().equals(expected.model())
            && java.util.Objects.equals(actual.encryptedApiKey(), expected.encryptedApiKey());
    }

    private static org.springframework.web.server.ResponseStatusException selectionChanged() {
        return new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
            "The active provider, credential, or model changed during the inference check; run the check again");
    }

    static String inferenceFailureState(org.springframework.web.server.ResponseStatusException failure) {
        if (failure.getStatusCode().value() == 429) return "rate_limited";
        String reason = failure.getReason() == null ? "" : failure.getReason().toLowerCase(java.util.Locale.ROOT);
        if (reason.contains("billing is unavailable") || reason.contains("insufficient credits") || reason.contains("credit balance")) return "billing_blocked";
        return "unavailable";
    }

    private String safeCircuitStatus(UUID ownerId, String provider) {
        String status = circuitBreaker.status(ai.interviewos.ai.AiProviderCircuitBreaker.accountKey(ownerId, provider));
        return status == null ? "closed" : status;
    }
}
