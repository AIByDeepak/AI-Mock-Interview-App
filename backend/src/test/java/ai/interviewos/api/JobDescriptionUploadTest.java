package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.UUID;

import ai.interviewos.ai.AiRuntimeService;
import ai.interviewos.ai.InterviewStrategy;
import ai.interviewos.resume.ResumeDocumentParser;
import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import ai.interviewos.skill.SkillRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ApiController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class JobDescriptionUploadTest {
    @Autowired MockMvc mvc;
    @MockBean SkillRegistry skills;
    @MockBean JdbcTemplate jdbc;
    @MockBean AiRuntimeService ai;
    @MockBean InterviewEvaluationService evaluations;
    @MockBean InterviewStrategy strategy;
    @MockBean ResumeDocumentParser resumeParser;
    @MockBean InterviewTurnPersistenceService turnPersistence;
    @MockBean ContextConsentService consents;

    @Test
    void uploadRequiresAuthenticationAndNeverCallsParserForAnonymousRequests() throws Exception {
        mvc.perform(multipart("/api/job-description/parse")
                .file(new MockMultipartFile("file", "role.txt", "text/plain", "Backend Engineer".getBytes())))
            .andExpect(status().isUnauthorized());
        verifyNoInteractions(resumeParser, ai, consents, jdbc);
    }

    @Test
    void authenticatedUploadReturnsBoundedExtractedTextWithoutPersistenceOrAiSharing() throws Exception {
        UUID owner = UUID.randomUUID();
        var auth = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        var file = new MockMultipartFile("file", "backend-role.txt", "text/plain", "Backend Engineer".getBytes());
        when(resumeParser.parse(any())).thenReturn(new ResumeDocumentParser.ParsedResume("backend-role.txt", "Build APIs and distributed services."));

        mvc.perform(multipart("/api/job-description/parse").file(file).with(auth))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.filename").value("backend-role.txt"))
            .andExpect(jsonPath("$.text").value("Build APIs and distributed services."));

        verify(resumeParser).parse(any());
        verifyNoInteractions(ai, consents, jdbc);
    }

    @Test
    void uploadRejectsParserOutputAboveTheJobDescriptionLimit() throws Exception {
        var auth = jwt().jwt(token -> token.subject(UUID.randomUUID().toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        var file = new MockMultipartFile("file", "role.txt", "text/plain", "role".getBytes());
        when(resumeParser.parse(any())).thenReturn(new ResumeDocumentParser.ParsedResume("role.txt", "x".repeat(20_001)));

        mvc.perform(multipart("/api/job-description/parse").file(file).with(auth))
            .andExpect(status().isBadRequest());

        verify(resumeParser).parse(any());
        verifyNoInteractions(ai, consents, jdbc);
    }
}
