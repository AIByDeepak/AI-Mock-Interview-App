package ai.interviewos.knowledge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import ai.interviewos.ai.AiRuntimeService;
import ai.interviewos.knowledge.InterviewKnowledgeService.Match;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class AgenticKnowledgeServiceTest {
    @Mock KnowledgeRetrievalService knowledge;
    @Mock AiRuntimeService ai;
    @Mock AgenticKnowledgeRunStore runs;

    private AgenticKnowledgeService service;
    private UUID owner;
    private Match primary;
    private Match supplemental;

    @BeforeEach
    void setUp() {
        service = new AgenticKnowledgeService(knowledge, new KnowledgeToolRegistry(knowledge), ai, new ObjectMapper(), runs);
        owner = UUID.randomUUID();
        org.mockito.Mockito.lenient().when(runs.start(any(UUID.class))).thenReturn(UUID.randomUUID());
        primary = new Match("IO-Q-001", "Idempotency", "Use a unique request key for retries.",
            "InterviewOS original content", "LicenseRef-InterviewOS-Original", 10);
        supplemental = new Match("USER-DOC-notes", "Account notes", "A retry must reuse its original idempotency key.",
            "User-provided private document", "User-owned content", 5);
    }

    @Test
    void plansAtMostTwoOwnerScopedQueriesAndCitesOnlyRetrievedSources() {
        when(knowledge.retrieve(owner, "How do safe payment retries work?", 2))
            .thenReturn(new KnowledgeRetrievalService.Result(List.of(primary), "lexical", "available"));
        when(knowledge.retrieve(owner, "payment retry keys", 2))
            .thenReturn(new KnowledgeRetrievalService.Result(List.of(supplemental), "lexical", "available"));
        when(knowledge.retrieve(owner, "duplicate charges", 2))
            .thenReturn(new KnowledgeRetrievalService.Result(List.of(), "lexical", "available"));
        when(ai.generate(eq(owner), anyString(), anyString()))
            .thenReturn("{\"toolCalls\":[{\"name\":\"search_knowledge\",\"arguments\":{\"query\":\"payment retry keys\",\"limit\":2}},{\"name\":\"search_knowledge\",\"arguments\":{\"query\":\"duplicate charges\",\"limit\":2}}]}")
            .thenReturn("Reuse the original idempotency key [IO-Q-001] [USER-DOC-notes] [NOT-RETURNED].");

        var response = service.answer(owner, "How do safe payment retries work?", 2);

        assertEquals(true, response.get("agentic"));
        assertEquals(true, response.get("grounded"));
        assertEquals(List.of("IO-Q-001", "USER-DOC-notes"), response.get("citedSourceIds"));
        assertEquals(List.of("payment retry keys", "duplicate charges"), response.get("planningQueries"));
        verify(knowledge).retrieve(owner, "How do safe payment retries work?", 2);
        verify(knowledge).retrieve(owner, "payment retry keys", 2);
        verify(knowledge).retrieve(owner, "duplicate charges", 2);
        verify(ai, times(2)).generate(eq(owner), anyString(), anyString());
        verify(runs).complete(any(UUID.class), eq(owner), eq(2), eq(3), eq(2), eq(true));
    }

    @Test
    void noInitialSourcesSkipsBothPlannerAndAnswerCalls() {
        when(knowledge.retrieve(owner, "no source for this", 3))
            .thenReturn(new KnowledgeRetrievalService.Result(List.of(), "lexical", "available"));

        var response = service.answer(owner, "no source for this", null);

        assertEquals(false, response.get("grounded"));
        assertEquals("no_sources", response.get("citationStatus"));
        verifyNoInteractions(ai);
        verify(runs).complete(any(UUID.class), eq(owner), eq(0), eq(1), eq(0), eq(false));
    }

    @Test
    void rejectsMalformedOrOverbroadPlansBeforeFollowUpRetrieval() {
        when(knowledge.retrieve(owner, "safe retries", 3))
            .thenReturn(new KnowledgeRetrievalService.Result(List.of(primary), "lexical", "available"));
        when(ai.generate(eq(owner), anyString(), anyString()))
            .thenReturn("{\"toolCalls\":[{\"name\":\"web\",\"arguments\":{\"query\":\"one\",\"limit\":3}}]}");

        ResponseStatusException failure = assertThrows(ResponseStatusException.class,
            () -> service.answer(owner, "safe retries", null));

        assertEquals(502, failure.getStatusCode().value());
        verify(knowledge).retrieve(owner, "safe retries", 3);
        verify(ai).generate(eq(owner), anyString(), anyString());
        verify(runs).fail(any(UUID.class), eq(owner), eq(1), eq(1), eq(0));
    }

    @Test
    void boundsQuestionAndRequestedSourceCountBeforeModelCalls() {
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> service.answer(owner, " ", null)).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> service.answer(owner, "x".repeat(AgenticKnowledgeService.MAX_QUESTION_CHARS + 1), null)).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
            () -> service.answer(owner, "question", 6)).getStatusCode().value());
        verifyNoInteractions(knowledge, ai);
    }
}
