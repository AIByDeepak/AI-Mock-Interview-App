package ai.interviewos.design;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class DesignBoardServiceTest {
    private JdbcTemplate jdbc;
    private DesignBoardService service;
    private final ObjectMapper mapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        service = new DesignBoardService(jdbc, mapper);
    }

    @Test
    void savesOnlyValidatedBoardForAuthenticatedOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        JsonNode board = mapper.readTree("""
            {"nodes":[{"id":"api","kind":"service","title":"API","detail":"Owns interview requests","x":10,"y":20}],"edges":[]}
            """);
        service.save(owner, "hld", board);
        verify(jdbc).update(eq("INSERT INTO user_design_board(owner_id,board_mode,board_json,updated_at) VALUES (?,?,?::jsonb,now()) ON CONFLICT(owner_id,board_mode) DO UPDATE SET board_json=EXCLUDED.board_json,updated_at=now()"),
            eq(owner), eq("HLD"), any(String.class));
    }

    @Test
    void acceptsHldInfrastructureAndLldUmlSequenceComponents() throws Exception {
        UUID owner = UUID.randomUUID();
        JsonNode board = mapper.readTree("""
            {"nodes":[
              {"id":"lb","kind":"load-balancer","title":"Load balancer","detail":"Distribute traffic","x":10,"y":20},
              {"id":"gateway","kind":"api-gateway","title":"API gateway","detail":"Route and authorize","x":240,"y":20},
              {"id":"cache","kind":"cache","title":"Cache","detail":"Low latency","x":470,"y":20},
              {"id":"cdn","kind":"cdn","title":"CDN","detail":"Edge delivery","x":700,"y":20},
              {"id":"store","kind":"object-storage","title":"Object storage","detail":"File blobs","x":930,"y":20},
              {"id":"k8s","kind":"kubernetes","title":"Kubernetes","detail":"Container orchestration","x":10,"y":140},
              {"id":"contract","kind":"interface","title":"InterviewStore","detail":"Repository contract","x":240,"y":140},
              {"id":"actor","kind":"participant","title":"Candidate","detail":"Sequence participant","x":470,"y":140}
            ],"edges":[{"id":"e1","from":"actor","to":"contract","label":"1. submitAnswer()"}]}
            """);

        service.save(owner, "LLD", board);

        verify(jdbc).update(eq("INSERT INTO user_design_board(owner_id,board_mode,board_json,updated_at) VALUES (?,?,?::jsonb,now()) ON CONFLICT(owner_id,board_mode) DO UPDATE SET board_json=EXCLUDED.board_json,updated_at=now()"),
            eq(owner), eq("LLD"), any(String.class));
    }

    @Test
    void rejectsInvalidKindsCoordinatesAndCrossBoardEdges() throws Exception {
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(), "HLD",
            mapper.readTree("{\"nodes\":[{\"id\":\"x\",\"kind\":\"script\",\"title\":\"X\",\"detail\":\"D\",\"x\":1,\"y\":2}],\"edges\":[]}")));
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(), "LLD",
            mapper.readTree("{\"nodes\":[{\"id\":\"x\",\"kind\":\"class\",\"title\":\"X\",\"detail\":\"D\",\"x\":10000,\"y\":2}],\"edges\":[]}")));
        assertThrows(ResponseStatusException.class, () -> service.save(UUID.randomUUID(), "LLD",
            mapper.readTree("{\"nodes\":[],\"edges\":[{\"id\":\"e\",\"from\":\"a\",\"to\":\"b\",\"label\":\"uses\"}]}")));
    }

    @Test
    void loadsBoardOnlyFromTheAuthenticatedOwnerPartition() {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForList(eq("SELECT board_json::text FROM user_design_board WHERE owner_id=? AND board_mode=?"),
            eq(String.class), eq(owner), eq("LLD"))).thenReturn(List.of("{\"nodes\":[],\"edges\":[]}"));
        DesignBoardService.BoardSnapshot loaded = service.load(owner, "lld");
        assertEquals(0, loaded.diagram().path("nodes").size());
        assertEquals(true, loaded.saved());
        verify(jdbc).queryForList(eq("SELECT board_json::text FROM user_design_board WHERE owner_id=? AND board_mode=?"),
            eq(String.class), eq(owner), eq("LLD"));
    }
}
