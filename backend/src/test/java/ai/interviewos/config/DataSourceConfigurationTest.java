package ai.interviewos.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class DataSourceConfigurationTest {
    @Test
    void convertsRenderPostgresUriToSslJdbcSettings() {
        var parsed = DataSourceConfiguration.normalize("postgresql://app:p%40ss%2Bword@db.example:5432/interviewos");

        assertEquals("jdbc:postgresql://db.example:5432/interviewos?sslmode=require", parsed.jdbcUrl());
        assertEquals("app", parsed.username());
        assertEquals("p@ss+word", parsed.password());
    }

    @Test
    void preservesExistingSslQueryAndLeavesJdbcUrlAlone() {
        var parsed = DataSourceConfiguration.normalize("postgres://user:secret@db.example/app?sslmode=verify-full");

        assertTrue(parsed.jdbcUrl().endsWith("?sslmode=verify-full"));
        assertNull(DataSourceConfiguration.normalize("jdbc:postgresql://localhost:5432/interviewos"));
    }
}
