package ai.interviewos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class InterviewKnowledgeServiceTest {
    private final InterviewKnowledgeService service = new InterviewKnowledgeService();

    @Test
    void returnsRankedRelevantOriginalSourcesWithProvenanceAndLicense() {
        var result = service.retrieve("How to make payment retries idempotent?", 3);
        assertThat(result).isNotEmpty();
        assertThat(result.getFirst().id()).isEqualTo("IO-Q-001");
        assertThat(result.getFirst().provenance()).isEqualTo("InterviewOS original content");
        assertThat(result.getFirst().license()).isEqualTo("LicenseRef-InterviewOS-Original");
        assertThat(result).hasSizeLessThanOrEqualTo(3);
    }

    @Test
    void rejectsBlankOversizedAndOutOfRangeQueries() {
        assertThatThrownBy(() -> service.retrieve("  ", 3)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.retrieve("x".repeat(InterviewKnowledgeService.MAX_QUERY_CHARS + 1), 3)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.retrieve("database indexes", 6)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void returnsNoMatchesForUnrelatedSearchWithoutFabricatingSources() {
        assertThat(service.retrieve("volcanic geology lunar tides", 2)).isEmpty();
        assertThat(service.size()).isEqualTo(26);
    }
}
