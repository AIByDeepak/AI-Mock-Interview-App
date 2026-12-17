package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.UUID;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;

class CredentialCipherTest {
    private final CredentialCipher cipher = new CredentialCipher(new SecretKeySpec(new byte[32], "HmacSHA256"));

    @Test
    void encryptsAndDecryptsForTheSameAccountAndProvider() {
        UUID owner = UUID.randomUUID();
        String encrypted = cipher.encrypt(owner, "groq", "secret-provider-key");
        assertNotEquals("secret-provider-key", encrypted);
        assertEquals("secret-provider-key", cipher.decrypt(owner, "groq", encrypted));
    }

    @Test
    void bindsCredentialCiphertextToTheAccountAndProvider() {
        UUID owner = UUID.randomUUID();
        String encrypted = cipher.encrypt(owner, "groq", "secret-provider-key");
        assertThrows(IllegalStateException.class, () -> cipher.decrypt(UUID.randomUUID(), "groq", encrypted));
        assertThrows(IllegalStateException.class, () -> cipher.decrypt(owner, "openai", encrypted));
    }
}
