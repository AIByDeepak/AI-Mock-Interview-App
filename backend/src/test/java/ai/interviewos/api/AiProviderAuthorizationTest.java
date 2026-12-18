package ai.interviewos.api;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import ai.interviewos.ai.AiProviderService;
import ai.interviewos.ai.AiRequestQuotaService;
import ai.interviewos.ai.AiRuntimeService;
import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AiProviderController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class AiProviderAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean AiProviderService providers;
    @MockBean AiRequestQuotaService quota;
    @MockBean AiRuntimeService runtime;

    @Test
    void newlyRegisteredUserCanReadAiProviderStatusAndList() throws Exception {
        UUID newUser = UUID.randomUUID();
        when(providers.status(newUser)).thenReturn(Map.of("configured", false));
        when(providers.list(newUser)).thenReturn(List.of(Map.of("id", "groq")));

        mvc.perform(get("/api/ai/status").with(jwt().jwt(token -> token.subject(newUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());
        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(newUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());

        verify(providers).status(newUser);
        verify(providers).list(newUser);
    }

    @Test
    void adminCanManageOwnAiProvidersButRegularUserCannotUseAdminApi() throws Exception {
        UUID admin = UUID.randomUUID();
        when(providers.list(admin)).thenReturn(List.of());
        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(admin.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
            .andExpect(status().isOk());
        mvc.perform(get("/api/admin/summary").with(jwt().jwt(token -> token.subject(UUID.randomUUID().toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isForbidden());
    }

    @Test
    void providerListingIsScopedToEachAuthenticatedAccount() throws Exception {
        UUID firstUser = UUID.randomUUID();
        UUID secondUser = UUID.randomUUID();
        when(providers.list(firstUser)).thenReturn(List.of(Map.of("id", "openai", "configured", true)));
        when(providers.list(secondUser)).thenReturn(List.of(Map.of("id", "openai", "configured", false)));

        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(firstUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());
        mvc.perform(get("/api/ai/providers").with(jwt().jwt(token -> token.subject(secondUser.toString()))
                .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk());

        verify(providers).list(firstUser);
        verify(providers).list(secondUser);
    }

    @Test
    void anonymousRequestsAreRejectedAndProviderWritesUseOnlyTheAuthenticatedOwner() throws Exception {
        mvc.perform(get("/api/ai/providers")).andExpect(status().isUnauthorized());

        UUID owner = UUID.randomUUID();
        mvc.perform(post("/api/ai/providers/groq")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"apiKey\":\"test-key-not-real\",\"model\":\"llama-test\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.apiKey").doesNotExist());
        verify(providers).save(owner, "groq", "test-key-not-real", "llama-test");
    }

    @Test
    void fallbackConsentWriteUsesOnlyTheAuthenticatedOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        mvc.perform(put("/api/ai/providers/groq/fallback")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"allowed\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.allowFallback").value(true));

        verify(providers).setFallbackAllowed(owner, "groq", true);
    }

    @Test
    void requestLimitUpdateUsesOnlyTheAuthenticatedOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        when(quota.setDailyLimit(owner, 7)).thenReturn(Map.of("dailyLimit", 7, "serverMax", 100,
            "requestsUsed", 2, "requestsRemaining", 5));

        mvc.perform(put("/api/ai/usage/limit")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"dailyLimit\":7}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.dailyLimit").value(7))
            .andExpect(jsonPath("$.serverMax").value(100));

        verify(quota).setDailyLimit(owner, 7);
    }

    @Test
    void inferenceTestUsesOnlyTheAuthenticatedOwnersActiveProviderAndReturnsNoModelOutput() throws Exception {
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(new AiProviderService.StoredProvider(
            "groq", "model-id", true, "encrypted-key"));
        when(runtime.testPrimaryProvider(owner)).thenReturn("groq");

        mvc.perform(post("/api/ai/providers/groq/inference-test")
                .with(jwt().jwt(token -> token.subject(owner.toString()))
                    .authorities(new SimpleGrantedAuthority("ROLE_USER"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.inferenceSucceeded").value(true))
            .andExpect(jsonPath("$.provider").value("groq"))
            .andExpect(jsonPath("$.output").doesNotExist());

        verify(providers).activeProvider(owner);
        verify(runtime).testPrimaryProvider(owner);
    }
}
