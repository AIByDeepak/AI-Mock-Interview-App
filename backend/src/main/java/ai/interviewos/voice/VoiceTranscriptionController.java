package ai.interviewos.voice;

import java.util.Map;
import java.util.UUID;

import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/voice/sessions")
public class VoiceTranscriptionController {
    private final VoiceTranscriptionService transcriptions;

    public VoiceTranscriptionController(VoiceTranscriptionService transcriptions) {
        this.transcriptions = transcriptions;
    }

    @PostMapping(value = "/{sessionId}/transcription", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> transcribe(@PathVariable UUID sessionId,
                                         @RequestParam("audio") MultipartFile audio,
                                         @AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = UUID.fromString(jwt.getSubject());
        VoiceTranscriptionService.Transcript result = transcriptions.transcribe(ownerId, sessionId, audio);
        return Map.of("text", result.text(), "provider", result.provider(), "model", result.model());
    }
}
