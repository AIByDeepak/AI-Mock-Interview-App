package ai.interviewos.knowledge;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

/** Reciprocal-rank hybrid retrieval with explicit lexical fallback status. */
@Service
public class KnowledgeRetrievalService {
    public record Result(List<InterviewKnowledgeService.Match> sources, String mode, String status) {}
    private static final int RRF_CONSTANT = 60;
    private final InterviewKnowledgeService lexical;
    private final QdrantHybridRetriever dense;

    public KnowledgeRetrievalService(InterviewKnowledgeService lexical, QdrantHybridRetriever dense) {
        this.lexical = lexical;
        this.dense = dense;
    }

    public Result retrieve(String query, int limit) {
        List<InterviewKnowledgeService.Match> lexicalResults = lexical.retrieve(query, limit);
        QdrantHybridRetriever.Readiness readiness = dense.readiness();
        if (!readiness.available()) return new Result(lexicalResults, "lexical", readiness.status());
        try {
            List<String> denseIds = dense.searchIds(query, limit);
            Map<String, Double> ranks = new HashMap<>();
            addRank(ranks, lexicalResults.stream().map(InterviewKnowledgeService.Match::id).toList());
            addRank(ranks, denseIds);
            List<String> orderedIds = new ArrayList<>(ranks.keySet());
            orderedIds.sort(Comparator.comparingDouble((String id) -> ranks.get(id)).reversed().thenComparing(id -> id));
            List<InterviewKnowledgeService.Match> matches = lexical.matchesByIds(orderedIds).stream().limit(limit).toList();
            return new Result(matches, "hybrid", "available");
        } catch (RuntimeException unavailable) {
            return new Result(lexicalResults, "lexical_fallback", "dense_search_unavailable");
        }
    }

    private static void addRank(Map<String, Double> ranks, List<String> ids) {
        for (int i = 0; i < ids.size(); i++) ranks.merge(ids.get(i), 1d / (RRF_CONSTANT + i + 1), Double::sum);
    }
}
