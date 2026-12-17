package ai.interviewos.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.Base64;

import org.junit.jupiter.api.Test;

class SecurityConfigurationTest {
    private final SecurityConfiguration configuration = new SecurityConfiguration();

    @Test
    void refusesAnEphemeralSigningKeyInProduction() {
        assertThrows(IllegalStateException.class, () -> configuration.jwtSigningKey("", "prod,ai"));
    }

    @Test
    void acceptsStableProductionKeyWithAtLeastThirtyTwoBytes() {
        String encoded = Base64.getEncoder().encodeToString(new byte[32]);
        assertEquals(32, configuration.jwtSigningKey(encoded, "prod,ai").getEncoded().length);
    }
}
