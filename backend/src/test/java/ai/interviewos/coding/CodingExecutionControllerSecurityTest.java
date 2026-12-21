package ai.interviewos.coding;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.UUID;

import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(CodingExecutionController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class CodingExecutionControllerSecurityTest {
    @Autowired MockMvc mvc;
    @MockBean CodingExecutionService execution;

    @Test
    void anonymousExecutionIsDeniedBeforeTheRunnerServiceIsCalled() throws Exception {
        mvc.perform(post("/api/coding/execution")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"language\":\"cpp17\",\"source\":\"int main(){}\",\"stdin\":\"\"}"))
            .andExpect(status().isUnauthorized());

        verifyNoInteractions(execution);
    }

    @Test
    void executionOwnerIsDerivedFromJwtSubjectRatherThanRequestData() throws Exception {
        UUID jwtOwner = UUID.randomUUID();
        UUID attackerSuppliedOwner = UUID.randomUUID();
        var request = new CodingExecutionService.ExecutionRequest("cpp17", "int main(){}", "");
        when(execution.execute(eq(jwtOwner), eq(request))).thenReturn(Map.of(
            "status", "Accepted", "stdout", "", "stderr", "", "compileOutput", "", "exitCode", 0,
            "completed", true, "successful", true, "executedRemotely", true));

        mvc.perform(post("/api/coding/execution")
                .with(jwt().jwt(token -> token.subject(jwtOwner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"language\":\"cpp17\",\"source\":\"int main(){}\",\"stdin\":\"\",\"ownerId\":\""
                    + attackerSuppliedOwner + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.executedRemotely").value(true));

        verify(execution).execute(eq(jwtOwner), eq(request));
    }

    @Test
    void authenticatedTokenWithoutApplicationRoleCannotReadStatusOrExecute() throws Exception {
        var authWithoutAppRole = jwt().jwt(token -> token.subject(UUID.randomUUID().toString()));
        mvc.perform(get("/api/coding/execution/status").with(authWithoutAppRole))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/coding/execution").with(authWithoutAppRole)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"language\":\"cpp17\",\"source\":\"int main(){}\",\"stdin\":\"\"}"))
            .andExpect(status().isForbidden());

        verifyNoInteractions(execution);
    }
}
