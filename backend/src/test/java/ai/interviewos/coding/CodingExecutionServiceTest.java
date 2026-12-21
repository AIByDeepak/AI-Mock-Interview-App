package ai.interviewos.coding;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class CodingExecutionServiceTest {
    private final Judge0Client client = org.mockito.Mockito.mock(Judge0Client.class);

    @Test
    void missingConfigurationIsTruthfulAndDoesNotCallRunner() {
        CodingExecutionService service = new CodingExecutionService(client, "", "");
        Map<String, Object> status = service.status();
        assertEquals(false, status.get("available"));
        assertTrue(status.get("message").toString().contains("editor and local drafts remain available"));
        assertTrue(((java.util.Set<?>) status.get("languages")).containsAll(java.util.Set.of("cpp17", "cpp20", "go")));
        assertTrue(((java.util.Set<?>) status.get("languages")).contains("sql"));
        assertEquals(CodingExecutionService.MEMORY_LIMIT_KB, status.get("memoryLimitKb"));
        assertEquals(CodingExecutionService.STACK_LIMIT_KB, status.get("stackLimitKb"));
        assertEquals(CodingExecutionService.MAX_PROCESSES, status.get("maxProcesses"));
        assertEquals(CodingExecutionService.MAX_FILE_SIZE_KB, status.get("maxFileSizeKb"));
        assertEquals(false, status.get("networkAccessEnabled"));
        assertEquals(CodingExecutionService.MAX_CONCURRENT_RUNS, status.get("maxConcurrentRuns"));
        assertThrows(ResponseStatusException.class, () -> service.execute(UUID.randomUUID(), request("cpp17", "int main(){}", "")));
        org.mockito.Mockito.verifyNoInteractions(client);
    }

    @Test
    void executesAllowlistedCppRemotelyWithBase64InputAndHardLimits() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "runner-key");
        String source = "#include <iostream>\nint main(){std::cout << 42;}";
        String stdin = "sample input";
        when(client.execute(eq("https://judge.example.test"), eq("runner-key"), eq(54), eq("-std=c++17"), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("42\n", "", "", "Accepted", "", 0));

        Map<String, Object> result = service.execute(UUID.randomUUID(), request("cpp17", source, stdin));

        assertEquals("Accepted", result.get("status"));
        assertEquals("42\n", result.get("stdout"));
        assertEquals(true, result.get("executedRemotely"));
        assertEquals(true, result.get("completed"));
        verify(client).execute(eq("https://judge.example.test"), eq("runner-key"), eq(54), eq("-std=c++17"),
            eq(Base64.getEncoder().encodeToString(source.getBytes(StandardCharsets.UTF_8))),
            eq(Base64.getEncoder().encodeToString(stdin.getBytes(StandardCharsets.UTF_8))), eq(2), eq(5));
    }

    @Test
    void rejectsUnsupportedLanguagesAndOversizedCodeOrInputBeforeNetwork() {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.execute(UUID.randomUUID(), request("rust", "fn main() {}", ""))).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.execute(UUID.randomUUID(), request("java", "x".repeat(CodingExecutionService.MAX_SOURCE_CHARS + 1), ""))).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.execute(UUID.randomUUID(), request("python", "print(1)", "x".repeat(CodingExecutionService.MAX_STDIN_CHARS + 1)))).getStatusCode());
        org.mockito.Mockito.verifyNoInteractions(client);
    }

    @Test
    void executesSqlOnlyThroughTheConfiguredJudge0Sandbox() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "runner-key");
        String source = "SELECT 'InterviewOS' AS message;";
        String stdin = "";
        when(client.execute(eq("https://judge.example.test"), eq("runner-key"), eq(82), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("InterviewOS\n", "", "", "Accepted", "", 0));

        Map<String, Object> result = service.execute(UUID.randomUUID(), request("sql", source, stdin));

        assertEquals("InterviewOS\n", result.get("stdout"));
        assertEquals(true, result.get("executedRemotely"));
        verify(client).execute(eq("https://judge.example.test"), eq("runner-key"), eq(82), eq(""),
            eq(Base64.getEncoder().encodeToString(source.getBytes(StandardCharsets.UTF_8))),
            eq(Base64.getEncoder().encodeToString(stdin.getBytes(StandardCharsets.UTF_8))), eq(2), eq(5));
    }

    @Test
    void requiresCallerIdentityAndRejectsUnsafeRemoteConfiguration() {
        CodingExecutionService noOwner = new CodingExecutionService(client, "https://judge.example.test", "");
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ResponseStatusException.class,
            () -> noOwner.execute(null, request("java", "class Main {}", ""))).getStatusCode());
        CodingExecutionService unsafe = new CodingExecutionService(client, "http://judge.example.test", "");
        assertFalse((Boolean) unsafe.status().get("available"));
        CodingExecutionService credentialedUrl = new CodingExecutionService(client, "https://user:pass@judge.example.test", "");
        assertFalse((Boolean) credentialedUrl.status().get("available"));
    }

    @Test
    void boundsDisplayedOutputAndPreservesSanitizedRunnerFailure() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        String output = "x".repeat(CodingExecutionService.MAX_OUTPUT_CHARS + 100);
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(71), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult(output, "", "", "Accepted", "", 0));
        Map<String, Object> result = service.execute(UUID.randomUUID(), request("python", "print(1)", ""));
        assertEquals(CodingExecutionService.MAX_OUTPUT_CHARS + "\n[output truncated]".length(), result.get("stdout").toString().length());

        when(client.execute(eq("https://judge.example.test"), eq(""), eq(62), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenThrow(new IllegalStateException("https://judge.example.test leaked runner-key"));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.execute(UUID.randomUUID(), request("java", "class Main {}", "")));
        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertFalse(error.getReason().contains("runner-key"));
    }

    @Test
    void sanitizesAndBoundsRunnerMessageAsWellAsExecutionOutput() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        String noisy = "runner\u0000\u001bmessage";
        String oversized = "x".repeat(CodingExecutionService.MAX_OUTPUT_CHARS + 100);
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(71), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult(noisy, noisy, noisy, "Accepted", oversized, 0));

        Map<String, Object> result = service.execute(UUID.randomUUID(), request("python", "print(1)", ""));

        assertEquals("runnermessage", result.get("stdout"));
        assertEquals("runnermessage", result.get("stderr"));
        assertEquals("runnermessage", result.get("compileOutput"));
        assertEquals(CodingExecutionService.MAX_OUTPUT_CHARS + "\n[output truncated]".length(),
            result.get("message").toString().length());
        assertFalse(result.get("message").toString().contains("\u0000"));
        assertFalse(result.get("message").toString().contains("\u001b"));
    }

    @Test
    void usesExplicitCpp20LanguageIdAndCompilerStandard() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(105), eq("-std=c++20"), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("", "", "", "Accepted", "", 0));
        service.execute(UUID.randomUUID(), request("cpp20", "int main(){}", ""));
        verify(client).execute(eq("https://judge.example.test"), eq(""), eq(105), eq("-std=c++20"), anyString(), anyString(), eq(2), eq(5));
    }

    @Test
    void mapsCpp17ToTheCataloguedGccRuntimeAndRequestsCpp17Standard() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(54), eq("-std=c++17"), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("", "", "", "Accepted", "", 0));

        service.execute(UUID.randomUUID(), request("cpp17", "int main(){}", ""));

        verify(client).execute(eq("https://judge.example.test"), eq(""), eq(54), eq("-std=c++17"), anyString(), anyString(), eq(2), eq(5));
    }

    @Test
    void usesJudge0GoRuntimeForGoSubmissions() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(60), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("hello\n", "", "", "Accepted", "", 0));
        Map<String, Object> result = service.execute(UUID.randomUUID(), request("go", "package main\nfunc main() {}", ""));
        assertEquals("hello\n", result.get("stdout"));
        verify(client).execute(eq("https://judge.example.test"), eq(""), eq(60), eq(""), anyString(), anyString(), eq(2), eq(5));
    }

    @Test
    void doesNotInventSuccessfulExitCodeWhenRunnerReturnsNoFinalResult() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(71), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("", "", "", "In Queue", "", null));

        Map<String, Object> result = service.execute(UUID.randomUUID(), request("python", "print(1)", ""));

        assertEquals(null, result.get("exitCode"));
        assertEquals(false, result.get("completed"));
        assertEquals(false, result.get("successful"));
        assertEquals("In Queue", result.get("status"));
    }

    @Test
    void reportsTerminalCompilationFailureAsCompleteWithoutAnExitCode() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(54), eq("-std=c++17"), anyString(), anyString(), eq(2), eq(5)))
            .thenReturn(new Judge0Client.RunResult("", "", "missing main", "Compilation Error", "", null, true));

        Map<String, Object> result = service.execute(UUID.randomUUID(), request("cpp17", "int main( {", ""));

        assertEquals(null, result.get("exitCode"));
        assertEquals(true, result.get("completed"));
        assertEquals(false, result.get("successful"));
    }

    @Test
    void rejectsTheThirdConcurrentRemoteSubmissionImmediately() throws Exception {
        CodingExecutionService service = new CodingExecutionService(client, "https://judge.example.test", "");
        CountDownLatch entered = new CountDownLatch(CodingExecutionService.MAX_CONCURRENT_RUNS);
        CountDownLatch release = new CountDownLatch(1);
        AtomicInteger running = new AtomicInteger();
        when(client.execute(eq("https://judge.example.test"), eq(""), eq(71), eq(""), anyString(), anyString(), eq(2), eq(5)))
            .thenAnswer(invocation -> {
                running.incrementAndGet();
                entered.countDown();
                try {
                    if (!release.await(3, TimeUnit.SECONDS)) throw new IllegalStateException("test timed out");
                    return new Judge0Client.RunResult("", "", "", "Accepted", "", 0);
                } finally {
                    running.decrementAndGet();
                }
            });
        ExecutorService pool = Executors.newFixedThreadPool(CodingExecutionService.MAX_CONCURRENT_RUNS);
        try {
            Future<Map<String, Object>> first = pool.submit(() -> service.execute(UUID.randomUUID(), request("python", "print(1)", "")));
            Future<Map<String, Object>> second = pool.submit(() -> service.execute(UUID.randomUUID(), request("python", "print(2)", "")));
            assertTrue(entered.await(2, TimeUnit.SECONDS));
            ResponseStatusException overloaded = assertThrows(ResponseStatusException.class,
                () -> service.execute(UUID.randomUUID(), request("python", "print(3)", "")));
            assertEquals(HttpStatus.TOO_MANY_REQUESTS, overloaded.getStatusCode());
            assertEquals(CodingExecutionService.MAX_CONCURRENT_RUNS, running.get());
            release.countDown();
            first.get(2, TimeUnit.SECONDS);
            second.get(2, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    private static CodingExecutionService.ExecutionRequest request(String language, String source, String stdin) {
        return new CodingExecutionService.ExecutionRequest(language, source, stdin);
    }
}
