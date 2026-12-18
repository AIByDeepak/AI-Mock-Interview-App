package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class OpenRouterFreePricingTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void acceptsOnlyExactModelWithExplicitZeroTextAndRequestPricing() throws Exception {
        var catalog = mapper.readTree("""
            {"data":[
              {"id":"org/model:free","pricing":{"prompt":"0","completion":"0.000","request":"0"}},
              {"id":"org/model:paid","pricing":{"prompt":"0","completion":"0.0001","request":"0"}}
            ]}
            """);

        assertTrue(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/model:free"));
        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/model"));
        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/model:paid"));
    }

    @Test
    void modelNameFreeMarkerCannotSubstituteForMissingOrMalformedMetadata() throws Exception {
        var catalog = mapper.readTree("""
            {"data":[
              {"id":"org/marked-free:free","pricing":{"prompt":"0","completion":"0"}},
              {"id":"org/bad-price","pricing":{"prompt":"unknown","completion":"0","request":"0"}},
              {"id":"org/request-fee","pricing":{"prompt":"0","completion":"0","request":"0.01"}}
            ]}
            """);

        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/marked-free:free"));
        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/bad-price"));
        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/request-fee"));
        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/not-listed"));
        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(mapper.readTree("{}"), "org/model"));
    }

    @Test
    void duplicateModelMetadataIsAmbiguousAndRejected() throws Exception {
        var catalog = mapper.readTree("""
            {"data":[
              {"id":"org/model","pricing":{"prompt":"0","completion":"0","request":"0"}},
              {"id":"org/model","pricing":{"prompt":"0.1","completion":"0","request":"0"}}
            ]}
            """);

        assertFalse(AiProviderService.openRouterModelHasZeroTextPricing(catalog, "org/model"));
    }

    @Test
    void officialCatalogHttpErrorsFailClosedWithoutSurfacingProviderBody() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://openrouter.ai/api/v1/models"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withServerError().body("sensitive upstream response"));
        AiProviderService service = new AiProviderService(mockJdbc(), new SecretKeySpec(new byte[32], "HmacSHA256"), builder);

        assertFalse(service.isVerifiedZeroPriceOpenRouterModel("org/model"));
        server.verify();
    }

    @Test
    void officialCatalogCanVerifyExplicitlyZeroPricesWithoutSendingCredentials() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://openrouter.ai/api/v1/models"))
            .andExpect(method(HttpMethod.GET))
            .andRespond(withSuccess("""
                {"data":[{"id":"org/model","pricing":{"prompt":"0","completion":"0","request":"0"}}]}
                """, MediaType.APPLICATION_JSON));
        AiProviderService service = new AiProviderService(mockJdbc(), new SecretKeySpec(new byte[32], "HmacSHA256"), builder);

        assertTrue(service.isVerifiedZeroPriceOpenRouterModel("org/model"));
        server.verify();
    }

    private static JdbcTemplate mockJdbc() {
        return org.mockito.Mockito.mock(JdbcTemplate.class);
    }
}
