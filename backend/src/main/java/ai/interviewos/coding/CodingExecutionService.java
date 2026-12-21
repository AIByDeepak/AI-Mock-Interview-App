package ai.interviewos.coding;

import java.net.URI;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Semaphore;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class CodingExecutionService {
    public static final int MAX_SOURCE_CHARS = 20_000;
    public static final int MAX_STDIN_CHARS = 4_000;
    public static final int MAX_OUTPUT_CHARS = 16_000;
    public static final int CPU_TIME_LIMIT_SECONDS = 2;
    public static final int WALL_TIME_LIMIT_SECONDS = 5;
    public static final int MEMORY_LIMIT_KB = 128_000;
    public static final int STACK_LIMIT_KB = 64_000;
    public static final int MAX_PROCESSES = 16;
    public static final int MAX_FILE_SIZE_KB = 1_024;
    public static final int MAX_CONCURRENT_RUNS = 2;

    private static final Map<String, Language> LANGUAGES = Map.of(
        "javascript", new Language(63, ""), // JavaScript (Node.js)
        "typescript", new Language(74, ""), // TypeScript
        "java", new Language(62, ""),       // Java
        "python", new Language(71, ""),     // Python 3
        "go", new Language(60, ""),         // Go
        "sql", new Language(82, ""),        // SQL (SQLite 3.27.2) in the current Judge0 CE catalog
        "cpp17", new Language(54, "-std=c++17"),
        "cpp20", new Language(105, "-std=c++20")
    );

    private final Judge0Client client;
    private final String endpoint;
    private final String apiKey;
    private final Semaphore runPermits = new Semaphore(MAX_CONCURRENT_RUNS);

    public CodingExecutionService(
        Judge0Client client,
        @Value("${JUDGE0_BASE_URL:}") String endpoint,
        @Value("${JUDGE0_API_KEY:}") String apiKey
    ) {
        this.client = client;
        this.endpoint = endpoint == null ? "" : endpoint.trim();
        this.apiKey = apiKey == null ? "" : apiKey.trim();
    }

    public Map<String, Object> status() {
        return Map.ofEntries(
            Map.entry("available", isConfigured()),
            Map.entry("provider", "Judge0"),
            Map.entry("languages", LANGUAGES.keySet()),
            Map.entry("maxSourceChars", MAX_SOURCE_CHARS),
            Map.entry("maxStdinChars", MAX_STDIN_CHARS),
            Map.entry("cpuTimeLimitSeconds", CPU_TIME_LIMIT_SECONDS),
            Map.entry("wallTimeLimitSeconds", WALL_TIME_LIMIT_SECONDS),
            Map.entry("memoryLimitKb", MEMORY_LIMIT_KB),
            Map.entry("stackLimitKb", STACK_LIMIT_KB),
            Map.entry("maxProcesses", MAX_PROCESSES),
            Map.entry("maxFileSizeKb", MAX_FILE_SIZE_KB),
            Map.entry("networkAccessEnabled", false),
            Map.entry("maxConcurrentRuns", MAX_CONCURRENT_RUNS),
            Map.entry("message", isConfigured() ? "Sandboxed remote execution is available." : "Execution is not configured. The editor and local drafts remain available.")
        );
    }

    public Map<String, Object> execute(UUID ownerId, ExecutionRequest request) {
        // The caller's identity is derived from the authenticated JWT. Executions are
        // stateless and never stored or shared between accounts.
        if (ownerId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        if (!isConfigured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Sandboxed code execution is not configured");
        if (request == null || request.language() == null || !LANGUAGES.containsKey(request.language())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a supported programming language");
        }
        if (request.source() == null || request.source().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Source code is required");
        }
        if (request.source().length() > MAX_SOURCE_CHARS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Source code exceeds the 20000 character limit");
        }
        String stdin = request.stdin() == null ? "" : request.stdin();
        if (stdin.length() > MAX_STDIN_CHARS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Standard input exceeds the 4000 character limit");
        }

        if (!runPermits.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "The remote code runner is at capacity; retry shortly");
        }
        try {
            Language language = LANGUAGES.get(request.language());
            Judge0Client.RunResult result = client.execute(
                endpoint,
                apiKey,
                language.id(),
                language.compilerOptions(),
                Base64.getEncoder().encodeToString(request.source().getBytes(java.nio.charset.StandardCharsets.UTF_8)),
                Base64.getEncoder().encodeToString(stdin.getBytes(java.nio.charset.StandardCharsets.UTF_8)),
                CPU_TIME_LIMIT_SECONDS,
                WALL_TIME_LIMIT_SECONDS
            );
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("status", safe(result.status()));
            response.put("stdout", safeOutput(result.stdout()));
            response.put("stderr", safeOutput(result.stderr()));
            response.put("compileOutput", safeOutput(result.compileOutput()));
            response.put("message", safeOutput(result.message()));
            response.put("exitCode", result.exitCode());
            response.put("completed", result.completed());
            response.put("successful", result.completed() && result.exitCode() != null && result.exitCode() == 0
                && "Accepted".equalsIgnoreCase(result.status()));
            response.put("executedRemotely", true);
            return response;
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            // Do not leak runner URLs, provider response bodies, or credentials.
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "The remote code runner is temporarily unavailable");
        } finally {
            runPermits.release();
        }
    }

    private boolean isConfigured() {
        if (endpoint.isBlank()) return false;
        try {
            URI uri = URI.create(endpoint);
            String scheme = uri.getScheme();
            boolean localHttp = "http".equalsIgnoreCase(scheme) && uri.getHost() != null
                && (uri.getHost().equalsIgnoreCase("localhost") || uri.getHost().equals("127.0.0.1") || uri.getHost().equals("::1"));
            return uri.getHost() != null && !uri.getHost().isBlank() && uri.getUserInfo() == null
                && ("https".equalsIgnoreCase(scheme) || localHttp);
        } catch (IllegalArgumentException exception) {
            return false;
        }
    }

    private static String safeOutput(String value) {
        if (value == null) return "";
        String sanitized = value.replaceAll("[\\p{Cntrl}&&[^\\r\\n\\t]]", "");
        return sanitized.length() <= MAX_OUTPUT_CHARS ? sanitized : sanitized.substring(0, MAX_OUTPUT_CHARS) + "\n[output truncated]";
    }

    private static String safe(String value) {
        if (value == null || value.isBlank()) return "Unknown";
        String sanitized = value.replaceAll("[\\p{Cntrl}&&[^\\r\\n\\t]]", "");
        return sanitized.length() <= 80 ? sanitized : sanitized.substring(0, 80);
    }

    public record ExecutionRequest(String language, String source, String stdin) {}
    private record Language(int id, String compilerOptions) {}
}
