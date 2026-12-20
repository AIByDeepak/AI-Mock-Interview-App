package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;

import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;

class AiProviderInferenceStatusTest {
    @Test
    void storesInferenceStateOnlyWhenTheCredentialCiphertextStillMatches() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        String encryptedCredential = "owner-bound-ciphertext";
        AiProviderService service = new AiProviderService(jdbc,
            new SecretKeySpec(new byte[32], "HmacSHA256"), RestClient.builder());
        when(jdbc.update(anyString(), eq("verified"), eq("model-a"), eq(owner), eq("groq"), eq(encryptedCredential)))
            .thenReturn(1);

        assertTrue(service.recordInferenceStatus(owner, "GROQ", "model-a", encryptedCredential, "verified"));

        var sql = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(jdbc).update(sql.capture(), eq("verified"), eq("model-a"), eq(owner), eq("groq"), eq(encryptedCredential));
        org.junit.jupiter.api.Assertions.assertTrue(sql.getValue().contains("AND encrypted_api_key=?"));
    }

    @Test
    void rotatedCredentialCannotReceiveTheEarlierRequestsOperationalResult() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        AiProviderService service = new AiProviderService(jdbc,
            new SecretKeySpec(new byte[32], "HmacSHA256"), RestClient.builder());

        assertFalse(service.recordInferenceStatus(owner, "groq", "model-a", "old-ciphertext", "billing_blocked"));

        verify(jdbc).update(org.mockito.ArgumentMatchers.contains("AND encrypted_api_key=?"), eq("billing_blocked"),
            eq("model-a"), eq(owner), eq("groq"), eq("old-ciphertext"));
    }
}
