package ai.interviewos.coding;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicReference;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class Judge0ClientTest {
    @Test
    void rejectsRemoteExecutionTimeLimitsOutsideTheConfiguredCeilingBeforeSending() {
        Judge0Client client = new Judge0Client(new ObjectMapper());
        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.execute(
            "not a valid endpoint", "", 71, "", "", "", 3, 30));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
    }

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
            assertEquals(CodingExecutionService.MEMORY_LIMIT_KB, request.path("memory_limit").asInt());
            assertEquals(CodingExecutionService.STACK_LIMIT_KB, request.path("stack_limit").asInt());
            assertEquals(CodingExecutionService.MAX_PROCESSES, request.path("max_processes").asInt());
            assertEquals(CodingExecutionService.MAX_FILE_SIZE_KB, request.path("max_file_size").asInt());
            assertEquals(false, request.path("enable_network").asBoolean());
            assertEquals("", request.path("compiler_options").asText());
            assertTrue(request.path("stdin").isTextual());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void marksTerminalCompilerFailuresCompleteWithoutInventingAnExitCode() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/submissions", exchange -> {
            byte[] bytes = "{\"status\":{\"id\":6,\"description\":\"Compilation Error\"},\"compile_output\":\"YmFkIGNvZGU=\"}"
                .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(201, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            Judge0Client.RunResult result = new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "", 54, "-std=c++17", "", "", 2, 5);

            assertEquals("Compilation Error", result.status());
            assertEquals("bad code", result.compileOutput());
            assertEquals(null, result.exitCode());
            assertTrue(result.completed());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void keepsQueuedRunnerStatusIncompleteEvenWhenAnExitCodeIsPresent() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/submissions", exchange -> {
            byte[] bytes = "{\"status\":{\"id\":2,\"description\":\"Processing\"},\"exit_code\":0}"
                .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(201, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            Judge0Client.RunResult result = new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "", 71, "", "", "", 2, 5);

            assertEquals("Processing", result.status());
            assertEquals(0, result.exitCode());
            assertEquals(false, result.completed());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void rejectsOversizedRunnerResponsesBeforeParsingThem() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/submissions", exchange -> {
            byte[] bytes = new byte[256 * 1024 + 1];
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "", 71, "", "", "", 2, 5));
            assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void rejectsOversizedOrMalformedEncodedInputsBeforeOpeningRunnerConnection() {
        Judge0Client client = new Judge0Client(new ObjectMapper());
        String oversizedSource = "A".repeat(((CodingExecutionService.MAX_SOURCE_CHARS * 4 + 2) / 3) * 4 + 4);
        String oversizedStdin = "A".repeat(((CodingExecutionService.MAX_STDIN_CHARS * 4 + 2) / 3) * 4 + 4);

        ResponseStatusException sourceError = assertThrows(ResponseStatusException.class, () -> client.execute(
            "http://127.0.0.1:1", "", 71, "", oversizedSource, "", 2, 5));
        assertEquals(HttpStatus.BAD_REQUEST, sourceError.getStatusCode());
        assertTrue(sourceError.getReason().contains("Source code"));

        ResponseStatusException stdinError = assertThrows(ResponseStatusException.class, () -> client.execute(
            "http://127.0.0.1:1", "", 71, "", "", oversizedStdin, 2, 5));
        assertEquals(HttpStatus.BAD_REQUEST, stdinError.getStatusCode());
        assertTrue(stdinError.getReason().contains("Standard input"));

        ResponseStatusException malformed = assertThrows(ResponseStatusException.class, () -> client.execute(
            "http://127.0.0.1:1", "", 71, "", "%%%", "", 2, 5));
        assertEquals(HttpStatus.BAD_REQUEST, malformed.getStatusCode());
        assertEquals("Source code encoding is invalid", malformed.getReason());
    }

    @Test
    void rejectsMalformedTrailingAndNonObjectResponsesWithSanitizedErrors() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> responseBody = new AtomicReference<>();
        server.createContext("/submissions", exchange -> {
            byte[] bytes = responseBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            Judge0Client client = new Judge0Client(new ObjectMapper());
            for (String invalid : java.util.List.of(
                "{\"status\":{\"description\":\"Accepted\"}} private runner payload marker",
                "[1,2,3]")) {
                responseBody.set(invalid);
                ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> client.execute(
                    "http://127.0.0.1:" + server.getAddress().getPort(), "", 71, "", "", "", 2, 5));
                assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
                assertEquals("Remote code runner returned an invalid response", error.getReason());
                assertTrue(!error.getReason().contains("private runner payload marker"));
            }
        } finally {
            server.stop(0);
        }
    }

    @Test
    void rejectsMalformedBase64OutputInsteadOfReturningAnEmptySuccessfulResult() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/submissions", exchange -> {
            byte[] bytes = "{\"status\":{\"id\":3,\"description\":\"Accepted\"},\"stdout\":\"%%%\",\"exit_code\":0}"
                .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "", 71, "", "", "", 2, 5));
            assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
            assertEquals("Remote code runner returned an invalid response", error.getReason());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void doesNotForwardSourceOrRunnerCredentialAcrossRedirects() throws Exception {
        HttpServer redirectedTarget = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        java.util.concurrent.atomic.AtomicInteger redirectedRequests = new java.util.concurrent.atomic.AtomicInteger();
        redirectedTarget.createContext("/submissions", exchange -> {
            redirectedRequests.incrementAndGet();
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        redirectedTarget.start();

        HttpServer configuredRunner = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        configuredRunner.createContext("/submissions", exchange -> {
            exchange.getRequestBody().readAllBytes();
            exchange.getResponseHeaders().add("Location", "http://127.0.0.1:" + redirectedTarget.getAddress().getPort() + "/submissions");
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        configuredRunner.start();
        try {
            ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + configuredRunner.getAddress().getPort(), "private-runner-key", 71, "",
                Base64.getEncoder().encodeToString("private candidate source".getBytes(StandardCharsets.UTF_8)), "", 2, 5));
            assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
            assertEquals(0, redirectedRequests.get(), "candidate source and runner token must not follow an untrusted redirect");
        } finally {
            configuredRunner.stop(0);
            redirectedTarget.stop(0);
        }
    }

    @Test
    void boundsRunnerResponseBodySizeBeforeParsing() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        String oversized = "x".repeat(300 * 1024);
        server.createContext("/submissions", exchange -> {
            byte[] bytes = oversized.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            assertThrows(Exception.class, () -> new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "", 71, "", "", "", 2, 5));
        } finally {
            server.stop(0);
        }
    }

    @Test
    void requestDeadlineStillAppliesAfterResponseHeadersArrive() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setExecutor(java.util.concurrent.Executors.newSingleThreadExecutor(task -> {
            Thread thread = new Thread(task, "judge0-slow-test");
            thread.setDaemon(true);
            return thread;
        }));
        server.createContext("/submissions", exchange -> {
            try {
                exchange.sendResponseHeaders(200, 0);
                exchange.getResponseBody().write("{".getBytes(StandardCharsets.UTF_8));
                exchange.getResponseBody().flush();
                Thread.sleep(6_000);
                exchange.getResponseBody().write("}".getBytes(StandardCharsets.UTF_8));
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } catch (java.io.IOException closedByClient) {
                // Expected after the bounded request deadline expires.
            } finally {
                exchange.close();
            }
        });
        server.start();
        long started = System.nanoTime();
        try {
            assertThrows(Exception.class, () -> new Judge0Client(new ObjectMapper()).execute(
                "http://127.0.0.1:" + server.getAddress().getPort(), "", 71, "", "", "", 1, 1));
            assertTrue(Duration.ofNanos(System.nanoTime() - started).toMillis() < 5_500,
                "response body reading must remain under the request timeout rather than waiting for the runner's delayed body");
        } finally {
            server.stop(0);
        }
    }
}
