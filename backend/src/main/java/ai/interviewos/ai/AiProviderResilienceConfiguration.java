package ai.interviewos.ai;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;

@Configuration
public class AiProviderResilienceConfiguration {
    @Bean
    RestClientCustomizer aiProviderTimeouts(
        @Value("${ai.provider.connect-timeout:3s}") Duration connectTimeout,
        @Value("${ai.provider.read-timeout:60s}") Duration readTimeout) {
        if (connectTimeout.isNegative() || connectTimeout.isZero() || readTimeout.isNegative() || readTimeout.isZero()) {
            throw new IllegalArgumentException("AI provider timeouts must be positive");
        }
        return builder -> {
            builder.requestFactory(new ProviderTimeoutRequestFactory(connectTimeout, readTimeout));
        };
    }

    static final class ProviderTimeoutRequestFactory extends SimpleClientHttpRequestFactory {
        private final Duration connectTimeout;
        private final Duration readTimeout;

        ProviderTimeoutRequestFactory(Duration connectTimeout, Duration readTimeout) {
            this.connectTimeout = connectTimeout;
            this.readTimeout = readTimeout;
            setConnectTimeout(Math.toIntExact(connectTimeout.toMillis()));
            setReadTimeout(Math.toIntExact(readTimeout.toMillis()));
        }

        Duration connectTimeout() { return connectTimeout; }
        Duration readTimeout() { return readTimeout; }
    }
}
