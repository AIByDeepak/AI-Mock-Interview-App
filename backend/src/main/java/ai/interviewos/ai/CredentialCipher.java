package ai.interviewos.ai;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

final class CredentialCipher {
    private static final int NONCE_BYTES = 12;
    private final SecretKey encryptionKey;
    private final SecureRandom random = new SecureRandom();

    CredentialCipher(SecretKey signingKey) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(signingKey);
            encryptionKey = new SecretKeySpec(mac.doFinal("interviewos:byok:v1".getBytes(StandardCharsets.UTF_8)), "AES");
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not initialize provider credential encryption", exception);
        }
    }

    String encrypt(UUID owner, String provider, String value) {
        try {
            byte[] nonce = new byte[NONCE_BYTES]; random.nextBytes(nonce);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, encryptionKey, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(aad(owner, provider));
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(ByteBuffer.allocate(nonce.length + encrypted.length).put(nonce).put(encrypted).array());
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not protect provider credential", exception);
        }
    }

    String decrypt(UUID owner, String provider, String value) {
        try {
            byte[] packed = Base64.getDecoder().decode(value);
            if (packed.length <= NONCE_BYTES) throw new GeneralSecurityException("Invalid encrypted credential");
            ByteBuffer buffer = ByteBuffer.wrap(packed);
            byte[] nonce = new byte[NONCE_BYTES]; buffer.get(nonce);
            byte[] encrypted = new byte[buffer.remaining()]; buffer.get(encrypted);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, encryptionKey, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(aad(owner, provider));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException exception) {
            throw new IllegalStateException("Could not decrypt provider credential", exception);
        }
    }

    private static byte[] aad(UUID owner, String provider) {
        return (owner + ":" + provider).getBytes(StandardCharsets.UTF_8);
    }
}
