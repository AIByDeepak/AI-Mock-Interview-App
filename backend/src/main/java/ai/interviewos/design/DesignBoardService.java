package ai.interviewos.design;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class DesignBoardService {
    private static final Set<String> MODES = Set.of("HLD", "LLD");
    private static final Set<String> KINDS = Set.of("client", "service", "database", "queue", "class", "load-balancer", "api-gateway", "cache", "cdn", "object-storage", "kubernetes", "interface", "participant");
    private static final int MAX_JSON_CHARS = 100_000;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public record BoardSnapshot(JsonNode diagram, boolean saved) {}

    public DesignBoardService(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public BoardSnapshot load(UUID ownerId, String mode) {
        String normalizedMode = normalizeMode(mode);
        List<String> rows = jdbc.queryForList(
            "SELECT board_json::text FROM user_design_board WHERE owner_id=? AND board_mode=?",
            String.class, ownerId, normalizedMode);
        if (rows.isEmpty()) return new BoardSnapshot(freshBoard(), false);
        try {
            return new BoardSnapshot(mapper.readTree(rows.getFirst()), true);
        } catch (Exception ignored) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Saved design board could not be read");
        }
    }

    public void save(UUID ownerId, String mode, JsonNode board) {
        String normalizedMode = normalizeMode(mode);
        validateBoard(board);
        try {
            String json = mapper.writeValueAsString(board);
            if (json.length() > MAX_JSON_CHARS) throw invalid("Board is too large to save");
            jdbc.update("INSERT INTO user_design_board(owner_id,board_mode,board_json,updated_at) VALUES (?,?,?::jsonb,now()) "
                    + "ON CONFLICT(owner_id,board_mode) DO UPDATE SET board_json=EXCLUDED.board_json,updated_at=now()",
                ownerId, normalizedMode, json);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception ignored) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Design board is not valid JSON");
        }
    }

    public void delete(UUID ownerId, String mode) {
        jdbc.update("DELETE FROM user_design_board WHERE owner_id=? AND board_mode=?", ownerId, normalizeMode(mode));
    }

    static void validateBoard(JsonNode board) {
        if (board == null || !board.isObject() || !board.path("nodes").isArray() || !board.path("edges").isArray()) {
            throw invalid("Board must contain node and edge lists");
        }
        JsonNode nodes = board.path("nodes");
        JsonNode edges = board.path("edges");
        if (nodes.size() > 100 || edges.size() > 400) throw invalid("Board exceeds the supported number of components");

        Set<String> nodeIds = new HashSet<>();
        for (JsonNode node : nodes) {
            String id = boundedText(node, "id", 80);
            String kind = boundedText(node, "kind", 16);
            boundedText(node, "title", 60);
            boundedText(node, "detail", 140);
            if (!KINDS.contains(kind) || !nodeIds.add(id) || !finiteCoordinate(node.path("x")) || !finiteCoordinate(node.path("y"))) {
                throw invalid("Board contains an invalid or duplicate component");
            }
        }

        Set<String> edgeIds = new HashSet<>();
        for (JsonNode edge : edges) {
            String id = boundedText(edge, "id", 80);
            String from = boundedText(edge, "from", 80);
            String to = boundedText(edge, "to", 80);
            boundedText(edge, "label", 60);
            if (!edgeIds.add(id) || !nodeIds.contains(from) || !nodeIds.contains(to) || from.equals(to)) {
                throw invalid("Board contains an invalid connection");
            }
        }
    }

    private static String boundedText(JsonNode node, String field, int maxLength) {
        JsonNode value = node == null ? null : node.get(field);
        if (value == null || !value.isTextual() || value.asText().length() > maxLength) {
            throw invalid("Board contains an invalid " + field);
        }
        return value.asText();
    }

    private static boolean finiteCoordinate(JsonNode value) {
        if (value == null || !value.isNumber()) return false;
        double number = value.asDouble();
        return Double.isFinite(number) && number >= 0 && number < 10_000;
    }

    private static String normalizeMode(String mode) {
        String normalized = mode == null ? "" : mode.toUpperCase(java.util.Locale.ROOT);
        if (!MODES.contains(normalized)) throw invalid("Select HLD or LLD board mode");
        return normalized;
    }

    private static JsonNode freshBoard() {
        try {
            return new ObjectMapper().readTree("{\"nodes\":[],\"edges\":[]}");
        } catch (Exception impossible) {
            throw new IllegalStateException("Unable to create an empty design board", impossible);
        }
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
