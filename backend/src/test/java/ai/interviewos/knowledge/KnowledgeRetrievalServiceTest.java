package ai.interviewos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.ArrayList;

import org.junit.jupiter.api.Test;

class KnowledgeRetrievalServiceTest {
    private final InterviewKnowledgeService lexical = new InterviewKnowledgeService();
    private final UUID owner = UUID.randomUUID();

    @Test
    void mergesDenseAndLexicalRanksAndKeepsOnlyKnownCitableSourceIds() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        KnowledgeDocumentService documents = mock(KnowledgeDocumentService.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(true, "ready"));
        when(dense.searchIds("idempotent payment retries", 3)).thenReturn(List.of("IO-Q-019", "unknown-point", "IO-Q-001"));
        when(documents.retrieve(owner, "idempotent payment retries", 3)).thenReturn(List.of());
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense, documents);

        KnowledgeRetrievalService.Result result = service.retrieve(owner, "idempotent payment retries", 3);

        assertThat(result.mode()).isEqualTo("hybrid");
        assertThat(result.status()).isEqualTo("available");
        assertThat(result.sources()).extracting(InterviewKnowledgeService.Match::id)
            .contains("IO-Q-001", "IO-Q-019").doesNotContain("unknown-point");
    }

    @Test
    void clearlyLabelsLexicalOnlyWhenDensePrerequisitesAreMissing() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        KnowledgeDocumentService documents = mock(KnowledgeDocumentService.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(false, "embedding_not_configured"));
        when(documents.retrieve(owner, "idempotent payment retries", 3)).thenReturn(List.of());
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense, documents);

        KnowledgeRetrievalService.Result result = service.retrieve(owner, "idempotent payment retries", 3);

        assertThat(result.mode()).isEqualTo("lexical");
        assertThat(result.status()).isEqualTo("embedding_not_configured");
    }

    @Test
    void fallsBackToLexicalAndLabelsDenseRequestFailure() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        KnowledgeDocumentService documents = mock(KnowledgeDocumentService.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(true, "ready"));
        when(dense.searchIds("idempotent payment retries", 3)).thenThrow(new IllegalStateException("internal request details"));
        when(documents.retrieve(owner, "idempotent payment retries", 3)).thenReturn(List.of());
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense, documents);

        KnowledgeRetrievalService.Result result = service.retrieve(owner, "idempotent payment retries", 3);

        assertThat(result.mode()).isEqualTo("lexical_fallback");
        assertThat(result.status()).isEqualTo("dense_search_unavailable");
        assertThat(result.sources()).isNotEmpty();
    }

    @Test
    void reranksMergedCandidatesByQueryTermCoverageInsteadOfDenseOrderAlone() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        KnowledgeDocumentService documents = mock(KnowledgeDocumentService.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(true, "ready"));
        when(dense.searchIds("tenant isolation history", 3)).thenReturn(List.of("IO-Q-012", "IO-Q-004"));
        when(documents.retrieve(owner, "tenant isolation history", 3)).thenReturn(List.of());
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense, documents);

        KnowledgeRetrievalService.Result result = service.retrieve(owner, "tenant isolation history", 3);

        assertThat(result.mode()).isEqualTo("hybrid");
        assertThat(result.sources()).extracting(InterviewKnowledgeService.Match::id).startsWith("IO-Q-004");
    }

    @Test
    void passesAuthenticatedOwnerToPrivateDocumentRetrieverAndIncludesOnlyReturnedOwnerSources() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        KnowledgeDocumentService documents = mock(KnowledgeDocumentService.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(false, "embedding_not_configured"));
        var privateSource = new InterviewKnowledgeService.Match("USER-DOC-abc", "private.txt", "quartz velvet timeline",
            "User-provided private document", "User-owned content", 100);
        when(documents.retrieve(owner, "quartz velvet timeline", 3)).thenReturn(List.of(privateSource));
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense, documents);

        KnowledgeRetrievalService.Result result = service.retrieve(owner, "quartz velvet timeline", 3);

        assertThat(result.mode()).isEqualTo("lexical");
        assertThat(result.sources()).contains(privateSource);
        org.mockito.Mockito.verify(documents).retrieve(owner, "quartz velvet timeline", 3);
    }

    @Test
    void deterministicRerankBreaksEqualScoresBySourceId() {
        InterviewKnowledgeService.Match laterId = new InterviewKnowledgeService.Match(
            "IO-Q-002", "Databases", "tenant isolation", "original", "license", 0);
        InterviewKnowledgeService.Match earlierId = new InterviewKnowledgeService.Match(
            "IO-Q-001", "Databases", "tenant isolation", "original", "license", 0);

        List<InterviewKnowledgeService.Match> ranked = KnowledgeRetrievalService.rerank(
            "tenant isolation", List.of(laterId, earlierId), Map.of("IO-Q-001", 0.5d, "IO-Q-002", 0.5d), 2);

        assertThat(ranked).extracting(InterviewKnowledgeService.Match::id).containsExactly("IO-Q-001", "IO-Q-002");
    }

    @Test
    void normalizedEmptyQueryTermsUseStableSourceIdOrder() {
        InterviewKnowledgeService.Match laterId = new InterviewKnowledgeService.Match(
            "IO-Q-002", "Databases", "tenant isolation", "original", "license", 0);
        InterviewKnowledgeService.Match earlierId = new InterviewKnowledgeService.Match(
            "IO-Q-001", "Databases", "tenant isolation", "original", "license", 0);

        List<InterviewKnowledgeService.Match> ranked = KnowledgeRetrievalService.rerank(
            "C++ !", List.of(laterId, earlierId), Map.of(), 1);

        assertThat(ranked).extracting(InterviewKnowledgeService.Match::id).containsExactly("IO-Q-001");
    }

    @Test
    void curatedFixtureReportsRecallAtFiveForRepresentativeQueries() {
        List<QueryCase> fixture = List.of(
            new QueryCase("payment idempotency key retry", "IO-Q-001"),
            new QueryCase("tenant isolation interview history authorization", "IO-Q-004"),
            new QueryCase("AI retrieval citations grounding", "IO-Q-019"),
            new QueryCase("prompt injection untrusted documents", "IO-Q-020"),
            new QueryCase("cursor pagination stable ordering", "IO-Q-003"),
            new QueryCase("graph shortest path traversal", "IO-Q-016"),
            new QueryCase("behavioral technical disagreement leadership", "IO-Q-017"),
            new QueryCase("bounded downstream provider timeouts circuit breaker", "IO-Q-008")
        );
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        KnowledgeDocumentService documents = mock(KnowledgeDocumentService.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(false, "embedding_not_configured"));
        when(documents.retrieve(org.mockito.ArgumentMatchers.eq(owner),
            org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(5))).thenReturn(List.of());
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense, documents);

        int hitsAtFive = 0;
        List<String> misses = new ArrayList<>();
        for (QueryCase example : fixture) {
            List<String> ids = service.retrieve(owner, example.query(), 5).sources().stream()
                .map(InterviewKnowledgeService.Match::id).toList();
            if (ids.contains(example.expectedSourceId())) hitsAtFive++;
            else misses.add(example.query() + " -> " + ids);
        }

        double recallAtFive = (double) hitsAtFive / fixture.size();
        assertThat(recallAtFive).as("fixture recall@5; misses: %s", misses).isEqualTo(1d);
    }

    private record QueryCase(String query, String expectedSourceId) {}
}
