package ai.interviewos.knowledge;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.text.BreakIterator;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import ai.interviewos.resume.ResumeDocumentParser;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Owner-isolated storage for bounded text extracted from PDF, DOCX, and UTF-8 TXT files. */
@Service
public class KnowledgeDocumentService {
    public static final int MAX_DOCUMENTS_PER_OWNER = 50;
    public static final int MAX_PERSONAL_MATCHES = 3;
    private static final int MAX_CHUNK_CHARACTERS = 1_200;
    private static final int CHUNK_OVERLAP_CHARACTERS = 160;
    private static final int MAX_DOCUMENT_CHARACTERS = ResumeDocumentParser.MAX_EXTRACTED_CHARACTERS;
    private final JdbcTemplate jdbc;

    public KnowledgeDocumentService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record Metadata(UUID id, String filename, int characterCount, Instant createdAt) {}

    @Transactional
    public Metadata store(UUID ownerId, ResumeDocumentParser.ParsedResume parsed) {
        requireOwner(ownerId);
        if (parsed == null || parsed.text() == null || parsed.text().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Document text is required");
        }
        String content = parsed.text().strip();
        if (content.length() > MAX_DOCUMENT_CHARACTERS) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Extracted document text exceeds 30000 characters");
        }
        if (content.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Document text is required");
        int characterCount = content.codePointCount(0, content.length());

        List<UUID> accounts = jdbc.query("SELECT id FROM app_user WHERE id=? FOR UPDATE",
            (rs, row) -> rs.getObject("id", UUID.class), ownerId);
        if (accounts.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found");
        List<Metadata> duplicate = jdbc.query("SELECT id,filename,character_count,created_at FROM user_knowledge_document "
                + "WHERE owner_id=? AND content=? ORDER BY created_at,id LIMIT 1",
            (rs, row) -> metadata(rs), ownerId, content);
        if (!duplicate.isEmpty()) return duplicate.getFirst();
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM user_knowledge_document WHERE owner_id=?", Integer.class, ownerId);
        if (count != null && count >= MAX_DOCUMENTS_PER_OWNER) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You have reached the 50-document account limit");
        }

        UUID id = UUID.randomUUID();
        String filename = safeFilename(parsed.filename());
        Timestamp createdAt = jdbc.queryForObject(
            "INSERT INTO user_knowledge_document(id,owner_id,filename,content,character_count) VALUES (?,?,?,?,?) RETURNING created_at",
            Timestamp.class, id, ownerId, filename, content, characterCount);
        return new Metadata(id, filename, characterCount, createdAt == null ? Instant.now() : createdAt.toInstant());
    }

    public List<Metadata> list(UUID ownerId) {
        requireOwner(ownerId);
        return jdbc.query("SELECT id,filename,character_count,created_at FROM user_knowledge_document "
                + "WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT ?",
            (rs, row) -> metadata(rs), ownerId, MAX_DOCUMENTS_PER_OWNER);
    }

