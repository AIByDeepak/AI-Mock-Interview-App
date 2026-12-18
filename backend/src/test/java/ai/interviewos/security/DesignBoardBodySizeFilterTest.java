package ai.interviewos.security;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.concurrent.atomic.AtomicReference;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class DesignBoardBodySizeFilterTest {
    private final DesignBoardBodySizeFilter filter = new DesignBoardBodySizeFilter(new com.fasterxml.jackson.databind.ObjectMapper());

    @Test
    void rejectsOverLimitChunkedBodyWhenContentLengthIsUnknown() throws Exception {
        byte[] body = new byte[DesignBoardBodySizeFilter.MAX_BODY_BYTES + 1];
        MockHttpServletRequest request = chunkedRequest(body);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, (ignoredRequest, ignoredResponse) -> {
            throw new AssertionError("oversized request should not reach Spring MVC");
        });

        assertEquals(413, response.getStatus());
        assertEquals("application/problem+json", response.getContentType());
    }

    @Test
    void acceptsBodyAtExactLimitAndReplaysBufferedBytesForJsonConversion() throws Exception {
        byte[] body = new byte[DesignBoardBodySizeFilter.MAX_BODY_BYTES];
        java.util.Arrays.fill(body, (byte) 'a');
        MockHttpServletRequest request = chunkedRequest(body);
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicReference<byte[]> forwarded = new AtomicReference<>();

        filter.doFilter(request, response, (incoming, ignoredResponse) ->
            forwarded.set(((HttpServletRequest) incoming).getInputStream().readAllBytes()));

        assertEquals(200, response.getStatus());
        assertArrayEquals(body, forwarded.get());
    }

    private static MockHttpServletRequest chunkedRequest(byte[] body) {
        MockHttpServletRequest request = new MockHttpServletRequest("PUT", "/api/design/boards/HLD") {
            @Override public long getContentLengthLong() { return -1; }
        };
        request.setContent(body);
        return request;
    }
}
