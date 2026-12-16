package ai.interviewos.api;

import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ProblemDetail> handleStatusException(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode())
            .contentType(MediaType.APPLICATION_PROBLEM_JSON)
            .body(exception.getBody());
    }
}