    /** Bounded lexical retrieval restricted by the owner predicate; no vectors or external calls are used. */
    public List<InterviewKnowledgeService.Match> retrieve(UUID ownerId, String query, int limit) {
        requireOwner(ownerId);
        if (query == null || query.isBlank() || query.length() > InterviewKnowledgeService.MAX_QUERY_CHARS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Knowledge query is empty or exceeds 2000 characters");
        }
        if (limit < 1 || limit > InterviewKnowledgeService.MAX_RESULTS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose between 1 and 5 sources");
        }
        Set<String> queryTerms = new LinkedHashSet<>(tokens(query));
        if (queryTerms.isEmpty()) return List.of();

        List<StoredContent> documents = jdbc.query("SELECT id,filename,content FROM user_knowledge_document "
                + "WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT ?",
            (rs, row) -> new StoredContent(rs.getObject("id", UUID.class), rs.getString("filename"), rs.getString("content")),
            ownerId, MAX_DOCUMENTS_PER_OWNER);
        List<ChunkCandidate> candidates = new ArrayList<>();
        for (StoredContent document : documents) {
            for (String chunk : chunks(document.content())) {
                List<String> chunkTokens = tokens(chunk);
                if (!chunkTokens.isEmpty()) candidates.add(new ChunkCandidate(document, chunk, chunkTokens));
            }
        }

        if (candidates.isEmpty()) return List.of();
        Map<ChunkCandidate, Map<String, Integer>> frequencies = new HashMap<>();
        Map<ChunkCandidate, Integer> lengths = new HashMap<>();
        Map<String, Integer> documentFrequency = new HashMap<>();
        int totalLength = 0;
        for (ChunkCandidate candidate : candidates) {
            Map<String, Integer> termFrequency = new HashMap<>();
            for (String token : candidate.tokens()) termFrequency.merge(token, 1, Integer::sum);
            frequencies.put(candidate, termFrequency);
            lengths.put(candidate, candidate.tokens().size());
            totalLength += candidate.tokens().size();
            for (String queryTerm : queryTerms) {
                if (termFrequency.containsKey(queryTerm)) documentFrequency.merge(queryTerm, 1, Integer::sum);
            }
        }
        double averageLength = Math.max(1d, (double) totalLength / candidates.size());
        Map<UUID, ScoredDocument> bestByDocument = new HashMap<>();
        for (ChunkCandidate candidate : candidates) {
            Map<String, Integer> termFrequency = frequencies.get(candidate);
            int overlap = (int) queryTerms.stream().filter(termFrequency::containsKey).count();
            if (overlap == 0) continue;
            int coverage = (int) Math.round(100d * overlap / queryTerms.size());
            double rankScore = bm25(candidate, queryTerms, frequencies, lengths, documentFrequency,
                averageLength, candidates.size());
            ScoredDocument scored = new ScoredDocument(candidate.document(), coverage, rankScore, candidate.text());
            ScoredDocument previous = bestByDocument.get(candidate.document().id());
            if (previous == null || scored.rankScore() > previous.rankScore()
                || (scored.rankScore() == previous.rankScore() && scored.score() > previous.score())) {
                bestByDocument.put(candidate.document().id(), scored);
            }
        }
        return bestByDocument.values().stream().sorted(Comparator.comparingDouble(ScoredDocument::rankScore).reversed()
                .thenComparing(Comparator.comparingInt(ScoredDocument::score).reversed())
                .thenComparing(scored -> scored.document().id()))
            .limit(Math.min(limit, MAX_PERSONAL_MATCHES))
            .map(scored -> new InterviewKnowledgeService.Match("USER-DOC-" + scored.document().id(),
                scored.document().filename(), scored.excerpt(), "User-provided private document", "User-owned content",
                scored.score()))
            .toList();
    }

    private static double bm25(ChunkCandidate candidate, Set<String> queryTerms,
        Map<ChunkCandidate, Map<String, Integer>> frequencies, Map<ChunkCandidate, Integer> lengths,
        Map<String, Integer> documentFrequency, double averageLength, int chunkCount) {
        Map<String, Integer> termFrequency = frequencies.getOrDefault(candidate, Map.of());
        int chunkLength = lengths.getOrDefault(candidate, 0);
        double score = 0d;
        final double k1 = 1.2d;
        final double b = 0.75d;
        for (String term : queryTerms) {
            int tf = termFrequency.getOrDefault(term, 0);
            if (tf == 0) continue;
            int df = documentFrequency.getOrDefault(term, 0);
            double idf = Math.log(1d + (chunkCount - df + 0.5d) / (df + 0.5d));
            double normalization = tf + k1 * (1d - b + b * chunkLength / averageLength);
            score += idf * (tf * (k1 + 1d)) / normalization;
        }
        return score;
    }

