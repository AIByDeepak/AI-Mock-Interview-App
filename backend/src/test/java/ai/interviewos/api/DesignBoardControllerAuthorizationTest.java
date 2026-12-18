package ai.interviewos.api;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import ai.interviewos.design.DesignBoardService;
import ai.interviewos.security.ApiSecurityErrors;
import ai.interviewos.security.DesignBoardBodySizeFilter;
import ai.interviewos.security.SecurityConfiguration;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(DesignBoardController.class)
@AutoConfigureMockMvc
@Import({SecurityConfiguration.class, ApiSecurityErrors.class})
class DesignBoardControllerAuthorizationTest {
    @Autowired MockMvc mvc;
    @MockBean DesignBoardService boards;
    @Test
    void anonymousBoardRequestsAreRejected() throws Exception {
        mvc.perform(get("/api/design/boards/HLD")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/design/boards/HLD").contentType(MediaType.APPLICATION_JSON)
            .content("{\"nodes\":[],\"edges\":[]}")).andExpect(status().isUnauthorized());
        mvc.perform(put("/api/design/boards/HLD").contentType(MediaType.APPLICATION_JSON)
            .content("x".repeat(DesignBoardBodySizeFilter.MAX_BODY_BYTES + 1))).andExpect(status().isUnauthorized());
    }

    @Test
    void readAndWriteUseOnlyTheAuthenticatedOwner() throws Exception {
        UUID owner = UUID.randomUUID();
        var auth = jwt().jwt(token -> token.subject(owner.toString()))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));
        when(boards.load(owner, "hld")).thenReturn(new DesignBoardService.BoardSnapshot(
            new ObjectMapper().readTree("{\"nodes\":[],\"edges\":[]}"), false));
        mvc.perform(get("/api/design/boards/hld").with(auth)).andExpect(status().isOk());
        mvc.perform(put("/api/design/boards/LLD").with(auth).contentType(MediaType.APPLICATION_JSON)
            .content("{\"nodes\":[],\"edges\":[]}"))
            .andExpect(status().isOk());
        verify(boards).load(owner, "hld");
        verify(boards).save(org.mockito.ArgumentMatchers.eq(owner), org.mockito.ArgumentMatchers.eq("LLD"),
            org.mockito.ArgumentMatchers.argThat(board -> board.path("nodes").isArray()));
    }

    @Test
    void rejectsUnexpectedRootNodeAndEdgeFieldsBeforePersistence() throws Exception {
        UUID owner = UUID.randomUUID();
        var auth = jwt().jwt(token -> token.subject(owner.toString()))
            .authorities(new SimpleGrantedAuthority("ROLE_USER"));

        mvc.perform(put("/api/design/boards/HLD").with(auth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nodes\":[],\"edges\":[],\"ignored\":\"hidden payload\"}"))
            .andExpect(status().isBadRequest());
        mvc.perform(put("/api/design/boards/HLD").with(auth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nodes\":[{\"id\":\"n1\",\"kind\":\"service\",\"title\":\"S\",\"detail\":\"D\",\"x\":1,\"y\":1,\"ignored\":\"x\"}],\"edges\":[]}"))
            .andExpect(status().isBadRequest());
        mvc.perform(put("/api/design/boards/HLD").with(auth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"nodes\":[],\"edges\":[{\"id\":\"e1\",\"from\":\"n1\",\"to\":\"n2\",\"label\":\"calls\",\"ignored\":\"x\"}]}"))
            .andExpect(status().isBadRequest());

        org.mockito.Mockito.verifyNoInteractions(boards);
    }
}
