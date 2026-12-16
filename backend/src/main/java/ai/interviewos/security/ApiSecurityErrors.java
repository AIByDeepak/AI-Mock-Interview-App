package ai.interviewos.security;

import java.io.IOException;
import java.util.Map;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;

@Component
public class ApiSecurityErrors implements AuthenticationEntryPoint, AccessDeniedHandler {
    private final ObjectMapper json;

    public ApiSecurityErrors(ObjectMapper json) { this.json = json; }

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException exception)
        throws IOException, ServletException {
        write(response, request, HttpServletResponse.SC_UNAUTHORIZED, "Unauthorized", "Authentication is required for this API request");
    }

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response, org.springframework.security.access.AccessDeniedException exception)
        throws IOException, ServletException {
        write(response, request, HttpServletResponse.SC_FORBIDDEN, "Forbidden", "Your account does not have access to this resource");
    }

    private void write(HttpServletResponse response, HttpServletRequest request, int status, String title, String detail)
        throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        json.writeValue(response.getOutputStream(), Map.of(
            "type", "about:blank",
            "title", title,
            "status", status,
            "detail", detail,
            "instance", request.getRequestURI()
        ));
    }
}
