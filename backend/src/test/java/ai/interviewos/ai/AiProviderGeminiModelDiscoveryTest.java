package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

class AiProviderGeminiModelDiscoveryTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void returnsChatCompatibleIdsWithoutModelsPrefixAndExcludesNonGenerationModels() throws Exception {
        var catalog = mapper.readTree("""
            {
              "models": [
                {"name":"models/gemini-next-flash","supportedGenerationMethods":["generateContent","countTokens"]},
                {"name":"models/text-embedding-current","supportedGenerationMethods":["embedContent"]},
                {"name":"gemini-custom-preview","supportedGenerationMethods":["generateContent"]},
                {"name":"models/gemini-no-capabilities"},
                {"name":"models/gemini-next-flash","supportedGenerationMethods":["generateContent"]}
              ]
            }
            """);

        assertEquals(List.of("gemini-next-flash", "gemini-custom-preview"), AiProviderService.geminiChatModelIds(catalog));
    }

    @Test
    void returnsEmptyWhenGeminiCatalogHasNoModelArray() throws Exception {
        assertEquals(List.of(), AiProviderService.geminiChatModelIds(mapper.readTree("{}")));
    }
}
