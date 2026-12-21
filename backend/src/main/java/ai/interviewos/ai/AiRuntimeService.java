package ai.interviewos.ai;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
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
    private final ProviderInvoker providerInvoker;

    @FunctionalInterface
    interface ProviderInvoker {
        String generate(AiProviderService.Provider provider, String key, String model, String system, String prompt);
    }

    @Autowired
    public AiRuntimeService(AiProviderService providers, RestClient.Builder builder, ObjectProvider<ChatClient.Builder> configuredClients,
                            @Value("${AI_API_KEY:${GROQ_API_KEY:${GEMINI_API_KEY:${OPENROUTER_API_KEY:${GOOGLE_API_KEY:${OPENAI_API_KEY:}}}}}}") String globalApiKey,
                            AiRequestQuotaService quota, AiProviderCircuitBreaker circuitBreaker) {
        this(providers, builder, configuredClients, globalApiKey, quota, circuitBreaker, null);
    }

    AiRuntimeService(AiProviderService providers, RestClient.Builder builder, ObjectProvider<ChatClient.Builder> configuredClients,
                     String globalApiKey, AiRequestQuotaService quota, AiProviderCircuitBreaker circuitBreaker,
                     ProviderInvoker providerInvoker) {
        this.providers = providers;
        this.http = builder.build();
        this.requestBuilder = builder;
        this.configuredClients = configuredClients;
        this.globalApiKey = globalApiKey == null ? "" : globalApiKey.trim();
        this.quota = quota;
        this.circuitBreaker = circuitBreaker;
        this.providerInvoker = providerInvoker == null ? this::generateWithProvider : providerInvoker;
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
        return generateWithConfiguredFallback(ownerId, stored, provider, system, prompt);
    }

    /** Runs one explicit diagnostic request against the active account provider only. */
    public String testPrimaryProvider(UUID ownerId) {
        AiProviderService.StoredProvider stored = providers.activeProvider(ownerId);
        if (stored == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Configure and activate an AI provider before testing inference");
        AiProviderService.Provider provider = providers.catalog(stored.provider());
        String prompt = "Reply with exactly: InterviewOS inference test passed.";
        boolean[] quotaReserved = {false};
        String response = invokeConfigured(ownerId, stored, provider, prompt, prompt, quotaReserved);
        if (response == null || response.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The active provider returned an empty inference response");
        }
        return provider.id();
    }

    private String generateWithConfiguredFallback(UUID ownerId, AiProviderService.StoredProvider primary,
                                                   AiProviderService.Provider primaryProvider, String system, String prompt) {
        boolean[] quotaReserved = {false};
        ResponseStatusException primaryFailure;
        try {
            return invokeConfigured(ownerId, primary, primaryProvider, system, prompt, quotaReserved);
        } catch (AiRequestQuotaService.LimitExceededException exception) {
            throw exception;
        } catch (ResponseStatusException exception) {
            if (!AiProviderErrors.allowsFallback(exception)) throw exception;
            primaryFailure = exception;
        }

        requirePrimarySelection(ownerId, primary);

        List<AiProviderService.StoredProvider> candidates = new ArrayList<>(providers.configuredProviders(ownerId));
        candidates.removeIf(candidate -> candidate.provider().equalsIgnoreCase(primary.provider())
            || !candidate.allowFallback()
            || !(candidate.provider().equalsIgnoreCase("groq") || candidate.provider().equalsIgnoreCase("gemini")
                || candidate.provider().equalsIgnoreCase("openrouter")));
        candidates.sort(Comparator.comparingInt(candidate -> fallbackRank(candidate.provider())));
        boolean fallbackAttempted = false;
        for (AiProviderService.StoredProvider candidate : candidates) {
            requirePrimarySelection(ownerId, primary);
            // Consent and credentials may have changed while the primary provider was in flight.
            // Re-read this account's row before using a fallback so revocation, deletion, or key
            // rotation takes effect before the next provider request begins.
            AiProviderService.StoredProvider current = providers.configuredProviders(ownerId).stream()
                .filter(configured -> configured.provider().equalsIgnoreCase(candidate.provider()))
                .findFirst().orElse(null);
            if (current == null || !current.allowFallback()) continue;
            if (candidate.provider().equalsIgnoreCase("openrouter")
                && !providers.isVerifiedZeroPriceOpenRouterModel(current.model())) {
                continue;
            }
            AiProviderService.Provider provider;
            try {
                provider = providers.catalog(candidate.provider());
            } catch (ResponseStatusException unsupported) {
                continue;
            }
            // OpenRouter's public pricing lookup is an outbound network call. Consent, the
            // primary selection, and the exact priced model must still be current after it
            // returns; otherwise a revocation/model switch during lookup could authorize a
            // stale fallback call.
            AiProviderService.StoredProvider finalCandidate = providers.configuredProviders(ownerId).stream()
                .filter(configured -> configured.provider().equalsIgnoreCase(candidate.provider()))
                .findFirst().orElse(null);
            if (finalCandidate == null || !finalCandidate.allowFallback()) continue;
            if (candidate.provider().equalsIgnoreCase("openrouter")
                && !finalCandidate.model().equals(current.model())) continue;
            requirePrimarySelection(ownerId, primary);
            try {
                fallbackAttempted = true;
                return invokeConfigured(ownerId, finalCandidate, provider, system, prompt, quotaReserved, primary);
            } catch (AiRequestQuotaService.LimitExceededException exception) {
                throw exception;
            } catch (ResponseStatusException exception) {
                if (!AiProviderErrors.allowsFallback(exception)) throw exception;
                // A single application request may attempt at most one fallback. Even an
                // explicitly consented second provider can consume a separate provider quota.
                throw exception;
            }
        }
        if (!fallbackAttempted) {
            String primaryReason = primaryFailure.getReason();
            String guidance = "No eligible consented fallback is available. Open AI Providers & API Keys to configure another provider, "
                + "confirm its billing and free-tier limits, and explicitly enable fallback.";
            throw new ResponseStatusException(primaryFailure.getStatusCode(),
                (primaryReason == null || primaryReason.isBlank() ? "The active AI provider could not complete this request." : primaryReason)
                    + " " + guidance,
                primaryFailure);
        }
        throw primaryFailure;
    }

    private void requirePrimarySelection(UUID ownerId, AiProviderService.StoredProvider expected) {
        AiProviderService.StoredProvider current = providers.activeProvider(ownerId);
        if (current == null || !current.provider().equalsIgnoreCase(expected.provider())
            || !current.model().equals(expected.model())
            || !java.util.Objects.equals(current.encryptedApiKey(), expected.encryptedApiKey())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "The active provider, credential, or model changed during this request. Retry with the current selection.");
        }
    }

    private String invokeConfigured(UUID ownerId, AiProviderService.StoredProvider stored,
                                    AiProviderService.Provider provider, String system, String prompt,
                                    boolean[] quotaReserved) {
        return invokeConfigured(ownerId, stored, provider, system, prompt, quotaReserved, null);
    }

    private String invokeConfigured(UUID ownerId, AiProviderService.StoredProvider stored,
                                    AiProviderService.Provider provider, String system, String prompt,
                                    boolean[] quotaReserved, AiProviderService.StoredProvider expectedPrimary) {
        return circuitBreaker.execute(AiProviderCircuitBreaker.accountKey(ownerId, provider.id()), () -> {
            if (!quotaReserved[0]) {
                quota.reserve(ownerId);
                quotaReserved[0] = true;
            }
            String key;
            try {
                key = providers.decrypt(stored, ownerId);
            } catch (RuntimeException exception) {
                // This is a local credential-integrity failure, not an upstream transient failure.
                // Mark it sanitized and non-fallback so a damaged key cannot route elsewhere.
                throw AiProviderErrors.credentialIntegrityFailure();
            }
            if (expectedPrimary != null) {
                // Revalidate after credential decryption, immediately before dispatch. A fallback
                // opt-out, credential rotation, model change, or primary switch during decryption
                // must not authorize this request with the earlier snapshot.
                requirePrimarySelection(ownerId, expectedPrimary);
                requireCurrentFallback(ownerId, stored);
                if (provider.id().equalsIgnoreCase("openrouter")
                    && !providers.isVerifiedZeroPriceOpenRouterModel(stored.model())) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "The fallback model is no longer verified as zero-price. Retry after checking model pricing.");
                }
                // Pricing metadata lookup can itself take time. Recheck both account selections
                // after it, so the prompt is not sent using consent revoked during that lookup.
                requirePrimarySelection(ownerId, expectedPrimary);
                requireCurrentFallback(ownerId, stored);
            }
            return providerInvoker.generate(provider, key, stored.model(), system, prompt);
        });
    }

    private void requireCurrentFallback(UUID ownerId, AiProviderService.StoredProvider expected) {
        AiProviderService.StoredProvider current = providers.configuredProviders(ownerId).stream()
            .filter(configured -> configured.provider().equalsIgnoreCase(expected.provider()))
            .findFirst().orElse(null);
        if (current == null || !current.allowFallback()
            || !current.model().equals(expected.model())
            || !java.util.Objects.equals(current.encryptedApiKey(), expected.encryptedApiKey())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Fallback consent or provider settings changed before dispatch. Retry with the current selection.");
        }
    }

    private static int fallbackRank(String provider) {
        return switch (provider.toLowerCase(java.util.Locale.ROOT)) {
            case "groq" -> 0;
            case "gemini" -> 1;
            case "openrouter" -> 2;
            default -> 2;
        };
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
