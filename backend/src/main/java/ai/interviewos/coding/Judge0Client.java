package ai.interviewos.coding;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Thin transport adapter. Submitted source is sent only to the configured remote Judge0 service. */
@Component
public class Judge0Client {
    private static final int MAX_RESPONSE_BYTES = 256 * 1024;
    private final HttpClient http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(2))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
    private final ObjectMapper mapper;

    public Judge0Client(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public RunResult execute(String baseUrl, String apiKey, int languageId, String compilerOptions, String sourceBase64,
                             String stdinBase64, int cpuSeconds, int wallSeconds) throws Exception {
        if (cpuSeconds < 1 || cpuSeconds > CodingExecutionService.CPU_TIME_LIMIT_SECONDS
            || wallSeconds < cpuSeconds || wallSeconds > CodingExecutionService.WALL_TIME_LIMIT_SECONDS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Remote execution time limits are outside the allowed range");
        }
        String url = baseUrl.replaceAll("/+$", "") + "/submissions?base64_encoded=true&wait=true";
        String body = mapper.writeValueAsString(new Submission(languageId, sourceBase64, stdinBase64,
            cpuSeconds, wallSeconds, CodingExecutionService.MEMORY_LIMIT_KB, CodingExecutionService.STACK_LIMIT_KB,
            CodingExecutionService.MAX_PROCESSES, CodingExecutionService.MAX_FILE_SIZE_KB, false, compilerOptions));
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url))
            .timeout(Duration.ofSeconds(wallSeconds + 3L))
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body));
        if (apiKey != null && !apiKey.isBlank()) request.header("X-Auth-Token", apiKey);

        HttpResponse<InputStream> response = http.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
        try (InputStream stream = response.body()) {
            byte[] bytes = stream.readNBytes(MAX_RESPONSE_BYTES + 1);
            if (bytes.length > MAX_RESPONSE_BYTES) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Remote code runner response exceeded its size limit");
            }
            if (response.statusCode() == 429) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Remote code runner is rate limited");
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Remote code runner rejected the execution request");
            }
            JsonNode payload;
            try {
                payload = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(bytes);
            } catch (Exception ignored) {
                throw invalidResponse();
            }
            if (payload == null || !payload.isObject() || !payload.path("status").isObject()) {
                throw invalidResponse();
            }
            JsonNode status = payload.path("status");
            return new RunResult(
                decode(payload.path("stdout").asText(null)),
                decode(payload.path("stderr").asText(null)),
                decode(payload.path("compile_output").asText(null)),
                status.path("description").asText("Unknown"),
                payload.path("message").asText(""),
                payload.path("exit_code").isInt() ? payload.path("exit_code").intValue() : null
            );
        }
    }

    private static ResponseStatusException invalidResponse() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Remote code runner returned an invalid response");
    }

    private static String decode(String value) {
        if (value == null || value.isBlank()) return "";
        try {
            return new String(Base64.getDecoder().decode(value), java.nio.charset.StandardCharsets.UTF_8);
        } catch (IllegalArgumentException ignored) {
            return "";
        }
    }

    private record Submission(int language_id, String source_code, String stdin,
                              int cpu_time_limit, int wall_time_limit, int memory_limit, int stack_limit,
                              int max_processes, int max_file_size, boolean enable_network,
                              String compiler_options) {}

    public record RunResult(String stdout, String stderr, String compileOutput, String status,
                            String message, Integer exitCode) {}
}
