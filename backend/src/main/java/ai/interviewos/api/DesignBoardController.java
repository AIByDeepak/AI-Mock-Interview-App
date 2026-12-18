package ai.interviewos.api;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

import ai.interviewos.design.DesignBoardService;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/design/boards")
public class DesignBoardController {
    private static final Set<String> BOARD_FIELDS = Set.of("nodes", "edges");
    private static final Set<String> NODE_FIELDS = Set.of("id", "kind", "title", "detail", "x", "y");
    private static final Set<String> EDGE_FIELDS = Set.of("id", "from", "to", "label");
    private final DesignBoardService boards;

    public DesignBoardController(DesignBoardService boards) {
        this.boards = boards;
    }

    @GetMapping("/{mode}")
    public Map<String, Object> get(@PathVariable String mode, @AuthenticationPrincipal Jwt jwt) {
        DesignBoardService.BoardSnapshot snapshot = boards.load(owner(jwt), mode);
        return Map.of("mode", mode.toUpperCase(java.util.Locale.ROOT), "diagram", snapshot.diagram(), "saved", snapshot.saved());
    }

    @PutMapping("/{mode}")
    public Map<String, Object> put(@PathVariable String mode, @RequestBody JsonNode diagram,
                                   @AuthenticationPrincipal Jwt jwt) {
        validateShape(diagram);
        boards.save(owner(jwt), mode, diagram);
        return Map.of("saved", true, "mode", mode.toUpperCase(java.util.Locale.ROOT));
    }

    @DeleteMapping("/{mode}")
    public Map<String, Object> delete(@PathVariable String mode, @AuthenticationPrincipal Jwt jwt) {
        boards.delete(owner(jwt), mode);
        return Map.of("deleted", true, "mode", mode.toUpperCase(java.util.Locale.ROOT));
    }

    private static UUID owner(Jwt jwt) {
        if (jwt == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        try { return UUID.fromString(jwt.getSubject()); }
        catch (IllegalArgumentException exception) { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required"); }
    }

    private static void validateShape(JsonNode diagram) {
        if (diagram == null || !diagram.isObject()) throw invalidShape();
        requireOnlyFields(diagram, BOARD_FIELDS);
        JsonNode nodes = diagram.get("nodes");
        JsonNode edges = diagram.get("edges");
        if (nodes == null || !nodes.isArray() || edges == null || !edges.isArray()) throw invalidShape();
        for (JsonNode node : nodes) {
            if (!node.isObject()) throw invalidShape();
            requireOnlyFields(node, NODE_FIELDS);
        }
        for (JsonNode edge : edges) {
            if (!edge.isObject()) throw invalidShape();
            requireOnlyFields(edge, EDGE_FIELDS);
        }
    }

    private static void requireOnlyFields(JsonNode object, Set<String> allowed) {
        object.fieldNames().forEachRemaining(name -> {
            if (!allowed.contains(name)) throw invalidShape();
        });
    }

    private static ResponseStatusException invalidShape() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Design board contains an unexpected JSON field or shape");
    }
}
