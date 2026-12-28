package app.irlaround.api.media;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import app.irlaround.api.common.ApiException;

/**
 * Validates an uploaded JPEG or PNG and re-encodes it into three JPEG sizes, which drops all metadata (including GPS
 * coordinates). Large sources are decoded subsampled so memory stays bounded on a small server.
 */
public final class ImageProcessor {
    static final long MAX_PIXELS = 24_000_000L;
    private static final int[] SIZES = {1600, 960, 480};
    private static final String[] NAMES = {"lg", "md", "sm"};

    private ImageProcessor() { }

    public record Processed(int width, int height, String color, Map<String, byte[]> variants) { }

    public static String sniff(byte[] data) {
        if (data.length > 3 && (data[0] & 0xff) == 0xff && (data[1] & 0xff) == 0xd8 && (data[2] & 0xff) == 0xff) return "jpeg";
        if (data.length > 8 && (data[0] & 0xff) == 0x89 && data[1] == 'P' && data[2] == 'N' && data[3] == 'G'
                && data[4] == 0x0d && data[5] == 0x0a && data[6] == 0x1a && data[7] == 0x0a) return "png";
        return null;
    }

    public static Processed process(byte[] data) {
        String format = sniff(data);
        if (format == null) throw ApiException.unsupported("Upload a JPEG or PNG image.");
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
            Iterator<ImageReader> readers = ImageIO.getImageReadersByFormatName(format);
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 16 || height < 16) throw ApiException.invalid("image", "The image is too small.");
                if ((long) width * height > MAX_PIXELS) throw ApiException.tooLarge("Use an image under 24 megapixels.");
                ImageReadParam params = reader.getDefaultReadParam();
                int step = Math.max(1, Math.max(width, height) / SIZES[0]);
                if (step > 1) params.setSourceSubsampling(step, step, 0, 0);
                BufferedImage source = reader.read(0, params);
                BufferedImage upright = orient(toRgb(source), format.equals("jpeg") ? exifOrientation(data) : 1);
                Map<String, byte[]> variants = new LinkedHashMap<>();
                BufferedImage current = upright;
                int outWidth = 0, outHeight = 0;
                for (int i = 0; i < SIZES.length; i++) {
                    current = fit(current, SIZES[i]);
                    if (i == 0) {
                        outWidth = current.getWidth();
                        outHeight = current.getHeight();
                    }
                    variants.put(NAMES[i], jpeg(current, 0.82f));
                }
                return new Processed(outWidth, outHeight, dominant(current), variants);
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            if (e instanceof ApiException api) throw api;
            throw ApiException.unsupported("That image could not be read.");
        }
    }

    private static BufferedImage toRgb(BufferedImage source) {
        BufferedImage rgb = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, rgb.getWidth(), rgb.getHeight());
        g.drawImage(source, 0, 0, null);
        g.dispose();
        return rgb;
    }

    /** Scales so the long edge is at most {@code edge}; never enlarges. Halves repeatedly for quality. */
    private static BufferedImage fit(BufferedImage image, int edge) {
        int longest = Math.max(image.getWidth(), image.getHeight());
        if (longest <= edge) return image;
        BufferedImage current = image;
        while (Math.max(current.getWidth(), current.getHeight()) / 2 >= edge)
            current = scale(current, current.getWidth() / 2, current.getHeight() / 2);
        double ratio = (double) edge / Math.max(current.getWidth(), current.getHeight());
        return ratio >= 1 ? current : scale(current, (int) Math.max(1, Math.round(current.getWidth() * ratio)),
                (int) Math.max(1, Math.round(current.getHeight() * ratio)));
    }

    private static BufferedImage scale(BufferedImage source, int width, int height) {
        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.drawImage(source, 0, 0, width, height, null);
        g.dispose();
        return out;
    }

    static BufferedImage orient(BufferedImage image, int orientation) {
        if (orientation <= 1 || orientation > 8) return image;
        int w = image.getWidth(), h = image.getHeight();
        boolean swap = orientation >= 5;
        BufferedImage out = new BufferedImage(swap ? h : w, swap ? w : h, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int nx, ny;
                switch (orientation) {
                    case 2 -> { nx = w - 1 - x; ny = y; }
                    case 3 -> { nx = w - 1 - x; ny = h - 1 - y; }
                    case 4 -> { nx = x; ny = h - 1 - y; }
                    case 5 -> { nx = y; ny = x; }
                    case 6 -> { nx = h - 1 - y; ny = x; }
                    case 7 -> { nx = h - 1 - y; ny = w - 1 - x; }
                    default -> { nx = y; ny = w - 1 - x; }
                }
                out.setRGB(nx, ny, image.getRGB(x, y));
            }
        }
        return out;
    }

    /** Orientation tag (0x0112) from the JPEG APP1 Exif segment, or 1. */
    static int exifOrientation(byte[] d) {
        int i = 2;
        while (i + 4 < d.length && (d[i] & 0xff) == 0xff) {
            int marker = d[i + 1] & 0xff;
            int length = ((d[i + 2] & 0xff) << 8) | (d[i + 3] & 0xff);
            if (marker == 0xe1 && i + 10 < d.length && d[i + 4] == 'E' && d[i + 5] == 'x' && d[i + 6] == 'i' && d[i + 7] == 'f') {
                int tiff = i + 10;
                if (tiff + 8 > d.length) return 1;
                boolean little = d[tiff] == 'I';
                int ifd = tiff + read(d, tiff + 4, 4, little);
                if (ifd + 2 > d.length || ifd < tiff) return 1;
                int count = read(d, ifd, 2, little);
                for (int e = 0; e < count; e++) {
                    int entry = ifd + 2 + e * 12;
                    if (entry + 12 > d.length) return 1;
                    if (read(d, entry, 2, little) == 0x0112) return read(d, entry + 8, 2, little);
                }
                return 1;
            }
            if (marker == 0xda || length < 2) return 1;
            i += 2 + length;
        }
        return 1;
    }

    private static int read(byte[] d, int offset, int length, boolean little) {
        int value = 0;
        for (int i = 0; i < length; i++) {
            int b = d[offset + (little ? length - 1 - i : i)] & 0xff;
            value = (value << 8) | b;
        }
        return value;
    }

    private static byte[] jpeg(BufferedImage image, float quality) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        try (ByteArrayOutputStream bytes = new ByteArrayOutputStream(); ImageOutputStream out = ImageIO.createImageOutputStream(bytes)) {
            writer.setOutput(out);
            ImageWriteParam params = writer.getDefaultWriteParam();
            params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            params.setCompressionQuality(quality);
            params.setProgressiveMode(ImageWriteParam.MODE_DEFAULT);
            writer.write(null, new IIOImage(image, null, null), params);
            out.flush();
            return bytes.toByteArray();
        } finally {
            writer.dispose();
        }
    }

    private static String dominant(BufferedImage image) {
        BufferedImage one = scale(scale(image, 16, 16), 1, 1);
        return String.format("#%06X", one.getRGB(0, 0) & 0xffffff);
    }
}
