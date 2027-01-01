package app.vanishr.relay;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** One PostGIS container for the hosting tests of this JVM; each test class gets its own empty database inside it. */
final class HostingContainers {
    static final PostgreSQLContainer<?> POSTGIS = new PostgreSQLContainer<>(
            DockerImageName.parse("postgis/postgis:17-3.5-alpine").asCompatibleSubstituteFor("postgres"))
            .withDatabaseName("hosting").withUsername("relay").withPassword("hosting-test-password");

    static {
        POSTGIS.start();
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
