package ai.interviewos.knowledge;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.text.Normalizer;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;

/** Reciprocal-rank hybrid retrieval with explicit lexical fallback status. */
@Service
public class KnowledgeRetrievalService {
    public record Result(List<InterviewKnowledgeService.Match> sources, String mode, String status) {}
    private static final int RRF_CONSTANT = 60;
    private final InterviewKnowledgeService lexical;
    private final QdrantHybridRetriever dense;
    private final KnowledgeDocumentService documents;

    public KnowledgeRetrievalService(InterviewKnowledgeService lexical, QdrantHybridRetriever dense, KnowledgeDocumentService documents) {
        this.lexical = lexical;
        this.dense = dense;
        this.documents = documents;
    }

    public Result retrieve(UUID ownerId, String query, int limit) {
        List<InterviewKnowledgeService.Match> lexicalResults = lexical.retrieve(query, limit);
        List<InterviewKnowledgeService.Match> personalResults = documents.retrieve(ownerId, query, limit);
        List<InterviewKnowledgeService.Match> lexicalFallback = merge(lexicalResults, personalResults);
        QdrantHybridRetriever.Readiness readiness = dense.readiness();
        if (!readiness.available()) return new Result(rerank(query, lexicalFallback, Map.of(), limit), "lexical", readiness.status());
        try {
            List<String> denseIds = dense.searchIds(query, limit);
            Map<String, Double> ranks = new HashMap<>();
            int maxCandidates = limit * 2;
            addRank(ranks, lexicalResults.stream().map(InterviewKnowledgeService.Match::id).toList(), maxCandidates);
            addRank(ranks, denseIds, maxCandidates);
            List<String> orderedIds = new ArrayList<>(ranks.keySet());
            orderedIds.sort(Comparator.comparingDouble((String id) -> ranks.get(id)).reversed().thenComparing(id -> id));
            List<InterviewKnowledgeService.Match> knownCandidates = merge(lexical.matchesByIds(orderedIds), personalResults);
            List<InterviewKnowledgeService.Match> matches = rerank(query, knownCandidates, ranks, limit);
            return new Result(matches, "hybrid", "available");
        } catch (RuntimeException unavailable) {
            return new Result(rerank(query, lexicalFallback, Map.of(), limit), "lexical_fallback", "dense_search_unavailable");
        }
    }

    private static List<InterviewKnowledgeService.Match> merge(List<InterviewKnowledgeService.Match> first,
        List<InterviewKnowledgeService.Match> second) {
        Map<String, InterviewKnowledgeService.Match> byId = new HashMap<>();
        first.forEach(source -> byId.put(source.id(), source));
        second.forEach(source -> byId.put(source.id(), source));
        return List.copyOf(byId.values());
    }

    private static void addRank(Map<String, Double> ranks, List<String> ids, int maxCandidates) {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < ids.size(); i++) {
            String id = ids.get(i);
            if (id == null || id.isBlank() || !seen.add(id)) continue;
            if (!ranks.containsKey(id) && ranks.size() >= maxCandidates) continue;
            ranks.merge(id, 1d / (RRF_CONSTANT + i + 1), Double::sum);
        }
    }

    /** Deterministic BM25-style lexical reranking over the already bounded, source-filtered RRF pool. */
    static List<InterviewKnowledgeService.Match> rerank(String query,
        List<InterviewKnowledgeService.Match> candidates, Map<String, Double> rrfScores, int limit) {
        List<String> queryTerms = tokens(query);
        if (candidates.isEmpty()) return List.of();
        // A query can normalize to no searchable terms (for example punctuation or
        // single-character tokens). Keep this path stable too: merge() is backed by
        // a hash map, so preserving its iteration order makes citations vary between
        // otherwise identical requests.
        if (queryTerms.isEmpty()) return candidates.stream()
            .sorted(Comparator.comparing(InterviewKnowledgeService.Match::id))
            .limit(limit).toList();

        Map<String, Map<String, Integer>> frequencies = new HashMap<>();
        Map<String, Integer> lengths = new HashMap<>();
        Map<String, Integer> documentFrequency = new HashMap<>();
        int totalLength = 0;
        for (InterviewKnowledgeService.Match candidate : candidates) {
            List<String> words = tokens(candidate.topic() + " " + candidate.content());
            Map<String, Integer> termFrequency = new HashMap<>();
            for (String word : words) termFrequency.merge(word, 1, Integer::sum);
            frequencies.put(candidate.id(), termFrequency);
            lengths.put(candidate.id(), words.size());
            totalLength += words.size();
            for (String queryTerm : new HashSet<>(queryTerms)) {
                if (termFrequency.containsKey(queryTerm)) documentFrequency.merge(queryTerm, 1, Integer::sum);
            }
        }

        double averageLength = candidates.isEmpty() ? 1d : Math.max(1d, (double) totalLength / candidates.size());
        int documentCount = candidates.size();
        return candidates.stream().sorted(Comparator
            .comparingDouble((InterviewKnowledgeService.Match candidate) -> bm25(
                candidate.id(), queryTerms, frequencies, lengths, documentFrequency, averageLength, documentCount)).reversed()
            .thenComparing(Comparator.comparingDouble((InterviewKnowledgeService.Match candidate) ->
                rrfScores.getOrDefault(candidate.id(), 0d)).reversed())
            .thenComparing(InterviewKnowledgeService.Match::id))
            .limit(limit).toList();
    }

    private static double bm25(String id, List<String> queryTerms, Map<String, Map<String, Integer>> frequencies,
        Map<String, Integer> lengths, Map<String, Integer> documentFrequency, double averageLength, int documentCount) {
        Map<String, Integer> termFrequency = frequencies.getOrDefault(id, Map.of());
        int documentLength = lengths.getOrDefault(id, 0);
        double score = 0d;
        Set<String> uniqueTerms = new HashSet<>(queryTerms);
        int covered = 0;
        final double k1 = 1.2d;
        final double b = 0.75d;
        for (String term : uniqueTerms) {
            int tf = termFrequency.getOrDefault(term, 0);
            if (tf == 0) continue;
            covered++;
            int df = documentFrequency.getOrDefault(term, 0);
            double idf = Math.log(1d + (documentCount - df + 0.5d) / (df + 0.5d));
            double normalization = tf + k1 * (1d - b + b * documentLength / averageLength);
            score += idf * (tf * (k1 + 1d)) / normalization;
        }
        // Coverage contributes a small, deterministic tie-shaping signal for multiword queries.
        score += uniqueTerms.isEmpty() ? 0d : 0.25d * covered / uniqueTerms.size();
        return score;
    }

    private static List<String> tokens(String text) {
        if (text == null || text.isBlank()) return List.of();
        String normalized = Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        List<String> terms = new ArrayList<>();
        for (String term : normalized.split("[^\\p{L}\\p{N}]+")) if (term.length() >= 2) terms.add(term);
        return terms;
    }
}
