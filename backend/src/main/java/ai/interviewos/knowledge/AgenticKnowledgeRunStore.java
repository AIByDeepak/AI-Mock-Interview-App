package ai.interviewos.knowledge;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Persists bounded operational metadata only; never accepts prompts, answers, sources, or credentials. */
@Service
public class AgenticKnowledgeRunStore {
    private final JdbcTemplate jdbc;

    public AgenticKnowledgeRunStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public UUID start(UUID ownerId) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO agentic_knowledge_run(id,owner_id,state) VALUES (?,?,'RUNNING')", id, ownerId);
        event(id, ownerId, "STARTED", 0, 0, null);
        return id;
    }

    public void event(UUID runId, UUID ownerId, String type, int sourceCount, int retrievalIteration, Boolean grounded) {
        jdbc.update("INSERT INTO agentic_knowledge_run_event(run_id,owner_id,event_type,source_count,retrieval_iteration,grounded) "
            + "SELECT id,owner_id,?,?,?,? FROM agentic_knowledge_run WHERE id=? AND owner_id=? AND state='RUNNING'",
            type, sourceCount, retrievalIteration, grounded, runId, ownerId);
    }

    public void complete(UUID runId, UUID ownerId, int sourceCount, int retrievalCount, int planningCount, boolean grounded) {
        jdbc.update("UPDATE agentic_knowledge_run SET state='COMPLETED',final_source_count=?,retrieval_count=?,planning_query_count=?,grounded=?,completed_at=now() "
            + "WHERE id=? AND owner_id=? AND state='RUNNING'", sourceCount, retrievalCount, planningCount, grounded, runId, ownerId);
        event(runId, ownerId, "COMPLETED", sourceCount, retrievalCount, grounded);
    }

    public void fail(UUID runId, UUID ownerId, int sourceCount, int retrievalCount, int planningCount) {
        jdbc.update("UPDATE agentic_knowledge_run SET state='FAILED',initial_source_count=?,retrieval_count=?,planning_query_count=?,completed_at=now() "
            + "WHERE id=? AND owner_id=? AND state='RUNNING'", sourceCount, retrievalCount, planningCount, runId, ownerId);
        event(runId, ownerId, "FAILED", sourceCount, retrievalCount, null);
    }

    public List<Map<String, Object>> list(UUID ownerId, int limit) {
        return jdbc.queryForList("SELECT id,state,initial_source_count AS initialSourceCount,retrieval_count AS retrievalCount, "
            + "planning_query_count AS planningQueryCount,final_source_count AS finalSourceCount,grounded,created_at AS createdAt,completed_at AS completedAt "
            + "FROM agentic_knowledge_run WHERE owner_id=? ORDER BY created_at DESC LIMIT ?", ownerId, Math.min(100, Math.max(1, limit)));
    }

    public List<Map<String, Object>> events(UUID ownerId, UUID runId, int limit) {
        return jdbc.queryForList("SELECT event_type AS type,source_count AS sourceCount,retrieval_iteration AS retrievalIteration,grounded,created_at AS createdAt "
            + "FROM agentic_knowledge_run_event WHERE owner_id=? AND run_id=? ORDER BY id LIMIT ?", ownerId, runId, Math.min(50, Math.max(1, limit)));
    }
}
