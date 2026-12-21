package ai.interviewos.voice;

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
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@WebMvcTest(VoiceRoomController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class VoiceRoomControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean LiveKitVoiceTokenService tokens;

    @Test
    void requiresAuthenticationBeforeRequestingRoomToken() throws Exception {
        mvc.perform(post("/api/voice/sessions/{sessionId}/token", UUID.randomUUID()))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsAuthenticatedPrincipalWithInvalidOwnerSubjectBeforeCallingTokenService() throws Exception {
        mvc.perform(post("/api/voice/sessions/{sessionId}/token", UUID.randomUUID())
                .with(jwt().jwt(token -> token.subject("not-a-user-id"))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isUnauthorized());
        verifyNoInteractions(tokens);
    }

    @Test
    void authenticatedPrincipalWithoutUserOrAdminRoleCannotReadVoiceStatusOrRequestToken() throws Exception {
        UUID subject = UUID.randomUUID();
        var roleless = jwt().jwt(token -> token.subject(subject.toString()))
            .authorities(new SimpleGrantedAuthority("ROLE_GUEST"));

        mvc.perform(get("/api/voice/sessions/status").with(roleless))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/voice/sessions/{sessionId}/token", UUID.randomUUID()).with(roleless))
            .andExpect(status().isForbidden());

        verifyNoInteractions(tokens);
    }

    @Test
    void readinessRequiresAuthenticationAndNeverReturnsCredentials() throws Exception {
        mvc.perform(get("/api/voice/sessions/status")).andExpect(status().isUnauthorized());

        UUID owner = UUID.randomUUID();
        when(tokens.readiness()).thenReturn(Map.of(
            "configured", false,
            "status", "not_configured",
            "missingConfiguration", java.util.List.of("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"),
            "invalidConfiguration", java.util.List.of(),
            "message", "Configure the listed LiveKit settings in the backend environment, then restart or redeploy the backend."
        ));
        mvc.perform(get("/api/voice/sessions/status")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.configured").value(false))
            .andExpect(jsonPath("$.status").value("not_configured"))
            .andExpect(jsonPath("$.missingConfiguration[0]").value("LIVEKIT_URL"))
            .andExpect(jsonPath("$.missingConfiguration[1]").value("LIVEKIT_API_KEY"))
            .andExpect(jsonPath("$.missingConfiguration[2]").value("LIVEKIT_API_SECRET"))
            .andExpect(jsonPath("$.message").exists())
            .andExpect(jsonPath("$.apiKey").doesNotExist())
            .andExpect(jsonPath("$.apiSecret").doesNotExist())
            .andExpect(jsonPath("$.participantToken").doesNotExist());
        verify(tokens).readiness();
    }

    @Test
    void configuredReadinessReturnsOnlySanitizedReadyStatus() throws Exception {
        UUID owner = UUID.randomUUID();
        when(tokens.readiness()).thenReturn(Map.of("configured", true, "status", "ready"));
        mvc.perform(get("/api/voice/sessions/status")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.configured").value(true))
            .andExpect(jsonPath("$.status").value("ready"))
            .andExpect(jsonPath("$.apiKey").doesNotExist())
            .andExpect(jsonPath("$.apiSecret").doesNotExist())
            .andExpect(jsonPath("$.participantToken").doesNotExist());
    }

    @Test
    void derivesOwnerFromJwtAndReturnsOnlyTheOwnedSessionTokenResponse() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        when(tokens.issueJoinToken(owner, session)).thenReturn(Map.of(
            "serverUrl", "wss://voice.example.test",
            "roomName", "interviewos-owned-session",
            "participantToken", "signed-short-lived-token",
            "expiresInSeconds", 600
        ));

        mvc.perform(post("/api/voice/sessions/{sessionId}/token", session)
                .with(jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.serverUrl").value("wss://voice.example.test"))
            .andExpect(jsonPath("$.roomName").value("interviewos-owned-session"))
            .andExpect(jsonPath("$.participantToken").value("signed-short-lived-token"))
            .andExpect(jsonPath("$.expiresInSeconds").value(600));

        verify(tokens).issueJoinToken(eq(owner), eq(session));
    }

    @Test
    void preservesNotFoundForForeignSessionsAndUnavailableForMissingConfiguration() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID foreignSession = UUID.randomUUID();
        UUID unconfiguredSession = UUID.randomUUID();
        when(tokens.issueJoinToken(owner, foreignSession))
            .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND, "Interview session not found"));
        when(tokens.issueJoinToken(owner, unconfiguredSession))
            .thenThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "LiveKit voice rooms are not configured"));
        var user = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));

        mvc.perform(post("/api/voice/sessions/{sessionId}/token", foreignSession).with(user))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/voice/sessions/{sessionId}/token", unconfiguredSession).with(user))
            .andExpect(status().isServiceUnavailable());

        verify(tokens).issueJoinToken(owner, foreignSession);
        verify(tokens).issueJoinToken(owner, unconfiguredSession);
    }
}
