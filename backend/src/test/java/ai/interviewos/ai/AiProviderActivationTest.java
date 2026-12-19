package ai.interviewos.ai;

import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.UUID;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.client.RestClient;

class AiProviderActivationTest {
    @Test
    void locksAccountBeforeCheckingAndSwitchingConfiguredProvider() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForObject(contains("SELECT COUNT(*) FROM user_ai_provider"), eq(Integer.class), eq(owner), eq("groq")))
            .thenReturn(1);
        AiProviderService service = new AiProviderService(jdbc, signingKey(), RestClient.builder());

        service.activate(owner, "GrOq", true);

        InOrder ordered = inOrder(jdbc);
        ordered.verify(jdbc).queryForList("SELECT id FROM app_user WHERE id=? FOR UPDATE", UUID.class, owner);
        ordered.verify(jdbc).queryForObject(contains("SELECT COUNT(*) FROM user_ai_provider"), eq(Integer.class), eq(owner), eq("groq"));
        ordered.verify(jdbc).update(contains("UPDATE user_ai_provider SET active=FALSE"), eq(owner));
        ordered.verify(jdbc).update(contains("UPDATE user_ai_provider SET active=?"), eq(true), eq(owner), eq("groq"));
    }

    @Test
    void deletesCanonicalProviderRowWhenRequestUsesDifferentCase() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        UUID owner = UUID.randomUUID();
        AiProviderService service = new AiProviderService(jdbc, signingKey(), RestClient.builder());

        service.delete(owner, "GROQ");

        org.mockito.Mockito.verify(jdbc).update("DELETE FROM user_ai_provider WHERE owner_id=? AND provider=?", owner, "groq");
    }

    private static SecretKey signingKey() {
        return new SecretKeySpec(new byte[32], "HmacSHA256");
    }
}
