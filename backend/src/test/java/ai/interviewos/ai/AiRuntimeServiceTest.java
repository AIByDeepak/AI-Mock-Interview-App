package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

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
        AiRuntimeService service = new AiRuntimeService(providers, RestClient.builder(), clients, " ");
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(null);

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(503, exception.getStatusCode().value());
        verify(clients, never()).getIfAvailable();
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
        AiRuntimeService service = new AiRuntimeService(providers, RestClient.builder(), clients, "configured-server-key");

        assertEquals("global response", service.generate(UUID.randomUUID(), "system", "prompt"));
        verify(clients).getIfAvailable();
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
        AiRuntimeService service = new AiRuntimeService(providers, builder, clients, "configured-server-key");

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        org.junit.jupiter.api.Assertions.assertFalse(error.getReason().contains(secret));
        verify(providers).activeProvider(owner);
        verify(providers).decrypt(stored, owner);
        verify(clients, never()).getIfAvailable();
    }
}
