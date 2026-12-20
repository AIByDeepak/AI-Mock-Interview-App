package ai.interviewos.ai;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.ClientHttpRequestExecution;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.stereotype.Component;

/** Caps provider response buffering before any JSON converter can materialize an unbounded body. */
@Component
final class AiProviderResponseBodyLimitInterceptor implements ClientHttpRequestInterceptor {
    static final int MAX_RESPONSE_BYTES = 1024 * 1024;

    @Override
    public ClientHttpResponse intercept(org.springframework.http.HttpRequest request, byte[] body,
                                        ClientHttpRequestExecution execution) throws IOException {
        return new BoundedResponse(execution.execute(request, body));
    }

    private static final class BoundedResponse implements ClientHttpResponse {
        private final ClientHttpResponse delegate;
        private byte[] body;
        private boolean tooLarge;

        private BoundedResponse(ClientHttpResponse delegate) { this.delegate = delegate; }

        @Override
        public InputStream getBody() throws IOException {
            if (tooLarge) throw responseTooLarge();
            if (body == null) {
                try (InputStream stream = delegate.getBody()) {
                    body = stream.readNBytes(MAX_RESPONSE_BYTES + 1);
                }
                if (body.length > MAX_RESPONSE_BYTES) {
                    body = null;
                    tooLarge = true;
                    delegate.close();
                    throw responseTooLarge();
                }
            }
            return new ByteArrayInputStream(body);
        }

        @Override public HttpStatusCode getStatusCode() throws IOException { return delegate.getStatusCode(); }
        @Override public String getStatusText() throws IOException { return delegate.getStatusText(); }
        @Override public HttpHeaders getHeaders() { return delegate.getHeaders(); }
        @Override public void close() { delegate.close(); }

        private static IOException responseTooLarge() {
            return new IOException("AI provider response exceeded the configured size limit");
        }
    }
}
