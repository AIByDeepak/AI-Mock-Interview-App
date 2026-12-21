package ai.interviewos.api;

import java.util.List;
import java.util.stream.StreamSupport;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Safely bounds and normalizes the provider's structured JD report for the public API. */
final class JobDescriptionAnalysisParser {
    static final int MAX_REPORT_CHARS = 20_000;
    static final int MAX_ITEMS = 30;
    static final int MAX_ITEM_CHARS = 180;
    private static final ObjectMapper JSON = new ObjectMapper();

    record Analysis(String analysis, String role, String seniority, List<String> requiredSkills,
                    List<String> preferredSkills, List<String> responsibilities,
                    List<String> atsKeywords, List<String> uncertainties) {}

    private JobDescriptionAnalysisParser() {}

    static Analysis parse(String providerText) {
        String raw = sanitize(providerText, MAX_REPORT_CHARS);
        JsonNode root = parseObject(raw);
        if (root == null || !root.isObject()) {
            return new Analysis(raw, "Not specified", "Not specified", List.of(), List.of(), List.of(), List.of(),
                List.of("The provider response was not valid structured JSON; review the report text."));
        }
        return new Analysis(raw, value(root, "role"), value(root, "seniority"), items(root, "requiredSkills"),
            items(root, "preferredSkills"), items(root, "responsibilities"), items(root, "atsKeywords"), items(root, "uncertainties"));
    }

    private static JsonNode parseObject(String raw) {
        JsonNode parsed = readJson(raw);
        if (parsed != null && parsed.isObject()) return parsed;
        String fenced = fencedJsonBody(raw);
        if (fenced == null) return parsed;
        JsonNode fencedParsed = readJson(fenced);
        return fencedParsed != null && fencedParsed.isObject() ? fencedParsed : parsed;
    }

    private static JsonNode readJson(String value) {
        try { return JSON.readTree(value); }
        catch (Exception invalidJson) { return null; }
    }

    /** Accept only a full JSON code fence; do not extract JSON from surrounding prose. */
    private static String fencedJsonBody(String raw) {
        if (!raw.startsWith("```") || !raw.endsWith("```")) return null;
        int lineEnd = raw.indexOf('\n');
        if (lineEnd < 0) return null;
        String language = raw.substring(3, lineEnd).strip();
        if (!language.isEmpty() && !"json".equalsIgnoreCase(language)) return null;
        return raw.substring(lineEnd + 1, raw.length() - 3).strip();
    }

    private static String value(JsonNode root, String key) {
        JsonNode node = root.get(key);
        return node != null && node.isTextual() && !node.asText().isBlank() ? sanitize(node.asText(), MAX_ITEM_CHARS) : "Not specified";
    }

    private static List<String> items(JsonNode root, String key) {
        JsonNode node = root.get(key);
        if (node == null || !node.isArray()) return List.of();
        return StreamSupport.stream(node.spliterator(), false).filter(JsonNode::isTextual)
            .map(item -> sanitize(item.asText(), MAX_ITEM_CHARS)).filter(item -> !item.isBlank()).distinct()
            .limit(MAX_ITEMS).toList();
    }

    private static String sanitize(String text, int max) {
        if (text == null) return "";
        String clean = text.replaceAll("[\\p{Cc}&&[^\\n\\t]]", "").strip();
        return clean.length() <= max ? clean : clean.substring(0, max);
    }
}
