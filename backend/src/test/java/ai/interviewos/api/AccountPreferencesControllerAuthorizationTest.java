package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ai.interviewos.api.AccountPreferencesService.AccountPreferences;
import ai.interviewos.api.AccountPreferencesService.PreferenceRequest;
import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import java.util.List;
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

@WebMvcTest(AccountPreferencesController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class AccountPreferencesControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean AccountPreferencesService preferences;

    @Test
    void rejectsAnonymousAndRolelessRequestsWithoutCallingTheService() throws Exception {
        mvc.perform(get("/api/profile/preferences")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/profile/preferences").contentType(MediaType.APPLICATION_JSON)
                .content("{\"defaultInterviewLanguage\":\"Hindi\"}"))
            .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/profile/preferences").with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))))
            .andExpect(status().isForbidden());
        verifyNoInteractions(preferences);
    }

    @Test
    void readUsesTheAuthenticatedOwnerAndReturnsDefaultLanguage() throws Exception {
        UUID owner = UUID.randomUUID();
        when(preferences.read(owner)).thenReturn(AccountPreferences.defaults());

        mvc.perform(get("/api/profile/preferences").with(user(owner)))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.defaultInterviewLanguage").value("English"));

        verify(preferences).read(owner);
    }

    @Test
    void putDerivesOwnerFromTheJwtAndReturnsTheStoredPreference() throws Exception {
        UUID owner = UUID.randomUUID();
        when(preferences.save(eq(owner), eq(new PreferenceRequest("Hindi"))))
            .thenReturn(new AccountPreferences("Hindi", null));

        mvc.perform(put("/api/profile/preferences").with(user(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"defaultInterviewLanguage\":\"Hindi\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.defaultInterviewLanguage").value("Hindi"));

        verify(preferences).save(owner, new PreferenceRequest("Hindi"));
    }

    @Test
    void invalidJwtSubjectIsRejectedBeforeReadingAnyPreference() throws Exception {
        var invalidSubject = jwt().jwt(token -> token.subject("not-a-uuid"))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));

        mvc.perform(get("/api/profile/preferences").with(invalidSubject))
            .andExpect(status().isUnauthorized());
        verifyNoInteractions(preferences);
    }

    private static org.springframework.test.web.servlet.request.RequestPostProcessor user(UUID owner) {
        return jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
    }
}
