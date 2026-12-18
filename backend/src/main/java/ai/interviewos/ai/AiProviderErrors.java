package ai.interviewos.ai;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class AiProviderErrors {
    private AiProviderErrors() {}

    static ResponseStatusException sanitized(String provider, int upstreamStatus) {
        String name = "anthropic".equalsIgnoreCase(provider) ? "Claude" : "AI provider";
        return switch (upstreamStatus) {
            case 400, 404 -> new SanitizedProviderException(HttpStatus.BAD_GATEWAY,
                name + " rejected the selected model or request. Discover available models and check the selection.");
            case 401, 403 -> new SanitizedProviderException(HttpStatus.BAD_GATEWAY,
                name + " rejected the configured credential or account permissions.");
            case 429 -> new SanitizedProviderException(HttpStatus.TOO_MANY_REQUESTS,
                name + " rate limit reached. Try again shortly.");
            default -> new SanitizedProviderException(HttpStatus.BAD_GATEWAY,
                "AI provider request failed. Check provider health and model selection.");
        };
    }

    static boolean isSanitized(RuntimeException failure) {
        return failure instanceof SanitizedProviderException;
    }

    static final class SanitizedProviderException extends ResponseStatusException {
        SanitizedProviderException(HttpStatus status, String reason) {
            super(status, reason);
        }
    }

    static ResponseStatusException sanitized(String provider, RuntimeException failure) {
        if (failure instanceof org.springframework.web.client.RestClientResponseException response) {
            return sanitized(provider, response.getStatusCode().value());
        }
        if (failure instanceof ResponseStatusException response) {
            return sanitized(provider, response.getStatusCode().value());
        }
        return sanitized(provider, 502);
    }
}
