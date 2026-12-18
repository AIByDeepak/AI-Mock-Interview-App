package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiRuntimeFallbackTest {
    @Test
    void preferredActiveProviderSuccessDoesNotLoadFallbackCredentials() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("openai", "active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("openai")).thenReturn(provider("openai"));
        when(providers.decrypt(active, owner)).thenReturn("fake-openai-key");
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> "primary response");

        assertEquals("primary response", service.generate(owner, "system", "prompt"));

        verify(quota).reserve(owner);
        verify(providers).decrypt(active, owner);
        verify(providers, never()).configuredProviders(any());
    }

    @Test
    void transientFailuresFallbackOnlyToConfiguredKeysAndPreferGroqThenGemini() {
        UUID owner = UUID.randomUUID();
        UUID otherOwner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "owner-anthropic-ciphertext", true);
        AiProviderService.StoredProvider openai = stored("openai", "owner-openai-ciphertext", false);
        AiProviderService.StoredProvider gemini = stored("gemini", "owner-gemini-ciphertext", false, true);
        AiProviderService.StoredProvider groq = stored("groq", "owner-groq-ciphertext", false, true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(openai, gemini, groq, active));
        for (String id : List.of("anthropic", "openai", "gemini", "groq")) when(providers.catalog(id)).thenReturn(provider(id));
        when(providers.decrypt(active, owner)).thenReturn("test-key-anthropic");
        when(providers.decrypt(groq, owner)).thenReturn("test-key-groq");
        when(providers.decrypt(gemini, owner)).thenReturn("test-key-gemini");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            if (provider.id().equals("anthropic") || provider.id().equals("groq")) {
                throw AiProviderErrors.sanitized(provider.id(), 503);
            }
            return "Gemini response";
        });

        assertEquals("Gemini response", service.generate(owner, "system", "prompt"));

        assertEquals(List.of("anthropic", "groq", "gemini"), attempted);
        verify(quota).reserve(owner);
        verify(providers).configuredProviders(owner);
        verify(providers, never()).configuredProviders(otherOwner);
        verify(providers).decrypt(active, owner);
        verify(providers).decrypt(groq, owner);
        verify(providers).decrypt(gemini, owner);
        verify(providers, never()).decrypt(openai, owner);
    }

    @Test
    void doesNotCallConfiguredButNotConsentedFallbackWhenPrimaryIsUnavailable() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-key-active");
        when(providers.configuredProviders(owner)).thenReturn(List.of(active,
            stored("groq", "configured-but-not-consented", false),
            stored("gemini", "also-not-consented", false)));
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertEquals(List.of("anthropic"), attempted);
        verify(quota).reserve(owner);
        verify(providers).configuredProviders(owner);
        verify(providers, never()).decrypt(org.mockito.ArgumentMatchers.argThat(candidate -> candidate.provider().equals("groq")), org.mockito.ArgumentMatchers.eq(owner));
        verify(providers, never()).decrypt(org.mockito.ArgumentMatchers.argThat(candidate -> candidate.provider().equals("gemini")), org.mockito.ArgumentMatchers.eq(owner));
    }

    @Test
    void credentialOrPermissionFailureDoesNotTriggerAutomaticFallback() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-key-active");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 401);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertFalse(error.getReason().contains("test-key-active"));
        assertEquals(List.of("anthropic"), attempted);
        verify(providers, never()).configuredProviders(any());
    }

    @Test
    void modelErrorsAndBillingWithoutConsentNeverTriggerFallback() {
        for (int status : List.of(400, 404)) {
            UUID owner = UUID.randomUUID();
            AiProviderService providers = mock(AiProviderService.class);
            AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
            AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
            when(providers.activeProvider(owner)).thenReturn(active);
            when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
            when(providers.decrypt(active, owner)).thenReturn("test-key-active");
            AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
                throw status == 402 ? AiProviderErrors.anthropic(status, "insufficient credits") : AiProviderErrors.sanitized(provider.id(), status);
            });

            assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));
            verify(providers, never()).configuredProviders(owner);
        }

        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-key-active");
        when(providers.configuredProviders(owner)).thenReturn(List.of(stored("groq", "not-consented", false)));
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            throw AiProviderErrors.anthropic(402, "insufficient credits");
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        verify(providers).configuredProviders(owner);
        verify(providers, never()).decrypt(org.mockito.ArgumentMatchers.argThat(candidate -> candidate.provider().equals("groq")), org.mockito.ArgumentMatchers.eq(owner));
    }

    @Test
    void anthropicCreditBilling402FallsBackOnlyToConsentedProviderWithoutRetryingAnthropic() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        AiProviderService.StoredProvider groq = stored("groq", "groq-ciphertext", false, true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, groq));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.catalog("groq")).thenReturn(provider("groq"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        when(providers.decrypt(groq, owner)).thenReturn("test-groq-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            if (provider.id().equals("anthropic")) throw AiProviderErrors.anthropic(402, "credit balance too low");
            return "fallback answer";
        });

        assertEquals("fallback answer", service.generate(owner, "system", "prompt"));

        assertEquals(List.of("anthropic", "groq"), attempted);
        verify(quota).reserve(owner);
        verify(providers).decrypt(groq, owner);
    }

    @Test
    void openRouterFallbackRequiresVerifiedZeroPriceMetadataForSelectedModel() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        AiProviderService.StoredProvider openRouter = new AiProviderService.StoredProvider(
            "openrouter", "org/model:free", false, "openrouter-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, openRouter));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.catalog("openrouter")).thenReturn(provider("openrouter"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        when(providers.decrypt(openRouter, owner)).thenReturn("test-openrouter-key");
        when(providers.isVerifiedZeroPriceOpenRouterModel("org/model:free")).thenReturn(true);
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            if (provider.id().equals("anthropic")) throw AiProviderErrors.sanitized("anthropic", 503);
            return "metadata-approved fallback";
        });

        assertEquals("metadata-approved fallback", service.generate(owner, "system", "prompt"));

        assertEquals(List.of("anthropic", "openrouter"), attempted);
        verify(providers).isVerifiedZeroPriceOpenRouterModel("org/model:free");
        verify(providers).decrypt(openRouter, owner);
    }

    @Test
    void openRouterPaidOrUnavailableMetadataNeverInvokesItsCredential() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        AiProviderService.StoredProvider openRouter = new AiProviderService.StoredProvider(
            "openrouter", "org/model:free", false, "openrouter-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, openRouter));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        when(providers.isVerifiedZeroPriceOpenRouterModel("org/model:free")).thenReturn(false);
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));

        verify(providers).isVerifiedZeroPriceOpenRouterModel("org/model:free");
        verify(providers, never()).decrypt(openRouter, owner);
    }

    @Test
    void OpenRouterCredentialOrModelErrorsNeverStartAnotherFallback() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        AiProviderService.StoredProvider openRouter = new AiProviderService.StoredProvider(
            "openrouter", "org/model:free", false, "openrouter-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, openRouter));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 401);
        });

        assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));

        assertEquals(List.of("anthropic"), attempted);
        verify(providers, never()).isVerifiedZeroPriceOpenRouterModel("org/model:free");
        verify(providers, never()).decrypt(openRouter, owner);
    }

    @Test
    void explicitInferenceTestReportsOnlySuccessfulActiveProviderAndNeverUsesFallback() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        AiRuntimeService success = service(providers, quota, (provider, key, model, system, prompt) -> "anthropic response");

        assertEquals("anthropic", success.testPrimaryProvider(owner));
        verify(providers, never()).configuredProviders(owner);

        AiRuntimeService failure = service(providers, quota, (provider, key, model, system, prompt) -> {
            throw AiProviderErrors.anthropic(402, "credit balance low");
        });
        assertThrows(ResponseStatusException.class, () -> failure.testPrimaryProvider(owner));
        verify(providers, never()).configuredProviders(owner);
    }

    @Test
    void quotaRejectionStopsBeforeCredentialDecryptionOrAnyProviderAttempt() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        org.mockito.Mockito.doThrow(new AiRequestQuotaService.LimitExceededException()).when(quota).reserve(owner);
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> "must not run");

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, error.getStatusCode());
        verify(providers, never()).decrypt(any(), any());
        verify(providers, never()).configuredProviders(any());
    }

    private static AiRuntimeService service(AiProviderService providers, AiRequestQuotaService quota,
                                            AiRuntimeService.ProviderInvoker invoker) {
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);
        return new AiRuntimeService(providers, RestClient.builder(), clients, "", quota,
            new AiProviderCircuitBreaker(20, Duration.ofSeconds(30)), invoker);
    }

    private static AiProviderService.StoredProvider stored(String id, String ciphertext, boolean active) {
        return new AiProviderService.StoredProvider(id, id + "-test-model", active, ciphertext);
    }

    private static AiProviderService.StoredProvider stored(String id, String ciphertext, boolean active, boolean allowFallback) {
        return new AiProviderService.StoredProvider(id, id + "-test-model", active, ciphertext, allowFallback);
    }

    private static AiProviderService.Provider provider(String id) {
        String family = id.equals("anthropic") ? "anthropic" : "openai";
        return new AiProviderService.Provider(id, id, "https://provider.example", "/v1/models",
            "https://provider.example", "/v1/chat/completions", id + "-test-model", family);
    }
}
