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
    void usesSupportedCurrentClaudeDefaultModel() {
        AiProviderService providers = new AiProviderService(mockJdbc(),
            new SecretKeySpec(new byte[32], "HmacSHA256"), org.springframework.web.client.RestClient.builder());
        assertEquals("claude-haiku-5-5", providers.catalog("anthropic").defaultModel());
    }

    @Test
    void migrationReplacesOnlyTheRetiredAppDefault() throws Exception {
        String migration = new org.springframework.core.io.ClassPathResource(
            "db/migration/V6__replace_retired_claude_default.sql").getContentAsString(StandardCharsets.UTF_8);

        assertTrue(migration.contains("SET model = 'claude-haiku-5-5'"));
        assertTrue(migration.contains("WHERE provider = 'anthropic' AND model = 'claude-3-5-haiku-latest'"));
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
        assertEquals("Claude rejected the selected model or request. Discover available models and check the selection.", modelError.getReason());
        assertFalse(modelError.getReason().contains(privateUpstreamBody));
        assertFalse(credentialError.getReason().contains(privateUpstreamBody));
    }

    @Test
    void onlyAnthropicBillingCredit402AllowsExplicitlyConsentedFallback() {
        var creditError = AiProviderErrors.anthropic(402, "insufficient credits");
        var billingMessageOnBadRequest = AiProviderErrors.anthropic(400, "billing error");
        var modelError = AiProviderErrors.anthropic(404, "model not found");

        assertTrue(AiProviderErrors.allowsFallback((RuntimeException) creditError));
        assertFalse(AiProviderErrors.allowsFallback((RuntimeException) billingMessageOnBadRequest));
        assertFalse(AiProviderErrors.allowsFallback((RuntimeException) modelError));
        assertTrue(creditError.getReason().contains("billing"));
        assertFalse(creditError.getReason().contains("credit balance too low"));
    }

    private static JdbcTemplate mockJdbc() { return org.mockito.Mockito.mock(JdbcTemplate.class); }
}
