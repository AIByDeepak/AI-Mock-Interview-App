package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

class InterviewStrategyTest {
    private final InterviewStrategy strategy = new InterviewStrategy();

    private static final List<String> MODES = List.of(
        "DSA & Coding", "High-Level Design", "Low-Level Design", "Technical Interview", "Java Interview",
        "Spring Boot Interview", "Backend Engineering", "Frontend Engineering", "Full Stack Engineering", "Microservices",
        "Distributed Systems", "Cloud Engineering", "DevOps", "Kubernetes", "AWS", "SQL & Databases",
        "AI & Machine Learning", "Generative AI", "Agentic AI & RAG", "Hiring Manager", "HR Interview",
        "Behavioral Interview", "Resume-Based Interview", "Job Description-Based Interview", "Company-Specific Interview",
        "Project Deep Dive", "Debugging and Troubleshooting", "Code Review", "Aptitude and Logical Reasoning",
        "Full Multi-Round Interview Loop");

    @Test
    void everyAdvertisedModeHasDistinctSpecificQuestionGuidance() {
        var guidance = MODES.stream().map(strategy::guidance).toList();
        assertEquals(30, guidance.size());
        assertEquals(30, guidance.stream().distinct().count());
        assertFalse(guidance.stream().anyMatch(String::isBlank));
    }

    @Test
    void everyAdvertisedModeHasItsOwnEvaluationRubricInsteadOfTheGenericFallback() {
        var rubrics = MODES.stream().map(strategy::evaluationGuidance).toList();

        assertEquals(30, rubrics.size());
        assertEquals(30, rubrics.stream().distinct().count());
        assertFalse(rubrics.stream().anyMatch(rubric -> rubric.contains("against the stated interview focus")));

        Map<String, String> modeEvidence = Map.ofEntries(
            Map.entry("DSA & Coding", "complexity"),
            Map.entry("Low-Level Design", "domain modeling"),
            Map.entry("Technical Interview", "technical accuracy"),
            Map.entry("Microservices", "service boundaries"),
            Map.entry("Distributed Systems", "failure model"),
            Map.entry("Cloud Engineering", "least-privilege"),
            Map.entry("DevOps", "rollback strategy"),
            Map.entry("Kubernetes", "health probes"),
            Map.entry("AWS", "service selection"),
            Map.entry("SQL & Databases", "query-plan reasoning"),
            Map.entry("AI & Machine Learning", "evaluation design"),
            Map.entry("Generative AI", "factual grounding"),
            Map.entry("Agentic AI & RAG", "prompt-injection handling"),
            Map.entry("Behavioral Interview", "own actions"),
            Map.entry("Resume-Based Interview", "resume-listed"),
            Map.entry("Job Description-Based Interview", "explicit job requirements"),
            Map.entry("Aptitude and Logical Reasoning", "deductions"),
            Map.entry("Full Multi-Round Interview Loop", "each round against its own objective")
        );
        assertEquals(18, modeEvidence.size());
        modeEvidence.forEach((mode, evidence) ->
            assertTrue(strategy.evaluationGuidance(mode).toLowerCase().contains(evidence.toLowerCase()), mode));
    }

    @Test
    void openingAndFollowUpPromptsPreserveModeLanguageAndConversationContext() {
        String opening = strategy.openingPrompt("Java Interview", "Backend Engineer", "Mid-level", "Intermediate", "Hindi");
        String followUp = strategy.followUpPrompt("Java Interview", "Backend Engineer", "Mid-level", "Intermediate", "Hindi", "candidate: I used a concurrent map.");

        assertTrue(opening.contains("Java Interview"));
        assertTrue(opening.contains("Hindi"));
        assertTrue(followUp.contains("concurrent map"));
        assertTrue(followUp.contains("JVM behavior"));
        assertThrows(IllegalArgumentException.class, () -> strategy.guidance("Unknown mode"));
    }

    @Test
    void hrAndHiringManagerPromptsHaveDistinctJobRelevantInterviewResponsibilities() {
        String hr = strategy.guidance("HR Interview").toLowerCase();
        String hiringManager = strategy.guidance("Hiring Manager").toLowerCase();

        assertTrue(hr.contains("people skills"));
        assertTrue(hr.contains("conflict resolution"));
        assertTrue(hr.contains("protected personal traits"));
        assertTrue(hr.contains("inclusive"));

        assertTrue(hiringManager.contains("act as the hiring manager"));
        assertTrue(hiringManager.contains("role-specific decision interview"));
        assertTrue(hiringManager.contains("ownership"));
        assertTrue(hiringManager.contains("measurable outcomes"));
        assertTrue(hiringManager.contains("business impact"));
        assertFalse(hiringManager.contains("work preferences"));
    }

