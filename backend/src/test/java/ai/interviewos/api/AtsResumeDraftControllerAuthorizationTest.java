package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AtsResumeDraftController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class AtsResumeDraftControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean AtsResumeDraftService drafts;

    @Test
    void rejectsAnonymousAndRolelessRequestsBeforeCallingDraftService() throws Exception {
        mvc.perform(get("/api/resume/ats-draft")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/resume/ats-draft").contentType(MediaType.APPLICATION_JSON)
            .content("{\"draft\":{}}")) .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/resume/ats-draft").with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))))
            .andExpect(status().isForbidden());
        verifyNoInteractions(drafts);
    }

    @Test
    void readDerivesOwnerFromAuthenticatedJwtAndReturnsOnlySavedDraft() throws Exception {
        UUID owner = UUID.randomUUID();
        Map<String, String> draft = draft();
        when(drafts.read(owner)).thenReturn(new AtsResumeDraftService.SavedDraft(draft, Instant.parse("2026-12-21T12:00:00Z")));

        mvc.perform(get("/api/resume/ats-draft").with(user(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.draft.fullName").value("Ada Lovelace"))
            .andExpect(jsonPath("$.updatedAt").exists());

        verify(drafts).read(owner);
    }

    @Test
    void savePassesOnlyAuthenticatedOwnerAndBoundedFields() throws Exception {
        UUID owner = UUID.randomUUID();
        Map<String, String> draft = draft();
        when(drafts.save(eq(owner), eq(draft))).thenReturn(new AtsResumeDraftService.SavedDraft(draft, Instant.parse("2026-12-21T12:00:00Z")));
        String body = "{\"draft\":{\"fullName\":\"Ada Lovelace\",\"headline\":\"Engineer\",\"contact\":\"ada@example.test\",\"summary\":\"Builder\",\"skills\":\"Java\",\"experience\":\"Analytical Engine\",\"education\":\"\",\"certifications\":\"\"}}";

        mvc.perform(post("/api/resume/ats-draft").with(user(owner)).contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.draft.fullName").value("Ada Lovelace"));

        verify(drafts).save(owner, draft);
    }

    @Test
    void rejectsInvalidSubjectWithoutAccessingDrafts() throws Exception {
        var invalidSubject = jwt().jwt(token -> token.subject("not-a-uuid"))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        mvc.perform(get("/api/resume/ats-draft").with(invalidSubject)).andExpect(status().isUnauthorized());
        verifyNoInteractions(drafts);
    }

    private static Map<String, String> draft() {
        return Map.of("fullName", "Ada Lovelace", "headline", "Engineer", "contact", "ada@example.test",
            "summary", "Builder", "skills", "Java", "experience", "Analytical Engine", "education", "", "certifications", "");
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor user(UUID owner) {
        return jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
    }
}
