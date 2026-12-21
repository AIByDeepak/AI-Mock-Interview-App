package ai.interviewos.api;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.SecurityConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

@WebMvcTest(NotificationController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class NotificationControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean NotificationService notifications;

    @Test
    void notificationRoutesRequireAuthentication() throws Exception {
        UUID notification = UUID.randomUUID();
        mvc.perform(get("/api/notifications")).andExpect(status().isUnauthorized());
        mvc.perform(patch("/api/notifications/{id}/read", notification)).andExpect(status().isUnauthorized());
        mvc.perform(patch("/api/notifications/read-all")).andExpect(status().isUnauthorized());
        verifyNoInteractions(notifications);
    }

    @Test
    void listAndReadOperationsAlwaysUseTheJwtOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID notification = UUID.randomUUID();
        var ownerAuth = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        when(notifications.list(eq(owner))).thenReturn(Map.of("items", List.of(), "unreadCount", 0));
        when(notifications.markRead(eq(owner), eq(notification))).thenReturn(Map.of("id", notification, "read_at", "2026-12-20T10:00:00Z"));
        when(notifications.markAllRead(eq(owner))).thenReturn(Map.of("updated", 2));

        mvc.perform(get("/api/notifications").with(ownerAuth))
            .andExpect(status().isOk()).andExpect(jsonPath("$.unreadCount").value(0));
        mvc.perform(patch("/api/notifications/{id}/read", notification).with(ownerAuth))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(notification.toString()));
        mvc.perform(patch("/api/notifications/read-all").with(ownerAuth))
            .andExpect(status().isOk()).andExpect(jsonPath("$.updated").value(2));

        verify(notifications).list(eq(owner));
        verify(notifications).markRead(eq(owner), eq(notification));
        verify(notifications).markAllRead(eq(owner));
    }

    @Test
    void missingForeignNotificationReturnsNotFoundWithoutOwnerOverride() throws Exception {
        UUID owner = UUID.randomUUID();
        UUID foreignNotification = UUID.randomUUID();
        var ownerAuth = jwt().jwt(token -> token.subject(owner.toString()).claim("roles", List.of("ROLE_USER")))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        when(notifications.markRead(eq(owner), eq(foreignNotification)))
            .thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND, "Notification not found"));

        mvc.perform(patch("/api/notifications/{id}/read", foreignNotification).with(ownerAuth)
                .contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isNotFound());

        verify(notifications).markRead(eq(owner), eq(foreignNotification));
    }
}
