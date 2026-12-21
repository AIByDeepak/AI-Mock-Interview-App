package ai.interviewos.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;

class ResumePdfTextLayoutTest {
    @Test
    void wrapsByRenderedWidthAndRetainsLongUnbrokenText() throws Exception {
        PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        String source = "W".repeat(600) + "_END_MARKER";

        List<String> lines = ResumePdfTextLayout.wrap(source, font, 10, 495);

        assertTrue(lines.size() > 1);
        for (String line : lines) assertTrue(font.getStringWidth(line) * 10 / 1000f <= 495);
        assertEquals(source, String.join("", lines));
        assertTrue(lines.getLast().endsWith("_END_MARKER"));
    }

    @Test
    void preservesReadableWordBreaksAndConvertsUnsupportedGlyphsSafely() throws Exception {
        PDType1Font font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        List<String> lines = ResumePdfTextLayout.wrap("Supported text and Привет", font, 10, 90);

        assertEquals("Supported text and ??????", String.join(" ", lines));
        for (String line : lines) assertTrue(font.getStringWidth(line) * 10 / 1000f <= 90);
    }
}
