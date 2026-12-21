package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;

import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.HttpClientErrorException;

class AiProviderErrorsTest {
    @Test
    void usesCurrentAnthropicHaikuModelAsCatalogDefaultWithoutRewritingStoredChoices() {
        AiProviderService providers = new AiProviderService(mockJdbc(),
            new SecretKeySpec(new byte[32], "HmacSHA256"), org.springframework.web.client.RestClient.builder());
        assertEquals("claude-haiku-4-5-20251001", providers.catalog("anthropic").defaultModel());
    }

    @Test
    void convertsModelAndCredentialErrorsToSafeActionableMessages() {
        String privateUpstreamBody = "private-key prompt payload";
        var modelError = AiProviderErrors.sanitized("anthropic", HttpClientErrorException.create(
            HttpStatus.NOT_FOUND, "Not Found", HttpHeaders.EMPTY, privateUpstreamBody.getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8));
        var credentialError = AiProviderErrors.sanitized("anthropic", 401);
        var rateLimitError = AiProviderErrors.sanitized("anthropic", 429);

        assertEquals(HttpStatus.BAD_GATEWAY, modelError.getStatusCode());
        assertEquals(HttpStatus.BAD_GATEWAY, credentialError.getStatusCode());
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, rateLimitError.getStatusCode());
        assertFalse(AiProviderErrors.allowsFallback(rateLimitError), "a provider rate-limit/quota response must not reroute the prompt");
        assertEquals("Claude rejected the selected model or request. Discover available models and check the selection.", modelError.getReason());
        assertFalse(modelError.getReason().contains(privateUpstreamBody));
        assertFalse(credentialError.getReason().contains(privateUpstreamBody));
    }

    @Test
    void recognizedAnthropicBillingCredit400And402AllowFallbackButAuthAndModelErrorsDoNot() {
        var credit402 = AiProviderErrors.anthropic(402,
            "{\"type\":\"error\",\"error\":{\"type\":\"billing_error\",\"message\":\"credit balance too low: private detail\"}}");
        var credit400 = AiProviderErrors.anthropic(400,
            "{\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":\"Billing error: account has insufficient credits; private detail\"}}");
        var hardLimit400 = AiProviderErrors.anthropic(400,
            "{\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":\"The billing hard limit has been reached; private detail\"}}");
        var modelError = AiProviderErrors.anthropic(404, "model not found");
        var credentialError = AiProviderErrors.anthropic(401, "invalid api key and billing credits");
        var permissionsError = AiProviderErrors.anthropic(403, "permission denied; billing credits unavailable");

        assertTrue(AiProviderErrors.allowsFallback((RuntimeException) credit402));
        assertTrue(AiProviderErrors.allowsFallback((RuntimeException) credit400));
        assertTrue(AiProviderErrors.allowsFallback((RuntimeException) hardLimit400));
        assertFalse(AiProviderErrors.allowsFallback((RuntimeException) modelError));
        assertFalse(AiProviderErrors.allowsFallback((RuntimeException) credentialError));
        assertFalse(AiProviderErrors.allowsFallback((RuntimeException) permissionsError));
        assertTrue(credit400.getReason().contains("billing"));
        assertFalse(credit400.getReason().contains("private detail"));
        assertFalse(hardLimit400.getReason().contains("private detail"));
    }

    private static JdbcTemplate mockJdbc() { return org.mockito.Mockito.mock(JdbcTemplate.class); }
}
