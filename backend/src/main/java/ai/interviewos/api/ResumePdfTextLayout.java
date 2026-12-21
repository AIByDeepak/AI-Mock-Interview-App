package ai.interviewos.api;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import org.apache.pdfbox.pdmodel.font.PDType1Font;

/** Keeps generated resume PDF text within the printable width using actual font metrics. */
public final class ResumePdfTextLayout {
    private ResumePdfTextLayout() {}

    public static List<String> wrap(String line, PDType1Font font, float fontSize, float maxWidth) throws IOException {
        if (font == null || fontSize <= 0 || maxWidth <= 0) {
            throw new IllegalArgumentException("A font, positive font size, and positive line width are required");
        }
        String remaining = (line == null ? "" : line).replaceAll("[^\\x20-\\x7E]", "?");
        if (remaining.isEmpty()) return List.of("");

        List<String> result = new ArrayList<>();
        while (font.getStringWidth(remaining) * fontSize / 1000f > maxWidth) {
            int fit = largestFittingPrefix(remaining, font, fontSize, maxWidth);
            int breakAt = remaining.lastIndexOf(' ', fit);
            if (breakAt <= 0) breakAt = fit;
            result.add(remaining.substring(0, breakAt).stripTrailing());
            remaining = remaining.substring(breakAt).stripLeading();
        }
        result.add(remaining);
        return List.copyOf(result);
    }

    private static int largestFittingPrefix(String text, PDType1Font font, float fontSize, float maxWidth) throws IOException {
        int low = 1;
        int high = text.length();
        while (low < high) {
            int middle = (low + high + 1) >>> 1;
            if (font.getStringWidth(text.substring(0, middle)) * fontSize / 1000f <= maxWidth) low = middle;
            else high = middle - 1;
        }
        return low;
    }
}
