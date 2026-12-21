package ai.interviewos.security;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Arrays;
import java.util.List;
import java.util.Collection;
import java.util.Locale;
import jakarta.servlet.DispatcherType;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.OctetSequenceKey;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jose.proc.SecurityContext;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
public class SecurityConfiguration {
    @Bean
    DesignBoardBodySizeFilter designBoardBodySizeFilter(ObjectMapper mapper) {
        return new DesignBoardBodySizeFilter(mapper);
    }

    @Bean
    FilterRegistrationBean<DesignBoardBodySizeFilter> disableDesignBoardBodySizeServletRegistration(
        DesignBoardBodySizeFilter filter) {
        FilterRegistrationBean<DesignBoardBodySizeFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    SecretKey jwtSigningKey(@Value("${JWT_SECRET_BASE64:}") String configuredSecret,
                            @Value("${spring.profiles.active:}") String activeProfiles) {
        byte[] secret;
        if (configuredSecret == null || configuredSecret.isBlank()) {
            if (isProductionProfile(activeProfiles))
                throw new IllegalStateException("JWT_SECRET_BASE64 must be configured when a production profile is active");
            // Local development only. Set JWT_SECRET_BASE64 to a persistent random 32+ byte key in deployment.
            secret = new byte[32];
            new SecureRandom().nextBytes(secret);
        } else {
            try {
                secret = Base64.getDecoder().decode(configuredSecret);
            } catch (IllegalArgumentException exception) {
                throw new IllegalStateException("JWT_SECRET_BASE64 must be valid Base64", exception);
            }
            if (secret.length < 32) throw new IllegalStateException("JWT_SECRET_BASE64 must decode to at least 32 bytes");
        }
        return new SecretKeySpec(secret, "HmacSHA256");
    }

    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtSigningKey) {
        return NimbusJwtDecoder.withSecretKey(jwtSigningKey).macAlgorithm(MacAlgorithm.HS256).build();
    }

    @Bean
    JwtEncoder jwtEncoder(SecretKey jwtSigningKey) {
        OctetSequenceKey signingJwk = new OctetSequenceKey.Builder(jwtSigningKey)
            .keyID("interviewos-hs256")
            .algorithm(JWSAlgorithm.HS256)
            .build();
        return new NimbusJwtEncoder(new ImmutableJWKSet<SecurityContext>(new JWKSet(signingJwk)));
    }

    @Bean
    PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); }

    @Bean
    CorsConfigurationSource corsConfigurationSource(
        @Value("${CORS_ALLOWED_ORIGINS:http://localhost:3000,http://127.0.0.1:3000}") String allowedOrigins,
        @Value("${spring.profiles.active:}") String activeProfiles) {
        List<String> origins = Arrays.stream(allowedOrigins.split(","))
            .map(String::trim).filter(origin -> !origin.isEmpty()).toList();
        if (isProductionProfile(activeProfiles) && (origins.isEmpty() || origins.stream().anyMatch(origin -> !isSecureCorsOrigin(origin)))) {
            throw new IllegalStateException("CORS_ALLOWED_ORIGINS must contain explicit HTTPS origins when a production profile is active");
        }
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        config.setExposedHeaders(List.of("Authorization"));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    private static boolean isProductionProfile(String activeProfiles) {
        return activeProfiles != null && Arrays.stream(activeProfiles.split(","))
            .map(String::trim)
            .anyMatch(profile -> profile.equalsIgnoreCase("prod") || profile.equalsIgnoreCase("production"));
    }

    private static boolean isSecureCorsOrigin(String origin) {
        try {
            java.net.URI uri = java.net.URI.create(origin);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && !uri.getHost().isBlank()
                && uri.getUserInfo() == null && (uri.getRawPath() == null || uri.getRawPath().isEmpty())
                && uri.getQuery() == null && uri.getFragment() == null;
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ApiSecurityErrors securityErrors,
                                           AuthRateLimitFilter authRateLimitFilter,
                                           DesignBoardBodySizeFilter designBoardBodySizeFilter) throws Exception {
        JwtAuthenticationConverter jwtConverter = new JwtAuthenticationConverter();
        jwtConverter.setJwtGrantedAuthoritiesConverter(jwt -> roleAuthorities(jwt.getClaim("roles")));

        http.csrf(csrf -> csrf.disable())
            .exceptionHandling(errors -> errors
                .authenticationEntryPoint(securityErrors)
                .accessDeniedHandler(securityErrors))
            .cors(Customizer.withDefaults())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .addFilterBefore(authRateLimitFilter, UsernamePasswordAuthenticationFilter.class)
            .addFilterAfter(designBoardBodySizeFilter, AuthorizationFilter.class)
            .authorizeHttpRequests(auth -> auth
                // Let Spring render the original exception response. This only applies to
                // container ERROR dispatches; direct requests to /error remain denied.
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                .requestMatchers("/api/auth/register", "/api/auth/login", "/api/health", "/api/modes", "/api/skills", "/actuator/health", "/actuator/health/**").permitAll()
                .requestMatchers("/actuator/prometheus", "/actuator/prometheus/**", "/actuator/metrics", "/actuator/metrics/**", "/actuator/info", "/actuator/info/**")
                    .hasAuthority("ROLE_ADMIN")
                .requestMatchers("/api/auth/**").authenticated()
                .requestMatchers(HttpMethod.GET, "/api/skills/**").permitAll()
                .requestMatchers("/api/ai/**").hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers("/api/voice/**").hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers("/api/knowledge/documents/**").hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers("/api/profile/preferences/**").hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/resume/**").hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers("/api/admin/**").hasAuthority("ROLE_ADMIN")
                .requestMatchers(HttpMethod.POST, "/api/sessions", "/api/sessions/**", "/api/interview/**", "/api/resume/**", "/api/job-description/**", "/api/insights/**", "/api/skills/*/execute")
                    .hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/sessions", "/api/sessions/**")
                    .hasAnyAuthority("ROLE_USER", "ROLE_ADMIN")
                .requestMatchers("/api/**").authenticated()
                .anyRequest().denyAll())
            .oauth2ResourceServer(resourceServer -> resourceServer.jwt(jwt -> jwt.jwtAuthenticationConverter(jwtConverter)));
        return http.build();
    }

    static Collection<GrantedAuthority> roleAuthorities(Object roleClaim) {
        Collection<?> roles;
        if (roleClaim instanceof Collection<?> claimRoles) roles = claimRoles;
        else if (roleClaim instanceof String role) roles = List.of(role);
        else return List.of();
        return roles.stream()
            .filter(String.class::isInstance)
            .map(String.class::cast)
            .map(String::trim)
            .filter(role -> !role.isEmpty())
            .map(role -> role.toUpperCase(Locale.ROOT))
            .map(role -> role.startsWith("ROLE_") ? role : "ROLE_" + role)
            .filter(role -> role.equals("ROLE_USER") || role.equals("ROLE_ADMIN"))
            .distinct()
            .map(SimpleGrantedAuthority::new)
            .map(GrantedAuthority.class::cast)
            .toList();
    }
}
