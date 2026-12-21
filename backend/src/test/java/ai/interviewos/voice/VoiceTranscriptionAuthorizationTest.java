package ai.interviewos.voice;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.mockito.Mockito.verifyNoInteractions;

import java.util.UUID;

import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(VoiceTranscriptionController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class VoiceTranscriptionAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean VoiceTranscriptionService transcriptions;

    @Test
    void requiresAuthentication() throws Exception {
        mvc.perform(multipart("/api/voice/sessions/{sessionId}/transcription", UUID.randomUUID())
                .file(new MockMultipartFile("audio", "voice.webm", "audio/webm", new byte[]{1})))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void derivesOwnerOnlyFromAuthenticatedJwt() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID session = UUID.randomUUID();
        when(transcriptions.transcribe(org.mockito.ArgumentMatchers.eq(owner), org.mockito.ArgumentMatchers.eq(session), org.mockito.ArgumentMatchers.any()))
            .thenReturn(new VoiceTranscriptionService.Transcript("hello", "groq", "whisper-large-v3-turbo"));
        mvc.perform(multipart("/api/voice/sessions/{sessionId}/transcription", session)
                .file(new MockMultipartFile("audio", "voice.webm", "audio/webm", new byte[]{1}))
                .with(jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());
        verify(transcriptions).transcribe(org.mockito.ArgumentMatchers.eq(owner), org.mockito.ArgumentMatchers.eq(session), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void rejectsAuthenticatedPrincipalWithMalformedOwnerSubjectBeforeCallingTranscriptionService() throws Exception {
        mvc.perform(multipart("/api/voice/sessions/{sessionId}/transcription", UUID.randomUUID())
                .file(new MockMultipartFile("audio", "voice.webm", "audio/webm", new byte[]{1}))
                .with(jwt().jwt(token -> token.subject("not-a-user-id").claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isUnauthorized());
        verifyNoInteractions(transcriptions);
    }

    @Test
    void rejectsAuthenticatedPrincipalsWithoutUserOrAdminRole() throws Exception {
        mvc.perform(multipart("/api/voice/sessions/{sessionId}/transcription", UUID.randomUUID())
                .file(new MockMultipartFile("audio", "voice.webm", "audio/webm", new byte[]{1}))
                .with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))))
            .andExpect(status().isForbidden());
        verifyNoInteractions(transcriptions);
    }
}
