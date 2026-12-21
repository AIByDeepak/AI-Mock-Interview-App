package ai.interviewos.api;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class LearningPlanService {
    public static final int MIN_DAILY_TARGET = 1;
    public static final int MAX_DAILY_TARGET = 5;
    public static final int MIN_WEEKLY_TARGET = 1;
    public static final int MAX_WEEKLY_TARGET = 10;
    public static final int MAX_TARGET_ROLE_CHARS = 100;
    public static final int MAX_TOPICS = 100;
    public static final int MAX_TOPIC_CHARS = 80;
    public static final Set<String> PRACTICE_GOALS = Set.of("balanced", "coding", "system-design", "communication", "technical-depth");

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public LearningPlanService(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public LearningPlan read(UUID ownerId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            SELECT daily_target, weekly_target, practice_goal, target_role, completed_topics::text AS completed_topics, updated_at
            FROM user_learning_plan WHERE owner_id=?
            """, ownerId);
        if (rows.isEmpty()) return LearningPlan.defaults();
        Map<String, Object> row = rows.getFirst();
        try {
            List<String> topics = mapper.readValue(String.valueOf(row.get("completed_topics")), new TypeReference<>() {});
            return new LearningPlan(((Number) row.get("daily_target")).intValue(), ((Number) row.get("weekly_target")).intValue(),
                String.valueOf(row.get("practice_goal")), String.valueOf(row.get("target_role")), topics, instant(row.get("updated_at")));
        } catch (JsonProcessingException | ClassCastException invalidStoredPlan) {
            throw new IllegalStateException("Stored learning plan is invalid", invalidStoredPlan);
        }
    }

    @Transactional
    public LearningPlan save(UUID ownerId, LearningPlanRequest request) {
        LearningPlan validated = validate(request);
        String topicsJson;
        try {
            topicsJson = mapper.writeValueAsString(validated.completedTopics());
        } catch (JsonProcessingException impossible) {
            throw new IllegalStateException("Could not encode learning plan topics", impossible);
        }
        jdbc.update("""
            INSERT INTO user_learning_plan(owner_id,daily_target,weekly_target,practice_goal,target_role,completed_topics,updated_at)
            VALUES (?,?,?,?,?,CAST(? AS jsonb),now())
            ON CONFLICT(owner_id) DO UPDATE SET daily_target=EXCLUDED.daily_target,weekly_target=EXCLUDED.weekly_target,
                practice_goal=EXCLUDED.practice_goal,target_role=EXCLUDED.target_role,
                completed_topics=EXCLUDED.completed_topics,updated_at=now()
            """, ownerId, validated.dailyTarget(), validated.weeklyTarget(), validated.practiceGoal(), validated.targetRole(), topicsJson);
        return read(ownerId);
    }

    static LearningPlan validate(LearningPlanRequest request) {
        if (request == null || request.dailyTarget() == null || request.dailyTarget() < MIN_DAILY_TARGET || request.dailyTarget() > MAX_DAILY_TARGET)
            throw badRequest("Daily target must be between 1 and 5 sessions");
        if (request.weeklyTarget() == null || request.weeklyTarget() < MIN_WEEKLY_TARGET || request.weeklyTarget() > MAX_WEEKLY_TARGET)
            throw badRequest("Weekly target must be between 1 and 10 sessions");
        if (request.practiceGoal() == null || !PRACTICE_GOALS.contains(request.practiceGoal()))
            throw badRequest("Practice goal is not supported");
        String role = request.targetRole();
        if (role == null) throw badRequest("Target role is required");
        role = role.trim();
        if (role.length() > MAX_TARGET_ROLE_CHARS || role.codePoints().anyMatch(Character::isISOControl))
            throw badRequest("Target role must be at most 100 characters and contain no control characters");
        role = role.replaceAll("\\s+", " ");
        List<String> requestedTopics = request.completedTopics();
        if (requestedTopics == null || requestedTopics.size() > MAX_TOPICS)
            throw badRequest("Completed topics must contain at most 100 items");
        List<String> topics = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String raw : requestedTopics) {
            if (raw == null) throw badRequest("Completed topics must be text values");
            String topic = raw.trim();
            if (topic.isEmpty() || topic.length() > MAX_TOPIC_CHARS || topic.codePoints().anyMatch(Character::isISOControl))
                throw badRequest("Each completed topic must be 1 to 80 characters and contain no control characters");
            if (seen.add(topic.toLowerCase(java.util.Locale.ROOT))) topics.add(topic);
        }
        return new LearningPlan(request.dailyTarget(), request.weeklyTarget(), request.practiceGoal(), role, topics, null);
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static Instant instant(Object value) {
        if (value instanceof Timestamp timestamp) return timestamp.toInstant();
        if (value instanceof java.util.Date date) return date.toInstant();
        if (value instanceof Instant instant) return instant;
        return value == null ? null : Instant.parse(String.valueOf(value));
    }

    public record LearningPlanRequest(Integer dailyTarget, Integer weeklyTarget, String practiceGoal, String targetRole, List<String> completedTopics) {}
    public record LearningPlan(int dailyTarget, int weeklyTarget, String practiceGoal, String targetRole, List<String> completedTopics, Instant updatedAt) {
        static LearningPlan defaults() { return new LearningPlan(1, 3, "balanced", "", List.of(), null); }
    }
}
