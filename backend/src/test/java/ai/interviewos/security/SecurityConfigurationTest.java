package ai.interviewos.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.Base64;
import java.util.List;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.mock.web.MockHttpServletRequest;

import org.junit.jupiter.api.Test;

class SecurityConfigurationTest {
    private final SecurityConfiguration configuration = new SecurityConfiguration();

    @Test
    void refusesAnEphemeralSigningKeyInProduction() {
        assertThrows(IllegalStateException.class, () -> configuration.jwtSigningKey("", "prod,ai"));
        assertThrows(IllegalStateException.class, () -> configuration.jwtSigningKey("", "ai, production"));
        assertThrows(IllegalStateException.class, () -> configuration.jwtSigningKey("", "PRODUCTION"));
    }

    @Test
    void acceptsStableProductionKeyWithAtLeastThirtyTwoBytes() {
        String encoded = Base64.getEncoder().encodeToString(new byte[32]);
        assertEquals(32, configuration.jwtSigningKey(encoded, "prod,ai").getEncoded().length);
    }

    @Test
    void productionCorsRequiresExplicitHttpsOriginsAndKeepsNetlifyAllowed() {
        String netlify = "https://interviewos-ai-382.netlify.app";
        var source = configuration.corsConfigurationSource(netlify, "prod");
        var cors = source.getCorsConfiguration(new MockHttpServletRequest("GET", "/api/health"));
        assertEquals(List.of(netlify), cors.getAllowedOrigins());

        assertThrows(IllegalStateException.class,
            () -> configuration.corsConfigurationSource("*", "production"));
        assertThrows(IllegalStateException.class,
            () -> configuration.corsConfigurationSource("http://interviewos-ai-382.netlify.app", "prod"));
        assertThrows(IllegalStateException.class,
            () -> configuration.corsConfigurationSource("https://example.test/path", "prod"));
    }

    @Test
    void localDevelopmentCorsStillAllowsLoopbackHttpOrigins() {
        var source = configuration.corsConfigurationSource(
            "http://localhost:3000,http://127.0.0.1:3000", "dev");
        var cors = source.getCorsConfiguration(new MockHttpServletRequest("GET", "/api/health"));
        assertEquals(List.of("http://localhost:3000", "http://127.0.0.1:3000"), cors.getAllowedOrigins());
    }

    @Test
    void normalizesSupportedJwtRoleClaimFormatsWithoutGrantingUnknownRoles() {
        assertEquals(List.of(new SimpleGrantedAuthority("ROLE_USER")),
            SecurityConfiguration.roleAuthorities(List.of("ROLE_USER")));
        assertEquals(List.of(new SimpleGrantedAuthority("ROLE_USER")),
            SecurityConfiguration.roleAuthorities(List.of("user")));
        assertEquals(List.of(new SimpleGrantedAuthority("ROLE_USER")),
            SecurityConfiguration.roleAuthorities("ROLE_USER"));
        assertEquals(List.of(new SimpleGrantedAuthority("ROLE_ADMIN")),
            SecurityConfiguration.roleAuthorities(List.of("ADMIN")));
        assertEquals(List.of(), SecurityConfiguration.roleAuthorities(List.of("SUPERUSER", "")));
    }
}
