package ai.interviewos.ai;

import java.time.Duration;
import java.net.http.HttpClient;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;

@Configuration
public class AiProviderResilienceConfiguration {
    @Bean
    RestClientCustomizer aiProviderTimeouts(AiProviderResponseBodyLimitInterceptor responseBodyLimit,
        @Value("${ai.provider.connect-timeout:3s}") Duration connectTimeout,
        @Value("${ai.provider.read-timeout:60s}") Duration readTimeout) {
        if (connectTimeout.isNegative() || connectTimeout.isZero() || readTimeout.isNegative() || readTimeout.isZero()) {
            throw new IllegalArgumentException("AI provider timeouts must be positive");
        }
        return builder -> {
            builder.requestFactory(new ProviderTimeoutRequestFactory(connectTimeout, readTimeout));
            builder.requestInterceptor(responseBodyLimit);
        };
    }

    static final class ProviderTimeoutRequestFactory extends JdkClientHttpRequestFactory {
        private final Duration connectTimeout;
        private final Duration readTimeout;

        ProviderTimeoutRequestFactory(Duration connectTimeout, Duration readTimeout) {
            super(HttpClient.newBuilder().connectTimeout(connectTimeout).build());
            this.connectTimeout = connectTimeout;
            this.readTimeout = readTimeout;
            // JDK HttpClient maps this to HttpRequest.Builder.timeout, bounding the complete
            // request/response exchange in addition to the connection establishment timeout.
            setReadTimeout(readTimeout);
        }

        Duration connectTimeout() { return connectTimeout; }
        Duration readTimeout() { return readTimeout; }
        Duration requestTimeout() { return readTimeout; }
    }
}
