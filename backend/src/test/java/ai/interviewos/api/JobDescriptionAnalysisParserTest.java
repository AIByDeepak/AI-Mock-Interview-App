package ai.interviewos.api;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class JobDescriptionAnalysisParserTest {
    @Test
    void parsesStructuredReportAndPreservesBackwardCompatibleAnalysisText() {
        String response = """
            {"role":"Backend Engineer","seniority":"Senior","requiredSkills":["Java","Java","PostgreSQL"],
             "preferredSkills":["Kubernetes"],"responsibilities":["Build APIs"],"atsKeywords":["distributed systems"],
             "uncertainties":["Salary not stated"]}
            """;
        var parsed = JobDescriptionAnalysisParser.parse(response);
        assertThat(parsed.analysis()).isEqualTo(response.strip());
        assertThat(parsed.role()).isEqualTo("Backend Engineer");
        assertThat(parsed.seniority()).isEqualTo("Senior");
        assertThat(parsed.requiredSkills()).containsExactly("Java", "PostgreSQL");
        assertThat(parsed.preferredSkills()).containsExactly("Kubernetes");
        assertThat(parsed.responsibilities()).containsExactly("Build APIs");
        assertThat(parsed.atsKeywords()).containsExactly("distributed systems");
        assertThat(parsed.uncertainties()).containsExactly("Salary not stated");
    }

    @Test
    void boundsAndSanitizesProviderFieldsAndCapsArrays() {
        String response = "{\"role\":\"R\\u0001\"" + ",\"requiredSkills\":[" +
            java.util.stream.IntStream.range(0, 50).mapToObj(index -> "\"skill-" + index + "\"").collect(java.util.stream.Collectors.joining(",")) + "]}";
        var parsed = JobDescriptionAnalysisParser.parse(response);
        assertThat(parsed.role()).isEqualTo("R");
        assertThat(parsed.requiredSkills()).hasSize(JobDescriptionAnalysisParser.MAX_ITEMS);
        assertThat(JobDescriptionAnalysisParser.parse("x".repeat(30_000)).analysis()).hasSize(JobDescriptionAnalysisParser.MAX_REPORT_CHARS);
    }

    @Test
    void malformedJsonKeepsLegacyReportAndProvidesSafeStructuredFallback() {
        var parsed = JobDescriptionAnalysisParser.parse("Role: Engineer");
        assertThat(parsed.analysis()).isEqualTo("Role: Engineer");
        assertThat(parsed.role()).isEqualTo("Not specified");
        assertThat(parsed.uncertainties()).containsExactly("The provider response was not valid structured JSON; review the report text.");
    }

    @Test
    void parsesOnlyACompleteJsonMarkdownFence() {
        String response = "```json\n{\"role\":\"Platform Engineer\",\"requiredSkills\":[\"Kubernetes\"]}\n```";
        var parsed = JobDescriptionAnalysisParser.parse(response);
        assertThat(parsed.role()).isEqualTo("Platform Engineer");
        assertThat(parsed.requiredSkills()).containsExactly("Kubernetes");

        var wrappedInProse = JobDescriptionAnalysisParser.parse("Here is the report:\n" + response);
        assertThat(wrappedInProse.role()).isEqualTo("Not specified");
    }
}
