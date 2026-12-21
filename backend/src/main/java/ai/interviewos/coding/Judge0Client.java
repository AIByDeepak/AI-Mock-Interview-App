package ai.interviewos.coding;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Executors;
import java.util.concurrent.Flow;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.Base64;
import java.util.Locale;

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
    private static final int MAX_SOURCE_BYTES = CodingExecutionService.MAX_SOURCE_CHARS * 4;
    private static final int MAX_STDIN_BYTES = CodingExecutionService.MAX_STDIN_CHARS * 4;
    private static final ScheduledExecutorService BODY_DEADLINES = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "judge0-response-deadline");
        thread.setDaemon(true);
        return thread;
    });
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
        validateBase64Input(sourceBase64, MAX_SOURCE_BYTES, "Source code");
        validateBase64Input(stdinBase64, MAX_STDIN_BYTES, "Standard input");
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

        HttpResponse<byte[]> response;
        try {
            response = http.send(request.build(), responseInfo ->
                new BoundedBodySubscriber(MAX_RESPONSE_BYTES, Duration.ofSeconds(wallSeconds + 3L)));
        } catch (IOException failure) {
            if (containsMessage(failure, "Remote code runner response exceeded its size limit")) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Remote code runner response exceeded its size limit");
            }
            if (containsMessage(failure, "Remote code runner response timed out")
                || containsTimeout(failure)) {
                throw new ResponseStatusException(HttpStatus.GATEWAY_TIMEOUT, "Remote code runner response timed out");
            }
            throw failure;
        }
        byte[] bytes = response.body();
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
        String description = status.path("description").asText("Unknown");
        boolean completed = status.has("id") && status.path("id").canConvertToInt()
            ? status.path("id").intValue() >= 3
            : isFinalStatusDescription(description);
        return new RunResult(
            decode(payload.path("stdout").asText(null)),
            decode(payload.path("stderr").asText(null)),
            decode(payload.path("compile_output").asText(null)),
            description,
            payload.path("message").asText(""),
            payload.path("exit_code").isInt() ? payload.path("exit_code").intValue() : null,
            completed
        );
    }

    private static boolean isFinalStatusDescription(String value) {
        if (value == null || value.isBlank()) return false;
        String normalized = value.trim().toLowerCase(Locale.ROOT);
        return !normalized.equals("unknown") && !normalized.equals("in queue") && !normalized.equals("processing");
    }

    private static ResponseStatusException invalidResponse() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Remote code runner returned an invalid response");
    }

    /** Defense in depth for direct callers that bypass CodingExecutionService's character limits. */
    private static void validateBase64Input(String encoded, int maximumDecodedBytes, String label) {
        int maximumEncodedCharacters = ((maximumDecodedBytes + 2) / 3) * 4;
        if (encoded == null || encoded.length() > maximumEncodedCharacters) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + " exceeds the remote execution request size limit");
        }
        try {
            if (Base64.getDecoder().decode(encoded).length > maximumDecodedBytes) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + " exceeds the remote execution request size limit");
            }
        } catch (IllegalArgumentException invalidBase64) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + " encoding is invalid");
        }
    }

    private static boolean containsMessage(Throwable failure, String expected) {
        for (Throwable current = failure; current != null; current = current.getCause()) {
            if (current.getMessage() != null && current.getMessage().contains(expected)) return true;
        }
        return false;
    }

    private static boolean containsTimeout(Throwable failure) {
        for (Throwable current = failure; current != null; current = current.getCause()) {
            if (current instanceof java.net.http.HttpTimeoutException) return true;
        }
        return false;
    }

    /** Bounded subscriber keeps the response body deadline in HttpClient.send and caps retained bytes. */
    private static final class BoundedBodySubscriber implements HttpResponse.BodySubscriber<byte[]> {
        private final int maximumBytes;
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private final CompletableFuture<byte[]> body = new CompletableFuture<>();
        private Flow.Subscription subscription;
        private final Duration timeout;
        private ScheduledFuture<?> deadline;

        private BoundedBodySubscriber(int maximumBytes, Duration timeout) {
            this.maximumBytes = maximumBytes;
            this.timeout = timeout;
        }

        @Override public CompletionStage<byte[]> getBody() { return body; }

        @Override public void onSubscribe(Flow.Subscription value) {
            if (subscription != null) {
                value.cancel();
                return;
            }
            subscription = value;
            deadline = BODY_DEADLINES.schedule(() -> {
                Flow.Subscription current = subscription;
                if (current != null) current.cancel();
                body.completeExceptionally(new IOException("Remote code runner response timed out"));
            }, timeout.toMillis(), TimeUnit.MILLISECONDS);
            value.request(1);
        }

        @Override public void onNext(List<ByteBuffer> buffers) {
            if (body.isDone()) return;
            for (ByteBuffer buffer : buffers) {
                int count = buffer.remaining();
                if (count > maximumBytes - bytes.size()) {
                    subscription.cancel();
                    body.completeExceptionally(new IOException("Remote code runner response exceeded its size limit"));
                    cancelDeadline();
                    return;
                }
                byte[] chunk = new byte[count];
                buffer.get(chunk);
                bytes.writeBytes(chunk);
            }
            subscription.request(1);
        }

        @Override public void onError(Throwable failure) {
            body.completeExceptionally(failure);
            cancelDeadline();
        }

        @Override public void onComplete() {
            body.complete(bytes.toByteArray());
            cancelDeadline();
        }

        private void cancelDeadline() {
            ScheduledFuture<?> task = deadline;
            if (task != null) task.cancel(false);
        }
    }

    private static String decode(String value) {
        if (value == null || value.isBlank()) return "";
        try {
            return new String(Base64.getDecoder().decode(value), java.nio.charset.StandardCharsets.UTF_8);
        } catch (IllegalArgumentException invalidEncoding) {
            throw invalidResponse();
        }
    }

    private record Submission(int language_id, String source_code, String stdin,
                              int cpu_time_limit, int wall_time_limit, int memory_limit, int stack_limit,
                              int max_processes, int max_file_size, boolean enable_network,
                              String compiler_options) {}

    public record RunResult(String stdout, String stderr, String compileOutput, String status,
                            String message, Integer exitCode, boolean completed) {
        public RunResult(String stdout, String stderr, String compileOutput, String status,
                         String message, Integer exitCode) {
            this(stdout, stderr, compileOutput, status, message, exitCode, isFinalStatusDescription(status));
        }
    }
}
