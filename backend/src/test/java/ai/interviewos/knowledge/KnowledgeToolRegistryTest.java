package ai.interviewos.knowledge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class KnowledgeToolRegistryTest {
    @Test
    void dispatchesOnlyOwnerBoundKnowledgeSearchWithBoundedArguments() {
        KnowledgeRetrievalService knowledge = mock(KnowledgeRetrievalService.class);
        UUID owner = UUID.randomUUID();
        var expected = new KnowledgeRetrievalService.Result(List.of(), "lexical", "available");
        when(knowledge.retrieve(owner, "safe retry design", 3)).thenReturn(expected);
        KnowledgeToolRegistry tools = new KnowledgeToolRegistry(knowledge);

        var result = tools.invoke(owner, KnowledgeToolRegistry.SEARCH_KNOWLEDGE,
            Map.of("query", " safe retry design ", "limit", 3));

        assertEquals(expected, result);
        verify(knowledge).retrieve(owner, "safe retry design", 3);
    }

    @Test
    void rejectsUnknownToolsAndArgumentsBeforeAnyRetrieval() {
        KnowledgeRetrievalService knowledge = mock(KnowledgeRetrievalService.class);
        KnowledgeToolRegistry tools = new KnowledgeToolRegistry(knowledge);
        UUID owner = UUID.randomUUID();

        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> tools.invoke(owner, "fetch_url", Map.of("url", "https://example.invalid"))).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> tools.invoke(owner, KnowledgeToolRegistry.SEARCH_KNOWLEDGE, Map.of("query", "ok", "limit", 3, "extra", true))).getStatusCode().value());
        verifyNoInteractions(knowledge);
    }

    @Test
    void rejectsMissingOwnerAndOversizedOrInvalidSearchParameters() {
        KnowledgeRetrievalService knowledge = mock(KnowledgeRetrievalService.class);
        KnowledgeToolRegistry tools = new KnowledgeToolRegistry(knowledge);
        Map<String, Object> valid = Map.of("query", "safe query", "limit", 3);

        assertEquals(401, assertThrows(ResponseStatusException.class,
            () -> tools.invoke(null, KnowledgeToolRegistry.SEARCH_KNOWLEDGE, valid)).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> tools.invoke(UUID.randomUUID(), KnowledgeToolRegistry.SEARCH_KNOWLEDGE,
                Map.of("query", "q".repeat(KnowledgeToolRegistry.MAX_QUERY_CHARS + 1), "limit", 3))).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> tools.invoke(UUID.randomUUID(), KnowledgeToolRegistry.SEARCH_KNOWLEDGE,
                Map.of("query", "safe query", "limit", 6))).getStatusCode().value());
        verifyNoInteractions(knowledge);
    }
}
