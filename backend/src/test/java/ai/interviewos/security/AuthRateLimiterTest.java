package ai.interviewos.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class AuthRateLimiterTest {
    @Test
    void allowsConfiguredRequestsThenResetsAfterWindow() {
        AuthRateLimiter limiter = new AuthRateLimiter(2, 1_000, 10);
        assertTrue(limiter.tryAcquire("login|192.0.2.1", 10_000));
        assertTrue(limiter.tryAcquire("login|192.0.2.1", 10_001));
        assertFalse(limiter.tryAcquire("login|192.0.2.1", 10_002));
        assertTrue(limiter.tryAcquire("login|192.0.2.1", 11_000));
    }

    @Test
    void boundsRetainedKeysAndExpiresOldEntries() {
        AuthRateLimiter limiter = new AuthRateLimiter(1, 50, 2);
        assertTrue(limiter.tryAcquire("a", 0));
        assertTrue(limiter.tryAcquire("b", 0));
        assertFalse(limiter.tryAcquire("c", 1));
        assertEquals(2, limiter.retainedKeyCount());
        assertTrue(limiter.tryAcquire("c", 50));
        assertEquals(1, limiter.retainedKeyCount());
    }

    @Test
    void enforcesLimitAtomicallyAcrossConcurrentRequests() throws Exception {
        AuthRateLimiter limiter = new AuthRateLimiter(7, 10_000, 100);
        int workers = 32;
        var ready = new CountDownLatch(workers);
        var start = new CountDownLatch(1);
        var accepted = new AtomicInteger();
        try (ExecutorService pool = Executors.newFixedThreadPool(workers)) {
            for (int i = 0; i < workers; i++) pool.submit(() -> {
                ready.countDown();
                try {
                    start.await();
                    if (limiter.tryAcquire("register|192.0.2.9", 1_000)) accepted.incrementAndGet();
                } catch (InterruptedException exception) { Thread.currentThread().interrupt(); }
            });
            assertTrue(ready.await(2, TimeUnit.SECONDS));
            start.countDown();
        }
        assertEquals(7, accepted.get());
    }
}
