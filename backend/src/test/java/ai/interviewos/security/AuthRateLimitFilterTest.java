package ai.interviewos.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class AuthRateLimitFilterTest {
    @Test
    void limitsAuthRequestsUsingSocketAddressAndReturnsSafe429() throws Exception {
        var filter = new AuthRateLimitFilter(new ObjectMapper(), 1, 60, 10, "");
        var first = request("/api/auth/login", "198.51.100.9");
        first.addHeader("X-Forwarded-For", "192.0.2.1");
        var firstResponse = new MockHttpServletResponse();
        filter.doFilter(first, firstResponse, (req, res) -> {});
        assertEquals(200, firstResponse.getStatus());

        var second = request("/api/auth/login", "198.51.100.9");
        second.addHeader("X-Forwarded-For", "192.0.2.2");
        var secondResponse = new MockHttpServletResponse();
        filter.doFilter(second, secondResponse, (req, res) -> {});
        assertEquals(429, secondResponse.getStatus());
        assertEquals("60", secondResponse.getHeader("Retry-After"));
        assertTrue(secondResponse.getContentAsString().contains("Too Many Requests"));
        assertTrue(secondResponse.getContentAsString().contains("/api/auth/login"));
    }

    @Test
    void honorsForwardedClientOnlyWhenSocketPeerIsExplicitlyTrusted() throws Exception {
        var filter = new AuthRateLimitFilter(new ObjectMapper(), 1, 60, 10, "10.0.0.8");
        var first = request("/api/auth/register", "10.0.0.8");
        first.addHeader("X-Forwarded-For", "192.0.2.1");
        var firstResponse = new MockHttpServletResponse();
        filter.doFilter(first, firstResponse, (req, res) -> {});
        var second = request("/api/auth/register", "10.0.0.8");
        second.addHeader("X-Forwarded-For", "192.0.2.2");
        var secondResponse = new MockHttpServletResponse();
        filter.doFilter(second, secondResponse, (req, res) -> {});
        assertEquals(200, firstResponse.getStatus());
        assertEquals(200, secondResponse.getStatus());
    }

    @Test
    void ignoresUntrustedForwardingHeadersOnNonAuthPaths() throws Exception {
        var filter = new AuthRateLimitFilter(new ObjectMapper(), 1, 60, 10, "");
        var request = request("/api/health", "198.51.100.9");
        request.setMethod("GET");
        var response = new MockHttpServletResponse();
        var invoked = new boolean[1];
        FilterChain chain = (req, res) -> invoked[0] = true;
        filter.doFilter(request, response, chain);
        assertTrue(invoked[0]);
        assertEquals(200, response.getStatus());
    }

    private MockHttpServletRequest request(String path, String remoteAddress) {
        var request = new MockHttpServletRequest("POST", path);
        request.setServletPath(path);
        request.setRemoteAddr(remoteAddress);
        return request;
    }
}
