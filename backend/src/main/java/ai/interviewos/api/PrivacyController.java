package ai.interviewos.api;

import java.util.UUID;

import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/privacy")
public class PrivacyController {
    private final PrivacyExportService exports;
    private final ContextConsentService consents;

    public PrivacyController(PrivacyExportService exports, ContextConsentService consents) {
        this.exports = exports;
        this.consents = consents;
    }

    @GetMapping(value = "/export", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<byte[]> export(@AuthenticationPrincipal Jwt jwt) {
        byte[] contents = exports.export(UUID.fromString(jwt.getSubject()));
        return ResponseEntity.ok()
            .contentType(MediaType.APPLICATION_JSON)
            .header(HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition.attachment().filename("interviewos-data-export.json").build().toString())
            .body(contents);
    }

    public record ConsentRequest(String consentVersion) {}

    @GetMapping("/context-consent")
    public ContextConsentService.ConsentStatus readContextConsent(@AuthenticationPrincipal Jwt jwt) {
        return consents.read(UUID.fromString(jwt.getSubject()));
    }

    @PostMapping("/context-consent")
    public ContextConsentService.ConsentStatus grantContextConsent(@AuthenticationPrincipal Jwt jwt,
                                                                    @RequestBody ConsentRequest request) {
        return consents.grant(UUID.fromString(jwt.getSubject()), request == null ? null : request.consentVersion());
    }

    @DeleteMapping("/context-consent")
    public ContextConsentService.ConsentStatus revokeContextConsent(@AuthenticationPrincipal Jwt jwt) {
        return consents.revoke(UUID.fromString(jwt.getSubject()));
    }
}
