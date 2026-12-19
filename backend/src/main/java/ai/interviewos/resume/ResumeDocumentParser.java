package ai.interviewos.resume;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ResumeDocumentParser {
    public static final long MAX_FILE_BYTES = 5L * 1024 * 1024;
    public static final int MAX_EXTRACTED_CHARACTERS = 30_000;
    private static final long MAX_DOCX_UNCOMPRESSED_BYTES = 10L * 1024 * 1024;
    private static final int MAX_DOCX_ENTRIES = 256;
    private static final int MAX_PDF_PAGES = 50;

    public record ParsedResume(String filename, String text) {}

    public ParsedResume parse(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw badRequest("Choose a non-empty PDF, DOCX, or TXT resume.");
        }
        if (file.getSize() > MAX_FILE_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Resume files must be 5 MB or smaller.");
        }

        String filename = safeFilename(file.getOriginalFilename());
        String extension = extension(filename);
        try {
            byte[] bytes = file.getBytes();
            // Do not rely only on metadata supplied by a MultipartFile implementation.
            if (bytes.length > MAX_FILE_BYTES) {
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Resume files must be 5 MB or smaller.");
            }
            String text = switch (extension) {
                case "pdf" -> parsePdf(bytes);
                case "docx" -> parseDocx(bytes);
                case "txt" -> parseText(bytes);
                default -> throw badRequest("Unsupported resume type. Upload a PDF, DOCX, or UTF-8 TXT file.");
            };
            text = clean(text);
            if (text.isBlank()) {
                throw badRequest("No readable text was found. Scanned PDFs need OCR; try a text-based document.");
            }
            if (text.length() > MAX_EXTRACTED_CHARACTERS) {
                throw badRequest("The extracted resume exceeds 30,000 characters.");
            }
            return new ParsedResume(filename, text);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (CharacterCodingException exception) {
            throw badRequest("TXT resumes must be valid UTF-8.");
        } catch (IOException | RuntimeException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The resume file is invalid or could not be parsed.", exception);
        }
    }

    private static String parsePdf(byte[] bytes) throws IOException {
        if (!startsWith(bytes, "%PDF-".getBytes(StandardCharsets.US_ASCII))) {
            throw badRequest("The selected PDF does not have a valid PDF header.");
        }
        try (PDDocument document = Loader.loadPDF(bytes)) {
            if (document.isEncrypted()) throw badRequest("Password-protected PDFs are not supported.");
            if (document.getNumberOfPages() > MAX_PDF_PAGES) {
                throw badRequest("PDF resumes must contain 50 pages or fewer.");
            }
            return new PDFTextStripper().getText(document);
        }
    }

    private static String parseDocx(byte[] bytes) throws IOException {
        if (bytes.length < 4 || bytes[0] != 'P' || bytes[1] != 'K') {
            throw badRequest("The selected DOCX does not have a valid Office document signature.");
        }
        validateDocxExpansion(bytes);
        try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(bytes));
             XWPFWordExtractor extractor = new XWPFWordExtractor(document)) {
            return extractor.getText();
        }
    }

    /** Bound ZIP expansion before Apache POI opens potentially hostile DOCX XML or embedded files. */
    private static void validateDocxExpansion(byte[] bytes) throws IOException {
        long expandedBytes = 0;
        int entries = 0;
        byte[] buffer = new byte[8192];
        try (ZipInputStream archive = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = archive.getNextEntry()) != null) {
                if (++entries > MAX_DOCX_ENTRIES) {
                    throw badRequest("DOCX archives must contain 256 entries or fewer.");
                }
                int read;
                while ((read = archive.read(buffer)) != -1) {
                    expandedBytes += read;
                    if (expandedBytes > MAX_DOCX_UNCOMPRESSED_BYTES) {
                        throw badRequest("The expanded DOCX archive exceeds the 10 MB safety limit.");
                    }
                }
                archive.closeEntry();
            }
        }
    }

    private static String parseText(byte[] bytes) throws CharacterCodingException {
        return StandardCharsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(bytes)).toString();
    }

    private static String clean(String text) {
        return text.replace("\u0000", "").replace("\r\n", "\n").replace('\r', '\n').strip();
    }

    private static boolean startsWith(byte[] bytes, byte[] prefix) {
        if (bytes.length < prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) if (bytes[i] != prefix[i]) return false;
        return true;
    }

    private static String safeFilename(String original) {
        if (original == null || original.isBlank()) return "resume";
        String filename = original.replace('\\', '/');
        filename = filename.substring(filename.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").strip();
        if (filename.length() > 160) filename = filename.substring(filename.length() - 160);
        return filename.isBlank() ? "resume" : filename;
    }

    private static String extension(String filename) {
        int dot = filename.lastIndexOf('.');
        return dot < 0 ? "" : filename.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
