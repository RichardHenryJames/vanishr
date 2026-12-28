package app.irlaround.api.ota;

import static org.assertj.core.api.Assertions.assertThat;

import app.irlaround.api.common.Db;
import app.irlaround.api.ota.OtaTestClient.Request;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/** The free-space guard: with an impossible minimum the server refuses to publish but keeps serving what it has. */
@TestPropertySource(properties = "irl.ota.min-free-space=1000000000GB")
class OtaQuotaTest extends OtaTestBase {
    @Test
    void refusesToPublishWhenFreeDiskSpaceIsBelowTheMinimum() throws Exception {
        String runtime = newRuntime();
        int files = store.listAssetFiles().size();
        var response = send(publishRequest("runtime=" + runtime + "&platform=android", OtaTestExport.of("quota", "android").tar()));
        assertThat(response.getStatus()).isEqualTo(507);
        assertThat(new ObjectMapper().readTree(response.getContentAsString()).path("error").path("code").asText()).isEqualTo("disk_low");
        assertThat(db.count("SELECT count(*) FROM irl.ota_releases WHERE runtime_version = :r", Db.p("r", runtime))).isZero();
        assertThat(store.listAssetFiles()).hasSize(files);
        // Serving is unaffected.
        assertThat(client().fetch(new Request(runtime)).directiveType()).isEqualTo("noUpdateAvailable");
        assertThat(send(rawGet("/v1/ota/health")).getStatus()).isEqualTo(200);
    }
}
