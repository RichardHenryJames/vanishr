package app.irlaround.api.ota;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;

/** Builds an Expo-style export (metadata.json, bundles, assets, expoConfig.json) and packs it as a tar or multipart upload. */
final class OtaTestExport {
    final Map<String, byte[]> files = new LinkedHashMap<>();
    final String seed;

    private OtaTestExport(String seed) {
        this.seed = seed;
    }

    /** An export with one bundle and two assets per platform; the logo asset is the same bytes in every export, the rest depend on the seed. */
    static OtaTestExport of(String seed, String... platforms) {
        OtaTestExport export = new OtaTestExport(seed);
        StringBuilder metadata = new StringBuilder("{\"version\":0,\"bundler\":\"metro\",\"fileMetadata\":{");
        for (int i = 0; i < platforms.length; i++) {
            String platform = platforms[i];
            byte[] bundle = ("bundle:" + seed + ":" + platform + ";").repeat(150).getBytes(StandardCharsets.UTF_8);
            String bundlePath = "_expo/static/js/" + platform + "/index-" + md5(bundle) + ".hbc";
            byte[] logo = "logo-png-bytes-shared-by-every-export".repeat(20).getBytes(StandardCharsets.UTF_8);
            byte[] font = ("font:" + seed + ":" + platform).repeat(40).getBytes(StandardCharsets.UTF_8);
            export.files.put(bundlePath, bundle);
            export.files.put("assets/" + md5(logo), logo);
            export.files.put("assets/" + md5(font), font);
            if (i > 0) metadata.append(',');
            metadata.append('"').append(platform).append("\":{\"bundle\":\"").append(bundlePath).append("\",\"assets\":[")
                    .append("{\"path\":\"assets/").append(md5(logo)).append("\",\"ext\":\"png\"},")
                    .append("{\"path\":\"assets/").append(md5(font)).append("\",\"ext\":\"ttf\"}]}");
        }
        metadata.append("}}");
        export.files.put("metadata.json", metadata.toString().getBytes(StandardCharsets.UTF_8));
        export.files.put("expoConfig.json", "{\"name\":\"IRL Around\",\"slug\":\"irl-around\",\"version\":\"1.0.0\",\"extra\":{\"apiUrl\":\"https://api.example\"}}".getBytes(StandardCharsets.UTF_8));
        return export;
    }

    OtaTestExport with(String name, byte[] data) {
        files.put(name, data);
        return this;
    }

    /** One platform with a bundle and assets of exactly the given sizes (each asset's bytes are unique). */
    static OtaTestExport sized(String seed, String platform, int bundleSize, int... assetSizes) {
        OtaTestExport export = new OtaTestExport(seed);
        byte[] bundle = filler(seed + ":" + platform + ":bundle", bundleSize);
        String bundlePath = "_expo/static/js/" + platform + "/index-" + md5(bundle) + ".hbc";
        export.files.put(bundlePath, bundle);
        StringBuilder assets = new StringBuilder();
        for (int i = 0; i < assetSizes.length; i++) {
            byte[] asset = filler(seed + ":asset:" + i, assetSizes[i]);
            String path = "assets/" + md5(asset);
            export.files.put(path, asset);
            if (i > 0) assets.append(',');
            assets.append("{\"path\":\"").append(path).append("\",\"ext\":\"bin\"}");
        }
        export.files.put("metadata.json", ("{\"version\":0,\"bundler\":\"metro\",\"fileMetadata\":{\"" + platform + "\":{\"bundle\":\"" + bundlePath
                + "\",\"assets\":[" + assets + "]}}}").getBytes(StandardCharsets.UTF_8));
        return export;
    }

    static byte[] filler(String seed, int size) {
        byte[] out = new byte[size];
        byte[] pattern = (seed + "|").getBytes(StandardCharsets.UTF_8);
        for (int i = 0; i < size; i++) out[i] = pattern[i % pattern.length];
        return out;
    }

    /** The metadata.json that {@code expo export} writes on Windows: backslashes in the referenced paths, the files themselves unchanged. */
    OtaTestExport windowsMetadata() {
        String metadata = new String(files.get("metadata.json"), StandardCharsets.UTF_8);
        return with("metadata.json", metadata.replace("/", "\\\\").getBytes(StandardCharsets.UTF_8));
    }

    OtaTestExport without(String name) {
        files.remove(name);
        return this;
    }

    byte[] get(String name) {
        return files.get(name);
    }

    String bundlePath(String platform) {
        return files.keySet().stream().filter(n -> n.startsWith("_expo/static/js/" + platform + "/")).findFirst().orElseThrow();
    }

    byte[] tar() {
        return tar(files);
    }

    byte[] multipart(String boundary) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.writeBytes("this is the preamble\r\n".getBytes(StandardCharsets.UTF_8));
        for (var entry : files.entrySet()) {
            out.writeBytes(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + entry.getKey() + "\"; filename=\"x\"\r\n"
                    + "Content-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            out.writeBytes(entry.getValue());
            out.writeBytes("\r\n".getBytes(StandardCharsets.UTF_8));
        }
        out.writeBytes(("--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return out.toByteArray();
    }

    static String md5(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("MD5").digest(data));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    static String sha256Base64Url(byte[] data) {
        try {
            return java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** ustar archive with regular files (names up to 100 bytes). */
    static byte[] tar(Map<String, byte[]> files) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (var entry : files.entrySet()) {
            byte[] data = entry.getValue();
            out.writeBytes(header(entry.getKey(), data.length, '0'));
            out.writeBytes(data);
            out.writeBytes(new byte[(512 - data.length % 512) % 512]);
        }
        out.writeBytes(new byte[1024]);
        return out.toByteArray();
    }

    static byte[] header(String name, long size, char type) {
        byte[] header = new byte[512];
        byte[] nameBytes = name.getBytes(StandardCharsets.UTF_8);
        System.arraycopy(nameBytes, 0, header, 0, Math.min(100, nameBytes.length));
        put(header, 100, "0000644\0");
        put(header, 108, "0000000\0");
        put(header, 116, "0000000\0");
        put(header, 124, String.format("%011o", size) + "\0");
        put(header, 136, "00000000000\0");
        put(header, 148, "        ");
        header[156] = (byte) type;
        put(header, 257, "ustar\0");
        put(header, 263, "00");
        long sum = 0;
        for (byte b : header) sum += b & 0xff;
        put(header, 148, String.format("%06o", sum) + "\0 ");
        return header;
    }

    private static void put(byte[] target, int offset, String text) {
        byte[] bytes = text.getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(bytes, 0, target, offset, bytes.length);
    }
}
