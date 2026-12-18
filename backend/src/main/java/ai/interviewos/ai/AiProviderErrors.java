package ai.interviewos.ai;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class AiProviderErrors {
    private static final Pattern ERROR_TYPE = Pattern.compile("\\\"error\\\"\\s*:\\s*\\{[^}]{0,2048}\\\"type\\\"\\s*:\\s*\\\"([a-zA-Z0-9_-]{1,64})\\\"");
    private static final System.Logger LOGGER = System.getLogger(AiProviderErrors.class.getName());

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

    static ResponseStatusException anthropic(int upstreamStatus, String responseBody) {
        String body = responseBody == null ? "" : responseBody.toLowerCase(Locale.ROOT);
        Matcher matcher = ERROR_TYPE.matcher(responseBody == null ? "" : responseBody);
        String errorType = matcher.find() ? matcher.group(1).toLowerCase(Locale.ROOT) : "unknown";
        String reason;
        if (body.contains("credit balance") || body.contains("insufficient credits") || body.contains("billing")) {
            reason = "Anthropic API billing is unavailable or has insufficient credits. Check the account's billing and credits, then retry.";
        } else if (upstreamStatus == 401) {
            reason = "Anthropic rejected this API key. Replace it with a valid key for an account with API access.";
        } else if (upstreamStatus == 403) {
            reason = "Anthropic denied this account or model access. Check the account's API permissions.";
        } else if (upstreamStatus == 404) {
            reason = "Anthropic could not find the selected model. Discover available models and choose one.";
        } else if (upstreamStatus == 429) {
            reason = "Anthropic rate limit reached. Check the account's limits and retry shortly.";
        } else if (upstreamStatus == 400) {
            reason = "Anthropic rejected the request. Check model access and account billing.";
        } else {
            reason = "Anthropic is temporarily unavailable. Retry shortly.";
        }
        LOGGER.log(System.Logger.Level.WARNING, "Anthropic request rejected: status={0}, type={1}", upstreamStatus, errorType);
        return new SanitizedProviderException(upstreamStatus == 429 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_GATEWAY, reason);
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
