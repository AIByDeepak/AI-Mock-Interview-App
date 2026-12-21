package ai.interviewos.resume;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

class ResumeDocumentParserTest {
    private final ResumeDocumentParser parser = new ResumeDocumentParser();

    @Test
    void extractsUtf8TextAndRemovesPathFromReturnedFilename() {
        var parsed = parser.parse(file("/private/path/Resume.txt", "text/plain", "Deepak Kumar\nJava engineer".getBytes(StandardCharsets.UTF_8)));
        assertThat(parsed.filename()).isEqualTo("Resume.txt");
        assertThat(parsed.text()).isEqualTo("Deepak Kumar\nJava engineer");
    }

    @Test
    void extractsTextFromPdf() throws IOException {
        byte[] pdf;
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            document.addPage(page);
            try (PDPageContentStream stream = new PDPageContentStream(document, page)) {
                stream.beginText();
                stream.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                stream.newLineAtOffset(50, 700);
                stream.showText("Java engineer with distributed systems experience");
                stream.endText();
            }
            document.save(output);
            pdf = output.toByteArray();
        }
        var parsed = parser.parse(file("resume.pdf", "application/pdf", pdf));
        assertThat(parsed.text()).contains("Java engineer with distributed systems experience");
    }

    @Test
    void extractsTextFromDocx() throws IOException {
        byte[] docx;
        try (XWPFDocument document = new XWPFDocument(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            document.createParagraph().createRun().setText("Product engineer, five years experience");
            document.write(output);
            docx = output.toByteArray();
        }
        var parsed = parser.parse(file("resume.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx));
        assertThat(parsed.text()).contains("Product engineer, five years experience");
    }

    @Test
    void rejectsDocxZipBombBeforeDocumentExtraction() throws IOException {
        byte[] archive;
        try (ByteArrayOutputStream output = new ByteArrayOutputStream(); ZipOutputStream zip = new ZipOutputStream(output)) {
            zip.putNextEntry(new ZipEntry("word/document.xml"));
            zip.write(new byte[10 * 1024 * 1024 + 1]);
            zip.closeEntry();
            zip.finish();
            archive = output.toByteArray();
        }
        assertThat(archive.length).isLessThan((int) ResumeDocumentParser.MAX_FILE_BYTES);

        assertThatThrownBy(() -> parser.parse(file("resume.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", archive)))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("expanded DOCX archive exceeds the 10 MB safety limit");
    }

    @Test
    void rejectsDocxWithTooManyArchiveEntriesBeforeDocumentExtraction() throws IOException {
        byte[] archive;
        try (ByteArrayOutputStream output = new ByteArrayOutputStream(); ZipOutputStream zip = new ZipOutputStream(output)) {
            for (int index = 0; index < 257; index++) {
                zip.putNextEntry(new ZipEntry("entry-" + index + ".xml"));
                zip.write("x".getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
            zip.finish();
            archive = output.toByteArray();
        }

        assertThatThrownBy(() -> parser.parse(file("resume.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", archive)))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("DOCX archives must contain 256 entries or fewer");
    }

    @Test
    void rejectsUnsupportedTypesAndMismatchedPdfSignature() {
        assertThatThrownBy(() -> parser.parse(file("resume.rtf", "application/rtf", "text".getBytes(StandardCharsets.UTF_8))))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("Unsupported resume type");
        assertThatThrownBy(() -> parser.parse(file("resume.pdf", "application/pdf", "not a PDF".getBytes(StandardCharsets.UTF_8))))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("valid PDF header");
    }

    @Test
    void rejectsEmptyOversizedMalformedAndTextlessDocuments() {
        assertThatThrownBy(() -> parser.parse(file("resume.txt", "text/plain", new byte[0])))
            .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> parser.parse(file("resume.txt", "text/plain", new byte[(int) ResumeDocumentParser.MAX_FILE_BYTES + 1])))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("5 MB");
        assertThatThrownBy(() -> parser.parse(file("resume.txt", "text/plain", new byte[]{(byte) 0xc3, 0x28})))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("valid UTF-8");
        assertThatThrownBy(() -> parser.parse(file("resume.txt", "text/plain", " \n  ".getBytes(StandardCharsets.UTF_8))))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("No readable text");
    }

    @Test
    void enforcesActualByteLimitWhenMultipartMetadataUnderreportsSize() throws Exception {
        MultipartFile file = org.mockito.Mockito.mock(MultipartFile.class);
        org.mockito.Mockito.when(file.isEmpty()).thenReturn(false);
        org.mockito.Mockito.when(file.getSize()).thenReturn(1L);
        org.mockito.Mockito.when(file.getOriginalFilename()).thenReturn("resume.txt");
        org.mockito.Mockito.when(file.getBytes()).thenReturn(new byte[(int) ResumeDocumentParser.MAX_FILE_BYTES + 1]);

        assertThatThrownBy(() -> parser.parse(file))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("5 MB");
    }

    @Test
    void enforcesMaximumExtractedCharacters() {
        byte[] text = "x".repeat(ResumeDocumentParser.MAX_EXTRACTED_CHARACTERS + 1).getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> parser.parse(file("resume.txt", "text/plain", text)))
            .isInstanceOf(ResponseStatusException.class)
            .hasMessageContaining("30,000 characters");
    }

    private static MockMultipartFile file(String name, String contentType, byte[] content) {
        return new MockMultipartFile("file", name, contentType, content);
    }
}
