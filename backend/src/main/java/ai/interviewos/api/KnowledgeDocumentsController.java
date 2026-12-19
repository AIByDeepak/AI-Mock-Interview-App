package ai.interviewos.api;

import java.util.List;
import java.util.UUID;

import ai.interviewos.knowledge.KnowledgeDocumentService;
import ai.interviewos.resume.ResumeDocumentParser;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.ResponseEntity;

/** Authenticated owner-scoped document ingestion and metadata management. */
@RestController
@RequestMapping("/api/knowledge/documents")
public class KnowledgeDocumentsController {
    private final KnowledgeDocumentService documents;
    private final ResumeDocumentParser parser;

    public KnowledgeDocumentsController(KnowledgeDocumentService documents, ResumeDocumentParser parser) {
        this.documents = documents;
        this.parser = parser;
    }

    @PostMapping(consumes = "multipart/form-data")
    public ResponseEntity<KnowledgeDocumentService.Metadata> upload(
        @RequestPart("file") MultipartFile file, @AuthenticationPrincipal Jwt jwt) {
        UUID ownerId = ownerId(jwt);
        ResumeDocumentParser.ParsedResume parsed = parser.parse(file);
        return ResponseEntity.status(HttpStatus.CREATED).body(documents.store(ownerId, parsed));
    }

    @GetMapping
    public List<KnowledgeDocumentService.Metadata> list(@AuthenticationPrincipal Jwt jwt) {
        return documents.list(ownerId(jwt));
    }

    @DeleteMapping("/{documentId}")
    public ResponseEntity<Void> delete(@PathVariable UUID documentId, @AuthenticationPrincipal Jwt jwt) {
        documents.delete(ownerId(jwt), documentId);
        return ResponseEntity.noContent().build();
    }

    private static UUID ownerId(Jwt jwt) {
        if (jwt == null || jwt.getSubject() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required");
        }
        try {
            return UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException invalidSubject) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authenticated account identifier is invalid");
        }
    }
}
