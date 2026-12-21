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
                name + " rejected the selected model or request. Discover available models and check the selection.", false);
            case 401, 403 -> new SanitizedProviderException(HttpStatus.BAD_GATEWAY,
                name + " rejected the configured credential or account permissions.", false);
            case 429 -> new SanitizedProviderException(HttpStatus.TOO_MANY_REQUESTS,
                name + " rate limit reached. Try again shortly.", true);
            default -> new SanitizedProviderException(HttpStatus.BAD_GATEWAY,
                "AI provider request failed. Check provider health and model selection.", upstreamStatus >= 500);
        };
    }

    static ResponseStatusException anthropic(int upstreamStatus, String responseBody) {
        String body = responseBody == null ? "" : responseBody.toLowerCase(Locale.ROOT);
        Matcher matcher = ERROR_TYPE.matcher(responseBody == null ? "" : responseBody);
        String errorType = matcher.find() ? matcher.group(1).toLowerCase(Locale.ROOT) : "unknown";
        String reason;
        boolean billingFailure = errorType.equals("billing_error")
            || body.contains("insufficient credits")
            || body.contains("credit balance")
            || body.contains("insufficient_quota")
            || (body.contains("billing") && containsAny(body,
                "credit", "limit", "payment", "disabled", "blocked", "past due", "quota"));
        boolean modelOrAuthFailure = upstreamStatus == 401 || upstreamStatus == 403 || upstreamStatus == 404
            || body.contains("authentication") || body.contains("unauthorized") || body.contains("api key")
            || body.contains("model not found") || body.contains("unknown model") || body.contains("invalid model");
        boolean fallbackAllowed = !modelOrAuthFailure
            && ((billingFailure && (upstreamStatus == 400 || upstreamStatus == 402))
                || (!billingFailure && (upstreamStatus == 429 || upstreamStatus >= 500)));
        if (billingFailure) {
            reason = "Anthropic API billing is unavailable or an account usage limit was reached. Check the account's billing and limits, then retry.";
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
        return new SanitizedProviderException(upstreamStatus == 429 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.BAD_GATEWAY,
            reason, fallbackAllowed);
    }

    private static boolean containsAny(String value, String... markers) {
        for (String marker : markers) if (value.contains(marker)) return true;
        return false;
    }

    static boolean isSanitized(RuntimeException failure) {
        return failure instanceof SanitizedProviderException;
    }

    static CredentialIntegrityException credentialIntegrityFailure() {
        return new CredentialIntegrityException();
    }

    static boolean allowsFallback(RuntimeException failure) {
        if (failure instanceof SanitizedProviderException safe) return safe.fallbackAllowed();
        if (failure instanceof org.springframework.web.client.RestClientResponseException response) {
            int status = response.getStatusCode().value();
            return status == 429 || status >= 500;
        }
        if (failure instanceof ResponseStatusException response) {
            int status = response.getStatusCode().value();
            return status == 429 || status >= 500;
        }
        return false;
    }

    static class SanitizedProviderException extends ResponseStatusException {
        private final boolean fallbackAllowed;

        SanitizedProviderException(HttpStatus status, String reason, boolean fallbackAllowed) {
            super(status, reason);
            this.fallbackAllowed = fallbackAllowed;
        }

        boolean fallbackAllowed() { return fallbackAllowed; }
    }

    /** Local encrypted-credential corruption is sanitized but must not affect upstream health. */
    static final class CredentialIntegrityException extends SanitizedProviderException {
        private CredentialIntegrityException() {
            super(HttpStatus.BAD_GATEWAY,
                "Saved provider credential could not be opened. Save the provider key again before retrying.", false);
        }
    }

    static ResponseStatusException sanitized(String provider, RuntimeException failure) {
        if (failure instanceof SanitizedProviderException safe) return safe;
        if (failure instanceof org.springframework.web.client.RestClientResponseException response) {
            return sanitized(provider, response.getStatusCode().value());
        }
        if (failure instanceof ResponseStatusException response) {
            return sanitized(provider, response.getStatusCode().value());
        }
        return sanitized(provider, 502);
    }
}
