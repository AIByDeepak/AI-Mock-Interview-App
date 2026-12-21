package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verifyNoInteractions;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiRuntimeServiceTest {
    @Test
    void missingAccountAndGlobalProvidersReturnsServiceUnavailableWithoutCallingAnUnconfiguredClient() {
        AiProviderService providers = mock(AiProviderService.class);
        ObjectProvider<org.springframework.ai.chat.client.ChatClient.Builder> clients = mock(ObjectProvider.class);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiRuntimeService service = new AiRuntimeService(providers, RestClient.builder(), clients, " ", quota, new AiProviderCircuitBreaker(5, java.time.Duration.ofSeconds(30)));
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(null);

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(503, exception.getStatusCode().value());
        verify(clients, never()).getIfAvailable();
        verifyNoInteractions(quota);
    }

    @Test
    void usesGlobalFallbackOnlyWhenServerCredentialIsConfiguredAndNoAccountProviderIsActive() {
        AiProviderService providers = mock(AiProviderService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);
        ChatClient.Builder fallback = mock(ChatClient.Builder.class, org.mockito.Answers.RETURNS_DEEP_STUBS);
        when(providers.activeProvider(org.mockito.ArgumentMatchers.any())).thenReturn(null);
        when(clients.getIfAvailable()).thenReturn(fallback);
        when(fallback.build().prompt().system(anyString()).user(anyString()).call().content()).thenReturn("global response");
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiRuntimeService service = new AiRuntimeService(providers, RestClient.builder(), clients, "configured-server-key", quota, new AiProviderCircuitBreaker(5, java.time.Duration.ofSeconds(30)));

        UUID owner = UUID.randomUUID();
        assertEquals("global response", service.generate(owner, "system", "prompt"));
        verify(clients).getIfAvailable();
        verify(quota).reserve(owner);
    }

    @Test
    void activeAccountProviderFailureDoesNotSilentlyFallBackToServerBillingAndDoesNotLeakKey() {
        AiProviderService providers = mock(AiProviderService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);
        UUID owner = UUID.randomUUID();
        String secret = "test-secret-not-real";
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", "claude-test", true, "ciphertext");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(new AiProviderService.Provider("anthropic", "Anthropic", "https://api.anthropic.com", "/v1/models", "https://api.anthropic.com", "/v1/messages", "claude-test", "anthropic"));
        when(providers.decrypt(stored, owner)).thenReturn(secret);

        RestClient.Builder builder = mock(RestClient.Builder.class);
        RestClient http = mock(RestClient.class);
        RestClient.RequestBodyUriSpec post = mock(RestClient.RequestBodyUriSpec.class);
        RestClient.RequestBodySpec body = mock(RestClient.RequestBodySpec.class);
        RestClient.ResponseSpec response = mock(RestClient.ResponseSpec.class);
        when(builder.build()).thenReturn(http);
        when(http.post()).thenReturn(post);
        doReturn(body).when(post).uri(anyString());
        doReturn(body).when(body).header(anyString(), anyString());
        doReturn(body).when(body).body(org.mockito.ArgumentMatchers.any());
        when(body.retrieve()).thenReturn(response);
        when(response.body(com.fasterxml.jackson.databind.JsonNode.class)).thenThrow(new IllegalStateException("upstream rejected " + secret));
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiRuntimeService service = new AiRuntimeService(providers, builder, clients, "configured-server-key", quota, new AiProviderCircuitBreaker(5, java.time.Duration.ofSeconds(30)));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains(secret));
        verify(providers, org.mockito.Mockito.times(2)).activeProvider(owner);
        verify(providers).decrypt(stored, owner);
        verify(clients, never()).getIfAvailable();
        verify(quota).reserve(owner);
    }

    @Test
    void quotaRejectionStopsBeforeCredentialDecryptionOrProviderCall() {
        AiProviderService providers = mock(AiProviderService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);
        UUID owner = UUID.randomUUID();
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", "claude-test", true, "ciphertext");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(new AiProviderService.Provider("anthropic", "Anthropic", "https://api.anthropic.com", "/v1/models", "https://api.anthropic.com", "/v1/messages", "claude-test", "anthropic"));
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        org.mockito.Mockito.doThrow(new AiRequestQuotaService.LimitExceededException())
            .when(quota).reserve(owner);
        AiRuntimeService service = new AiRuntimeService(providers, RestClient.builder(), clients, "configured-server-key", quota, new AiProviderCircuitBreaker(5, java.time.Duration.ofSeconds(30)));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, error.getStatusCode());
        verify(providers, never()).decrypt(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        verify(clients, never()).getIfAvailable();
    }

    @Test
    void openProviderCircuitDoesNotSpendQuotaOrDecryptCredential() {
        AiProviderService providers = mock(AiProviderService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);
        UUID owner = UUID.randomUUID();
        String secret = "test-key-not-real";
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", "claude-test", true, "ciphertext");
        AiProviderService.Provider provider = new AiProviderService.Provider("anthropic", "Anthropic", "https://api.anthropic.com", "/v1/models", "https://api.anthropic.com", "/v1/messages", "claude-test", "anthropic");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(provider);
        when(providers.decrypt(stored, owner)).thenReturn(secret);

        RestClient.Builder builder = mock(RestClient.Builder.class);
        RestClient http = mock(RestClient.class);
        RestClient.RequestBodyUriSpec post = mock(RestClient.RequestBodyUriSpec.class);
        RestClient.RequestBodySpec body = mock(RestClient.RequestBodySpec.class);
        RestClient.ResponseSpec response = mock(RestClient.ResponseSpec.class);
        when(builder.build()).thenReturn(http);
        when(http.post()).thenReturn(post);
        doReturn(body).when(post).uri(anyString());
        doReturn(body).when(body).header(anyString(), anyString());
        doReturn(body).when(body).body(org.mockito.ArgumentMatchers.any());
        when(body.retrieve()).thenReturn(response);
        when(response.body(com.fasterxml.jackson.databind.JsonNode.class)).thenThrow(new IllegalStateException("timeout with " + secret));

        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, java.time.Duration.ofSeconds(30));
        AiRuntimeService service = new AiRuntimeService(providers, builder, clients, "configured-server-key", quota, breaker);
        assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));
        ResponseStatusException open = assertThrows(ResponseStatusException.class, () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, open.getStatusCode());
        org.junit.jupiter.api.Assertions.assertFalse(open.getReason().contains(secret));
        verify(quota).reserve(owner);
        verify(providers).decrypt(stored, owner);
    }
}
