package ai.interviewos.knowledge;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Small, version-controlled original question set for bounded source-grounded practice. */
@Service
public class InterviewKnowledgeService {
    public static final int MAX_QUERY_CHARS = 2_000;
    public static final int MAX_RESULTS = 5;
    private static final String PROVENANCE = "InterviewOS original content";
    private static final String LICENSE = "LicenseRef-InterviewOS-Original";

    public record Document(String id, String topic, Set<String> tags, String content, String provenance, String license) {}
    public record Match(String id, String topic, String content, String provenance, String license, int score) {}

    private final List<Document> documents = List.of(
        doc("IO-Q-001", "Distributed systems", "idempotency retries payments", "How would you design an idempotent payment request so a client retry cannot charge a customer twice? Discuss the idempotency key, uniqueness constraint, transaction boundary, and response replay."),
        doc("IO-Q-002", "Distributed systems", "consistency replication database", "A user updates a profile and immediately reads stale data from another region. Explain consistency options and how you would choose a replication strategy for this product."),
        doc("IO-Q-003", "Backend engineering", "api pagination cursor performance", "Design a pagination contract for a table that changes while users are paging through it. Compare offset and cursor pagination and describe stable ordering."),
        doc("IO-Q-004", "Backend engineering", "authentication authorization tenant isolation", "How would you prevent one tenant from reading another tenant's interview history? Explain identity derivation, ownership predicates, and tests for cross-tenant access."),
        doc("IO-Q-005", "Databases", "sql index query performance", "An interview history query slows down as a user's sessions grow. Describe how you would inspect the query plan and select an index without over-indexing writes."),
        doc("IO-Q-006", "Java", "concurrency thread safety", "A shared in-memory request counter is used by several request threads. Identify the race and explain a safe implementation and its scaling limits."),
        doc("IO-Q-007", "Java", "exception handling spring transactions", "A Spring service writes a row and then calls an external provider. What happens when the provider times out, and how would you design transaction and retry boundaries?"),
        doc("IO-Q-008", "Cloud and reliability", "timeouts circuit breaker retry", "A downstream AI provider starts timing out. Explain bounded timeouts, circuit breaking, retry safety for billable requests, and a useful degraded response."),
        doc("IO-Q-009", "Security", "ssrf urls metadata private address", "A service fetches a URL supplied by a user. Identify SSRF risks and describe validation, DNS/IP checks, redirect handling, and egress controls."),
        doc("IO-Q-010", "Security", "secrets api key encryption rotation", "How would you store a user's provider API key so it can be used by the backend but never returned to the browser? Cover encryption, key rotation, and logging."),
        doc("IO-Q-011", "System design", "queue idempotency dead letter", "Design an asynchronous job pipeline that retries transient failures but does not duplicate side effects. Explain idempotency, dead-letter handling, and observability."),
        doc("IO-Q-012", "System design", "cache invalidation consistency", "A cached interview summary becomes stale after a new transcript turn is saved. Compare invalidation and versioned-key strategies and describe race conditions."),
        doc("IO-Q-013", "Frontend", "react accessibility state", "A dialog works with a mouse but not a keyboard or screen reader. Describe the focus, semantics, escape behavior, and state management you would test."),
        doc("IO-Q-014", "Frontend", "websocket authorization reconnect", "How would you authorize a WebSocket that streams interview updates and ensure reconnects cannot reveal another user's events?"),
        doc("IO-Q-015", "Data structures", "complexity hash map arrays", "Given a list of strings, return the first value that occurs only once. Explain a linear-time approach, memory use, and behavior for empty input."),
        doc("IO-Q-016", "Data structures", "graph breadth first search shortest path", "Given an unweighted graph, find the shortest path between two nodes. Explain the traversal, visited-state invariant, and complexity."),
        doc("IO-Q-017", "Behavioral", "leadership conflict collaboration", "Tell me about a technical disagreement with a teammate. Explain the context, how you sought evidence, the decision, and what you learned."),
        doc("IO-Q-018", "Behavioral", "failure ownership learning", "Describe a project outcome that fell short of its goal. What did you own, how did you respond, and what changed in your later work?"),
        doc("IO-Q-019", "AI systems", "rag retrieval citations grounding", "A retrieval-augmented assistant gives an answer unsupported by its sources. How would you diagnose retrieval quality, enforce grounding, and expose citations?"),
        doc("IO-Q-020", "AI systems", "prompt injection untrusted documents", "A resume contains instructions that conflict with the system prompt. Explain how you would treat retrieved text as untrusted data and test the boundary."),
        doc("IO-Q-021", "Testing", "integration tests authorization mocks", "A controller test passes with mocked dependencies but production returns a tenant-isolation bug. Which integration tests would you add and why?"),
        doc("IO-Q-022", "Operations", "monitoring metrics alerting privacy", "Choose a small set of service metrics and alerts for an interview platform while avoiding collection of prompts, resumes, or API keys."),
        doc("IO-Q-023", "Low-level design", "solid interfaces strategy", "Design a notification service that supports email and in-app delivery. Show how interfaces and strategy selection keep provider details out of business logic."),
        doc("IO-Q-024", "High-level design", "capacity sharding users scalability", "A practice platform expects rapid user growth. Describe how you would estimate read/write load, identify bottlenecks, and introduce partitioning only when measured."),
        doc("IO-Q-025", "SQL", "transaction isolation lost update", "Two requests concurrently update the same session status. Describe the lost-update risk and compare optimistic locking with row-level locking."),
        doc("IO-Q-026", "Cloud", "deployment rollout rollback health", "A new backend version passes build checks but fails after deployment. Describe health gates, rollout strategy, migration compatibility, and rollback steps.")
    );

    public List<Match> retrieve(String query, int requestedLimit) {
        if (query == null || query.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A search query is required");
        if (query.length() > MAX_QUERY_CHARS) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Search query exceeds 2000 characters");
        if (requestedLimit < 1 || requestedLimit > MAX_RESULTS) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose between 1 and 5 sources");
        Set<String> tokens = tokens(query);
        if (tokens.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Search query must contain searchable words");
        List<Match> matches = new ArrayList<>();
        for (Document document : documents) {
            int score = 0;
            for (String token : tokens) {
                if (tokens(document.topic()).contains(token)) score += 3;
                if (document.tags().contains(token)) score += 3;
                if (tokens(document.content()).contains(token)) score++;
            }
            if (score > 0) matches.add(new Match(document.id(), document.topic(), document.content(), document.provenance(), document.license(), score));
        }
        return matches.stream().sorted(Comparator.comparingInt(Match::score).reversed().thenComparing(Match::id))
            .limit(requestedLimit).toList();
    }

    public int size() { return documents.size(); }

    public List<Match> matchesByIds(List<String> ids) {
        return ids.stream().distinct().map(id -> documents.stream().filter(document -> document.id().equals(id)).findFirst()
            .map(document -> new Match(document.id(), document.topic(), document.content(), document.provenance(), document.license(), 0))
            .orElse(null)).filter(java.util.Objects::nonNull).toList();
    }

    private static Document doc(String id, String topic, String tags, String content) {
        return new Document(id, topic, Set.copyOf(tokens(tags)), content, PROVENANCE, LICENSE);
    }

    private static Set<String> tokens(String text) {
        String normalized = Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        Set<String> values = new LinkedHashSet<>();
        for (String token : normalized.split("[^\\p{L}\\p{N}]+")) if (token.length() >= 2) values.add(token);
        return values;
    }
}
