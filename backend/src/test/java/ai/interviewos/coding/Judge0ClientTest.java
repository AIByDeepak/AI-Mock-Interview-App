package ai.interviewos.coding;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicReference;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

class Judge0ClientTest {
    @Test
    void sendsBase64SubmissionToConfiguredRemoteRunnerWithHardLimits() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> body = new AtomicReference<>();
        AtomicReference<String> auth = new AtomicReference<>();
        server.createContext("/submissions", exchange -> {
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            auth.set(exchange.getRequestHeaders().getFirst("X-Auth-Token"));
            String result = "{\"status\":{\"description\":\"Accepted\"},\"stdout\":\"" +
                Base64.getEncoder().encodeToString("hello\n".getBytes(StandardCharsets.UTF_8)) + "\",\"exit_code\":0}";
            byte[] bytes = result.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(201, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            String source = "print('hello')";
            Judge0Client.RunResult result = new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "private-runner-key", 71, "",
                Base64.getEncoder().encodeToString(source.getBytes(StandardCharsets.UTF_8)), "", 2, 5);

            assertEquals("Accepted", result.status());
            assertEquals("hello\n", result.stdout());
            assertEquals("private-runner-key", auth.get());
            var request = new ObjectMapper().readTree(body.get());
            assertEquals(71, request.path("language_id").asInt());
            assertEquals(source, new String(Base64.getDecoder().decode(request.path("source_code").asText()), StandardCharsets.UTF_8));
            assertEquals(2, request.path("cpu_time_limit").asInt());
            assertEquals(5, request.path("wall_time_limit").asInt());
            assertEquals(128_000, request.path("memory_limit").asInt());
            assertEquals("", request.path("compiler_options").asText());
            assertTrue(request.path("stdin").isTextual());
        } finally {
            server.stop(0);
        }
    }
}
