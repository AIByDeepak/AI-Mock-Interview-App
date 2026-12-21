package ai.interviewos.knowledge;

import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Small server-side function registry. Only owner-scoped knowledge search is exposed. */
@Service
public class KnowledgeToolRegistry {
    public static final String SEARCH_KNOWLEDGE = "search_knowledge";
    public static final int MAX_QUERY_CHARS = 200;
    public static final int MAX_RESULTS = 5;

    private final KnowledgeRetrievalService knowledge;

    public KnowledgeToolRegistry(KnowledgeRetrievalService knowledge) {
        this.knowledge = knowledge;
    }

    public KnowledgeRetrievalService.Result invoke(UUID ownerId, String toolName, Map<String, ?> arguments) {
        if (ownerId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        if (!SEARCH_KNOWLEDGE.equals(toolName)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Requested tool is not available");
        }
        if (arguments == null || arguments.size() != 2 || !arguments.containsKey("query") || !arguments.containsKey("limit")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The knowledge search tool arguments are invalid");
        }
        Object rawQuery = arguments.get("query");
        Object rawLimit = arguments.get("limit");
        if (!(rawQuery instanceof String query) || query.isBlank() || query.length() > MAX_QUERY_CHARS
            || query.indexOf('\n') >= 0 || query.indexOf('\r') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The knowledge search query is invalid");
        }
        if (!(rawLimit instanceof Integer limit) || limit < 1 || limit > MAX_RESULTS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The knowledge search result limit is invalid");
        }
        return knowledge.retrieve(ownerId, query.trim(), limit);
    }
}
