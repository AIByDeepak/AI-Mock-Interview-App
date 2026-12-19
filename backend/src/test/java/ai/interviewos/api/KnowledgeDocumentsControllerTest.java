package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import ai.interviewos.knowledge.KnowledgeDocumentService;
import ai.interviewos.resume.ResumeDocumentParser;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(KnowledgeDocumentsController.class)
@AutoConfigureMockMvc
@Import(KnowledgeDocumentsControllerTest.TestSecurityConfiguration.class)
class KnowledgeDocumentsControllerTest {
    @Autowired MockMvc mvc;
    @MockBean KnowledgeDocumentService documents;
    @MockBean ResumeDocumentParser parser;

    private UUID owner;
    private org.springframework.test.web.servlet.request.RequestPostProcessor user;

    @TestConfiguration
    static class TestSecurityConfiguration {
        @Bean
        SecurityFilterChain testSecurityFilterChain(HttpSecurity http) throws Exception {
            return http.csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
                .oauth2ResourceServer(resourceServer -> resourceServer.jwt(Customizer.withDefaults()))
                .build();
        }

        @Bean
        JwtDecoder testJwtDecoder() { return token -> null; }
    }

    @BeforeEach
    void setUp() {
        owner = UUID.randomUUID();
        user = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
    }

    @Test
    void uploadParsesBoundedDocumentAndReturnsMetadataWithoutText() throws Exception {
        UUID id = UUID.randomUUID();
        var metadata = new KnowledgeDocumentService.Metadata(id, "portfolio.pdf", 18, Instant.parse("2026-12-18T10:00:00Z"));
        var file = new MockMultipartFile("file", "portfolio.pdf", MediaType.APPLICATION_PDF_VALUE, "%PDF-fake".getBytes());
        when(parser.parse(any())).thenReturn(new ResumeDocumentParser.ParsedResume("portfolio.pdf", "private source text"));
        when(documents.store(eq(owner), any())).thenReturn(metadata);

        mvc.perform(multipart("/api/knowledge/documents").file(file).with(user))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(id.toString()))
            .andExpect(jsonPath("$.filename").value("portfolio.pdf"))
            .andExpect(jsonPath("$.characterCount").value(18))
            .andExpect(jsonPath("$.content").doesNotExist());

        verify(parser).parse(any());
        verify(documents).store(eq(owner), any());
    }

    @Test
    void listAndDeleteUseTheAuthenticatedOwnerId() throws Exception {
        UUID documentId = UUID.randomUUID();
        var metadata = new KnowledgeDocumentService.Metadata(documentId, "notes.txt", 5, Instant.parse("2026-12-18T10:00:00Z"));
        when(documents.list(owner)).thenReturn(List.of(metadata));

        mvc.perform(get("/api/knowledge/documents").with(user))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(documentId.toString()))
            .andExpect(jsonPath("$[0].content").doesNotExist());

        mvc.perform(delete("/api/knowledge/documents/{id}", documentId).with(user))
            .andExpect(status().isNoContent());

        verify(documents).list(owner);
        verify(documents).delete(owner, documentId);
    }

    @Test
    void uploadRequiresAuthenticationBeforeParsingOrStoring() throws Exception {
        var file = new MockMultipartFile("file", "portfolio.txt", MediaType.TEXT_PLAIN_VALUE, "source".getBytes());

        mvc.perform(multipart("/api/knowledge/documents").file(file))
            .andExpect(status().isUnauthorized());

        verifyNoInteractions(documents, parser);
    }
}
