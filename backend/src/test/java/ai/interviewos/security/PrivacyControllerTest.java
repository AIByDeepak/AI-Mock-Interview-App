package ai.interviewos.security;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import ai.interviewos.api.PrivacyController;
import ai.interviewos.api.PrivacyExportService;
import ai.interviewos.api.ContextConsentService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(PrivacyController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class, AuthRateLimitFilter.class})
class PrivacyControllerTest {
    @Autowired MockMvc mvc;
    @MockBean PrivacyExportService exports;
    @MockBean ContextConsentService consents;

    @Test
    void exportRequiresAnAuthenticatedAccount() throws Exception {
        mvc.perform(get("/api/privacy/export")).andExpect(status().isUnauthorized());
    }

    @Test
    void exportIsAnAttachmentAndUsesTheAuthenticatedSubject() throws Exception {
        UUID owner = UUID.randomUUID();
        byte[] export = "{\"account\":{\"email\":\"user@example.test\"}}".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        when(exports.export(owner)).thenReturn(export);
        mvc.perform(get("/api/privacy/export")
                .with(jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_JSON))
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("attachment")))
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("interviewos-data-export.json")))
            .andExpect(content().bytes(export));
        verify(exports).export(eq(owner));
    }

    @Test
    void consentReadGrantAndRevokeAreBoundToAuthenticatedSubject() throws Exception {
        UUID owner = UUID.randomUUID();
        when(consents.read(owner)).thenReturn(new ContextConsentService.ConsentStatus(
            ContextConsentService.CURRENT_VERSION, false, null));
        when(consents.grant(owner, ContextConsentService.CURRENT_VERSION)).thenReturn(new ContextConsentService.ConsentStatus(
            ContextConsentService.CURRENT_VERSION, true, java.time.Instant.parse("2026-12-18T00:00:00Z")));
        when(consents.revoke(owner)).thenReturn(new ContextConsentService.ConsentStatus(
            ContextConsentService.CURRENT_VERSION, false, java.time.Instant.parse("2026-12-18T00:01:00Z")));
        var user = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", java.util.List.of("ROLE_USER")))
            .authorities(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_USER"));

        mvc.perform(get("/api/privacy/context-consent").with(user))
            .andExpect(status().isOk()).andExpect(jsonPath("$.granted").value(false));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/privacy/context-consent")
                .with(user).contentType(MediaType.APPLICATION_JSON)
                .content("{\"consentVersion\":\"resume-jd-context-v1\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.granted").value(true))
            .andExpect(jsonPath("$.consentVersion").value("resume-jd-context-v1"));
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/privacy/context-consent").with(user))
            .andExpect(status().isOk()).andExpect(jsonPath("$.granted").value(false));
        verify(consents).read(owner);
        verify(consents).grant(owner, ContextConsentService.CURRENT_VERSION);
        verify(consents).revoke(owner);
    }

    @Test
    void consentEndpointsRequireAuthentication() throws Exception {
        mvc.perform(get("/api/privacy/context-consent")).andExpect(status().isUnauthorized());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/privacy/context-consent")
                .contentType(MediaType.APPLICATION_JSON).content("{\"consentVersion\":\"resume-jd-context-v1\"}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/privacy/context-consent"))
            .andExpect(status().isUnauthorized());
    }
}
