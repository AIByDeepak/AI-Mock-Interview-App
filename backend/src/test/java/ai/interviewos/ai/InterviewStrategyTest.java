package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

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
}
