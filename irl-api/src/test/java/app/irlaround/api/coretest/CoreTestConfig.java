package app.irlaround.api.coretest;

import java.io.IOException;
import java.time.Clock;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import app.irlaround.api.auth.GoogleApiTokenVerifier;
import app.irlaround.api.auth.GoogleTokenVerifier;
import app.irlaround.api.auth.JwksSource;
import app.irlaround.api.spi.Spi;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.googleapis.auth.oauth2.GooglePublicKeysManager;
import com.google.api.client.http.LowLevelHttpRequest;
import com.google.api.client.http.LowLevelHttpResponse;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.client.testing.http.MockHttpTransport;
import com.google.api.client.testing.http.MockLowLevelHttpRequest;
import com.google.api.client.testing.http.MockLowLevelHttpResponse;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * What the core tests replace: Google's and Apple's key sources (generated keys instead of the network) and one erasure
 * contributor that can be armed to fail, to prove that account deletion is all-or-nothing. Everything else is the real application.
 */
@TestConfiguration
public class CoreTestConfig {
    public static final String GOOGLE_WEB_CLIENT = "test-web-client.apps.googleusercontent.com";
    public static final String GOOGLE_ANDROID_CLIENT = "test-android-client.apps.googleusercontent.com";
    public static final String APPLE_CLIENT = "app.irlaround.test";
    /** Set by a test that wants the next account deletion to fail halfway; the test must reset it. */
    public static final AtomicBoolean FAIL_ERASURE = new AtomicBoolean();

    /** The real Google verification code, fed Google-style certificates for {@link TestPki#GOOGLE} by a fake transport. */
    @Bean
    @Primary
    GoogleTokenVerifier testGoogleVerifier(Clock clock) {
        MockHttpTransport transport = new MockHttpTransport() {
            @Override
            public LowLevelHttpRequest buildRequest(String method, String url) {
                return new MockLowLevelHttpRequest() {
                    @Override
                    public LowLevelHttpResponse execute() throws IOException {
                        return new MockLowLevelHttpResponse().setContentType("application/json")
                                .setContent(TestPki.googleCertificates(TestPki.GOOGLE, TestPki.GOOGLE_KEY_ID));
                    }
                };
            }
        };
        GooglePublicKeysManager keys = new GooglePublicKeysManager.Builder(transport, GsonFactory.getDefaultInstance()).build();
        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier.Builder(keys)
                .setAudience(java.util.List.of(GOOGLE_WEB_CLIENT, GOOGLE_ANDROID_CLIENT)).setAcceptableTimeSkewSeconds(30)
                .setClock(clock::millis).build();
        return new GoogleApiTokenVerifier(verifier);
    }

    @Bean
    @Primary
    JwksSource testAppleKeys() {
        return keyId -> TestPki.APPLE_KEY_ID.equals(keyId) ? TestPki.publicKey(TestPki.APPLE) : null;
    }

    @Bean
    Spi.ErasureContributor armedErasure() {
        return (UUID userId) -> {
            if (FAIL_ERASURE.get()) throw new IllegalStateException("test failure while erasing");
        };
    }
}
