package ai.interviewos.api;

import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Canonical language labels accepted by interview sessions and voice controls. */
final class InterviewLanguage {
    private static final Map<String, String> ALIASES = Map.ofEntries(
        Map.entry("english", "English"),
        Map.entry("en", "English"),
        Map.entry("en-us", "English"),
        Map.entry("hindi", "Hindi"),
        Map.entry("hi", "Hindi"),
        Map.entry("hi-in", "Hindi"),
        Map.entry("hinglish", "Hinglish"),
        Map.entry("en-in", "Hinglish")
    );

    private InterviewLanguage() {}

    static String normalize(String language) {
        if (language == null || language.isBlank()) return "English";
        String canonical = ALIASES.get(language.trim().toLowerCase(Locale.ROOT));
        if (canonical == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Choose English, Hindi, or Hinglish for the interview language.");
        }
        return canonical;
    }

    /** Old sessions may contain values written before the language allowlist existed. */
    static String fromStoredValue(String language) {
        try {
            return normalize(language);
        } catch (ResponseStatusException ignored) {
            return "English";
        }
    }
}
