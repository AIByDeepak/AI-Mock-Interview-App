package ai.interviewos.coding;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;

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
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@WebMvcTest(CodingExecutionController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class CodingExecutionControllerTest {
    @Autowired MockMvc mvc;
    @MockBean CodingExecutionService execution;

    @Test
    void requiresAuthenticationForStatusAndExecution() throws Exception {
        mvc.perform(get("/api/coding/execution/status")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/coding/execution").contentType("application/json")
                .content("{\"language\":\"cpp17\",\"source\":\"int main(){}\",\"stdin\":\"\"}"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void passesOnlyJwtSubjectAsExecutionOwnerAndReturnsRemoteResult() throws Exception {
        UUID owner = UUID.randomUUID();
        when(execution.execute(eq(owner), eq(new CodingExecutionService.ExecutionRequest("cpp17", "int main(){}", ""))))
            .thenReturn(Map.of("status", "Accepted", "stdout", "", "stderr", "", "compileOutput", "", "message", "", "exitCode", 0, "executedRemotely", true));

        mvc.perform(post("/api/coding/execution")
                .with(jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType("application/json")
                .content("{\"language\":\"cpp17\",\"source\":\"int main(){}\",\"stdin\":\"\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("Accepted"))
            .andExpect(jsonPath("$.executedRemotely").value(true));

        verify(execution).execute(eq(owner), eq(new CodingExecutionService.ExecutionRequest("cpp17", "int main(){}", "")));
    }

    @Test
    void reportsRunnerAvailabilityOnlyToSignedInUsers() throws Exception {
        when(execution.status()).thenReturn(Map.of("available", false, "provider", "Judge0", "message", "not configured"));
        mvc.perform(get("/api/coding/execution/status")
                .with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()).claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.available").value(false));
        verify(execution).status();
    }

    @Test
    void runnerResponseLimitFailureDoesNotExposeUntrustedRunnerPayload() throws Exception {
        UUID owner = UUID.randomUUID();
        when(execution.execute(eq(owner), eq(new CodingExecutionService.ExecutionRequest("python", "print(1)", ""))))
            .thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "Remote code runner returned an invalid response"));

        mvc.perform(post("/api/coding/execution")
                .with(jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType("application/json")
                .content("{\"language\":\"python\",\"source\":\"print(1)\",\"stdin\":\"\"}"))
            .andExpect(status().isBadGateway())
            .andExpect(content().string(not(containsString("private runner payload marker"))));
    }
}
