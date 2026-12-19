package ai.interviewos.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.sql.ResultSet;

import ai.interviewos.resume.ResumeDocumentParser;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.web.server.ResponseStatusException;

class KnowledgeDocumentServiceTest {
    private static final String LOCK_ACCOUNT = "SELECT id FROM app_user WHERE id=? FOR UPDATE";
    private static final String FIND_DUPLICATE = "SELECT id,filename,character_count,created_at FROM user_knowledge_document "
        + "WHERE owner_id=? AND content=? ORDER BY created_at,id LIMIT 1";
    private static final String COUNT_DOCUMENTS = "SELECT COUNT(*) FROM user_knowledge_document WHERE owner_id=?";
    private static final String INSERT_DOCUMENT = "INSERT INTO user_knowledge_document(id,owner_id,filename,content,character_count) VALUES (?,?,?,?,?) RETURNING created_at";

    @Test
    void storesExtractedTextOnlyAfterLockingTheOwnerAndEnforcesAccountLimit() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        String content = "Confidential reference text";
        Timestamp createdAt = Timestamp.from(Instant.parse("2026-12-18T10:00:00Z"));
        when(jdbc.query(eq(LOCK_ACCOUNT), any(RowMapper.class), eq(owner))).thenReturn(List.of(owner));
        when(jdbc.queryForObject(eq(COUNT_DOCUMENTS), eq(Integer.class), eq(owner))).thenReturn(2);
        when(jdbc.queryForObject(eq(INSERT_DOCUMENT), eq(Timestamp.class), any(UUID.class), eq(owner),
            eq("portfolio.pdf"), eq(content), eq(content.length()))).thenReturn(createdAt);

        KnowledgeDocumentService.Metadata result = service.store(owner,
            new ResumeDocumentParser.ParsedResume("/private/portfolio.pdf", content));

