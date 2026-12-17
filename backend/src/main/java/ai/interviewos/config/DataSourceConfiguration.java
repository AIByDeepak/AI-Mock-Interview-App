package ai.interviewos.config;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

import javax.sql.DataSource;

import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

@Configuration
public class DataSourceConfiguration {
    @Bean
    @Primary
    DataSource dataSource(DataSourceProperties properties) {
        PostgresUrl parsed = normalize(properties.getUrl());
        if (parsed != null) {
            properties.setUrl(parsed.jdbcUrl());
            if (parsed.username() != null) properties.setUsername(parsed.username());
            if (parsed.password() != null) properties.setPassword(parsed.password());
        }
        return properties.initializeDataSourceBuilder().build();
    }

    static PostgresUrl normalize(String url) {
        if (url == null || (!url.startsWith("postgres://") && !url.startsWith("postgresql://"))) return null;
        URI uri = URI.create(url);
        String[] credentials = uri.getRawUserInfo() == null ? new String[0] : uri.getRawUserInfo().split(":", 2);
        String jdbcUrl = "jdbc:postgresql://" + uri.getHost()
            + (uri.getPort() < 0 ? "" : ":" + uri.getPort()) + uri.getRawPath();
        String query = uri.getRawQuery();
        if (query == null || !query.toLowerCase().contains("sslmode="))
            jdbcUrl += "?" + (query == null ? "" : query + "&") + "sslmode=require";
        else jdbcUrl += "?" + query;
        return new PostgresUrl(jdbcUrl, credentials.length == 2 ? decode(credentials[0]) : null,
            credentials.length == 2 ? decode(credentials[1]) : null);
    }

    record PostgresUrl(String jdbcUrl, String username, String password) {}

    private static String decode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }
}
