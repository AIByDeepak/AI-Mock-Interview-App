package ai.interviewos.ai;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
public class AiRuntimeService {
    private final AiProviderService providers;
    private final RestClient http;
    private final ObjectProvider<ChatClient.Builder> configuredClients;
    private final String globalApiKey;
    private final AiRequestQuotaService quota;
    private final AiProviderCircuitBreaker circuitBreaker;
    private final RestClient.Builder requestBuilder;

    public AiRuntimeService(AiProviderService providers, RestClient.Builder builder, ObjectProvider<ChatClient.Builder> configuredClients,
                            @Value("${AI_API_KEY:${GROQ_API_KEY:${GEMINI_API_KEY:${OPENROUTER_API_KEY:${GOOGLE_API_KEY:${OPENAI_API_KEY:}}}}}}") String globalApiKey,
                            AiRequestQuotaService quota, AiProviderCircuitBreaker circuitBreaker) {
        this.providers = providers;
        this.http = builder.build();
        this.requestBuilder = builder;
        this.configuredClients = configuredClients;
        this.globalApiKey = globalApiKey == null ? "" : globalApiKey.trim();
        this.quota = quota;
        this.circuitBreaker = circuitBreaker;
    }

    public String generate(UUID ownerId, String system, String prompt) {
        AiProviderService.StoredProvider stored = providers.activeProvider(ownerId);
        if (stored == null) {
            if (globalApiKey.isBlank()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Configure an AI provider in AI Providers & API Keys");
            ChatClient.Builder fallback = configuredClients.getIfAvailable();
            if (fallback == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Configure an AI provider in AI Providers & API Keys");
            return circuitBreaker.execute("server-configured", () -> {
                quota.reserve(ownerId);
                return fallback.build().prompt().system(system).user(prompt).call().content();
            });
        }
        AiProviderService.Provider provider = providers.catalog(stored.provider());
        return circuitBreaker.execute(provider.id(), () -> {
            quota.reserve(ownerId);
            String key = providers.decrypt(stored, ownerId);
            return generateWithProvider(provider, key, stored.model(), system, prompt);
        });
    }

    private String generateWithProvider(AiProviderService.Provider provider, String key, String modelName, String system, String prompt) {
        if (provider.family().equals("anthropic")) return anthropic(provider, key, modelName, system, prompt);
        try {
            OpenAiApi api = OpenAiApi.builder().baseUrl(provider.chatBaseUrl()).completionsPath(provider.chatPath()).apiKey(key)
                .restClientBuilder(requestBuilder.clone()).build();
            OpenAiChatModel model = OpenAiChatModel.builder().openAiApi(api)
                .defaultOptions(OpenAiChatOptions.builder().model(modelName).temperature(0.4).build()).build();
            return ChatClient.builder(model).build().prompt().system(system).user(prompt).call().content();
        } catch (org.springframework.web.client.RestClientResponseException exception) {
            throw AiProviderErrors.sanitized(provider.id(), exception.getStatusCode().value());
        } catch (ResponseStatusException exception) { throw AiProviderErrors.sanitized(provider.id(), exception); }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI provider request failed. Check provider health and model selection."); }
    }

    private String anthropic(AiProviderService.Provider provider, String key, String model, String system, String prompt) {
        try {
            JsonNode response = http.post().uri(provider.chatBaseUrl() + "/v1/messages")
                .header("x-api-key", key).header("anthropic-version", "2023-06-01")
                .header(HttpHeaders.CONTENT_TYPE, "application/json")
                .body(Map.of("model", model, "max_tokens", 1200, "system", system,
                    "messages", new Object[]{Map.of("role", "user", "content", prompt)}))
                .retrieve()
                .onStatus(HttpStatusCode::isError, (request, clientResponse) -> {
                    throw AiProviderErrors.anthropic(clientResponse.getStatusCode().value(), readErrorBody(clientResponse));
                })
                .body(JsonNode.class);
            JsonNode content = response == null ? null : response.path("content").path(0).path("text");
            if (content == null || content.isMissingNode() || content.asText().isBlank()) throw new IllegalStateException("Provider returned an empty response");
            return content.asText();
        } catch (org.springframework.web.client.RestClientResponseException exception) {
            throw AiProviderErrors.sanitized(provider.id(), exception.getStatusCode().value());
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw AiProviderErrors.sanitized(provider.id(), 502);
        }
    }

    private static String readErrorBody(ClientHttpResponse response) {
        try {
            return new String(response.getBody().readNBytes(8192), StandardCharsets.UTF_8);
        } catch (IOException ignored) {
            return "";
        }
    }
}
