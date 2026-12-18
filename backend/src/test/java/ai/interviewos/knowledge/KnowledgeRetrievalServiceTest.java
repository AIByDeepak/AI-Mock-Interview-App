package ai.interviewos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.Test;

class KnowledgeRetrievalServiceTest {
    private final InterviewKnowledgeService lexical = new InterviewKnowledgeService();

    @Test
    void mergesDenseAndLexicalRanksAndKeepsOnlyKnownCitableSourceIds() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(true, "ready"));
        when(dense.searchIds("idempotent payment retries", 3)).thenReturn(List.of("IO-Q-019", "unknown-point", "IO-Q-001"));
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense);

        KnowledgeRetrievalService.Result result = service.retrieve("idempotent payment retries", 3);

        assertThat(result.mode()).isEqualTo("hybrid");
        assertThat(result.status()).isEqualTo("available");
        assertThat(result.sources()).extracting(InterviewKnowledgeService.Match::id)
            .contains("IO-Q-001", "IO-Q-019").doesNotContain("unknown-point");
    }

    @Test
    void clearlyLabelsLexicalOnlyWhenDensePrerequisitesAreMissing() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(false, "embedding_not_configured"));
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense);

        KnowledgeRetrievalService.Result result = service.retrieve("idempotent payment retries", 3);

        assertThat(result.mode()).isEqualTo("lexical");
        assertThat(result.status()).isEqualTo("embedding_not_configured");
    }

    @Test
    void fallsBackToLexicalAndLabelsDenseRequestFailure() {
        QdrantHybridRetriever dense = mock(QdrantHybridRetriever.class);
        when(dense.readiness()).thenReturn(new QdrantHybridRetriever.Readiness(true, "ready"));
        when(dense.searchIds("idempotent payment retries", 3)).thenThrow(new IllegalStateException("internal request details"));
        KnowledgeRetrievalService service = new KnowledgeRetrievalService(lexical, dense);

        KnowledgeRetrievalService.Result result = service.retrieve("idempotent payment retries", 3);

        assertThat(result.mode()).isEqualTo("lexical_fallback");
        assertThat(result.status()).isEqualTo("dense_search_unavailable");
        assertThat(result.sources()).isNotEmpty();
    }
}
