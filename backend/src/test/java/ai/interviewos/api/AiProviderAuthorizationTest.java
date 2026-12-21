package ai.interviewos.api;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.never;
import static org.mockito.ArgumentMatchers.eq;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import ai.interviewos.ai.AiProviderService;
import ai.interviewos.ai.AiProviderCircuitBreaker;
import ai.interviewos.ai.AiRequestQuotaService;
import ai.interviewos.ai.AiRuntimeService;
import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AiProviderController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class AiProviderAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean AiProviderService providers;
    @MockBean AiRequestQuotaService quota;
    @MockBean AiRuntimeService runtime;
    @MockBean AiProviderCircuitBreaker circuitBreaker;

    @Test
    void newlyRegisteredUserCanReadAiProviderStatusAndList() throws Exception {
        UUID newUser = UUID.randomUUID();
        when(providers.status(newUser)).thenReturn(Map.of("configured", false));
        when(providers.list(newUser)).thenReturn(List.of(Map.of("id", "groq")));
        when(circuitBreaker.status(AiProviderCircuitBreaker.accountKey(newUser, "groq"))).thenReturn("closed");

        mvc.perform(get("/api/ai/status").with(jwt().jwt(token -> token.subject(newUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());
        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(newUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].circuitState").value("closed"));

        verify(providers).status(newUser);
        verify(providers).list(newUser);
    }

    @Test
    void dailyUsageReadRequiresAuthenticationAndUsesOnlyTheJwtOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        when(quota.usage(owner)).thenReturn(Map.of("dailyLimit", 8, "serverMax", 100,
            "requestsUsed", 3, "requestsRemaining", 5));

        mvc.perform(get("/api/ai/usage"))
            .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/ai/usage").with(jwt().jwt(token -> token.subject(owner.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dailyLimit").value(8))
            .andExpect(jsonPath("$.serverMax").value(100))
            .andExpect(jsonPath("$.requestsUsed").value(3))
            .andExpect(jsonPath("$.requestsRemaining").value(5));

        verify(quota).usage(owner);
        verify(quota, never()).usage(eq(null));
    }

    @Test
    void providerListPreservesAccountInferenceStatesAndAddsCircuitHealth() throws Exception {
        UUID owner = UUID.randomUUID();
        when(providers.list(owner)).thenReturn(List.of(Map.of(
            "id", "anthropic", "configured", true, "active", true,
            "credentialState", "saved", "selectionState", "active",
            "inferenceState", "billing_blocked", "inferenceVerified", false,
            "inferenceTestedModel", "claude-haiku-4-5-20251001",
            "inferenceTestedAt", "2026-12-19T00:00:00Z")));
        when(circuitBreaker.status(AiProviderCircuitBreaker.accountKey(owner, "anthropic"))).thenReturn("open");

        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(owner.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].credentialState").value("saved"))
            .andExpect(jsonPath("$[0].selectionState").value("active"))
            .andExpect(jsonPath("$[0].inferenceTestedModel").value("claude-haiku-4-5-20251001"))
            .andExpect(jsonPath("$[0].inferenceVerified").value(false))
            .andExpect(jsonPath("$[0].inferenceState").value("billing_blocked"))
            .andExpect(jsonPath("$[0].circuitState").value("open"));
    }

    @Test
    void activeProviderStatusIncludesOnlyItsAccountScopedCircuitState() throws Exception {
        UUID owner = UUID.randomUUID();
        when(providers.status(owner)).thenReturn(Map.of("id", "anthropic", "active", true));
        when(circuitBreaker.status(AiProviderCircuitBreaker.accountKey(owner, "anthropic"))).thenReturn("half_open");

        mvc.perform(get("/api/ai/status").with(jwt().jwt(token -> token.subject(owner.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.circuitState").value("half_open"));
    }

    @Test
    void adminCanManageOwnAiProvidersButRegularUserCannotUseAdminApi() throws Exception {
        UUID admin = UUID.randomUUID();
        when(providers.list(admin)).thenReturn(List.of());
        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(admin.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
            .andExpect(status().isOk());
        mvc.perform(get("/api/admin/summary").with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isForbidden());
    }

    @Test
    void providerListingIsScopedToEachAuthenticatedAccount() throws Exception {
        UUID firstUser = UUID.randomUUID();
        UUID secondUser = UUID.randomUUID();
        when(providers.list(firstUser)).thenReturn(List.of(Map.of("id", "openai", "configured", true)));
        when(providers.list(secondUser)).thenReturn(List.of(Map.of("id", "openai", "configured", false)));

        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(firstUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());
        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(secondUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());

        verify(providers).list(firstUser);
        verify(providers).list(secondUser);
    }

    @Test
    void anonymousRequestsAreRejectedAndProviderWritesUseOnlyTheAuthenticatedOwner() throws Exception {
        mvc.perform(get("/api/ai/providers")).andExpect(status().isUnauthorized());

        UUID owner = UUID.randomUUID();
        mvc.perform(post("/api/ai/providers/groq")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"apiKey\":\"test-key-not-real\",\"model\":\"llama-test\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.apiKey").doesNotExist());
        verify(providers).save(owner, "groq", "test-key-not-real", "llama-test");
        verify(circuitBreaker).resetAccountProvider(owner, "groq");
    }

    @Test
    void changingOrDeletingProviderConfigurationResetsOnlyTheAuthenticatedOwnersCircuit() throws Exception {
        UUID owner = UUID.randomUUID();
        mvc.perform(put("/api/ai/providers/groq/model")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"model\":\"llama-test\"}"))
            .andExpect(status().isOk());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/ai/providers/groq")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());

        verify(providers).selectModel(owner, "groq", "llama-test");
        verify(providers).delete(owner, "groq");
        verify(circuitBreaker, times(2)).resetAccountProvider(owner, "groq");
    }

    @Test
    void fallbackConsentWriteUsesOnlyTheAuthenticatedOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        mvc.perform(put("/api/ai/providers/groq/fallback")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"allowed\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.allowFallback").value(true));

        verify(providers).setFallbackAllowed(owner, "groq", true);
    }

    @Test
    void requestLimitUpdateUsesOnlyTheAuthenticatedOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        when(quota.setDailyLimit(owner, 7)).thenReturn(Map.of("dailyLimit", 7, "serverMax", 100,
            "requestsUsed", 2, "requestsRemaining", 5));

        mvc.perform(put("/api/ai/usage/limit")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"dailyLimit\":7}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dailyLimit").value(7))
            .andExpect(jsonPath("$.serverMax").value(100));

        verify(quota).setDailyLimit(owner, 7);
    }

    @Test
    void inferenceTestUsesOnlyTheAuthenticatedOwnersActiveProviderAndReturnsNoModelOutput() throws Exception {
        UUID owner = UUID.randomUUID();
        var active = new AiProviderService.StoredProvider("groq", "model-id", true, "encrypted-key");
        when(providers.activeProvider(owner)).thenReturn(active);
        when(runtime.testPrimaryProvider(owner)).thenReturn("groq");
        when(providers.recordInferenceStatus(eq(owner), eq("groq"), eq("model-id"), eq("encrypted-key"), eq("verified")))
            .thenReturn(true);

        mvc.perform(post("/api/ai/providers/groq/inference-test")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.inferenceSucceeded").value(true))
            .andExpect(jsonPath("$.provider").value("groq"))
            .andExpect(jsonPath("$.output").doesNotExist());

        verify(providers, times(2)).activeProvider(owner);
        verify(providers, never()).clearInferenceStatus(owner, "groq");
        verify(runtime).testPrimaryProvider(owner);
        verify(providers).recordInferenceStatus(owner, "groq", "model-id", "encrypted-key", "verified");
    }

    @Test
    void inferenceFailuresAreRecordedAsSanitizedProviderStates() throws Exception {
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(new AiProviderService.StoredProvider(
            "anthropic", "claude-test", true, "encrypted-key"));
        when(runtime.testPrimaryProvider(owner)).thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY,
            "Anthropic API billing is unavailable or has insufficient credits."));
        when(providers.recordInferenceStatus(eq(owner), eq("anthropic"), eq("claude-test"), eq("encrypted-key"), eq("billing_blocked")))
            .thenReturn(true);

        mvc.perform(post("/api/ai/providers/anthropic/inference-test")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isBadGateway());

        verify(providers).recordInferenceStatus(owner, "anthropic", "claude-test", "encrypted-key", "billing_blocked");
        verify(providers, never()).clearInferenceStatus(owner, "anthropic");
    }

    @Test
    void providerRateLimitIsRecordedAsRateLimitedWithoutChangingCredentialState() throws Exception {
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(new AiProviderService.StoredProvider(
            "groq", "llama-test", true, "encrypted-key"));
        when(runtime.testPrimaryProvider(owner)).thenThrow(new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
            "AI provider rate limit reached. Try again shortly."));
        when(providers.recordInferenceStatus(eq(owner), eq("groq"), eq("llama-test"), eq("encrypted-key"), eq("rate_limited")))
            .thenReturn(true);

        mvc.perform(post("/api/ai/providers/groq/inference-test")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isTooManyRequests());

        verify(providers).recordInferenceStatus(owner, "groq", "llama-test", "encrypted-key", "rate_limited");
        verify(providers, never()).clearInferenceStatus(owner, "groq");
    }

    @Test
    void quotaBlockedInferenceTestPreservesPreviousProviderStatus() throws Exception {
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(new AiProviderService.StoredProvider(
            "groq", "llama-test", true, "encrypted-key"));
        when(runtime.testPrimaryProvider(owner)).thenThrow(new AiRequestQuotaService.LimitExceededException());

        mvc.perform(post("/api/ai/providers/groq/inference-test")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isTooManyRequests());

        verify(runtime).testPrimaryProvider(owner);
        verify(providers, never()).clearInferenceStatus(owner, "groq");
        verify(providers, never()).recordInferenceStatus(owner, "groq", "llama-test", "encrypted-key", "verified");
        verify(providers, never()).recordInferenceStatus(owner, "groq", "llama-test", "encrypted-key", "rate_limited");
    }

    @Test
    void credentialRotationDuringInferencePreventsStaleResultFromBeingReportedOrStored() throws Exception {
        UUID owner = UUID.randomUUID();
        var original = new AiProviderService.StoredProvider("groq", "model-id", true, "old-ciphertext");
        var rotated = new AiProviderService.StoredProvider("groq", "model-id", true, "new-ciphertext");
        when(providers.activeProvider(owner)).thenReturn(original, rotated);
        when(runtime.testPrimaryProvider(owner)).thenReturn("groq");

        mvc.perform(post("/api/ai/providers/groq/inference-test")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isConflict());

        verify(providers, never()).recordInferenceStatus(owner, "groq", "model-id", "old-ciphertext", "verified");
    }
}
