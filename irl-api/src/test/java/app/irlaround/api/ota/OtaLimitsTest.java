package app.irlaround.api.ota;

import static org.assertj.core.api.Assertions.assertThat;

import app.irlaround.api.common.Db;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;

/** Size limits (bundle, asset, release, container) and public request limits, with small values so the boundaries can be tested exactly. */
@TestPropertySource(properties = {"irl.ota.max-bundle-size=4000B", "irl.ota.max-asset-size=2000B", "irl.ota.max-release-size=7000B",
        "irl.ota.manifest-requests-per-minute=3", "irl.ota.asset-requests-per-minute=2"})
class OtaLimitsTest extends OtaTestBase {
    private MockHttpServletResponse publishExport(String runtime, OtaTestExport export) throws Exception {
        return send(publishRequest("runtime=" + runtime + "&platform=android", export.tar()));
    }

    private static String code(MockHttpServletResponse response) throws Exception {
        return new ObjectMapper().readTree(response.getContentAsString()).path("error").path("code").asText();
    }

    private long rows(String runtime) {
        return db.count("SELECT count(*) FROM irl.ota_releases WHERE runtime_version = :r", Db.p("r", runtime));
    }

    @Test
    void thePublicEndpointsLimitRequestsPerClientAddress() throws Exception {
        String runtime = newRuntime();
        for (int i = 0; i < 3; i++) assertThat(client().fetch(new OtaTestClient.Request(runtime).unsigned()).status()).isEqualTo(200);
        var manifest = client().fetch(new OtaTestClient.Request(runtime).unsigned());
        assertThat(manifest.status()).isEqualTo(429);
        assertThat(manifest.header("Retry-After")).isNotBlank();

        String asset = "/v1/ota/assets/" + OtaTestExport.sha256Base64Url(new byte[0]);
        for (int i = 0; i < 2; i++) assertThat(send(rawGet(asset)).getStatus()).isEqualTo(404);
        assertThat(send(rawGet(asset)).getStatus()).isEqualTo(429);
        // Another address behind the same proxy has its own budget.
        assertThat(send(rawGet(asset).header("X-Forwarded-For", "203.0.113.7")).getStatus()).isEqualTo(404);
    }

    @Test
    void limitsAreInclusiveAtTheBoundary() throws Exception {
        String runtime = newRuntime();
        var response = publishExport(runtime, OtaTestExport.sized("edge", "android", 4000, 2000, 1000));
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(201);
        assertThat(rows(runtime)).isEqualTo(1);
        assertThat(publishExport(runtime, OtaTestExport.sized("fits", "android", 3500, 1500, 1500)).getStatus()).isEqualTo(201);
    }

    @Test
    void aBundleOverTheLimitIsRefused() throws Exception {
        String runtime = newRuntime();
        int files = store.listAssetFiles().size();
        var response = publishExport(runtime, OtaTestExport.sized("bundle", "android", 4001, 100));
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(code(response)).isEqualTo("file_too_large");
        assertThat(rows(runtime)).isZero();
        assertThat(store.listAssetFiles()).hasSize(files);
    }

    @Test
    void anAssetOverTheLimitIsRefused() throws Exception {
        String runtime = newRuntime();
        var response = publishExport(runtime, OtaTestExport.sized("asset", "android", 1000, 2001));
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(code(response)).isEqualTo("asset_too_large");
        assertThat(rows(runtime)).isZero();
    }

    @Test
    void aReleaseOverTheTotalLimitIsRefusedEvenWhenEveryFileIsWithinItsOwnLimit() throws Exception {
        String runtime = newRuntime();
        var response = publishExport(runtime, OtaTestExport.sized("total", "android", 3000, 1500, 1500, 1500));
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(code(response)).isEqualTo("release_too_large");
        assertThat(rows(runtime)).isZero();
    }

    @Test
    void aFileLargerThanAnyAllowedFileIsRefusedWhileItIsReadEvenIfMetadataIgnoresIt() throws Exception {
        String runtime = newRuntime();
        OtaTestExport export = OtaTestExport.sized("stray", "android", 1000, 100).with("sourcemap.map", new byte[4001]);
        var response = publishExport(runtime, export);
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(code(response)).isEqualTo("file_too_large");
        assertThat(rows(runtime)).isZero();
    }

    @Test
    void anUploadDeclaredLargerThanTheReleaseLimitIsRefusedBeforeItIsRead() throws Exception {
        String runtime = newRuntime();
        byte[] huge = new byte[5 * 1024 * 1024];
        var response = send(publishRequest("runtime=" + runtime + "&platform=android", huge));
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(code(response)).isEqualTo("release_too_large");
        assertThat(rows(runtime)).isZero();
    }
}
