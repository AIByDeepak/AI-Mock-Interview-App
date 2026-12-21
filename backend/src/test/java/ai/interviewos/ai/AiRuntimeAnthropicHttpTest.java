package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.time.Duration;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiRuntimeAnthropicHttpTest {
    private static final String FAKE_KEY = "test-anthropic-key-never-valid";
    private static final String MODEL = "claude-haiku-4-5-20251001";

    @Test
    void sendsNativeMessagesRequestAndParsesTextContent() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", MODEL, true, "encrypted-test-value");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(anthropic());
        when(providers.decrypt(stored, owner)).thenReturn(FAKE_KEY);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://api.anthropic.com/v1/messages"))
            .andExpect(method(HttpMethod.POST))
            .andExpect(header("x-api-key", FAKE_KEY))
            .andExpect(header("anthropic-version", "2023-06-01"))
            .andExpect(header("Content-Type", "application/json"))
            .andExpect(content().json("""
                {
                  "model":"claude-haiku-4-5-20251001",
                  "max_tokens":1200,
                  "system":"Ask one concise interview question.",
                  "messages":[{"role":"user","content":"Explain database indexing."}]
                }
                """))
            .andRespond(withSuccess("""
                {"content":[{"type":"text","text":"An index speeds up lookup by narrowing scanned rows."}]}
                """, MediaType.APPLICATION_JSON));

        AiRuntimeService service = service(providers, builder, clients, quota);
        String answer = service.generate(owner, "Ask one concise interview question.", "Explain database indexing.");

        assertEquals("An index speeds up lookup by narrowing scanned rows.", answer);
        verify(quota).reserve(owner);
        server.verify();
    }

    @Test
    void mapsAnthropicErrorsToSanitizedActionableMessage() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", MODEL, true, "encrypted-test-value");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(anthropic());
        when(providers.decrypt(stored, owner)).thenReturn(FAKE_KEY);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://api.anthropic.com/v1/messages"))
            .andExpect(method(HttpMethod.POST))
            .andRespond(withStatus(HttpStatus.NOT_FOUND)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"error\":{\"message\":\"" + FAKE_KEY + " private interview prompt unknown model\"}}"));

        AiRuntimeService service = service(providers, builder, clients, quota);
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "private system prompt", "private interview prompt"));

        server.verify();
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertFalse(error.getReason().contains(FAKE_KEY));
        assertFalse(error.getReason().contains("private interview prompt"));
        assertFalse(error.getReason().contains("unknown model"));
        assertEquals("Anthropic could not find the selected model. Discover available models and choose one.", error.getReason());
        verify(quota).reserve(owner);
    }

    @Test
    void explainsBillingRejectionWithoutReturningProviderBody() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", MODEL, true, "encrypted-test-value");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(anthropic());
        when(providers.decrypt(stored, owner)).thenReturn(FAKE_KEY);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://api.anthropic.com/v1/messages"))
            .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"type\":\"error\",\"error\":{\"type\":\"billing_error\",\"message\":\"credit balance is too low; private details\"}}"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service(providers, builder, clients, quota).generate(owner, "system", "prompt"));

        server.verify();
        assertTrue(error.getReason().startsWith("Anthropic API billing is unavailable or an account usage limit was reached. Check the account's billing and limits, then retry."));
        assertTrue(error.getReason().contains("No eligible consented fallback is available."));
        assertFalse(error.getReason().contains(FAKE_KEY));
        assertFalse(error.getReason().contains("private details"));
    }

    @Test
    void oversizedAnthropicResponseBecomesSanitizedGatewayError() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", MODEL, true, "encrypted-test-value");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(anthropic());
        when(providers.decrypt(stored, owner)).thenReturn(FAKE_KEY);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder().requestInterceptor(new AiProviderResponseBodyLimitInterceptor());
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        String privateMarker = "private-provider-response-marker";
        String oversized = "{\"content\":[{\"type\":\"text\",\"text\":\"" + privateMarker
            + "x".repeat(AiProviderResponseBodyLimitInterceptor.MAX_RESPONSE_BYTES) + "\"}]}";
        server.expect(requestTo("https://api.anthropic.com/v1/messages"))
            .andRespond(withSuccess(oversized, MediaType.APPLICATION_JSON));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service(providers, builder, clients, quota).generate(owner, "private-system-prompt", "private-user-prompt"));

        server.verify();
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertFalse(error.getReason().contains(FAKE_KEY));
        assertFalse(error.getReason().contains(privateMarker));
        assertFalse(error.getReason().contains("private-user-prompt"));
        verify(quota).reserve(owner);
    }

    @Test
    void malformedAnthropicJsonBecomesSanitizedGatewayError() {
        UUID owner = UUID.randomUUID();
        AiProviderService providers = mock(AiProviderService.class);
        AiProviderService.StoredProvider stored = new AiProviderService.StoredProvider("anthropic", MODEL, true, "encrypted-test-value");
        when(providers.activeProvider(owner)).thenReturn(stored);
        when(providers.catalog("anthropic")).thenReturn(anthropic());
        when(providers.decrypt(stored, owner)).thenReturn(FAKE_KEY);
        AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient.Builder> clients = mock(ObjectProvider.class);

        RestClient.Builder builder = RestClient.builder().requestInterceptor(new AiProviderResponseBodyLimitInterceptor());
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://api.anthropic.com/v1/messages"))
            .andRespond(withSuccess("{ malformed private-provider-response-marker", MediaType.APPLICATION_JSON));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service(providers, builder, clients, quota).generate(owner, "private-system-prompt", "private-user-prompt"));

        server.verify();
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertFalse(error.getReason().contains(FAKE_KEY));
        assertFalse(error.getReason().contains("private-provider-response-marker"));
        assertFalse(error.getReason().contains("private-user-prompt"));
    }

    private AiRuntimeService service(AiProviderService providers, RestClient.Builder builder,
                                     ObjectProvider<ChatClient.Builder> clients, AiRequestQuotaService quota) {
        return new AiRuntimeService(providers, builder, clients, "", quota,
            new AiProviderCircuitBreaker(5, Duration.ofSeconds(30)));
    }

    private AiProviderService.Provider anthropic() {
        return new AiProviderService.Provider("anthropic", "Anthropic", "https://api.anthropic.com",
            "/v1/models", "https://api.anthropic.com", "/v1/messages", MODEL, "anthropic");
    }
}
