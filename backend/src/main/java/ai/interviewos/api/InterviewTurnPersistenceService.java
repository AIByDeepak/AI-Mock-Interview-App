package ai.interviewos.api;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Keeps database locks limited to the short session-turn read/write, never provider inference. */
@Service
public class InterviewTurnPersistenceService {
    private final JdbcTemplate jdbc;

    public InterviewTurnPersistenceService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    public String persistOpening(UUID owner, UUID session, String response) {
        lockOwnedSession(owner, session);
        List<Map<String, Object>> existing = jdbc.queryForList(
            "SELECT content FROM interview_turn WHERE session_id=? AND speaker='interviewer' ORDER BY turn_index LIMIT 1", session);
        if (!existing.isEmpty()) return String.valueOf(existing.getFirst().get("content"));
        persist(session, response);
        return response;
    }

    @Transactional
    public String persistFollowUp(UUID owner, UUID session, String response) {
        lockOwnedSession(owner, session);
        List<Map<String, Object>> latest = jdbc.queryForList(
            "SELECT id,turn_index,speaker,content FROM interview_turn WHERE session_id=? ORDER BY turn_index DESC LIMIT 1", session);
        if (!latest.isEmpty() && "interviewer".equals(latest.getFirst().get("speaker"))) {
            return String.valueOf(latest.getFirst().get("content"));
        }
        persist(session, response);
        return response;
    }

    private void lockOwnedSession(UUID owner, UUID session) {
        List<String> statuses = jdbc.query("SELECT status FROM interview_session WHERE id=? AND owner_id=? FOR UPDATE",
            (rs, row) -> rs.getString(1), session, owner);
        if (statuses.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Interview session not found");
        if (!"IN_PROGRESS".equals(statuses.getFirst())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Interview session is already closed");
    }

    private void persist(UUID session, String response) {
        Integer next = jdbc.queryForObject(
            "SELECT COALESCE(MAX(turn_index),0)+1 FROM interview_turn WHERE session_id=?", Integer.class, session);
        jdbc.update("INSERT INTO interview_turn(id,session_id,turn_index,speaker,content) VALUES (?,?,?,?,?)",
            UUID.randomUUID(), session, next, "interviewer", response);
    }
}