    @Test
    void hrAndHiringManagerHaveDistinctOpeningFollowUpAndEvaluationRubrics() {
        String hrOpening = strategy.openingPrompt("HR Interview", "Backend Engineer", "Mid-level", "Intermediate", "English");
        String managerOpening = strategy.openingPrompt("Hiring Manager", "Backend Engineer", "Mid-level", "Intermediate", "English");
        String hrFollowUp = strategy.followUpPrompt("HR Interview", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I resolved a disagreement.");
        String managerFollowUp = strategy.followUpPrompt("Hiring Manager", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I led a service migration.");
        String hrRubric = strategy.evaluationGuidance("HR Interview").toLowerCase();
        String managerRubric = strategy.evaluationGuidance("Hiring Manager").toLowerCase();

        assertTrue(hrOpening.contains("motivation and communication"));
        assertTrue(managerOpening.contains("ownership and role-relevant decisions"));
        assertTrue(hrFollowUp.contains("conflict resolution"));
        assertTrue(managerFollowUp.contains("measurable outcomes"));
        assertTrue(hrRubric.contains("protected personal traits"));
        assertTrue(hrRubric.contains("uncertainty"));
        assertTrue(managerRubric.contains("measurable outcomes"));
        assertTrue(managerRubric.contains("answers"));
        assertFalse(hrRubric.equals(managerRubric));
    }

    @Test
    void highLevelDesignEvaluationUsesDesignEvidenceAndWorkloadAssumptions() {
        String rubric = strategy.evaluationGuidance("High-Level Design").toLowerCase();

        assertTrue(rubric.contains("requirements clarification"));
        assertTrue(rubric.contains("scale assumptions"));
        assertTrue(rubric.contains("api and data-model fit"));
        assertTrue(rubric.contains("reliability"));
        assertTrue(rubric.contains("workload evidence"));
        assertFalse(rubric.equals(strategy.evaluationGuidance("Technical Interview")));
    }

    @Test
    void companyProjectDebuggingAndReviewModesHaveDistinctGroundedRubrics() {
        assertTrue(strategy.openingPrompt("Company-Specific Interview", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("company-specific motivation"));
        assertTrue(strategy.followUpPrompt("Company-Specific Interview", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I like the products described.").contains("Do not invent internal company facts"));
        assertTrue(strategy.evaluationGuidance("Company-Specific Interview").contains("unstated company facts"));

        assertTrue(strategy.openingPrompt("Project Deep Dive", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("choose one project"));
        assertTrue(strategy.followUpPrompt("Project Deep Dive", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I led the migration.").contains("separate individual work from team outcomes"));
        assertTrue(strategy.evaluationGuidance("Project Deep Dive").contains("attributable contribution"));

        assertTrue(strategy.openingPrompt("Debugging and Troubleshooting", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("bounded, fictional technical symptom"));
        assertTrue(strategy.followUpPrompt("Debugging and Troubleshooting", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I would inspect logs.").contains("what observation would change the hypothesis"));
        assertTrue(strategy.evaluationGuidance("Debugging and Troubleshooting").contains("verification"));

        assertTrue(strategy.openingPrompt("Code Review", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("code explicitly supplied"));
        assertTrue(strategy.followUpPrompt("Code Review", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: This checks a null value.").contains("Do not invent unseen code"));
        assertTrue(strategy.evaluationGuidance("Code Review").contains("concrete code evidence"));
    }

    @Test
    void engineeringModesUseDistinctOpeningsFollowUpsAndEvidenceBasedRubrics() {
        assertTrue(strategy.openingPrompt("Java Interview", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("Java language or collections"));
        assertTrue(strategy.followUpPrompt("Java Interview", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: HashMap is not thread safe.").contains("concurrency, JVM behavior"));
        assertTrue(strategy.evaluationGuidance("Java Interview").contains("Java-specific reasoning"));

        assertTrue(strategy.openingPrompt("Spring Boot Interview", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("Spring Boot application behavior"));
        assertTrue(strategy.followUpPrompt("Spring Boot Interview", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I use constructor injection.").contains("dependency injection"));
        assertTrue(strategy.evaluationGuidance("Spring Boot Interview").contains("unstated project setup"));

        assertTrue(strategy.openingPrompt("Backend Engineering", "Backend Engineer", "Mid-level", "Intermediate", "English").contains("API or service design scenario"));
        assertTrue(strategy.followUpPrompt("Backend Engineering", "Backend Engineer", "Mid-level", "Intermediate", "English", "candidate: I chose idempotent APIs.").contains("failure handling"));
        assertTrue(strategy.evaluationGuidance("Backend Engineering").contains("API contract quality"));

        assertTrue(strategy.openingPrompt("Frontend Engineering", "Frontend Engineer", "Mid-level", "Intermediate", "English").contains("browser-facing user interaction"));
        assertTrue(strategy.followUpPrompt("Frontend Engineering", "Frontend Engineer", "Mid-level", "Intermediate", "English", "candidate: I used optimistic state.").contains("accessibility"));
        assertTrue(strategy.evaluationGuidance("Frontend Engineering").contains("do not infer unseen code"));

        assertTrue(strategy.openingPrompt("Full Stack Engineering", "Full Stack Engineer", "Mid-level", "Intermediate", "English").contains("crosses frontend and backend boundaries"));
        assertTrue(strategy.followUpPrompt("Full Stack Engineering", "Full Stack Engineer", "Mid-level", "Intermediate", "English", "candidate: The API validates input.").contains("user experience"));
        assertTrue(strategy.evaluationGuidance("Full Stack Engineering").contains("end-to-end reasoning"));
    }
}
