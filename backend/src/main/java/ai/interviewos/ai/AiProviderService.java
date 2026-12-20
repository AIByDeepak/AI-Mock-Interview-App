package ai.interviewos.ai;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.math.BigDecimal;

import javax.crypto.SecretKey;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AiProviderService {
    private final JdbcTemplate jdbc;
    private final CredentialCipher cipher;
    private final RestClient http;

    public AiProviderService(JdbcTemplate jdbc, SecretKey jwtSigningKey, RestClient.Builder restClientBuilder) {
        this.jdbc = jdbc;
        this.cipher = new CredentialCipher(jwtSigningKey);
        this.http = restClientBuilder.build();
    }

    public record Provider(String id, String name, String baseUrl, String modelsPath, String chatBaseUrl, String chatPath, String defaultModel, String family) {}
    public record StoredProvider(String provider, String model, boolean active, String encryptedApiKey, boolean allowFallback) {
        public StoredProvider(String provider, String model, boolean active, String encryptedApiKey) {
            this(provider, model, active, encryptedApiKey, false);
        }
    }

    private static final List<Provider> CATALOG = List.of(
        new Provider("openai", "OpenAI", "https://api.openai.com", "/v1/models", "https://api.openai.com", "/v1/chat/completions", "gpt-4o-mini", "openai"),
        new Provider("gemini", "Google Gemini", "https://generativelanguage.googleapis.com", "/v1beta/models", "https://generativelanguage.googleapis.com/v1beta/openai", "/chat/completions", "gemini-2.0-flash", "gemini"),
        new Provider("groq", "Groq", "https://api.groq.com/openai", "/v1/models", "https://api.groq.com/openai", "/v1/chat/completions", "llama-3.3-70b-versatile", "openai"),
        new Provider("openrouter", "OpenRouter", "https://openrouter.ai/api", "/v1/models", "https://openrouter.ai/api", "/v1/chat/completions", "openai/gpt-4o-mini", "openai"),
        new Provider("anthropic", "Anthropic Claude", "https://api.anthropic.com", "/v1/models", "https://api.anthropic.com", "/v1/messages", "claude-haiku-4-5-20251001", "anthropic"),
        new Provider("deepseek", "DeepSeek", "https://api.deepseek.com", "/v1/models", "https://api.deepseek.com", "/v1/chat/completions", "deepseek-chat", "openai"),
        new Provider("mistral", "Mistral", "https://api.mistral.ai", "/v1/models", "https://api.mistral.ai", "/v1/chat/completions", "mistral-small-latest", "openai")
    );

    public List<Map<String, Object>> list(UUID ownerId) {
        Map<String, StoredProvider> configured = jdbc.query(
            "SELECT provider,model,active,encrypted_api_key,allow_fallback FROM user_ai_provider WHERE owner_id=?",
            (rs) -> {
                Map<String, StoredProvider> values = new java.util.HashMap<>();
                while (rs.next()) {
                    String id = rs.getString("provider");
                    values.put(id, new StoredProvider(id, rs.getString("model"), rs.getBoolean("active"), rs.getString("encrypted_api_key"), rs.getBoolean("allow_fallback")));
                }
                return values;
            }, ownerId);
        Map<String, InferenceStatus> inference = jdbc.query(
            "SELECT p.provider,s.inference_state,s.tested_model,COALESCE(to_char(s.tested_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),'') AS tested_at "
                + "FROM user_ai_provider p LEFT JOIN user_ai_provider_inference_status s "
                + "ON s.owner_id=p.owner_id AND s.provider=p.provider WHERE p.owner_id=?",
            rs -> {
                Map<String, InferenceStatus> values = new java.util.HashMap<>();
                while (rs.next()) values.put(rs.getString("provider"), new InferenceStatus(
                    rs.getString("inference_state"), rs.getString("tested_model"), rs.getString("tested_at")));
                return values;
            }, ownerId);
        return CATALOG.stream().map(p -> {
            StoredProvider row = configured.get(p.id());
            InferenceStatus lastInference = inference.get(p.id());
            String inferenceState = lastInference == null || lastInference.state() == null ? "untested" : lastInference.state();
            String testedModel = lastInference == null || lastInference.model() == null ? "" : lastInference.model();
            String testedAt = lastInference == null || lastInference.testedAt() == null ? "" : lastInference.testedAt();
            String selectedModel = row == null ? p.defaultModel() : row.model();
            return Map.<String,Object>ofEntries(
                Map.entry("id", p.id()), Map.entry("name", p.name()), Map.entry("model", selectedModel),
                Map.entry("configured", row != null), Map.entry("active", row != null && row.active()), Map.entry("family", p.family()),
                Map.entry("credentialState", row == null ? "missing" : "saved"),
                Map.entry("selectionState", row == null ? "inactive" : row.active() ? "active" : "inactive"),
                Map.entry("inferenceState", inferenceState), Map.entry("inferenceVerified", inferenceState.equals("verified") && testedModel.equals(selectedModel)),
                Map.entry("inferenceTestedModel", testedModel), Map.entry("inferenceTestedAt", testedAt),
                Map.entry("allowFallback", row != null && row.allowFallback()));
        }).toList();
    }

    private record InferenceStatus(String state, String model, String testedAt) {}

    public boolean recordInferenceStatus(UUID ownerId, String providerId, String model, String encryptedApiKey, String state) {
        catalog(providerId);
        if (!List.of("verified", "unavailable", "rate_limited", "billing_blocked").contains(state)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported inference status");
        }
        int changed = jdbc.update("INSERT INTO user_ai_provider_inference_status(owner_id,provider,inference_state,tested_model,tested_at) "
                + "SELECT owner_id,provider,?,?,now() FROM user_ai_provider WHERE owner_id=? AND provider=? "
                + "AND encrypted_api_key=? "
                + "ON CONFLICT(owner_id,provider) DO UPDATE SET inference_state=EXCLUDED.inference_state,"
                + "tested_model=EXCLUDED.tested_model,tested_at=EXCLUDED.tested_at",
            state, model, ownerId, providerId.toLowerCase(java.util.Locale.ROOT), encryptedApiKey);
        return changed > 0;
    }

    public void clearInferenceStatus(UUID ownerId, String providerId) {
        catalog(providerId);
        jdbc.update("DELETE FROM user_ai_provider_inference_status WHERE owner_id=? AND provider=?",
            ownerId, providerId.toLowerCase(java.util.Locale.ROOT));
    }

    public void save(UUID ownerId, String providerId, String apiKey, String model) {
        Provider provider = catalog(providerId);
        if (apiKey == null || apiKey.isBlank() || apiKey.length() > 4096) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid provider API key");
        String requestedModel = model == null || model.isBlank() ? null : model.trim();
        if (requestedModel != null) validateModel(requestedModel);
        List<String> availableModels = discoverModels(provider, apiKey.trim());
        if (availableModels.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The provider returned no models for this credential; the key was not saved");
        }
        String selectedModel = requestedModel == null
            ? (availableModels.contains(provider.defaultModel()) ? provider.defaultModel() : availableModels.getFirst())
            : requestedModel;
        if (!availableModels.contains(selectedModel)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected model is not available for this credential; choose a model returned by discovery");
        }
        String encrypted = cipher.encrypt(ownerId, provider.id(), apiKey.trim());
        // Invalidate earlier verification before changing the credential so a partial write cannot
        // leave a stale "verified" badge attached to a rotated key.
        jdbc.update("DELETE FROM user_ai_provider_inference_status WHERE owner_id=? AND provider=?", ownerId, provider.id());
        jdbc.update("INSERT INTO user_ai_provider(owner_id,provider,encrypted_api_key,model,active) VALUES (?,?,?,?,FALSE) ON CONFLICT(owner_id,provider) DO UPDATE SET encrypted_api_key=EXCLUDED.encrypted_api_key,model=EXCLUDED.model,allow_fallback=FALSE,updated_at=now()",
            ownerId, provider.id(), encrypted, selectedModel);
    }

    @Transactional
    public void activate(UUID ownerId, String providerId, boolean active) {
        Provider provider = catalog(providerId);
        // Serialize switches for one account before changing the active row. The partial unique
        // index is a final invariant guard, but without this lock concurrent tabs can race the
        // deactivate/activate statements and one request can fail with a uniqueness violation.
        jdbc.queryForList("SELECT id FROM app_user WHERE id=? FOR UPDATE", UUID.class, ownerId);
        int found = jdbc.queryForObject("SELECT COUNT(*) FROM user_ai_provider WHERE owner_id=? AND provider=?", Integer.class, ownerId, provider.id());
        if (found == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Configure this provider before activating it");
        if (active) jdbc.update("UPDATE user_ai_provider SET active=FALSE,updated_at=now() WHERE owner_id=?", ownerId);
        jdbc.update("UPDATE user_ai_provider SET active=?,updated_at=now() WHERE owner_id=? AND provider=?", active, ownerId, provider.id());
    }

    public void setFallbackAllowed(UUID ownerId, String providerId, boolean allowed) {
        catalog(providerId);
        if (!providerId.equalsIgnoreCase("groq") && !providerId.equalsIgnoreCase("gemini") && !providerId.equalsIgnoreCase("openrouter")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Fallback consent is currently supported only for Groq, Gemini, and metadata-verified OpenRouter models");
        }
        int changed = jdbc.update("UPDATE user_ai_provider SET allow_fallback=?,updated_at=now() WHERE owner_id=? AND provider=?",
            allowed, ownerId, providerId.toLowerCase(java.util.Locale.ROOT));
        if (changed == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Configure this provider before changing fallback consent");
    }

    public void delete(UUID ownerId, String providerId) {
        Provider provider = catalog(providerId);
        jdbc.update("DELETE FROM user_ai_provider WHERE owner_id=? AND provider=?", ownerId, provider.id());
    }

    public List<String> discoverModels(UUID ownerId, String providerId) {
        Provider provider = catalog(providerId);
        String apiKey = getApiKey(ownerId, provider.id());
        if (apiKey == null || apiKey.isBlank()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Configure this provider before testing its connection");
        return discoverModels(provider, apiKey);
    }

    /**
     * OpenRouter is an eligible fallback only when its own current catalog explicitly
     * reports zero prompt, completion, and per-request prices for this exact model. Fail closed on
     * missing, malformed, ambiguous, or unavailable metadata.
     */
    public boolean isVerifiedZeroPriceOpenRouterModel(String model) {
        try {
            JsonNode catalog = http.get().uri("https://openrouter.ai/api/v1/models").retrieve().body(JsonNode.class);
            return openRouterModelHasZeroTextPricing(catalog, model);
        } catch (Exception ignored) {
            return false;
        }
    }

    static boolean openRouterModelHasZeroTextPricing(JsonNode catalog, String model) {
        if (catalog == null || model == null || model.isBlank() || !catalog.path("data").isArray()) return false;
        JsonNode match = null;
        for (JsonNode entry : catalog.path("data")) {
            if (!model.equals(entry.path("id").asText(null))) continue;
            if (match != null) return false; // Duplicate IDs make the metadata ambiguous.
            match = entry;
        }
        if (match == null) return false;
        JsonNode pricing = match.path("pricing");
        return isExactNumericZero(pricing.get("prompt"))
            && isExactNumericZero(pricing.get("completion"))
            && isExactNumericZero(pricing.get("request"));
    }

    private static boolean isExactNumericZero(JsonNode price) {
        if (price == null || (!price.isTextual() && !price.isNumber())) return false;
        String raw = price.asText();
        if (!raw.matches("(?:0|[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?)")) return false;
        try { return new BigDecimal(raw).compareTo(BigDecimal.ZERO) == 0; }
        catch (NumberFormatException ignored) { return false; }
    }

    private List<String> discoverModels(Provider provider, String apiKey) {
        try {
            JsonNode result;
            if (provider.family().equals("gemini")) {
                result = http.get().uri(provider.baseUrl() + provider.modelsPath()).header("x-goog-api-key", apiKey).retrieve().body(JsonNode.class);
                return geminiChatModelIds(result);
            }
            RestClient.RequestHeadersSpec<?> request = http.get().uri(provider.baseUrl() + provider.modelsPath());
            if (provider.family().equals("anthropic")) {
                result = request.header("x-api-key", apiKey).header("anthropic-version", "2023-06-01").retrieve().body(JsonNode.class);
            } else {
                result = request.header(HttpHeaders.AUTHORIZATION, "Bearer " + apiKey).retrieve().body(JsonNode.class);
            }
            return values(result, "data", "id");
        } catch (Exception exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Provider connection failed. Check the key and try again.");
        }
    }

    public String activeModel(UUID ownerId) {
        List<String> models = jdbc.query("SELECT model FROM user_ai_provider WHERE owner_id=? AND active=TRUE", (rs, row) -> rs.getString(1), ownerId);
        if (models.isEmpty()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Configure and activate an AI provider in AI Providers & API Keys");
        return models.getFirst();
    }

    public Map<String, Object> status(UUID ownerId) {
        return list(ownerId).stream().filter(provider -> Boolean.TRUE.equals(provider.get("active"))).findFirst()
            .orElseGet(() -> Map.of("configured", false, "credentialState", "missing", "selectionState", "inactive", "inferenceState", "untested"));
    }

    public void selectModel(UUID ownerId, String providerId, String model) {
        Provider provider = catalog(providerId);
        if (model == null || model.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select a valid model");
        String selectedModel = model.trim();
        validateModel(selectedModel);
        String apiKey = getApiKey(ownerId, provider.id());
        if (apiKey == null || apiKey.isBlank()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Configure this provider before selecting a model");
        List<String> availableModels = discoverModels(provider, apiKey);
        if (!availableModels.contains(selectedModel)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selected model is not available for this credential; choose a model returned by discovery");
        }
        int changed = jdbc.update("UPDATE user_ai_provider SET allow_fallback=CASE WHEN model IS DISTINCT FROM ? THEN FALSE ELSE allow_fallback END,model=?,updated_at=now() WHERE owner_id=? AND provider=?",
            selectedModel, selectedModel, ownerId, provider.id());
        if (changed == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Configure this provider before selecting a model");
        // A prior inference result describes its tested model only. Clear it on selection so
        // status cannot imply the newly selected model was tested or failed the same way.
        jdbc.update("DELETE FROM user_ai_provider_inference_status WHERE owner_id=? AND provider=?", ownerId, provider.id());
    }

    public StoredProvider activeProvider(UUID ownerId) {
        return jdbc.query("SELECT provider,model,active,encrypted_api_key,allow_fallback FROM user_ai_provider WHERE owner_id=? AND active=TRUE",
            rs -> rs.next() ? new StoredProvider(rs.getString(1), rs.getString(2), rs.getBoolean(3), rs.getString(4), rs.getBoolean(5)) : null, ownerId);
    }

    /** Returns only this account's stored provider configurations; callers must still respect activation policy. */
    public List<StoredProvider> configuredProviders(UUID ownerId) {
        return jdbc.query("SELECT provider,model,active,encrypted_api_key,allow_fallback FROM user_ai_provider WHERE owner_id=?",
            (rs, row) -> new StoredProvider(rs.getString("provider"), rs.getString("model"),
                rs.getBoolean("active"), rs.getString("encrypted_api_key"), rs.getBoolean("allow_fallback")), ownerId);
    }

    public String decrypt(StoredProvider provider, UUID ownerId) {
        return cipher.decrypt(ownerId, provider.provider(), provider.encryptedApiKey());
    }

    public Provider catalog(String providerId) {
        return CATALOG.stream().filter(provider -> provider.id().equalsIgnoreCase(providerId)).findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported provider"));
    }

    private String getApiKey(UUID ownerId, String providerId) {
        String canonicalProviderId = catalog(providerId).id();
        return jdbc.query("SELECT encrypted_api_key FROM user_ai_provider WHERE owner_id=? AND provider=?",
            rs -> rs.next() ? cipher.decrypt(ownerId, canonicalProviderId, rs.getString(1)) : null, ownerId, canonicalProviderId);
    }

    private static List<String> values(JsonNode root, String arrayName, String valueName) {
        if (root == null || !root.path(arrayName).isArray()) return List.of();
        List<String> values = new java.util.ArrayList<>();
        root.path(arrayName).forEach(item -> { String value = item.path(valueName).asText(""); if (!value.isBlank() && values.size() < 100) values.add(value); });
        return List.copyOf(values);
    }

    static List<String> geminiChatModelIds(JsonNode root) {
        if (root == null || !root.path("models").isArray()) return List.of();
        java.util.LinkedHashSet<String> ids = new java.util.LinkedHashSet<>();
        root.path("models").forEach(item -> {
            JsonNode methods = item.path("supportedGenerationMethods");
            if (!methods.isArray()) return;
            boolean supportsChatGeneration = false;
            for (JsonNode method : methods) {
                if ("generateContent".equals(method.asText())) {
                    supportsChatGeneration = true;
                    break;
                }
            }
            if (!supportsChatGeneration) return;
            String id = item.path("name").asText("");
            if (id.startsWith("models/")) id = id.substring("models/".length());
            if (!id.isBlank() && id.length() <= 160 && ids.size() < 100) ids.add(id);
        });
        return List.copyOf(ids);
    }

    private static void validateModel(String model) {
        if (model.isBlank() || model.length() > 160 || model.codePoints().anyMatch(Character::isISOControl)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid model name");
        }
    }
}
