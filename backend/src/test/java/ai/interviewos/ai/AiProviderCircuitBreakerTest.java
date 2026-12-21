package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.boot.convert.ApplicationConversionService;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.server.ResponseStatusException;

class AiProviderCircuitBreakerTest {
    @Test
    void springCanConstructTheProductionCircuitBreakerBean() {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.getBeanFactory().setConversionService(ApplicationConversionService.getSharedInstance());
            context.register(AiProviderCircuitBreaker.class);
            context.refresh();

            AiProviderCircuitBreaker breaker = context.getBean(AiProviderCircuitBreaker.class);
            assertEquals("ready", breaker.execute("anthropic", () -> "ready"));
        }
    }

    @Test
    void masksTimeoutDetailsAndShortCircuitsProviderAfterThreshold() {
        String privateDetail = "timed out while sending api-key-secret and interview prompt";
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(2, Duration.ofSeconds(30), Clock.systemUTC());
        AtomicInteger calls = new AtomicInteger();
        assertEquals("closed", breaker.status("openai"));

        ResponseStatusException first = assertThrows(ResponseStatusException.class, () ->
            breaker.execute("openai", () -> { calls.incrementAndGet(); throw new ResourceAccessException(privateDetail); }));
        ResponseStatusException second = assertThrows(ResponseStatusException.class, () ->
            breaker.execute("openai", () -> { calls.incrementAndGet(); throw new ResourceAccessException(privateDetail); }));
        ResponseStatusException open = assertThrows(ResponseStatusException.class, () ->
            breaker.execute("openai", () -> { calls.incrementAndGet(); return "must not execute"; }));

        assertEquals(HttpStatus.BAD_GATEWAY, first.getStatusCode());
        assertEquals(HttpStatus.BAD_GATEWAY, second.getStatusCode());
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, open.getStatusCode());
        assertEquals("open", breaker.status("openai"));
        assertFalse(first.getReason().contains(privateDetail));
        assertFalse(second.getReason().contains(privateDetail));
        assertFalse(open.getReason().contains(privateDetail));
        assertEquals(2, calls.get());
    }

    @Test
    void allowsOneHalfOpenProbeAfterCooldownAndResetsOnSuccess() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-18T00:00:00Z"));
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), clock);
        assertThrows(ResponseStatusException.class, () -> breaker.execute("anthropic", () -> { throw new ResourceAccessException("private data"); }));
        ResponseStatusException open = assertThrows(ResponseStatusException.class, () -> breaker.execute("anthropic", () -> "closed"));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, open.getStatusCode());

        clock.advance(Duration.ofSeconds(31));
        assertEquals("half_open", breaker.status("anthropic"));
        assertEquals("recovered", breaker.execute("anthropic", () -> "recovered"));
        assertEquals("closed", breaker.status("anthropic"));
        assertEquals("available", breaker.execute("anthropic", () -> "available"));
    }

    @Test
    void localQuotaRejectionDoesNotCountAsProviderFailure() {
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), Clock.systemUTC());
        assertThrows(AiRequestQuotaService.LimitExceededException.class, () -> breaker.execute("openai", () -> {
            throw new AiRequestQuotaService.LimitExceededException();
        }));

        assertEquals("provider available", breaker.execute("openai", () -> "provider available"));
    }

    @Test
    void localCredentialIntegrityFailureDoesNotCountAsProviderFailure() {
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), Clock.systemUTC());
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> breaker.execute("openai", () -> { throw AiProviderErrors.credentialIntegrityFailure(); }));

        assertEquals(HttpStatus.BAD_GATEWAY, error.getStatusCode());
        assertEquals("closed", breaker.status("openai"));
        assertEquals("provider available", breaker.execute("openai", () -> "provider available"));
    }

    @Test
    void localAccountConflictKeepsItsStatusAndDoesNotOpenProviderCircuit() {
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), Clock.systemUTC());
        ResponseStatusException conflict = new ResponseStatusException(HttpStatus.CONFLICT, "provider selection changed");

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> breaker.execute("openai", () -> { throw conflict; }));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertEquals("closed", breaker.status("openai"));
        assertEquals("provider available", breaker.execute("openai", () -> "provider available"));
    }

    @Test
    void localCredentialFailureReleasesHalfOpenProbeWithoutPoisoningProviderState() {
        MutableClock clock = new MutableClock(Instant.parse("2026-12-18T00:00:00Z"));
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), clock);
        assertThrows(ResponseStatusException.class, () -> breaker.execute("anthropic", () -> {
            throw new ResourceAccessException("temporary provider outage");
        }));
        clock.advance(Duration.ofSeconds(31));
        assertEquals("half_open", breaker.status("anthropic"));

        assertThrows(ResponseStatusException.class, () -> breaker.execute("anthropic", () -> {
            throw AiProviderErrors.credentialIntegrityFailure();
        }));

        assertEquals("half_open", breaker.status("anthropic"));
        assertEquals("recovered", breaker.execute("anthropic", () -> "recovered"));
        assertEquals("closed", breaker.status("anthropic"));
    }

    @Test
    void credentialOrModelChangeCanResetOnlyThatAccountsProviderCircuit() {
        UUID owner = UUID.randomUUID();
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), Clock.systemUTC());
        String key = AiProviderCircuitBreaker.accountKey(owner, "groq");
        assertThrows(ResponseStatusException.class, () -> breaker.execute(key,
            () -> { throw new ResourceAccessException("temporary provider failure"); }));
        assertEquals("open", breaker.status(key));

        breaker.resetAccountProvider(owner, "GROQ");

        assertEquals("closed", breaker.status(key));
        assertEquals("recovered", breaker.execute(key, () -> "recovered"));
        assertEquals("closed", breaker.status(key));
    }

    @Test
    void accountScopedCircuitEntriesAreBounded() {
        AiProviderCircuitBreaker breaker = new AiProviderCircuitBreaker(1, Duration.ofSeconds(30), Clock.systemUTC());
        for (int i = 0; i <= AiProviderCircuitBreaker.MAX_TRACKED_CIRCUITS; i++) {
            String key = "account-" + i + ":anthropic";
            assertThrows(ResponseStatusException.class, () -> breaker.execute(key, () -> {
                throw new ResourceAccessException("temporary provider failure");
            }));
        }

        assertEquals("closed", breaker.status("account-0:anthropic"));
        assertEquals("open", breaker.status("account-" + AiProviderCircuitBreaker.MAX_TRACKED_CIRCUITS + ":anthropic"));
    }

    private static final class MutableClock extends Clock {
        private Instant instant;
        private MutableClock(Instant instant) { this.instant = instant; }
        void advance(Duration duration) { instant = instant.plus(duration); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return instant; }
    }
}
