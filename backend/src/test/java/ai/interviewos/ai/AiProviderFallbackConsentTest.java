package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiProviderFallbackConsentTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AiProviderService service = new AiProviderService(jdbc, signingKey(), RestClient.builder());

    @Test
    void consentMutationIsScopedToAuthenticatedOwnerAndProvider() {
        UUID owner = UUID.randomUUID();
        when(jdbc.update(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(true),
            org.mockito.ArgumentMatchers.eq(owner), org.mockito.ArgumentMatchers.eq("groq"))).thenReturn(1);
        service.setFallbackAllowed(owner, "groq", true);

        verify(jdbc).update(argThat((String sql) -> sql.contains("owner_id=? AND provider=?")), eq(true), eq(owner), eq("groq"));
    }

    @Test
    void openRouterMayBeEnabledForMetadataGatedFallback() {
        UUID owner = UUID.randomUUID();
        when(jdbc.update(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(true),
            org.mockito.ArgumentMatchers.eq(owner), org.mockito.ArgumentMatchers.eq("openrouter"))).thenReturn(1);

        service.setFallbackAllowed(owner, "openrouter", true);

        verify(jdbc).update(argThat((String sql) -> sql.contains("owner_id=? AND provider=?")), eq(true), eq(owner), eq("openrouter"));
    }

    @Test
    void unsupportedProviderCannotBeAllowedAsFallback() {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.setFallbackAllowed(UUID.randomUUID(), "openai", true));

        assertEquals(400, error.getStatusCode().value());
        verify(jdbc, never()).update(any(String.class), any(Object.class), any(Object.class), any(Object.class));
    }

    private static SecretKey signingKey() {
        return new SecretKeySpec(new byte[32], "HmacSHA256");
    }
}
