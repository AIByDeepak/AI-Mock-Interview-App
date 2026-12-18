package ai.interviewos.security;

import java.io.IOException;
import java.net.InetAddress;
import java.util.Arrays;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
final class AuthRateLimitFilter extends OncePerRequestFilter {
    private static final Pattern IPV4 = Pattern.compile("(?:\\d{1,3}\\.){3}\\d{1,3}");
    private static final Pattern IPV6 = Pattern.compile("[0-9a-fA-F:]+") ;
    private static final String DETAIL = "Too many authentication attempts. Please try again later.";

    private final AuthRateLimiter limiter;
    private final ObjectMapper json;
    private final int requestLimit;
    private final long windowSeconds;
    private final Set<String> trustedProxyAddresses;

    AuthRateLimitFilter(ObjectMapper json,
        @Value("${AUTH_RATE_LIMIT_MAX_REQUESTS:20}") int requestLimit,
        @Value("${AUTH_RATE_LIMIT_WINDOW_SECONDS:60}") long windowSeconds,
        @Value("${AUTH_RATE_LIMIT_MAX_ENTRIES:50000}") int maxEntries,
        @Value("${AUTH_RATE_LIMIT_TRUSTED_PROXIES:}") String trustedProxies) {
        this.json = json;
        this.requestLimit = Math.max(1, requestLimit);
        this.windowSeconds = Math.max(1, windowSeconds);
        this.limiter = new AuthRateLimiter(this.requestLimit, TimeUnit.SECONDS.toMillis(this.windowSeconds), maxEntries);
        this.trustedProxyAddresses = Arrays.stream(trustedProxies.split(","))
            .map(String::trim).filter(value -> !value.isEmpty()).collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!"POST".equalsIgnoreCase(request.getMethod())) return true;
        String path = request.getServletPath();
        return !"/api/auth/login".equals(path) && !"/api/auth/register".equals(path);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
        throws ServletException, IOException {
        String clientAddress = clientAddress(request);
        String key = request.getServletPath() + "|" + clientAddress;
        if (!limiter.tryAcquire(key, System.currentTimeMillis())) {
            response.setStatus(429);
            response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
            response.setHeader("Retry-After", Long.toString(windowSeconds));
            json.writeValue(response.getOutputStream(), java.util.Map.of(
                "type", "about:blank", "title", "Too Many Requests", "status", 429,
                "detail", DETAIL, "instance", request.getRequestURI()));
            return;
        }
        chain.doFilter(request, response);
    }

    private String clientAddress(HttpServletRequest request) {
        String remoteAddress = request.getRemoteAddr();
        if (remoteAddress == null || !trustedProxyAddresses.contains(remoteAddress)) return remoteAddress == null ? "unknown" : remoteAddress;
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded == null || forwarded.isBlank()) return remoteAddress;
        String[] chain = forwarded.split(",");
        for (int index = chain.length - 1; index >= 0; index--) {
            String candidate = chain[index].trim();
            if (!isIpLiteral(candidate)) return remoteAddress;
            if (!trustedProxyAddresses.contains(candidate)) return candidate;
        }
        return remoteAddress;
    }

    private boolean isIpLiteral(String value) {
        if (IPV4.matcher(value).matches()) {
            String[] octets = value.split("\\.");
            for (String octet : octets) {
                try { if (Integer.parseInt(octet) > 255) return false; }
                catch (NumberFormatException exception) { return false; }
            }
            return true;
        }
        if (!IPV6.matcher(value).matches() || !value.contains(":")) return false;
        try { return InetAddress.getByName(value).getAddress().length == 16; }
        catch (Exception exception) { return false; }
    }
}
