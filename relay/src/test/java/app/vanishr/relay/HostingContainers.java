package app.vanishr.relay;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * One PostGIS and one Redis container for the hosting tests of this JVM. Each test class gets its own empty database inside the
 * PostGIS container, so "the platform did not run its migrations" can be asserted without interference.
 */
final class HostingContainers {
    static final PostgreSQLContainer<?> POSTGIS = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:17-3.5-alpine").asCompatibleSubstituteFor("postgres"))
            .withDatabaseName("hosting").withUsername("relay").withPassword("hosting-test-password");
    static final GenericContainer<?> REDIS = new GenericContainer<>("redis@sha256:30abb90e62f14b737010746def3ba99cc79fe19dcdb3d37b41f21fc62e7da19d")
            .withExposedPorts(6379).withCommand("redis-server", "--save", "", "--appendonly", "no", "--maxmemory", "64mb", "--maxmemory-policy", "noeviction");

    static {
        POSTGIS.start();
        REDIS.start();
    }

    private HostingContainers() { }

    /** Creates an empty database and returns its JDBC URL. */
    static String newDatabase(String name) {
        try (Connection connection = DriverManager.getConnection(POSTGIS.getJdbcUrl(), POSTGIS.getUsername(), POSTGIS.getPassword());
             Statement statement = connection.createStatement()) {
            statement.execute("CREATE DATABASE " + name);
        } catch (SQLException e) {
            throw new IllegalStateException(e);
        }
        return POSTGIS.getJdbcUrl().replace("/hosting?", "/" + name + "?");
    }
}
