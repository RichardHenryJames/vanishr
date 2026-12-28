package app.irlaround.api.ota;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.List;

/** A real RSA-2048 key pair and a self-signed code-signing certificate for tests, created once per JVM with the JDK's own keytool. */
final class OtaTestKeys {
    static final OtaTestKeys INSTANCE = create();

    final Path directory;
    final Path privateKeyPem;
    final X509Certificate certificate;

    private OtaTestKeys(Path directory, Path privateKeyPem, X509Certificate certificate) {
        this.directory = directory;
        this.privateKeyPem = privateKeyPem;
        this.certificate = certificate;
    }

    private static OtaTestKeys create() {
        try {
            Path directory = Files.createTempDirectory("irl-ota-test-keys");
            Path keystore = directory.resolve("keys.p12");
            Path keytool = Path.of(System.getProperty("java.home"), "bin", System.getProperty("os.name").toLowerCase().contains("win") ? "keytool.exe" : "keytool");
            Process process = new ProcessBuilder(keytool.toString(), "-genkeypair", "-alias", "main", "-keyalg", "RSA", "-keysize", "2048",
                    "-sigalg", "SHA256withRSA", "-dname", "CN=IRL Around OTA test", "-validity", "3650", "-keystore", keystore.toString(),
                    "-storetype", "PKCS12", "-storepass", "changeit", "-keypass", "changeit", "-ext", "KeyUsage=digitalSignature",
                    "-ext", "ExtendedKeyUsage=codeSigning").redirectErrorStream(true).start();
            process.getInputStream().readAllBytes();
            if (process.waitFor() != 0) throw new IllegalStateException("keytool failed");
            KeyStore store = KeyStore.getInstance("PKCS12");
            try (var in = Files.newInputStream(keystore)) {
                store.load(in, "changeit".toCharArray());
            }
            PrivateKey key = (PrivateKey) store.getKey("main", "changeit".toCharArray());
            Path pem = directory.resolve("private-key.pem");
            Files.writeString(pem, pem("PRIVATE KEY", key.getEncoded()), StandardCharsets.US_ASCII);
            return new OtaTestKeys(directory, pem, (X509Certificate) store.getCertificate("main"));
        } catch (Exception e) {
            throw new IllegalStateException("Could not create test signing keys", e);
        }
    }

    static String pem(String label, byte[] der) {
        String body = Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII)).encodeToString(der);
        return "-----BEGIN " + label + "-----\n" + body + "\n-----END " + label + "-----\n";
    }

    /** What the Android client requires of the embedded certificate (expo-updates CertificateChain.kt, single self-signed certificate). */
    static void requireCodeSigningCertificate(X509Certificate certificate) throws Exception {
        certificate.checkValidity();
        certificate.verify(certificate.getPublicKey());
        if (!certificate.getIssuerX500Principal().equals(certificate.getSubjectX500Principal())) throw new IllegalStateException("Not self-signed");
        boolean[] usage = certificate.getKeyUsage();
        if (usage == null || usage.length == 0 || !usage[0]) throw new IllegalStateException("Key usage digitalSignature missing");
        List<String> extended = certificate.getExtendedKeyUsage();
        if (extended == null || !extended.contains("1.3.6.1.5.5.7.3.3")) throw new IllegalStateException("Extended key usage codeSigning missing");
    }
}
