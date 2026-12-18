package ai.interviewos.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Properties;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

class ProductionServerLimitsTest {
    @Test
    void productionTomcatConcurrencyIsBoundedForSmallInstances() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application-prod.yml"));
        Properties properties = yaml.getObject();

        assertEquals("16", properties.getProperty("server.tomcat.threads.max"));
        assertEquals("2", properties.getProperty("server.tomcat.threads.min-spare"));
        assertEquals("64", properties.getProperty("server.tomcat.max-connections"));
        assertEquals("32", properties.getProperty("server.tomcat.accept-count"));
        assertTrue(Integer.parseInt(properties.getProperty("server.tomcat.threads.max")) < 200,
            "production should not inherit Tomcat's unconstrained default thread pool");
    }
}
