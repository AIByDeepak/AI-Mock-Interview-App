package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class LearningPlanServiceTest {
    @Test
    void missingPlanReturnsNonPersistentDefaultsForTheRequestedOwner() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForList(anyString(), eq(owner))).thenReturn(List.of());

        var result = new LearningPlanService(jdbc, new ObjectMapper()).read(owner);

        assertEquals(new LearningPlanService.LearningPlan(1, 3, "balanced", "", List.of(), null), result);
        verify(jdbc).queryForList(anyString(), eq(owner));
    }

    @Test
    void saveIsOwnerScopedAndPersistsOnlyBoundedPreferencesAndTopics() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForList(anyString(), eq(owner))).thenReturn(List.of());
        var request = new LearningPlanService.LearningPlanRequest(2, 5, "coding", " Backend Engineer ", List.of(" DSA ", "dsa", "System Design"));

        new LearningPlanService(jdbc, new ObjectMapper()).save(owner, request);

        verify(jdbc).update(anyString(), eq(owner), eq(2), eq(5), eq("coding"), eq("Backend Engineer"), eq("[\"DSA\",\"System Design\"]"));
        verify(jdbc).queryForList(anyString(), eq(owner));
    }

    @Test
    void invalidTargetsRoleAndTopicBoundsAreRejectedBeforeDatabaseAccess() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        LearningPlanService service = new LearningPlanService(jdbc, new ObjectMapper());

        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(),
            new LearningPlanService.LearningPlanRequest(0, 5, "coding", "Engineer", List.of())));
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(),
            new LearningPlanService.LearningPlanRequest(1, 11, "coding", "Engineer", List.of())));
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(),
            new LearningPlanService.LearningPlanRequest(1, 5, "send-resume", "Engineer", List.of())));
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(),
            new LearningPlanService.LearningPlanRequest(1, 5, "coding", "Engineer", List.of("x".repeat(81)))));
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(),
            new LearningPlanService.LearningPlanRequest(1, 5, "coding", "x".repeat(101), List.of())));
        verifyNoInteractions(jdbc);
    }
}
