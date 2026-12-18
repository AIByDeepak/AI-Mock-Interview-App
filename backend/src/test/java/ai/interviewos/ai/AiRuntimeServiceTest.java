package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

class AiRuntimeServiceTest {
    @Test
    void missingAccountAndGlobalProvidersReturnsServiceUnavailableWithoutCallingAnUnconfiguredClient() {
        AiProviderService providers = mock(AiProviderService.class);
        ObjectProvider<org.springframework.ai.chat.client.ChatClient.Builder> clients = mock(ObjectProvider.class);
        AiRuntimeService service = new AiRuntimeService(providers, RestClient.builder(), clients, " ");
        UUID owner = UUID.randomUUID();
        when(providers.activeProvider(owner)).thenReturn(null);

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> service.generate(owner, "system", "prompt"));

        assertEquals(503, exception.getStatusCode().value());
        verify(clients, never()).getIfAvailable();
    }
}
