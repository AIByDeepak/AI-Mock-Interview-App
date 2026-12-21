package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.time.Instant;

import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

@WebMvcTest(AdminController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class, AdminControllerAuthorizationTest.MetricsTestConfiguration.class,
    AdminControllerAuthorizationTest.ActuatorMetricsAuthorizationProbe.class})
class AdminControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @Autowired MeterRegistry metrics;
    @Autowired ObjectMapper objectMapper;
    @Autowired JwtEncoder jwtEncoder;
    @MockBean JdbcTemplate jdbc;

    @BeforeEach
    void resetMetrics() { metrics.getMeters().forEach(metrics::remove); }

    @TestConfiguration
    static class MetricsTestConfiguration {
        @Bean
        MeterRegistry meterRegistry() { return new SimpleMeterRegistry(); }
    }

    /** Supplies a small test-only handler so authorization can be asserted with a successful admin response. */
    @RestController
    static class ActuatorMetricsAuthorizationProbe {
        @GetMapping("/actuator/metrics")
        Map<String, Object> metrics() { return Map.of("names", List.of("process.uptime")); }
    }

    @Test
    void summaryRejectsAnonymousAndRegularUsersWithoutQueryingAdminData() throws Exception {
        mvc.perform(get("/api/admin/summary")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/admin/summary").with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isForbidden());

        verifyNoInteractions(jdbc);
        assertEquals(0.0, metrics.counter("interviewos.admin.summary.requests").count());
        assertEquals(0, metrics.timer("interviewos.admin.summary.duration").count());
    }

    @Test
    void administratorCanReadSummary() throws Exception {
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM app_user"), eq(Long.class))).thenReturn(7L);
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM interview_session"), eq(Long.class))).thenReturn(12L);
        when(jdbc.queryForList("SELECT role,COUNT(*) AS count FROM app_user GROUP BY role ORDER BY role"))
            .thenReturn(List.of(Map.of("role", "ADMIN", "count", 1L), Map.of("role", "USER", "count", 6L)));

        MvcResult response = mvc.perform(get("/api/admin/summary").with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.users").value(7))
            .andExpect(jsonPath("$.sessions").value(12))
            .andExpect(jsonPath("$.roles[0].role").value("ADMIN"))
            .andReturn();

        Map<String, Object> summary = objectMapper.readValue(response.getResponse().getContentAsByteArray(), new TypeReference<>() {});
        assertEquals(Set.of("users", "sessions", "roles"), summary.keySet(),
            "admin summary must remain aggregate-only; never add identities, prompts, transcripts or credentials");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> roleCounts = (List<Map<String, Object>>) summary.get("roles");
        assertEquals(Set.of("role", "count"), roleCounts.get(0).keySet(),
            "role breakdown must contain aggregate role/count pairs only");
        String serialized = response.getResponse().getContentAsString();
        for (String sensitiveField : List.of("email", "password", "prompt", "transcript", "apiKey", "encrypted_api_key", "owner_id")) {
            org.junit.jupiter.api.Assertions.assertFalse(serialized.contains(sensitiveField),
                "admin summary unexpectedly exposed " + sensitiveField);
        }

        verify(jdbc).queryForObject(eq("SELECT COUNT(*) FROM app_user"), eq(Long.class));
        verify(jdbc).queryForObject(eq("SELECT COUNT(*) FROM interview_session"), eq(Long.class));
        verify(jdbc).queryForList("SELECT role,COUNT(*) AS count FROM app_user GROUP BY role ORDER BY role");
        assertEquals(1.0, metrics.counter("interviewos.admin.summary.requests").count());
        assertEquals(1, metrics.timer("interviewos.admin.summary.duration").count());
    }

    @Test
    void signedJwtRoleClaimsAreConvertedBeforeAdminSummaryAuthorization() throws Exception {
        String userToken = signedToken("USER");
        mvc.perform(get("/api/admin/summary").header("Authorization", "Bearer " + userToken))
            .andExpect(status().isForbidden());
        verifyNoInteractions(jdbc);

        String adminToken = signedToken("ADMIN");
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM app_user"), eq(Long.class))).thenReturn(2L);
        when(jdbc.queryForObject(eq("SELECT COUNT(*) FROM interview_session"), eq(Long.class))).thenReturn(3L);
        when(jdbc.queryForList("SELECT role,COUNT(*) AS count FROM app_user GROUP BY role ORDER BY role"))
            .thenReturn(List.of(Map.of("role", "USER", "count", 2L)));

        mvc.perform(get("/api/admin/summary").header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.users").value(2));
    }

    @Test
    void signedJwtRoleClaimsProtectActuatorMetricsAndAllowAdministratorAccess() throws Exception {
        String userToken = signedToken("USER");
        String adminToken = signedToken("ADMIN");
        for (String path : List.of("/actuator/metrics", "/actuator/metrics/jvm.memory.used",
                "/actuator/prometheus", "/actuator/info")) {
            mvc.perform(get(path).header("Authorization", "Bearer " + userToken))
                .andExpect(status().isForbidden());
        }
        verifyNoInteractions(jdbc);

        mvc.perform(get("/actuator/metrics").header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.names[0]").value("process.uptime"));
        for (String path : List.of("/actuator/metrics/jvm.memory.used", "/actuator/prometheus", "/actuator/info")) {
            mvc.perform(get(path).header("Authorization", "Bearer " + adminToken))
                // This slice provides only the base metrics probe; 404 confirms the signed ADMIN
                // principal passed authorization for the other protected endpoint paths.
                .andExpect(status().isNotFound());
        }
        verifyNoInteractions(jdbc);
    }

    private String signedToken(String role) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .subject(UUID.randomUUID().toString())
            .issuedAt(now)
            .expiresAt(now.plusSeconds(300))
            .claim("roles", List.of(role))
            .build();
        return jwtEncoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }
}
