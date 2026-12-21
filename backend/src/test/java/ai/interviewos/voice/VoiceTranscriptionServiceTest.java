package ai.interviewos.voice;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.UUID;

import ai.interviewos.ai.AiProviderService;
import ai.interviewos.ai.AiRequestQuotaService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

class VoiceTranscriptionServiceTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AiProviderService providers = mock(AiProviderService.class);
    private final AiRequestQuotaService quota = mock(AiRequestQuotaService.class);
    private final RestClient.Builder builder = RestClient.builder();
    private MockRestServiceServer server;
    private VoiceTranscriptionService service;
    private final UUID ownerId = UUID.randomUUID();
    private final UUID sessionId = UUID.randomUUID();

    @BeforeEach
    void setup() {
        server = MockRestServiceServer.bindTo(builder).build();
        service = new VoiceTranscriptionService(jdbc, providers, quota, builder);
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(sessionId), eq(ownerId))).thenReturn(1);
    }

    @Test
    void refusesSessionOwnedByAnotherUserBeforeProviderOrQuota() {
        when(jdbc.queryForObject(anyString(), eq(Integer.class), eq(sessionId), eq(ownerId))).thenReturn(0);
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, audio("hello.webm", "audio/webm", new byte[]{1})));
        assertEquals(404, error.getStatusCode().value());
        verifyNoInteractions(providers, quota);
    }

    @Test
    void rejectsProviderWithoutSupportedTranscriptionApi() {
        when(providers.activeProvider(ownerId)).thenReturn(new AiProviderService.StoredProvider("gemini", "gemini-flash", true, "cipher"));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, audio("hello.webm", "audio/webm", new byte[]{1})));
        assertEquals(422, error.getStatusCode().value());
        verifyNoInteractions(quota);
    }

    @Test
    void rejectsAudioAbove25MiBBeforeQuotaOrProviderCall() {
        MultipartFile oversized = mock(MultipartFile.class);
        when(oversized.isEmpty()).thenReturn(false);
        when(oversized.getSize()).thenReturn(VoiceTranscriptionService.MAX_AUDIO_BYTES + 1);
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, oversized));
        assertEquals(413, error.getStatusCode().value());
        verifyNoInteractions(providers, quota);
    }

    @Test
    void rejectsAudioStreamAboveLimitEvenWhenMultipartSizeUnderReportsIt() throws Exception {
        MultipartFile underReported = mock(MultipartFile.class);
        when(underReported.isEmpty()).thenReturn(false);
        when(underReported.getSize()).thenReturn(1L);
        when(underReported.getOriginalFilename()).thenReturn("answer.webm");
        when(underReported.getContentType()).thenReturn("audio/webm");
        when(underReported.getInputStream()).thenReturn(
            new ByteArrayInputStream(new byte[(int) VoiceTranscriptionService.MAX_AUDIO_BYTES + 1]));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, underReported));

        assertEquals(413, error.getStatusCode().value());
        verifyNoInteractions(providers, quota);
        server.verify();
    }

    @Test
    void unreadableAudioDoesNotConsumeProviderQuota() throws Exception {
        MultipartFile unreadable = mock(MultipartFile.class);
        when(unreadable.isEmpty()).thenReturn(false);
        when(unreadable.getSize()).thenReturn(10L);
        when(unreadable.getOriginalFilename()).thenReturn("answer.webm");
        when(unreadable.getContentType()).thenReturn("audio/webm");
        when(unreadable.getInputStream()).thenThrow(new IOException("temporary upload read failure"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, unreadable));

        assertEquals(400, error.getStatusCode().value());
        assertFalse(error.getReason().contains("temporary upload read failure"));
        verifyNoInteractions(providers, quota);
        server.verify();
    }

    @Test
    void rejectsEmptyOrUnsupportedAudioBeforeProviderOrQuota() {
        ResponseStatusException empty = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, audio("empty.webm", "audio/webm", new byte[0])));
        assertEquals(400, empty.getStatusCode().value());

        ResponseStatusException extension = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, audio("answer.txt", "text/plain", new byte[]{1})));
        assertEquals(415, extension.getStatusCode().value());

        ResponseStatusException contentType = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, audio("answer.webm", "application/pdf", new byte[]{1})));
        assertEquals(415, contentType.getStatusCode().value());
        verifyNoInteractions(providers, quota);
        server.verify();
    }

    @Test
    void providerFailureIsSanitizedAndQuotaWasReservedBeforeNetworkCall() {
        when(providers.activeProvider(ownerId)).thenReturn(new AiProviderService.StoredProvider("groq", "llama", true, "cipher"));
        when(providers.decrypt(any(), eq(ownerId))).thenReturn("never-return-this-key");
        server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo("https://api.groq.com/openai/v1/audio/transcriptions"))
            .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.method(HttpMethod.POST))
            .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withStatus(HttpStatus.BAD_GATEWAY)
                .body("upstream error contains never-return-this-key and audio text"));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.transcribe(ownerId, sessionId, audio("hello.webm", "audio/webm", new byte[]{1, 2, 3})));
        assertEquals(502, error.getStatusCode().value());
        assertFalse(error.getReason().contains("never-return-this-key"));
        verify(quota).reserve(ownerId);
        server.verify();
    }

    @Test
    void transcribesWithFixedOpenAiEndpointAndBoundsReturnedText() {
        when(providers.activeProvider(ownerId)).thenReturn(new AiProviderService.StoredProvider("openai", "gpt-4o-mini", true, "cipher"));
        when(providers.decrypt(any(), eq(ownerId))).thenReturn("private-key");
        String longText = "x".repeat(VoiceTranscriptionService.MAX_TRANSCRIPT_CHARS + 100);
        server.expect(org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo("https://api.openai.com/v1/audio/transcriptions"))
            .andExpect(org.springframework.test.web.client.match.MockRestRequestMatchers.method(HttpMethod.POST))
            .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess("{\"text\":\"" + longText + "\"}", org.springframework.http.MediaType.APPLICATION_JSON));
        var transcript = service.transcribe(ownerId, sessionId, audio("hello.wav", "audio/wav", new byte[]{1, 2, 3}));
        assertEquals(VoiceTranscriptionService.MAX_TRANSCRIPT_CHARS, transcript.text().length());
        assertEquals("openai", transcript.provider());
        verify(quota).reserve(ownerId);
        server.verify();
    }

    private static MockMultipartFile audio(String name, String type, byte[] bytes) {
        return new MockMultipartFile("audio", name, type, bytes);
    }
}
