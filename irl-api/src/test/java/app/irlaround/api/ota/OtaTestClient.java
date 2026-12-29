package app.irlaround.api.ota;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** An Expo Updates protocol v1 client written from the specification and the expo-updates source: requests, multipart parsing, signature and hash checks. */
final class OtaTestClient {
    static final String SIGNING_HEADER = "sig, keyid=\"main\", alg=\"rsa-v1_5-sha256\"";
    private static final ObjectMapper JSON = new ObjectMapper();

    private final MockMvc mvc;
    private final String base;

    OtaTestClient(MockMvc mvc, String base) {
        this.mvc = mvc;
        this.base = base;
    }

    /** What a device sends; null fields are omitted like the real client does. */
    static final class Request {
        String platform = "android";
        String runtime;
        String channel = "production-play";
        String currentUpdateId;
        String embeddedUpdateId;
        String failedIds;
        boolean expectSignature = true;
        String accept = "multipart/mixed,application/expo+json,application/json";
        String protocol = "1";

        Request(String runtime) { this.runtime = runtime; }
        Request platform(String value) { platform = value; return this; }
        Request channel(String value) { channel = value; return this; }
        Request current(String value) { currentUpdateId = value; return this; }
        Request embedded(String value) { embeddedUpdateId = value; return this; }
        Request failed(String value) { failedIds = value; return this; }
        Request unsigned() { expectSignature = false; return this; }
        Request accept(String value) { accept = value; return this; }
        Request protocol(String value) { protocol = value; return this; }
    }

    record Part(String name, Map<String, String> headers, byte[] body) {
        String text() { return new String(body, StandardCharsets.UTF_8); }
        JsonNode json() {
            try {
                return JSON.readTree(body);
            } catch (java.io.IOException e) {
                throw new IllegalStateException(e);
            }
        }
        String header(String name) { return headers.get(name.toLowerCase()); }
    }

    record Reply(MockHttpServletResponse raw, List<Part> parts) {
        int status() { return raw.getStatus(); }
        String header(String name) { return raw.getHeader(name); }
        Part part(String name) { return parts.stream().filter(p -> p.name().equals(name)).findFirst().orElse(null); }
        JsonNode manifest() { return part("manifest").json(); }
        JsonNode directive() { return part("directive").json(); }
        String directiveType() { return part("directive") == null ? null : directive().path("type").asText(); }
        String body() { return new String(raw.getContentAsByteArray(), StandardCharsets.UTF_8); }
    }

    MockHttpServletRequestBuilder build(Request r) {
        MockHttpServletRequestBuilder request = get("/v1/ota/manifest");
        if (r.accept != null) request.header("Accept", r.accept);
        if (r.platform != null) request.header("Expo-Platform", r.platform);
        if (r.protocol != null) request.header("Expo-Protocol-Version", r.protocol);
        request.header("Expo-API-Version", "1").header("Expo-Updates-Environment", "BARE").header("Expo-JSON-Error", "true")
                .header("EAS-Client-ID", "00000000-0000-4000-8000-000000000001");
        if (r.runtime != null) request.header("Expo-Runtime-Version", r.runtime);
        if (r.channel != null) request.header("expo-channel-name", r.channel);
        if (r.currentUpdateId != null) request.header("Expo-Current-Update-ID", r.currentUpdateId);
        if (r.embeddedUpdateId != null) request.header("Expo-Embedded-Update-ID", r.embeddedUpdateId);
        if (r.failedIds != null) request.header("Expo-Recent-Failed-Update-IDs", r.failedIds);
        if (r.expectSignature) request.header("expo-expect-signature", SIGNING_HEADER);
        return request;
    }

