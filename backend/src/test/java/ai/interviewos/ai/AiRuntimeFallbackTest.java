package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
    void oneAccountsProviderFailureDoesNotOpenAnotherAccountsCircuit() {
        UUID firstOwner = UUID.randomUUID();
        UUID secondOwner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider first = stored("anthropic", "first-key", true);
        AiProviderService.StoredProvider second = stored("anthropic", "second-key", true);
        when(providers.activeProvider(firstOwner)).thenReturn(first);
        when(providers.activeProvider(secondOwner)).thenReturn(second);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.configuredProviders(firstOwner)).thenReturn(List.of(first));
        when(providers.decrypt(first, firstOwner)).thenReturn("first-user-key");
        when(providers.decrypt(second, secondOwner)).thenReturn("second-user-key");

        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30));
        AiRuntimeService service = service(providers, quota, breaker, (provider, key, model, system, prompt) -> {
            if (key.equals("first-user-key")) throw AiProviderErrors.sanitized(provider.id(), 503);
            return "second account works";
        });

        assertThrows(ResponseStatusException.class, () -> service.generate(firstOwner, "system", "prompt"));

        assertEquals("open", breaker.status(AiProviderCircuitBreaker.accountKey(firstOwner, "anthropic")));
        assertEquals("second account works", service.generate(secondOwner, "system", "prompt"));
        assertEquals("closed", breaker.status(AiProviderCircuitBreaker.accountKey(secondOwner, "anthropic")));
    }

    @Test
    void transientFailuresAttemptAtMostOneConsentedFallbackInPriorityOrder() {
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

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertEquals(List.of("anthropic", "groq"), attempted);
        verify(quota).reserve(owner);
        verify(providers, org.mockito.Mockito.times(5)).configuredProviders(owner);
        verify(providers, never()).configuredProviders(otherOwner);
        verify(providers).decrypt(active, owner);
        verify(providers).decrypt(groq, owner);
        verify(providers, never()).decrypt(gemini, owner);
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
        assertTrue(error.getReason().contains("AI Providers & API Keys"));
        assertTrue(error.getReason().contains("explicitly enable fallback"));
        assertFalse(error.getReason().contains("test-key-active"));
        assertEquals(List.of("anthropic"), attempted);
        verify(quota).reserve(owner);
        verify(providers).configuredProviders(owner);
        verify(providers, never()).decrypt(org.mockito.ArgumentMatchers.argThat(candidate -> candidate.provider().equals("groq")), org.mockito.ArgumentMatchers.eq(owner));
        verify(providers, never()).decrypt(org.mockito.ArgumentMatchers.argThat(candidate -> candidate.provider().equals("gemini")), org.mockito.ArgumentMatchers.eq(owner));
    }

    @Test
    void explicitConsentCannotEnablePaidOrNonAllowlistedProviderFallback() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        AiProviderService.StoredProvider paidOpenAi = stored("openai", "openai-ciphertext", false, true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, paidOpenAi));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));

        assertEquals(List.of("anthropic"), attempted);
        verify(providers).configuredProviders(owner);
        verify(providers, never()).decrypt(paidOpenAi, owner);
        verify(providers, never()).catalog("openai");
    }

    @Test
    void billingBlockedPrimaryExplainsHowToEnableFallbackWithoutCallingAnUnconsentedProvider() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        AiProviderService.StoredProvider groq = stored("groq", "groq-ciphertext", false);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, groq));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("private-anthropic-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.anthropic(402, "credit balance too low");
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertTrue(error.getReason().contains("confirm its billing and free-tier limits"));
        assertTrue(error.getReason().contains("explicitly enable fallback"));
        assertFalse(error.getReason().contains("private-anthropic-key"));
        assertEquals(List.of("anthropic"), attempted);
        verify(providers, never()).decrypt(groq, owner);
        verify(quota).reserve(owner);
    }

    @Test
    void fallbackConsentRevokedDuringPrimaryRequestPreventsFallbackCredentialUse() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        AiProviderService.StoredProvider consented = stored("groq", "groq-key-before-revocation", false, true);
        AiProviderService.StoredProvider revoked = stored("groq", "groq-key-after-revocation", false, false);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-key-active");
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, consented), List.of(active, revoked));
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        verify(providers, org.mockito.Mockito.times(2)).configuredProviders(owner);
        verify(providers, never()).decrypt(consented, owner);
        verify(providers, never()).decrypt(revoked, owner);
    }

    @Test
    void fallbackConsentRevokedDuringCredentialDecryptionPreventsDispatch() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        AiProviderService.StoredProvider consented = stored("groq", "groq-key-before-revocation", false, true);
        AiProviderService.StoredProvider revoked = stored("groq", "groq-key-before-revocation", false, false);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.catalog("groq")).thenReturn(provider("groq"));
        when(providers.configuredProviders(owner)).thenReturn(
            List.of(active, consented), List.of(active, consented), List.of(active, consented), List.of(active, revoked));
        when(providers.decrypt(active, owner)).thenReturn("test-key-active");
        when(providers.decrypt(consented, owner)).thenReturn("test-groq-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertEquals(List.of("anthropic"), attempted, "the revoked fallback must not receive the prompt");
        verify(providers).decrypt(consented, owner);
        verify(quota).reserve(owner);
    }

    @Test
    void activeProviderSwitchDuringPrimaryFailurePreventsFallbackFromOldSelection() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-key-ciphertext", true);
        AiProviderService.StoredProvider switched = stored("openai", "new-primary-ciphertext", true);
        AiProviderService.StoredProvider groq = stored("groq", "consented-groq-ciphertext", false, true);
        when(providers.activeProvider(owner)).thenReturn(active, switched);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, groq));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertEquals(List.of("anthropic"), attempted);
        verify(providers, never()).decrypt(groq, owner);
        verify(quota).reserve(owner);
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
    void credentialModelAndAmbiguousRequestFailuresNeverSendPromptToEvenConsentedFallback() {
        List<java.util.function.Function<String, ResponseStatusException>> failures = List.of(
            providerId -> AiProviderErrors.sanitized(providerId, 401),
            providerId -> AiProviderErrors.sanitized(providerId, 403),
            providerId -> AiProviderErrors.sanitized(providerId, 404),
            providerId -> AiProviderErrors.sanitized(providerId, 429),
            providerId -> AiProviderErrors.anthropic(400, "{\"error\":{\"type\":\"invalid_request_error\",\"message\":\"model not found\"}}"),
            providerId -> AiProviderErrors.anthropic(400, "{\"error\":{\"type\":\"invalid_request_error\",\"message\":\"invalid request\"}}")
        );

        for (java.util.function.Function<String, ResponseStatusException> failure : failures) {
            UUID owner = UUID.randomUUID();
            AiProviderService providers = mock(AiProviderService.class);
            AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
            AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
            AiProviderService.StoredProvider consentedGroq = stored("groq", "consented-groq-ciphertext", false, true);
            when(providers.activeProvider(owner)).thenReturn(active);
            when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
            when(providers.decrypt(active, owner)).thenReturn("primary-key-for-test");
            when(providers.configuredProviders(owner)).thenReturn(List.of(active, consentedGroq));
            List<String> attempted = new ArrayList<>();
            AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
                attempted.add(provider.id());
                if (!key.equals("primary-key-for-test") || !prompt.equals("sensitive prompt test")) {
                    throw new AssertionError("Test must track actual prompt routing without real credentials");
                }
                throw failure.apply(provider.id());
            });

            assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "sensitive prompt test"));

            assertEquals(List.of("anthropic"), attempted);
            verify(providers, never()).decrypt(consentedGroq, owner);
        }
    }

    @Test
    void unreadablePrimaryCredentialDoesNotFallbackOrExposeCipherFailure() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "bad-active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.decrypt(active, owner)).thenThrow(new IllegalStateException("cipher authentication failed"))
            .thenReturn("repaired-key");
        AiProviderService.StoredProvider groq = stored("groq", "consented-groq-ciphertext", false, true);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, groq));
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30));
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, breaker, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            return "provider recovered";
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertTrue(error.getReason().contains("Save the provider key again"));
        assertFalse(error.getReason().contains("cipher authentication failed"));
        assertTrue(attempted.isEmpty());
        assertEquals("closed", breaker.status(AiProviderCircuitBreaker.accountKey(owner, "anthropic")));
        verify(providers, never()).configuredProviders(owner);
        verify(quota).reserve(owner);

        assertEquals("provider recovered", service.generate(owner, "system", "prompt"));
        assertEquals(List.of("anthropic"), attempted);
        assertEquals("closed", breaker.status(AiProviderCircuitBreaker.accountKey(owner, "anthropic")));
    }

    @Test
    void openCircuitShortCircuitsBeforeQuotaReservationAndCredentialDecryption() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "active-ciphertext", true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.configuredProviders(owner)).thenReturn(List.of());
        when(providers.decrypt(active, owner)).thenReturn("test-key-active");
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30));
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, breaker, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized(provider.id(), 503);
        });

        assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));
        assertEquals("open", breaker.status(AiProviderCircuitBreaker.accountKey(owner, "anthropic")));
        assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));

        assertEquals(List.of("anthropic"), attempted);
        verify(quota).reserve(owner);
        verify(providers).decrypt(active, owner);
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
    void billingBlockedFallbackStopsTheChainWithoutRetryingOrCallingAnotherProvider() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        AiProviderService.StoredProvider groq = stored("groq", "groq-ciphertext", false, true);
        AiProviderService.StoredProvider gemini = stored("gemini", "gemini-ciphertext", false, true);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(List.of(active, groq, gemini));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.catalog("groq")).thenReturn(provider("groq"));
        when(providers.catalog("gemini")).thenReturn(provider("gemini"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        when(providers.decrypt(groq, owner)).thenReturn("test-groq-key");
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            if (provider.id().equals("anthropic")) throw AiProviderErrors.sanitized("anthropic", 503);
            throw AiProviderErrors.sanitized("groq", 402);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertEquals(List.of("anthropic", "groq"), attempted);
        verify(providers).decrypt(groq, owner);
        verify(providers, never()).decrypt(gemini, owner);
        verify(quota).reserve(owner);
    }

    @Test
    void anthropicInvalidRequest400WithRecognizedCreditBillingFallsBackOnceToConsentedProvider() {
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
            if (provider.id().equals("anthropic")) {
                throw AiProviderErrors.anthropic(400,
                    "{\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":\"Billing error: credit balance too low\"}}");
            }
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
        verify(providers, org.mockito.Mockito.times(2)).isVerifiedZeroPriceOpenRouterModel("org/model:free");
        verify(providers).decrypt(openRouter, owner);
    }

    @Test
    void openRouterConsentRevokedDuringPricingLookupPreventsFallbackCall() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderService.StoredProvider active = stored("anthropic", "anthropic-ciphertext", true);
        AiProviderService.StoredProvider consented = new AiProviderService.StoredProvider(
            "openrouter", "org/model:free", false, "openrouter-ciphertext", true);
        AiProviderService.StoredProvider revoked = new AiProviderService.StoredProvider(
            "openrouter", "org/model:free", false, "openrouter-ciphertext", false);
        when(providers.activeProvider(owner)).thenReturn(active);
        when(providers.configuredProviders(owner)).thenReturn(
            List.of(active, consented), List.of(active, consented), List.of(active, revoked));
        when(providers.catalog("anthropic")).thenReturn(provider("anthropic"));
        when(providers.catalog("openrouter")).thenReturn(provider("openrouter"));
        when(providers.decrypt(active, owner)).thenReturn("test-anthropic-key");
        when(providers.isVerifiedZeroPriceOpenRouterModel("org/model:free")).thenReturn(true);
        List<String> attempted = new ArrayList<>();
        AiRuntimeService service = service(providers, quota, (provider, key, model, system, prompt) -> {
            attempted.add(provider.id());
            throw AiProviderErrors.sanitized("anthropic", 503);
        });

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertEquals(List.of("anthropic"), attempted);
        verify(providers).isVerifiedZeroPriceOpenRouterModel("org/model:free");
        verify(providers, never()).decrypt(consented, owner);
        verify(providers, never()).decrypt(revoked, owner);
        verify(quota).reserve(owner);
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
        return service(providers, quota, new AiProviderCircuitBreaker(20, Duration.ofSeconds(30)), invoker);
    }

    private static AiRuntimeService service(AiProviderService providers, AiRequestQuotaService quota,
                                            AiProviderCircuitBreaker breaker, AiRuntimeService.ProviderInvoker invoker) {
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);
        return new AiRuntimeService(providers, RestClient.builder(), clients, "", quota,
            breaker, invoker);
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
