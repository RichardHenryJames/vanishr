package app.vanishr.relay;

import java.util.Map;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * With irl.enabled unset (the default, and how the relay ran before the platform existed) nothing of the platform is present even
 * though the irl-api jar is on the classpath: no beans, no routes, no schema, and the relay answers exactly as it always did.
 */
@SpringBootTest(properties = {"server.ssl.enabled=false", "TLS_KEYSTORE_PASSWORD=test-only", "DATABASE_PASSWORD=hosting-test-password", "REDIS_PASSWORD=",
        "spring.data.redis.ssl.enabled=false"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("test") // the relay's DeploymentGuard demands verified TLS to real servers otherwise, as in RelayIntegrationTest
class IrlDisabledTest {
    private static final String DATABASE = HostingContainers.newDatabase("legacyonly");

    @DynamicPropertySource
    static void infrastructure(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", () -> DATABASE);
        properties.add("spring.datasource.username", HostingContainers.POSTGIS::getUsername);
        properties.add("spring.datasource.password", HostingContainers.POSTGIS::getPassword);
        properties.add("spring.data.redis.host", HostingContainers.REDIS::getHost);
        properties.add("spring.data.redis.port", () -> HostingContainers.REDIS.getMappedPort(6379));
    }

    @Autowired MockMvc http;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired ApplicationContext context;

    @Test
    void noPlatformBeansExist() {
        assertEquals(0, context.getBeanNamesForType(app.irlaround.api.IrlProperties.class).length);
        assertEquals(0, context.getBeanNamesForType(app.irlaround.api.common.Db.class).length);
        assertEquals(0, context.getBeanNamesForType(app.irlaround.api.security.Tokens.class).length);
        assertEquals(0, context.getBeansOfType(org.springframework.security.web.SecurityFilterChain.class).values().stream()
                .filter(chain -> chain.getClass().getName().contains("irlaround")).count());
        for (String name : context.getBeanDefinitionNames())
            assertFalse(context.getType(name) != null && context.getType(name).getName().startsWith("app.irlaround."), name);
    }

    @Test
    void noPlatformRoutesOrSchemaExist() {
        RequestMappingHandlerMapping mappings = context.getBean("requestMappingHandlerMapping", RequestMappingHandlerMapping.class);
        mappings.getHandlerMethods().keySet().forEach(info -> assertFalse(String.valueOf(info.getPathPatternsCondition()).contains("/v1/"), info.toString()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM information_schema.schemata WHERE schema_name = 'irl'", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'accounts'", Integer.class));
    }

    @Test
    void theRelayAnswersAsItAlwaysDid() throws Exception {
        MvcResult plain = http.perform(get("/v1/cities")).andReturn();
        assertEquals(426, plain.getResponse().getStatus(), "/v1 is just another unknown legacy path: TLS first");
        assertEquals("{\"error\":\"tls_required\"}", plain.getResponse().getContentAsString());
        MvcResult secure = http.perform(get("/v1/cities").secure(true)).andReturn();
        assertEquals(401, secure.getResponse().getStatus());
        assertEquals("{\"error\":\"authentication_required\"}", secure.getResponse().getContentAsString());
        MvcResult health = http.perform(get("/health").secure(true)).andReturn();
        assertEquals("{\"status\":\"up\"}", health.getResponse().getContentAsString());
        MvcResult login = http.perform(post("/auth/login").secure(true).contentType("application/json")
                .content(json.writeValueAsString(Map.of("handle", "nobody_here", "password", "a-long-enough-password")))).andReturn();
        assertEquals("{\"error\":\"authentication_failed\"}", login.getResponse().getContentAsString());
        assertTrue(login.getResponse().getStatus() == 401);
    }
}