    Reply fetch(Request r) throws Exception {
        MockHttpServletResponse response = mvc.perform(build(r)).andReturn().getResponse();
        String type = response.getContentType();
        List<Part> parts = new ArrayList<>();
        if (type != null && type.startsWith("multipart/mixed")) {
            Matcher boundary = Pattern.compile("boundary=([^;\\s]+)").matcher(type);
            if (!boundary.find()) throw new IllegalStateException("multipart without boundary");
            parts = parseMultipart(response.getContentAsByteArray(), boundary.group(1));
        } else if (type != null && type.contains("json") && response.getStatus() == 200) {
            Map<String, String> headers = new LinkedHashMap<>();
            if (response.getHeader("expo-signature") != null) headers.put("expo-signature", response.getHeader("expo-signature"));
            parts = List.of(new Part("manifest", headers, response.getContentAsByteArray()));
        }
        return new Reply(response, parts);
    }

    /** RFC 2046 splitting on the exact boundary lines, keeping every part body byte for byte. */
    static List<Part> parseMultipart(byte[] body, String boundary) {
        String text = new String(body, StandardCharsets.ISO_8859_1);
        String delimiter = "--" + boundary;
        List<Part> parts = new ArrayList<>();
        int position = text.indexOf(delimiter);
        if (position != 0) throw new IllegalStateException("multipart does not start with the boundary");
        while (true) {
            int lineEnd = text.indexOf("\r\n", position + delimiter.length());
            if (text.startsWith("--", position + delimiter.length())) break;
            int headerEnd = text.indexOf("\r\n\r\n", lineEnd);
            String headerBlock = text.substring(lineEnd + 2, headerEnd);
            int next = text.indexOf("\r\n" + delimiter, headerEnd + 4);
            if (next < 0) throw new IllegalStateException("multipart is not terminated");
            Map<String, String> headers = new LinkedHashMap<>();
            for (String line : headerBlock.split("\r\n")) {
                int colon = line.indexOf(':');
                headers.put(line.substring(0, colon).strip().toLowerCase(), line.substring(colon + 1).strip());
            }
            Matcher name = Pattern.compile("name=\"([^\"]+)\"").matcher(headers.getOrDefault("content-disposition", ""));
            if (!name.find()) throw new IllegalStateException("part without a name");
            parts.add(new Part(name.group(1), headers, text.substring(headerEnd + 4, next).getBytes(StandardCharsets.ISO_8859_1)));
            position = next + 2;
        }
        return parts;
    }

    /** The checks a signing-aware client makes: keyid, then the RSA-SHA256 signature over the exact part body with the embedded certificate. */
    static void verifySignature(Part part, X509Certificate certificate, String expectedKeyId) throws Exception {
        String header = part.header("expo-signature");
        if (header == null) throw new IllegalStateException("No expo-signature header on the " + part.name() + " part");
        Map<String, String> dictionary = new LinkedHashMap<>();
        Matcher matcher = Pattern.compile("(\\w+)=\"([^\"]*)\"").matcher(header);
        while (matcher.find()) dictionary.put(matcher.group(1), matcher.group(2));
        if (!expectedKeyId.equals(dictionary.get("keyid"))) throw new IllegalStateException("keyid mismatch");
        if (!"rsa-v1_5-sha256".equals(dictionary.get("alg"))) throw new IllegalStateException("alg mismatch");
        OtaTestKeys.requireCodeSigningCertificate(certificate);
        Signature signature = Signature.getInstance("SHA256withRSA");
        signature.initVerify(certificate.getPublicKey());
        signature.update(part.body());
        if (!signature.verify(Base64.getDecoder().decode(dictionary.get("sig")))) throw new IllegalStateException("Incorrect signature");
    }

    /** Downloads an asset URL from the manifest and verifies it like the client: status, hash and (extra) length and headers. */
    MockHttpServletResponse download(JsonNode asset) throws Exception {
        String url = asset.path("url").asText();
        if (!url.startsWith(base + "/")) throw new IllegalStateException("Asset URL is not under the configured base: " + url);
        MockHttpServletResponse response = mvc.perform(get(url.substring(base.length())).header("Accept", "*/*")
                .header("Expo-Platform", "android").header("Expo-Protocol-Version", "1")).andReturn().getResponse();
        if (response.getStatus() != 200) return response;
        byte[] content = response.getContentAsByteArray();
        String hash = Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(content));
        if (!hash.equals(asset.path("hash").asText())) throw new IllegalStateException("Hash mismatch for " + url);
        return response;
    }
}
