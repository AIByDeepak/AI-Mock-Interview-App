package ai.interviewos.api;

import java.util.List;
import java.util.stream.StreamSupport;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Bounds provider-generated evidence-match analysis while retaining the original report string. */
final class ResumeOptimizationAnalysisParser {
    static final int MAX_REPORT_CHARS = 20_000;
    static final int MAX_ITEMS = 30;
    static final int MAX_ITEM_CHARS = 240;
    private static final ObjectMapper JSON = new ObjectMapper();
    record Analysis(String analysis, List<String> evidenceMatches, List<String> gaps,
                    List<String> uncertainties, List<String> rewriteSuggestions) {}
    private ResumeOptimizationAnalysisParser() {}

    static Analysis parse(String providerText) {
        String report = clean(providerText, MAX_REPORT_CHARS);
        JsonNode root = parseObject(report);
        if (root == null || !root.isObject()) return new Analysis(report, List.of(), List.of(),
            List.of("The provider response was not valid structured JSON; review the report text."), List.of());
        return new Analysis(report, list(root, "evidenceMatches"), list(root, "gaps"), list(root, "uncertainties"), list(root, "rewriteSuggestions"));
    }

    private static JsonNode parseObject(String report) {
        JsonNode parsed = readJson(report);
        if (parsed != null && parsed.isObject()) return parsed;
        String fenced = fencedJsonBody(report);
        if (fenced == null) return parsed;
        JsonNode fencedParsed = readJson(fenced);
        return fencedParsed != null && fencedParsed.isObject() ? fencedParsed : parsed;
    }

    private static JsonNode readJson(String value) {
        try { return JSON.readTree(value); }
        catch (Exception malformed) { return null; }
    }

    /** Accept only a full JSON code fence; do not extract JSON from surrounding prose. */
    private static String fencedJsonBody(String report) {
        if (!report.startsWith("```") || !report.endsWith("```")) return null;
        int lineEnd = report.indexOf('\n');
        if (lineEnd < 0) return null;
        String language = report.substring(3, lineEnd).strip();
        if (!language.isEmpty() && !"json".equalsIgnoreCase(language)) return null;
        return report.substring(lineEnd + 1, report.length() - 3).strip();
    }

    private static List<String> list(JsonNode root, String field) {
        JsonNode node = root.get(field);
        if (node == null || !node.isArray()) return List.of();
        return StreamSupport.stream(node.spliterator(), false).filter(JsonNode::isTextual)
            .map(item -> clean(item.asText(), MAX_ITEM_CHARS)).filter(item -> !item.isBlank()).distinct().limit(MAX_ITEMS).toList();
    }

    private static String clean(String value, int max) {
        if (value == null) return "";
        String text = value.replaceAll("[\\p{Cc}&&[^\\n\\t]]", "").strip();
        return text.length() <= max ? text : text.substring(0, max);
    }
}
