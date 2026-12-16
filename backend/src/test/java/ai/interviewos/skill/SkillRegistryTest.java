package ai.interviewos.skill;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

class SkillRegistryTest {
    private SkillRegistry registry;

    @BeforeEach
    void setUp() {
        var beanFactory = new DefaultListableBeanFactory();
        registry = new SkillRegistry(beanFactory.getBeanProvider(org.springframework.ai.chat.client.ChatClient.Builder.class));
        ReflectionTestUtils.setField(registry, "apiKey", "");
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
        var exception = assertThrows(ResponseStatusException.class, () -> registry.execute("interview-coach", "candidate answer"));

        assertEquals(503, exception.getStatusCode().value());
    }
}
