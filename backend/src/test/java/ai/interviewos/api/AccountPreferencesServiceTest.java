package ai.interviewos.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import ai.interviewos.api.AccountPreferencesService.AccountPreferences;
import ai.interviewos.api.AccountPreferencesService.PreferenceRequest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

class AccountPreferencesServiceTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private final AccountPreferencesService service = new AccountPreferencesService(jdbc);

    @Test
    void missingPreferenceDefaultsToEnglishForOnlyTheRequestedAccount() {
        UUID owner = UUID.randomUUID();
        when(jdbc.queryForList(anyString(), eq(owner))).thenReturn(List.of());

        assertThat(service.read(owner)).isEqualTo(AccountPreferences.defaults());

        verify(jdbc).queryForList(anyString(), eq(owner));
    }

    @Test
    void readsThePreferenceBoundToTheJwtOwner() {
        UUID ownerA = UUID.randomUUID();
        UUID ownerB = UUID.randomUUID();
        Instant updatedAt = Instant.parse("2026-12-21T00:00:00Z");
        when(jdbc.queryForList(anyString(), eq(ownerA))).thenReturn(List.of(Map.of(
            "default_interview_language", "Hindi", "updated_at", Timestamp.from(updatedAt))));
        when(jdbc.queryForList(anyString(), eq(ownerB))).thenReturn(List.of());

        assertThat(service.read(ownerA).defaultInterviewLanguage()).isEqualTo("Hindi");
        assertThat(service.read(ownerB)).isEqualTo(AccountPreferences.defaults());
        verify(jdbc).queryForList(anyString(), eq(ownerA));
        verify(jdbc).queryForList(anyString(), eq(ownerB));
    }

    @Test
    void savesOnlyCanonicalAllowlistedValuesForTheProvidedOwner() {
        UUID owner = UUID.randomUUID();
        Timestamp updatedAt = Timestamp.from(Instant.parse("2026-12-21T00:00:00Z"));
        when(jdbc.queryForObject(anyString(), eq(Timestamp.class), eq(owner), eq("Hinglish"))).thenReturn(updatedAt);

        AccountPreferences result = service.save(owner, new PreferenceRequest("Hinglish"));

        assertThat(result.defaultInterviewLanguage()).isEqualTo("Hinglish");
        assertThat(result.updatedAt()).isEqualTo(updatedAt.toInstant());
        verify(jdbc).queryForObject(anyString(), eq(Timestamp.class), eq(owner), eq("Hinglish"));
    }

    @Test
    void rejectsAliasesUnsupportedLanguagesAndMissingValuesBeforeDatabaseAccess() {
        UUID owner = UUID.randomUUID();

        assertThatThrownBy(() -> service.save(owner, new PreferenceRequest("en")))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("English, Hindi, or Hinglish");
        assertThatThrownBy(() -> service.save(owner, new PreferenceRequest("French")))
            .isInstanceOf(ResponseStatusException.class).hasMessageContaining("English, Hindi, or Hinglish");
        assertThatThrownBy(() -> service.save(owner, new PreferenceRequest(null)))
            .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.save(owner, null))
            .isInstanceOf(ResponseStatusException.class);

        verifyNoInteractions(jdbc);
    }
}
