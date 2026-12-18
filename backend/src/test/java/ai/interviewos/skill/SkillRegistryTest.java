package ai.interviewos.skill;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.HashSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import ai.interviewos.ai.AiRuntimeService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class SkillRegistryTest {
    private SkillRegistry registry;
    private AiRuntimeService ai;

    @BeforeEach
    void setUp() {
        ai = mock(AiRuntimeService.class);
        registry = new SkillRegistry(ai);
    }

    @Test
    void discoversAllUniqueSkillManifests() {
        var skills = registry.list();

        assertEquals(50, skills.size());
        assertEquals(50, new HashSet<>(skills.stream().map(skill -> skill.get("id")).toList()).size());
        assertTrue(skills.stream().allMatch(skill -> !skill.get("name").isBlank()));
    }

    @Test
    void refusesToFakeResultsWhenNoProviderIsConfigured() {
        UUID owner = UUID.randomUUID();
        when(ai.generate(eq(owner), any(), any())).thenThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Configure an AI provider"));
        var exception = assertThrows(ResponseStatusException.class, () -> registry.execute(owner, "01-supervisor-agent", "candidate answer"));

        assertEquals(503, exception.getStatusCode().value());
    }

    @Test
    void executesTheSelectedSkillThroughTheAuthenticatedUsersAiProvider() {
        UUID owner = UUID.randomUUID();
        when(ai.generate(eq(owner), any(), eq("candidate answer"))).thenReturn("grounded result");

        Map<String, String> result = registry.execute(owner, "01-supervisor-agent", "candidate answer");

        assertEquals("01-supervisor-agent", result.get("skillId"));
        assertEquals("grounded result", result.get("result"));
        verify(ai).generate(eq(owner), contains("Supervisor Agent"), eq("candidate answer"));
    }

    @Test
    void everyCatalogSkillHasDistinctInstructionsAndRoutesThroughRuntime() {
        UUID owner = UUID.randomUUID();
        List<String> prompts = new ArrayList<>();
        when(ai.generate(eq(owner), any(), eq("scenario"))).thenAnswer(invocation -> {
            prompts.add(invocation.getArgument(1));
            return "skill output";
        });

        var skills = registry.list();
        for (var skill : skills) {
            assertEquals(skill.get("id"), registry.execute(owner, skill.get("id"), "scenario").get("skillId"));
        }

        assertEquals(50, skills.size());
        assertEquals(50, new HashSet<>(prompts).size(), "each catalog entry must route a distinct skill instruction");
        verify(ai, org.mockito.Mockito.times(50)).generate(eq(owner), any(), eq("scenario"));
    }

    @Test
    void validatesSkillInputSizeAndRejectsUnknownSkillIds() {
        UUID owner = UUID.randomUUID();
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> registry.execute(owner, "01-supervisor-agent", " ")).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> registry.execute(owner, "01-supervisor-agent", "x".repeat(20_001))).getStatusCode().value());
        assertEquals(404, assertThrows(ResponseStatusException.class,
            () -> registry.execute(owner, "missing-skill", "candidate answer")).getStatusCode().value());
    }
}
