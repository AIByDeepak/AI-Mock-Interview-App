package ai.interviewos.ai;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Locale;
import java.util.UUID;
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
    static final int MAX_TRACKED_CIRCUITS = 4096;
    private final Map<String, State> states = new LinkedHashMap<>(16, 0.75f, true);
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
            if (failure instanceof ResponseStatusException && !AiProviderErrors.isSanitized(failure)) {
                // Local account, selection, or validation conflicts are not provider health
                // signals. Preserve their actionable status and release a half-open probe.
                synchronized (states) {
                    State current = states.get(provider);
                    if (current != null) current.probeInProgress = false;
                }
                throw failure;
            }
            if (failure instanceof AiProviderErrors.CredentialIntegrityException) {
                // A failed local decrypt is not an upstream health signal. Release a half-open
                // probe reservation without incrementing provider failures or changing openUntil.
                synchronized (states) {
                    State current = states.get(provider);
                    if (current != null) current.probeInProgress = false;
                }
                throw failure;
            }
            synchronized (states) {
                State current = states.computeIfAbsent(provider, ignored -> new State());
                current.failures++;
                current.probeInProgress = false;
                if (current.failures >= failureThreshold) current.openUntil = clock.instant().plus(openDuration);
                while (states.size() > MAX_TRACKED_CIRCUITS) {
                    String eldest = states.keySet().iterator().next();
                    states.remove(eldest);
                }
            }
            if (AiProviderErrors.isSanitized(failure)) throw failure;
            throw AiProviderErrors.sanitized(provider, failure);
        }
    }

    /** Read-only operational state; does not invoke a probe or provider request. */
    public String status(String provider) {
        synchronized (states) {
            State state = states.get(provider);
            if (state == null || state.openUntil == null) return "closed";
            if (clock.instant().isBefore(state.openUntil)) return "open";
            return "half_open";
        }
    }

    /** Clear only the selected account/provider circuit after its credential or model is changed. */
    public void resetAccountProvider(UUID ownerId, String provider) {
        String key = accountKey(ownerId, provider);
        synchronized (states) { states.remove(key); }
    }

    /** Keep user-supplied provider credentials from affecting another account's circuit. */
    public static String accountKey(UUID ownerId, String provider) {
        if (ownerId == null || provider == null || provider.isBlank()) {
            throw new IllegalArgumentException("Account and provider are required for an account circuit key");
        }
        return ownerId + ":" + provider.toLowerCase(Locale.ROOT);
    }

    private static final class State {
        private int failures;
        private Instant openUntil;
        private boolean probeInProgress;
    }
}
