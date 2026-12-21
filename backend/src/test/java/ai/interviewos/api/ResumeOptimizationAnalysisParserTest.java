package ai.interviewos.api;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.Test;

class ResumeOptimizationAnalysisParserTest {
    @Test
    void parsesBoundedGroundedSectionsAndPreservesLegacyAnalysis() {
        String json = "{\"evidenceMatches\":[\"Java APIs in experience\",\"Java APIs in experience\"],"
            + "\"gaps\":[\"No PostgreSQL evidence\"],\"uncertainties\":[\"Seniority absent\"],"
            + "\"rewriteSuggestions\":[\"Built Java APIs serving internal users\"]}";
        var parsed = ResumeOptimizationAnalysisParser.parse(json);
        assertThat(parsed.analysis()).isEqualTo(json);
        assertThat(parsed.evidenceMatches()).containsExactly("Java APIs in experience");
        assertThat(parsed.gaps()).containsExactly("No PostgreSQL evidence");
        assertThat(parsed.uncertainties()).containsExactly("Seniority absent");
        assertThat(parsed.rewriteSuggestions()).containsExactly("Built Java APIs serving internal users");
    }

    @Test
    void malformedProviderJsonRemainsReadableAndDoesNotInventStructuredClaims() {
        var parsed = ResumeOptimizationAnalysisParser.parse("Evidence-backed Java experience");
        assertThat(parsed.analysis()).isEqualTo("Evidence-backed Java experience");
        assertThat(parsed.evidenceMatches()).isEmpty();
        assertThat(parsed.gaps()).isEmpty();
        assertThat(parsed.rewriteSuggestions()).isEmpty();
        assertThat(parsed.uncertainties()).isNotEmpty();
    }

    @Test
    void capsUntrustedProviderListsAndFieldLengths() {
        String items = java.util.stream.IntStream.range(0, 50).mapToObj(i -> "\"" + i + "-" + "x".repeat(300) + "\"")
            .collect(java.util.stream.Collectors.joining(","));
        var parsed = ResumeOptimizationAnalysisParser.parse("{\"gaps\":[" + items + "],\"rewriteSuggestions\":[\"a\\u0001b\"]}");
        assertThat(parsed.gaps()).hasSize(ResumeOptimizationAnalysisParser.MAX_ITEMS);
        assertThat(parsed.gaps().get(0)).hasSize(ResumeOptimizationAnalysisParser.MAX_ITEM_CHARS);
        assertThat(parsed.rewriteSuggestions()).containsExactly("ab");
    }

    @Test
    void parsesOnlyACompleteJsonMarkdownFence() {
        String response = "```json\n{\"evidenceMatches\":[\"Java service ownership\"]}\n```";
        var parsed = ResumeOptimizationAnalysisParser.parse(response);
        assertThat(parsed.evidenceMatches()).containsExactly("Java service ownership");

        var wrappedInProse = ResumeOptimizationAnalysisParser.parse("The result is:\n" + response);
        assertThat(wrappedInProse.evidenceMatches()).isEmpty();
    }
}
