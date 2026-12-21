package ai.interviewos.knowledge;

import java.time.Duration;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

/** Optional OpenAI-compatible embeddings + Qdrant dense search. Configuration is server-side only. */
@Service
public class QdrantHybridRetriever {
    public record Readiness(boolean available, String status) {}

    private final RestClient http;
    private final String qdrantUrl;
    private final String collection;
    private final String qdrantApiKey;
    private final String embeddingUrl;
    private final String embeddingApiKey;
    private final String embeddingModel;

    @Autowired
    public QdrantHybridRetriever(RestClient.Builder builder,
        @Value("${knowledge.qdrant.url:}") String qdrantUrl,
        @Value("${knowledge.qdrant.collection:}") String collection,
        @Value("${knowledge.qdrant.api-key:}") String qdrantApiKey,
        @Value("${knowledge.embedding.url:}") String embeddingUrl,
        @Value("${knowledge.embedding.api-key:}") String embeddingApiKey,
        @Value("${knowledge.embedding.model:}") String embeddingModel) {
        SimpleClientHttpRequestFactory timeouts = new SimpleClientHttpRequestFactory() {
            @Override
            protected void prepareConnection(HttpURLConnection connection, String httpMethod) throws IOException {
                super.prepareConnection(connection, httpMethod);
                connection.setInstanceFollowRedirects(false);
            }
        };
        timeouts.setConnectTimeout((int) Duration.ofSeconds(2).toMillis());
        timeouts.setReadTimeout((int) Duration.ofSeconds(4).toMillis());
        // These requests carry server credentials and user queries. Never follow a
        // redirect from a configured service to a different host.
        this.http = builder.clone().requestFactory(timeouts).build();
        this.qdrantUrl = trimSlash(qdrantUrl);
        this.collection = collection == null ? "" : collection.trim();
        this.qdrantApiKey = qdrantApiKey == null ? "" : qdrantApiKey.trim();
        this.embeddingUrl = trimSlash(embeddingUrl);
        this.embeddingApiKey = embeddingApiKey == null ? "" : embeddingApiKey.trim();
        this.embeddingModel = embeddingModel == null ? "" : embeddingModel.trim();
    }

    QdrantHybridRetriever(RestClient http, String qdrantUrl, String collection, String qdrantApiKey,
        String embeddingUrl, String embeddingApiKey, String embeddingModel) {
        this.http = http;
        this.qdrantUrl = trimSlash(qdrantUrl);
        this.collection = collection == null ? "" : collection.trim();
        this.qdrantApiKey = qdrantApiKey == null ? "" : qdrantApiKey.trim();
        this.embeddingUrl = trimSlash(embeddingUrl);
        this.embeddingApiKey = embeddingApiKey == null ? "" : embeddingApiKey.trim();
        this.embeddingModel = embeddingModel == null ? "" : embeddingModel.trim();
    }

    public Readiness readiness() {
        if (!validBaseUrl(embeddingUrl) || embeddingApiKey.isBlank() || embeddingModel.isBlank()) {
            return new Readiness(false, "embedding_not_configured");
        }
        if (!validBaseUrl(qdrantUrl) || !collection.matches("[A-Za-z0-9_.-]{1,128}")) {
            return new Readiness(false, "qdrant_not_configured");
        }
        return new Readiness(true, "ready");
    }

    public List<String> searchIds(String query, int limit) {
        if (limit < 1 || limit > InterviewKnowledgeService.MAX_RESULTS) throw new IllegalArgumentException("Invalid result limit");
        if (query == null || query.isBlank() || query.length() > InterviewKnowledgeService.MAX_QUERY_CHARS) {
            throw new IllegalArgumentException("Invalid knowledge query");
        }
        float[] vector = embed(query);
        String uri = qdrantUrl + "/collections/" + collection + "/points/search";
        RestClient.RequestBodySpec request = http.post().uri(uri).header(HttpHeaders.CONTENT_TYPE, "application/json");
        if (!qdrantApiKey.isBlank()) request.header("api-key", qdrantApiKey);
        JsonNode result = request.body(java.util.Map.of("vector", vector, "limit", limit, "with_payload", true))
            .retrieve().body(JsonNode.class);
        JsonNode points = result == null ? null : result.path("result");
        if (points == null || !points.isArray()) return List.of();
        List<String> ids = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        int maxScannedPoints = limit * 4;
        for (int index = 0; index < points.size() && index < maxScannedPoints && ids.size() < limit; index++) {
            JsonNode point = points.get(index);
            String id = point.path("payload").path("source_id").asText("");
            if (!id.isBlank() && seen.add(id)) ids.add(id);
        }
        return ids;
    }

    private float[] embed(String query) {
        JsonNode response = http.post().uri(embeddingUrl + "/embeddings")
            .header(HttpHeaders.AUTHORIZATION, "Bearer " + embeddingApiKey)
            .header(HttpHeaders.CONTENT_TYPE, "application/json")
            .body(java.util.Map.of("model", embeddingModel, "input", query))
            .retrieve().body(JsonNode.class);
        JsonNode values = response == null ? null : response.path("data").path(0).path("embedding");
        if (values == null || !values.isArray() || values.isEmpty() || values.size() > 4096) {
            throw new IllegalStateException("Embedding service returned an invalid vector");
        }
        float[] vector = new float[values.size()];
        for (int i = 0; i < values.size(); i++) {
            JsonNode item = values.get(i);
            if (!item.isNumber() || !Float.isFinite(item.floatValue())) throw new IllegalStateException("Embedding service returned an invalid vector");
            vector[i] = item.floatValue();
        }
        return vector;
    }

    private static String trimSlash(String value) {
        if (value == null) return "";
        String trimmed = value.trim();
        while (trimmed.endsWith("/")) trimmed = trimmed.substring(0, trimmed.length() - 1);
        return trimmed;
    }

    private static boolean validBaseUrl(String value) {
        if (value == null || value.isBlank()) return false;
        try {
            java.net.URI uri = java.net.URI.create(value);
            String host = uri.getHost();
            boolean loopbackHttp = "http".equalsIgnoreCase(uri.getScheme()) && host != null
                && (host.equalsIgnoreCase("localhost") || host.equals("127.0.0.1") || host.equals("::1"));
            return host != null && uri.getUserInfo() == null && uri.getQuery() == null && uri.getFragment() == null
                && ("https".equalsIgnoreCase(uri.getScheme()) || loopbackHttp);
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }
}
