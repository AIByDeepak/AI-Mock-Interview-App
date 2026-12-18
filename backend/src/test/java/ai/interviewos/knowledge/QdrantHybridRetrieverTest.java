package ai.interviewos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class QdrantHybridRetrieverTest {
    @Test
    void embedsQueryAndRequestsBoundedQdrantSearchReturningSourceIds() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        QdrantHybridRetriever retriever = retriever(builder, "https://qdrant.example", "interviewos", "qdrant-test-token",
            "https://embed.example/v1", "embedding-test-token", "test-embedding-model");
        server.expect(requestTo("https://embed.example/v1/embeddings"))
            .andExpect(header("Authorization", "Bearer embedding-test-token"))
            .andExpect(jsonPath("$.model").value("test-embedding-model"))
            .andExpect(jsonPath("$.input").value("idempotent retries"))
            .andRespond(withSuccess("{\"data\":[{\"embedding\":[0.1,0.2,0.3]}]}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://qdrant.example/collections/interviewos/points/search"))
            .andExpect(header("api-key", "qdrant-test-token"))
            .andExpect(jsonPath("$.vector[0]").value(0.1))
            .andExpect(jsonPath("$.limit").value(2))
            .andExpect(jsonPath("$.with_payload").value(true))
            .andRespond(withSuccess("{\"result\":[{\"score\":0.94,\"payload\":{\"source_id\":\"IO-Q-001\"}},{\"score\":0.8,\"payload\":{\"source_id\":\"IO-Q-019\"}}]}", MediaType.APPLICATION_JSON));

        assertThat(retriever.readiness()).isEqualTo(new QdrantHybridRetriever.Readiness(true, "ready"));
        assertThat(retriever.searchIds("idempotent retries", 2)).containsExactly("IO-Q-001", "IO-Q-019");
        server.verify();
    }

    @Test
    void reportsMissingEmbeddingOrQdrantConfigurationWithoutNetworkRequests() {
        QdrantHybridRetriever missingEmbedding = retriever(RestClient.builder(), "https://qdrant.example", "items", "",
            "", "", "");
        assertThat(missingEmbedding.readiness()).isEqualTo(new QdrantHybridRetriever.Readiness(false, "embedding_not_configured"));

        QdrantHybridRetriever missingQdrant = retriever(RestClient.builder(), "", "", "",
            "https://embed.example", "configured-test-token", "test-embedding-model");
        assertThat(missingQdrant.readiness()).isEqualTo(new QdrantHybridRetriever.Readiness(false, "qdrant_not_configured"));
    }

    @Test
    void rejectsTopKAboveSupportedMaximumBeforeCallingServices() {
        QdrantHybridRetriever retriever = retriever(RestClient.builder(), "https://qdrant.example", "items", "",
            "https://embed.example", "test-token", "test-model");
        assertThatThrownBy(() -> retriever.searchIds("query", InterviewKnowledgeService.MAX_RESULTS + 1))
            .isInstanceOf(IllegalArgumentException.class);
    }

    private static QdrantHybridRetriever retriever(RestClient.Builder builder, String qdrantUrl, String collection,
        String qdrantKey, String embeddingUrl, String embeddingKey, String embeddingModel) {
        return new QdrantHybridRetriever(builder.build(), qdrantUrl, collection, qdrantKey, embeddingUrl, embeddingKey, embeddingModel);
    }
}
