package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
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

@WebMvcTest(SessionHistoryController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class SessionHistoryControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean SessionHistoryService history;

    @Test
    void historyRequiresAuthentication() throws Exception {
        mvc.perform(get("/api/sessions/history")).andExpect(status().isUnauthorized());
        verifyNoInteractions(history);
    }

    @Test
    void cursorAndOwnerArePassedFromTheRequestAndJwtSubject() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID cursorId = UUID.randomUUID();
        Instant cursorAt = Instant.parse("2026-12-20T10:00:00Z");
        var auth = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        when(history.list(eq(owner), eq(cursorAt), eq(cursorId), eq(50)))
            .thenReturn(new SessionHistoryService.HistoryPage(List.of(), false, null));

        mvc.perform(get("/api/sessions/history")
                .param("beforeCreatedAt", cursorAt.toString()).param("beforeId", cursorId.toString()).param("limit", "50")
                .with(auth))
            .andExpect(status().isOk()).andExpect(jsonPath("$.hasMore").value(false));

        verify(history).list(eq(owner), eq(cursorAt), eq(cursorId), eq(50));
    }

    @Test
    void malformedCursorPairsAreRejectedBeforeServiceAccess() throws Exception {
        UUID owner = UUID.randomUUID();
        var auth = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));

        mvc.perform(get("/api/sessions/history").param("beforeId", UUID.randomUUID().toString()).with(auth))
            .andExpect(status().isBadRequest());
        mvc.perform(get("/api/sessions/history").param("beforeCreatedAt", "not-a-time").param("beforeId", UUID.randomUUID().toString()).with(auth))
            .andExpect(status().isBadRequest());
        verifyNoInteractions(history);
    }
}
