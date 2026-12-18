package ai.interviewos.ai;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Supplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Small, bounded-by-provider circuit breaker; failures never trigger a different billing provider. */
@Service
public class AiProviderCircuitBreaker {
    private static final String OPEN_MESSAGE = "AI provider is temporarily unavailable. Try again shortly.";
    private final Map<String, State> states = new HashMap<>();
    private final int failureThreshold;
    private final Duration openDuration;
    private final Clock clock;

    @Autowired
    public AiProviderCircuitBreaker(
        @Value("${ai.provider.circuit-breaker.failure-threshold:5}") int failureThreshold,
        @Value("${ai.provider.circuit-breaker.open-duration:30s}") Duration openDuration) {
        this(failureThreshold, openDuration, Clock.systemUTC());
    }

    AiProviderCircuitBreaker(int failureThreshold, Duration openDuration, Clock clock) {
        if (failureThreshold < 1 || openDuration.isNegative() || openDuration.isZero()) {
            throw new IllegalArgumentException("Circuit breaker threshold and open duration must be positive");
        }
        this.failureThreshold = failureThreshold;
        this.openDuration = openDuration;
        this.clock = clock;
    }

    public <T> T execute(String provider, Supplier<T> request) {
        State state;
        synchronized (states) {
            state = states.get(provider);
            if (state != null && state.openUntil != null) {
                if (clock.instant().isBefore(state.openUntil) || state.probeInProgress) {
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, OPEN_MESSAGE);
                }
                state.probeInProgress = true;
            }
        }

        try {
            T result = request.get();
            synchronized (states) { states.remove(provider); }
            return result;
        } catch (RuntimeException failure) {
            if (failure instanceof AiRequestQuotaService.LimitExceededException quotaExceeded) throw quotaExceeded;
            synchronized (states) {
                State current = states.computeIfAbsent(provider, ignored -> new State());
                current.failures++;
                current.probeInProgress = false;
                if (current.failures >= failureThreshold) current.openUntil = clock.instant().plus(openDuration);
            }
            if (AiProviderErrors.isSanitized(failure)) throw failure;
            throw AiProviderErrors.sanitized(provider, failure);
        }
    }

    private static final class State {
        private int failures;
        private Instant openUntil;
        private boolean probeInProgress;
    }
}