    @Transactional
    public void delete(UUID ownerId, UUID documentId) {
        requireOwner(ownerId);
        if (documentId == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Knowledge document not found");
        int deleted = jdbc.update("DELETE FROM user_knowledge_document WHERE owner_id=? AND id=?", ownerId, documentId);
        if (deleted == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Knowledge document not found");
    }

    private static Metadata metadata(ResultSet rs) throws SQLException {
        Timestamp createdAt = rs.getTimestamp("created_at");
        return new Metadata(rs.getObject("id", UUID.class), rs.getString("filename"),
            rs.getInt("character_count"), createdAt == null ? null : createdAt.toInstant());
    }

    private static List<String> tokens(String text) {
        if (text == null || text.isBlank()) return List.of();
        List<String> terms = new ArrayList<>();
        for (String term : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
            if (term.length() >= 2) terms.add(term);
        }
        return terms;
    }

    /** Sentence-aware bounded chunks keep long files from crowding relevant passages out of the prompt. */
    private static List<String> chunks(String content) {
        BreakIterator sentences = BreakIterator.getSentenceInstance(Locale.ROOT);
        sentences.setText(content);
        List<String> result = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        int start = sentences.first();
        for (int end = sentences.next(); end != BreakIterator.DONE; start = end, end = sentences.next()) {
            String sentence = content.substring(start, end).strip();
            if (sentence.isEmpty()) continue;
            if (sentence.length() > MAX_CHUNK_CHARACTERS) {
                flushChunk(result, current);
                appendLongSentence(result, sentence);
                continue;
            }
            if (!current.isEmpty() && current.length() + sentence.length() + 1 > MAX_CHUNK_CHARACTERS) {
                String previous = current.toString();
                result.add(previous);
                current = new StringBuilder(overlapTail(previous));
            }
            if (!current.isEmpty()) current.append(' ');
            current.append(sentence);
        }
        flushChunk(result, current);
        if (result.isEmpty() && !content.isBlank()) appendLongSentence(result, content.strip());
        return result;
    }

    private static void flushChunk(List<String> chunks, StringBuilder current) {
        if (!current.isEmpty()) chunks.add(current.toString().strip());
        current.setLength(0);
    }

    private static String overlapTail(String text) {
        int start = Math.max(0, text.length() - CHUNK_OVERLAP_CHARACTERS);
        if (start > 0) {
            int wordBoundary = text.indexOf(' ', start);
            if (wordBoundary >= 0 && wordBoundary < text.length() - 1) start = wordBoundary + 1;
            if (start < text.length() && Character.isLowSurrogate(text.charAt(start))
                && Character.isHighSurrogate(text.charAt(start - 1))) start++;
        }
        return text.substring(start).strip();
    }

    private static void appendLongSentence(List<String> chunks, String text) {
        int start = 0;
        while (start < text.length()) {
            int end = Math.min(text.length(), start + MAX_CHUNK_CHARACTERS);
            if (end < text.length() && Character.isLowSurrogate(text.charAt(end))
                && Character.isHighSurrogate(text.charAt(end - 1))) end--;
            int boundary = end < text.length() ? text.lastIndexOf(' ', end) : end;
            if (boundary > start + MAX_CHUNK_CHARACTERS / 2) end = boundary;
            String chunk = text.substring(start, end).strip();
            if (!chunk.isEmpty()) chunks.add(chunk);
            if (end >= text.length()) break;
            int next = Math.max(start + 1, end - CHUNK_OVERLAP_CHARACTERS);
            if (next < text.length() && Character.isLowSurrogate(text.charAt(next))
                && Character.isHighSurrogate(text.charAt(next - 1))) next++;
            start = next;
        }
    }

    private static void requireOwner(UUID ownerId) {
        if (ownerId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
    }

    private static String safeFilename(String filename) {
        if (filename == null || filename.isBlank()) return "document";
        String leaf = filename.replace('\\', '/');
        leaf = leaf.substring(leaf.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").strip();
        if (leaf.length() > 160) leaf = leaf.substring(leaf.length() - 160);
        return leaf.isBlank() ? "document" : leaf;
    }

    private record StoredContent(UUID id, String filename, String content) {}
    private record ChunkCandidate(StoredContent document, String text, List<String> tokens) {}
    private record ScoredDocument(StoredContent document, int score, double rankScore, String excerpt) {}
}
