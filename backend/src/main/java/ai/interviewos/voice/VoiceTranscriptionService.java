package ai.interviewos.voice;

import java.io.IOException;
import java.util.Locale;
import java.util.UUID;

import ai.interviewos.ai.AiProviderService;
import ai.interviewos.ai.AiRequestQuotaService;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class VoiceTranscriptionService {
    static final long MAX_AUDIO_BYTES = 25L * 1024 * 1024;
    static final int MAX_TRANSCRIPT_CHARS = 12_000;
    private static final String OPENAI_URL = "https://api.openai.com/v1/audio/transcriptions";
    private static final String GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
    private final JdbcTemplate jdbc;
    private final AiProviderService providers;
    private final AiRequestQuotaService quota;
    private final RestClient http;

    public VoiceTranscriptionService(JdbcTemplate jdbc, AiProviderService providers,
                                     AiRequestQuotaService quota, RestClient.Builder builder) {
        this.jdbc = jdbc;
        this.providers = providers;
        this.quota = quota;
        this.http = builder.build();
    }

    public record Transcript(String text, String provider, String model) {}

    public Transcript transcribe(UUID ownerId, UUID sessionId, MultipartFile audio) {
        Integer owned = jdbc.queryForObject("SELECT COUNT(*) FROM interview_session WHERE id=? AND owner_id=?",
            Integer.class, sessionId, ownerId);
        if (owned == null || owned == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Interview session not found");
        validateAudio(audio);
        byte[] audioBytes = readAudioWithinLimit(audio);

        AiProviderService.StoredProvider active = providers.activeProvider(ownerId);
        if (active == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Configure and activate OpenAI or Groq for cloud transcription");
        String endpoint;
        String model;
        if ("openai".equals(active.provider())) {
            endpoint = OPENAI_URL;
            model = "gpt-4o-mini-transcribe";
        } else if ("groq".equals(active.provider())) {
            endpoint = GROQ_URL;
            model = "whisper-large-v3-turbo";
        } else {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Cloud transcription is currently supported for OpenAI and Groq credentials only");
        }
        String key = providers.decrypt(active, ownerId);
        quota.reserve(ownerId);
        try {
            ByteArrayResource resource = new ByteArrayResource(audioBytes) {
                @Override public String getFilename() { return safeFilename(audio.getOriginalFilename()); }
            };
            MultiValueMap<String, Object> parts = new LinkedMultiValueMap<>();
            HttpHeaders fileHeaders = new HttpHeaders();
            fileHeaders.setContentType(resolveMediaType(audio));
            parts.add("file", new HttpEntity<>(resource, fileHeaders));
            parts.add("model", model);
            parts.add("response_format", "json");
            JsonNode result = http.post().uri(endpoint)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + key)
                .body(parts)
                .retrieve().body(JsonNode.class);
            String transcript = result == null ? "" : result.path("text").asText("").trim();
            if (transcript.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Transcription provider returned no transcript");
            if (transcript.length() > MAX_TRANSCRIPT_CHARS) transcript = transcript.substring(0, MAX_TRANSCRIPT_CHARS);
            return new Transcript(transcript, active.provider(), model);
        } catch (ResponseStatusException error) {
            throw error;
        } catch (Exception error) {
            // Never include provider exception details: they may contain credentials or user audio metadata.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Cloud transcription failed. Try again or use browser speech input.");
        }
    }

    private static void validateAudio(MultipartFile audio) {
        if (audio == null || audio.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose an audio recording first");
        if (audio.getSize() > MAX_AUDIO_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Audio must be 25 MB or smaller");
        String filename = audio.getOriginalFilename() == null ? "" : audio.getOriginalFilename().toLowerCase(Locale.ROOT);
        String extension = filename.contains(".") ? filename.substring(filename.lastIndexOf('.') + 1) : "";
        if (!java.util.Set.of("wav", "mp3", "m4a", "mp4", "mpeg", "mpga", "webm").contains(extension)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Use a WAV, MP3, M4A, MP4, MPEG, or WebM audio file");
        }
        String contentType = audio.getContentType();
        if (contentType != null && !(contentType.startsWith("audio/") || contentType.equals("video/mp4") || contentType.equals(MediaType.APPLICATION_OCTET_STREAM_VALUE))) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "The selected file is not a supported audio format");
        }
    }

    /** Enforce the upload limit against the actual stream, even if multipart metadata lies. */
    private static byte[] readAudioWithinLimit(MultipartFile audio) {
        try (var input = audio.getInputStream()) {
            byte[] bytes = input.readNBytes((int) MAX_AUDIO_BYTES + 1);
            if (bytes.length > MAX_AUDIO_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Audio must be 25 MB or smaller");
            }
            if (bytes.length == 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose an audio recording first");
            }
            return bytes;
        } catch (IOException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Could not read the audio upload. Upload it again.");
        }
    }

    private static MediaType resolveMediaType(MultipartFile audio) {
        try { return audio.getContentType() == null ? MediaType.APPLICATION_OCTET_STREAM : MediaType.parseMediaType(audio.getContentType()); }
        catch (Exception ignored) { return MediaType.APPLICATION_OCTET_STREAM; }
    }

    private static String safeFilename(String filename) {
        if (filename == null || filename.isBlank()) return "recording.webm";
        String leaf = filename.replace('\\', '/');
        leaf = leaf.substring(leaf.lastIndexOf('/') + 1).replaceAll("[^A-Za-z0-9._-]", "_");
        return leaf.length() > 120 ? leaf.substring(leaf.length() - 120) : leaf;
    }
}
