package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;
import java.sql.ResultSet;
import org.springframework.jdbc.core.ResultSetExtractor;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiProviderCredentialSaveTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final RestClient http = mock(RestClient.class);
    private final RestClient.Builder builder = mock(RestClient.Builder.class);
    private final RestClient.RequestHeadersUriSpec<?> uriSpec = mock(RestClient.RequestHeadersUriSpec.class);
    private final RestClient.RequestHeadersSpec<?> headersSpec = mock(RestClient.RequestHeadersSpec.class);
    private final RestClient.ResponseSpec responseSpec = mock(RestClient.ResponseSpec.class);
    private AiProviderService service;
    private final String providedKey = "test-key-not-real";

    @BeforeEach
    void configureProviderProbe() {
        when(builder.build()).thenReturn(http);
        doReturn(uriSpec).when(http).get();
        doReturn(headersSpec).when(uriSpec).uri(anyString());
        doReturn(headersSpec).when(headersSpec).header(anyString(), anyString());
        when(headersSpec.retrieve()).thenReturn(responseSpec);
        service = new AiProviderService(jdbc, signingKey(), builder);
    }

    @Test
    void rejectsCredentialBeforePersistenceWhenProviderReturnsNoModels() throws Exception {
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[]}"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.save(UUID.randomUUID(), "openai", providedKey, "gpt-4o-mini"));

        assertEquals(502, error.getStatusCode().value());
        verify(jdbc, never()).update(anyString(), org.mockito.ArgumentMatchers.<Object>any());
    }

    @Test
    void persistsCredentialOnlyAfterProviderReturnsAvailableModels() throws Exception {
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[{\"id\":\"gpt-4o-mini\"}]}"));

        service.save(UUID.randomUUID(), "openai", providedKey, "gpt-4o-mini");

        verify(jdbc).update(anyString(), org.mockito.ArgumentMatchers.<Object>any(),
            org.mockito.ArgumentMatchers.<Object>any(), org.mockito.ArgumentMatchers.<Object>any(),
            org.mockito.ArgumentMatchers.<Object>any());
    }

    @Test
    void rotatingCredentialClearsPriorFallbackConsent() throws Exception {
        UUID owner = UUID.randomUUID();
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[{\"id\":\"llama-3.3-70b-versatile\"}]}"));

        service.save(owner, "groq", providedKey, "llama-3.3-70b-versatile");

        verify(jdbc).update(org.mockito.ArgumentMatchers.argThat(sql -> sql.contains("allow_fallback=FALSE")),
            eq(owner), eq("groq"), org.mockito.ArgumentMatchers.anyString(), eq("llama-3.3-70b-versatile"));
    }

    @Test
    void rejectsModelNotReturnedByCredentialCatalogWithoutPersistingKey() throws Exception {
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[{\"id\":\"gpt-4.1-mini\"}]}"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.save(UUID.randomUUID(), "openai", providedKey, "gpt-4o-mini"));

        assertEquals(400, error.getStatusCode().value());
        verify(jdbc, never()).update(anyString(), org.mockito.ArgumentMatchers.<Object>any());
    }

    @Test
    void selectsAUsableDiscoveredModelWhenNewCredentialHasNoCatalogDefault() throws Exception {
        UUID owner = UUID.randomUUID();
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[{\"id\":\"provider/custom-chat\"}]}"));

        service.save(owner, "openai", providedKey, " ");

        verify(jdbc).update(anyString(), eq(owner), eq("openai"), org.mockito.ArgumentMatchers.anyString(), eq("provider/custom-chat"));
    }

    @Test
    void rejectsModelSelectionAbsentFromCredentialCatalogWithoutUpdatingDatabase() throws Exception {
        UUID owner = UUID.randomUUID();
        String encrypted = new CredentialCipher(signingKey()).encrypt(owner, "openai", providedKey);
        when(jdbc.query(anyString(), org.mockito.ArgumentMatchers.<ResultSetExtractor<String>>any(), eq(owner), eq("openai")))
            .thenAnswer(invocation -> {
                ResultSetExtractor<String> extractor = invocation.getArgument(1);
                ResultSet resultSet = mock(ResultSet.class);
                when(resultSet.next()).thenReturn(true);
                when(resultSet.getString(1)).thenReturn(encrypted);
                return extractor.extractData(resultSet);
            });
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[{\"id\":\"gpt-4.1-mini\"}]}"));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.selectModel(owner, "OPENAI", "gpt-4o-mini"));

        assertEquals(400, error.getStatusCode().value());
        verify(jdbc, never()).update(anyString(), org.mockito.ArgumentMatchers.<Object>any(),
            org.mockito.ArgumentMatchers.<Object>any(), org.mockito.ArgumentMatchers.<Object>any());
    }

    @Test
    void selectingAnotherAvailableModelClearsFallbackConsentAndInferenceStatus() throws Exception {
        UUID owner = UUID.randomUUID();
        String encrypted = new CredentialCipher(signingKey()).encrypt(owner, "groq", providedKey);
        when(jdbc.query(anyString(), org.mockito.ArgumentMatchers.<ResultSetExtractor<String>>any(), eq(owner), eq("groq")))
            .thenAnswer(invocation -> {
                ResultSetExtractor<String> extractor = invocation.getArgument(1);
                ResultSet resultSet = mock(ResultSet.class);
                when(resultSet.next()).thenReturn(true);
                when(resultSet.getString(1)).thenReturn(encrypted);
                return extractor.extractData(resultSet);
            });
        when(responseSpec.body(com.fasterxml.jackson.databind.JsonNode.class))
            .thenReturn(new ObjectMapper().readTree("{\"data\":[{\"id\":\"llama-3.3-70b-versatile\"}]}"));
        when(jdbc.update(eq("UPDATE user_ai_provider SET allow_fallback=CASE WHEN model IS DISTINCT FROM ? THEN FALSE ELSE allow_fallback END,model=?,updated_at=now() WHERE owner_id=? AND provider=?"),
            eq("llama-3.3-70b-versatile"), eq("llama-3.3-70b-versatile"), eq(owner), eq("groq"))).thenReturn(1);

        service.selectModel(owner, "groq", "llama-3.3-70b-versatile");

        var ordered = inOrder(jdbc);
        ordered.verify(jdbc).update("UPDATE user_ai_provider SET allow_fallback=CASE WHEN model IS DISTINCT FROM ? THEN FALSE ELSE allow_fallback END,model=?,updated_at=now() WHERE owner_id=? AND provider=?",
            "llama-3.3-70b-versatile", "llama-3.3-70b-versatile", owner, "groq");
        ordered.verify(jdbc).update("DELETE FROM user_ai_provider_inference_status WHERE owner_id=? AND provider=?",
            owner, "groq");
    }

    private static SecretKey signingKey() {
        return new SecretKeySpec(new byte[32], "HmacSHA256");
    }
}
