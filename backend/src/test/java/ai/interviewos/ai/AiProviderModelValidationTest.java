package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.util.UUID;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiProviderModelValidationTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AiProviderService service = new AiProviderService(jdbc, signingKey(), RestClient.builder());

    @Test
    void modelSelectionRejectsControlCharactersBeforeDatabaseWrite() {
        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> service.selectModel(UUID.randomUUID(), "openai", "gpt-4o-mini\r\nInjected"));

        assertEquals(400, exception.getStatusCode().value());
        verify(jdbc, never()).update(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any(),
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    @Test
    void credentialSaveRejectsControlCharactersInModelBeforePersistingCredential() {
        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> service.save(UUID.randomUUID(), "openai", "test-key-not-real", "gpt\u0000-4o-mini"));

        assertEquals(400, exception.getStatusCode().value());
        verify(jdbc, never()).update(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.any(),
            org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    private static SecretKey signingKey() {
        return new SecretKeySpec(new byte[32], "HmacSHA256");
    }
}
