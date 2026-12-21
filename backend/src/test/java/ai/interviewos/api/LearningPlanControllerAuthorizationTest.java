package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.UUID;

import ai.interviewos.api.LearningPlanService.LearningPlan;
import ai.interviewos.api.LearningPlanService.LearningPlanRequest;
import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(LearningPlanController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class LearningPlanControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean LearningPlanService plans;

    @Test
    void anonymousReadAndWriteAreDenied() throws Exception {
        mvc.perform(get("/api/learning-plan")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/learning-plan").contentType("application/json")
                .content("{\"dailyTarget\":1,\"weeklyTarget\":3,\"practiceGoal\":\"balanced\",\"targetRole\":\"\",\"completedTopics\":[]}"))
            .andExpect(status().isUnauthorized());
        verifyNoInteractions(plans);
    }

    @Test
    void userReadAndWriteUseOnlyJwtSubjectAsOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        var auth = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        when(plans.read(eq(owner))).thenReturn(new LearningPlan(2, 5, "coding", "Backend Engineer", List.of("DSA"), null));
        when(plans.save(eq(owner), eq(new LearningPlanRequest(2, 5, "coding", "Backend Engineer", List.of("DSA")))))
            .thenReturn(new LearningPlan(2, 5, "coding", "Backend Engineer", List.of("DSA"), null));

        mvc.perform(get("/api/learning-plan").with(auth))
            .andExpect(status().isOk()).andExpect(jsonPath("$.dailyTarget").value(2)).andExpect(jsonPath("$.completedTopics[0]").value("DSA"));
        mvc.perform(put("/api/learning-plan").with(auth).contentType("application/json")
                .content("{\"dailyTarget\":2,\"weeklyTarget\":5,\"practiceGoal\":\"coding\",\"targetRole\":\"Backend Engineer\",\"completedTopics\":[\"DSA\"]}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.weeklyTarget").value(5));

        verify(plans).read(eq(owner));
        verify(plans).save(eq(owner), eq(new LearningPlanRequest(2, 5, "coding", "Backend Engineer", List.of("DSA"))));
    }
}