        assertThat(result.filename()).isEqualTo("portfolio.pdf");
        assertThat(result.characterCount()).isEqualTo(content.length());
        assertThat(result.createdAt()).isEqualTo(createdAt.toInstant());
        verify(jdbc).query(eq(LOCK_ACCOUNT), any(RowMapper.class), eq(owner));
        verify(jdbc).queryForObject(eq(COUNT_DOCUMENTS), eq(Integer.class), eq(owner));
        verify(jdbc).queryForObject(eq(INSERT_DOCUMENT), eq(Timestamp.class), any(UUID.class), eq(owner),
            eq("portfolio.pdf"), eq(content), eq(content.length()));
    }

    @Test
    void deduplicatesExactExtractedContentWithinTheLockedOwnerAccount() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        UUID existingId = UUID.randomUUID();
        String content = "The same parsed content";
        Timestamp createdAt = Timestamp.from(Instant.parse("2026-12-18T10:00:00Z"));
        when(jdbc.query(eq(LOCK_ACCOUNT), any(RowMapper.class), eq(owner))).thenReturn(List.of(owner));
        when(jdbc.query(eq(FIND_DUPLICATE), any(RowMapper.class), eq(owner), eq(content)))
            .thenAnswer(invocation -> {
                RowMapper<?> mapper = invocation.getArgument(1);
                ResultSet row = mock(ResultSet.class);
                when(row.getObject("id", UUID.class)).thenReturn(existingId);
                when(row.getString("filename")).thenReturn("original.txt");
                when(row.getInt("character_count")).thenReturn(content.length());
                when(row.getTimestamp("created_at")).thenReturn(createdAt);
                return List.of(mapper.mapRow(row, 0));
            });

        KnowledgeDocumentService.Metadata result = service.store(owner,
            new ResumeDocumentParser.ParsedResume("new-name.txt", content));

        assertThat(result.id()).isEqualTo(existingId);
        assertThat(result.filename()).isEqualTo("original.txt");
        verify(jdbc).query(eq(LOCK_ACCOUNT), any(RowMapper.class), eq(owner));
        verify(jdbc).query(eq(FIND_DUPLICATE), any(RowMapper.class), eq(owner), eq(content));
        verify(jdbc, never()).queryForObject(eq(COUNT_DOCUMENTS), eq(Integer.class), eq(owner));
        verify(jdbc, never()).queryForObject(eq(INSERT_DOCUMENT), eq(Timestamp.class), any(UUID.class),
            eq(owner), anyString(), anyString(), any(Integer.class));
    }

    @Test
    void rejectsDocumentBeyondExtractedTextLimitBeforeDatabaseAccess() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        String oversized = "x".repeat(ResumeDocumentParser.MAX_EXTRACTED_CHARACTERS + 1);

        assertThatThrownBy(() -> service.store(UUID.randomUUID(), new ResumeDocumentParser.ParsedResume("x.txt", oversized)))
            .isInstanceOf(ResponseStatusException.class)
            .extracting(error -> ((ResponseStatusException) error).getStatusCode())
            .isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
        verify(jdbc, never()).query(anyString(), any(RowMapper.class), any());
    }

    @Test
    void refusesTheFiftyFirstDocumentForAnOwner() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        when(jdbc.query(eq(LOCK_ACCOUNT), any(RowMapper.class), eq(owner))).thenReturn(List.of(owner));
        when(jdbc.queryForObject(eq(COUNT_DOCUMENTS), eq(Integer.class), eq(owner)))
            .thenReturn(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER);

        assertThatThrownBy(() -> service.store(owner, new ResumeDocumentParser.ParsedResume("x.txt", "source")))
            .isInstanceOf(ResponseStatusException.class)
            .extracting(error -> ((ResponseStatusException) error).getStatusCode())
            .isEqualTo(HttpStatus.CONFLICT);
        verify(jdbc, never()).queryForObject(eq(INSERT_DOCUMENT), eq(Timestamp.class), any(UUID.class),
            eq(owner), anyString(), anyString(), any(Integer.class));
    }

    @Test
    void ownerListAndDeleteQueriesAreScopedAndCrossOwnerDeleteIsNotFound() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        UUID anotherOwner = UUID.randomUUID();
        UUID documentId = UUID.randomUUID();
        var metadata = new KnowledgeDocumentService.Metadata(documentId, "notes.txt", 5, Instant.now());
        when(jdbc.query(anyString(), any(RowMapper.class), eq(owner), eq(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER)))
            .thenReturn(List.of(metadata));
        when(jdbc.update("DELETE FROM user_knowledge_document WHERE owner_id=? AND id=?", anotherOwner, documentId))
            .thenReturn(0);

        assertThat(service.list(owner)).containsExactly(metadata);
        assertThatThrownBy(() -> service.delete(anotherOwner, documentId))
            .isInstanceOf(ResponseStatusException.class)
            .extracting(error -> ((ResponseStatusException) error).getStatusCode())
            .isEqualTo(HttpStatus.NOT_FOUND);
        verify(jdbc).query(anyString(), any(RowMapper.class), eq(owner), eq(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER));
        verify(jdbc).update("DELETE FROM user_knowledge_document WHERE owner_id=? AND id=?", anotherOwner, documentId);
    }

    @Test
    void retrievesOnlyOwnerRowsWithBoundedLexicalSourceExcerpts() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        UUID documentId = UUID.randomUUID();
        String content = "prefix evidence ".repeat(250)
            + "quartz velvet timeline evidence from the private document " + "trailing text ".repeat(250);
        String selectSql = "SELECT id,filename,content FROM user_knowledge_document "
            + "WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT ?";
        when(jdbc.query(eq(selectSql), any(RowMapper.class), eq(owner), eq(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER)))
            .thenAnswer(invocation -> {
                RowMapper<?> mapper = invocation.getArgument(1);
                ResultSet row = mock(ResultSet.class);
                when(row.getObject("id", UUID.class)).thenReturn(documentId);
                when(row.getString("filename")).thenReturn("private-notes.txt");
                when(row.getString("content")).thenReturn(content);
                return List.of(mapper.mapRow(row, 0));
            });

        List<InterviewKnowledgeService.Match> matches = service.retrieve(owner, "quartz velvet timeline", 5);

        assertThat(matches).hasSize(1);
        assertThat(matches.getFirst().id()).isEqualTo("USER-DOC-" + documentId);
        assertThat(matches.getFirst().score()).isEqualTo(100);
        assertThat(matches.getFirst().content()).hasSizeLessThanOrEqualTo(1_200).contains("quartz velvet timeline");
        assertThat(matches.getFirst().provenance()).isEqualTo("User-provided private document");
        verify(jdbc).query(eq(selectSql), any(RowMapper.class), eq(owner), eq(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER));
    }

    @Test
    void longUnpunctuatedDocumentIsSplitIntoBoundedChunksAndRetrievesTheRelevantPassage() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        UUID documentId = UUID.randomUUID();
        String content = ("unrelated paragraph evidence ".repeat(100))
            + "section: quartz velvet timeline should be returned as a focused passage "
            + ("unrelated closing material ".repeat(100));
        String unrelatedTail = "unrelated closing material ".repeat(100);
        String selectSql = "SELECT id,filename,content FROM user_knowledge_document "
            + "WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT ?";
        when(jdbc.query(eq(selectSql), any(RowMapper.class), eq(owner), eq(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER)))
            .thenAnswer(invocation -> {
                RowMapper<?> mapper = invocation.getArgument(1);
                ResultSet row = mock(ResultSet.class);
                when(row.getObject("id", UUID.class)).thenReturn(documentId);
                when(row.getString("filename")).thenReturn("long-notes.txt");
                when(row.getString("content")).thenReturn(content);
                return List.of(mapper.mapRow(row, 0));
            });

        List<InterviewKnowledgeService.Match> matches = service.retrieve(owner, "quartz velvet timeline", 3);

        assertThat(matches).hasSize(1);
        assertThat(matches.getFirst().content()).hasSizeLessThanOrEqualTo(1_200)
            .contains("quartz velvet timeline").doesNotContain(unrelatedTail);
    }

    @Test
    void ranksConciseRelevantPassagesAheadOfLongerChunksWithTheSameQueryCoverage() throws Exception {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        KnowledgeDocumentService service = new KnowledgeDocumentService(jdbc);
        UUID owner = UUID.randomUUID();
        UUID verboseDocumentId = new UUID(0, 1);
        UUID conciseDocumentId = new UUID(0, 2);
        String verboseContent = "quartz vector index " + "background material ".repeat(35);
        String conciseContent = "quartz vector index";
        String selectSql = "SELECT id,filename,content FROM user_knowledge_document "
            + "WHERE owner_id=? ORDER BY created_at DESC,id DESC LIMIT ?";
        when(jdbc.query(eq(selectSql), any(RowMapper.class), eq(owner), eq(KnowledgeDocumentService.MAX_DOCUMENTS_PER_OWNER)))
            .thenAnswer(invocation -> {
                RowMapper<?> mapper = invocation.getArgument(1);
                ResultSet verboseRow = mock(ResultSet.class);
                when(verboseRow.getObject("id", UUID.class)).thenReturn(verboseDocumentId);
                when(verboseRow.getString("filename")).thenReturn("verbose.txt");
                when(verboseRow.getString("content")).thenReturn(verboseContent);
                ResultSet conciseRow = mock(ResultSet.class);
                when(conciseRow.getObject("id", UUID.class)).thenReturn(conciseDocumentId);
                when(conciseRow.getString("filename")).thenReturn("concise.txt");
                when(conciseRow.getString("content")).thenReturn(conciseContent);
                return List.of(mapper.mapRow(verboseRow, 0), mapper.mapRow(conciseRow, 1));
            });

        List<InterviewKnowledgeService.Match> matches = service.retrieve(owner, "quartz vector index", 3);

        assertThat(matches).extracting(InterviewKnowledgeService.Match::topic)
            .containsExactly("concise.txt", "verbose.txt");
        assertThat(matches).allSatisfy(match -> assertThat(match.score()).isEqualTo(100));
    }
}
