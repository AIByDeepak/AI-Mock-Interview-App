package ai.interviewos.security;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/** Single-instance fixed-window limiter with a hard bound on retained client keys. */
final class AuthRateLimiter {
    private final int requestLimit;
    private final long windowMillis;
    private final int maxEntries;
    private final Map<String, Window> windows = new HashMap<>();

    AuthRateLimiter(int requestLimit, long windowMillis, int maxEntries) {
        this.requestLimit = Math.max(1, requestLimit);
        this.windowMillis = Math.max(1, windowMillis);
        this.maxEntries = Math.max(1, maxEntries);
    }

    synchronized boolean tryAcquire(String key, long nowMillis) {
        Window window = windows.get(key);
        if (window == null) {
            removeExpired(nowMillis);
            if (windows.size() >= maxEntries) return false;
            window = new Window(nowMillis);
            windows.put(key, window);
        } else if (nowMillis - window.startedAt >= windowMillis || nowMillis < window.startedAt) {
            window.startedAt = nowMillis;
            window.requests = 0;
        }
        if (window.requests >= requestLimit) return false;
        window.requests++;
        return true;
    }

    private void removeExpired(long nowMillis) {
        Iterator<Window> iterator = windows.values().iterator();
        while (iterator.hasNext()) {
            Window window = iterator.next();
            if (nowMillis - window.startedAt >= windowMillis || nowMillis < window.startedAt) iterator.remove();
        }
    }

    synchronized int retainedKeyCount() { return windows.size(); }

    private static final class Window {
        private long startedAt;
        private int requests;
        private Window(long startedAt) { this.startedAt = startedAt; }
    }
}
