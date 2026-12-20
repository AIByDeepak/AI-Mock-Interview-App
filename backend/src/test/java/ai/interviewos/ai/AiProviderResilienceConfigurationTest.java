package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verify;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestClientCustomizer;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.web.client.RestClient;

class AiProviderResilienceConfigurationTest {
    @Test
    void configuresExplicitConnectAndReadTimeoutsOnOutboundRestClient() {
        RestClient.Builder builder = mock(RestClient.Builder.class);
        when(builder.requestFactory(any(ClientHttpRequestFactory.class))).thenReturn(builder);
        when(builder.requestInterceptor(any(ClientHttpRequestInterceptor.class))).thenReturn(builder);
        RestClientCustomizer customizer = new AiProviderResilienceConfiguration()
            .aiProviderTimeouts(new AiProviderResponseBodyLimitInterceptor(), Duration.ofSeconds(2), Duration.ofSeconds(17));

        customizer.customize(builder);

        var captor = org.mockito.ArgumentCaptor.forClass(ClientHttpRequestFactory.class);
        verify(builder).requestFactory(captor.capture());
        verify(builder).requestInterceptor(any(AiProviderResponseBodyLimitInterceptor.class));
        var factory = (AiProviderResilienceConfiguration.ProviderTimeoutRequestFactory) captor.getValue();
        assertEquals(Duration.ofSeconds(2), factory.connectTimeout());
        assertEquals(Duration.ofSeconds(17), factory.readTimeout());
        assertEquals(Duration.ofSeconds(17), factory.requestTimeout(), "provider calls need a total request deadline");
    }
}
