package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class ApiHealthStateTest {
    @Test
    void reportsNoProviderWhenOnlyTheDefaultProviderNameIsSet() {
        assertEquals("none", ApiController.reportedServerProvider("", "openai"));
        assertEquals("none", ApiController.reportedServerProvider(null, "openai"));
    }

    @Test
    void reportsConfiguredProviderWithoutTrimmingTheSecretIntoResponse() {
        assertEquals("groq", ApiController.reportedServerProvider("server-key", " groq "));
    }

    @Test
    void reportsUnknownIfAKeyExistsButProviderNameIsMissing() {
        assertEquals("unknown", ApiController.reportedServerProvider("server-key", " "));
    }
}
