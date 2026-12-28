package app.irlaround.api.ota;

import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * Minimal streaming reader for tar archives: ustar (with prefix), GNU long names and PAX path/size records, regular files and directories.
 * Links, devices and anything else are refused. Nothing is written to disk by name, so entry names cannot select a path here.
 */
final class TarUploadReader implements UploadReader {
    private static final int BLOCK = 512;

    private final InputStream in;
    private final long maxEntryBytes;
    private Body current;
    private boolean finished;

    TarUploadReader(InputStream in, long maxEntryBytes) {
        this.in = in;
        this.maxEntryBytes = maxEntryBytes;
    }

    @Override
    public Entry next() throws IOException {
        if (finished) return null;
        finishCurrent();
        String longName = null;
        long paxSize = -1;
        while (true) {
            byte[] header = in.readNBytes(BLOCK);
            if (header.length == 0 || isZero(header)) {
                finished = true;
                return null;
            }
            if (header.length < BLOCK) throw truncated();
            verifyChecksum(header);
            char type = (char) header[156];
            long size = number(header, 124, 12);
            if (type == 'x') {
                byte[] data = readData(size, 64 * 1024);
                for (String record : new String(data, StandardCharsets.UTF_8).split("\n")) {
                    int space = record.indexOf(' ');
                    int eq = record.indexOf('=');
                    if (space < 0 || eq < space) continue;
                    String key = record.substring(space + 1, eq);
                    String value = record.substring(eq + 1);
                    if (key.equals("path")) longName = value;
                    else if (key.equals("size")) paxSize = parseLong(value);
                }
                continue;
            }
            if (type == 'L') {
                byte[] data = readData(size, 8 * 1024);
                int end = 0;
                while (end < data.length && data[end] != 0) end++;
                longName = new String(data, 0, end, StandardCharsets.UTF_8);
                continue;
            }
            if (type == 'g' || type == 'K' || type == '5') {
                skip(size + padding(size));
                continue;
            }
            if (type != '0' && type != 0) throw OtaException.badRequest("unsupported_tar_entry", "The archive contains an entry that is not a regular file.");
            String name = longName != null ? longName : name(header);
            long length = paxSize >= 0 ? paxSize : size;
            if (length > maxEntryBytes) throw OtaException.tooLarge("file_too_large", "A file in the upload is larger than any allowed file.");
            current = new Body(length);
            return new Entry(name, current);
        }
    }

    @Override
    public void close() { }

    private void finishCurrent() throws IOException {
        if (current == null) return;
        skip(current.remaining + padding(current.size));
        current = null;
    }

    private byte[] readData(long size, int max) throws IOException {
        if (size < 0 || size > max) throw OtaException.badRequest("invalid_tar", "The archive is not valid.");
        byte[] data = in.readNBytes((int) size);
        if (data.length < size) throw truncated();
        skip(padding(size));
        return data;
    }

    private void skip(long count) throws IOException {
        try {
            in.skipNBytes(count);
        } catch (EOFException e) {
            throw truncated();
        }
    }

    private static long padding(long size) {
        return (BLOCK - size % BLOCK) % BLOCK;
    }

    private static OtaException truncated() {
        return OtaException.badRequest("truncated_upload", "The upload ended before the archive was complete.");
    }

    private static boolean isZero(byte[] block) {
        for (byte b : block) if (b != 0) return false;
        return true;
    }

    private static void verifyChecksum(byte[] header) {
        long expected = number(header, 148, 8);
        long sum = 0;
        for (int i = 0; i < BLOCK; i++) sum += (i >= 148 && i < 156) ? ' ' : (header[i] & 0xff);
        if (sum != expected) throw OtaException.badRequest("invalid_tar", "The upload is not a valid tar archive.");
    }

    private static String name(byte[] header) {
        String name = text(header, 0, 100);
        boolean ustar = header[257] == 'u' && header[258] == 's' && header[259] == 't' && header[260] == 'a' && header[261] == 'r';
        String prefix = ustar ? text(header, 345, 155) : "";
        return prefix.isEmpty() ? name : prefix + "/" + name;
    }

    private static String text(byte[] block, int offset, int length) {
        int end = offset;
        while (end < offset + length && block[end] != 0) end++;
        return new String(block, offset, end - offset, StandardCharsets.UTF_8);
    }

    private static long number(byte[] block, int offset, int length) {
        if ((block[offset] & 0x80) != 0) {
            long value = block[offset] & 0x7f;
            for (int i = 1; i < length; i++) value = (value << 8) | (block[offset + i] & 0xff);
            if (value < 0) throw OtaException.badRequest("invalid_tar", "The upload is not a valid tar archive.");
            return value;
        }
        long value = 0;
        boolean any = false;
        for (int i = offset; i < offset + length; i++) {
            byte b = block[i];
            if (b == 0 || b == ' ') {
                if (any) break;
                continue;
            }
            if (b < '0' || b > '7') throw OtaException.badRequest("invalid_tar", "The upload is not a valid tar archive.");
            value = value * 8 + (b - '0');
            any = true;
        }
        return value;
    }

    private static long parseLong(String value) {
        try {
            return Long.parseLong(value.strip());
        } catch (NumberFormatException e) {
            throw OtaException.badRequest("invalid_tar", "The upload is not a valid tar archive.");
        }
    }

    /** Bytes of one file; a short read means the upload was cut off. */
    private final class Body extends InputStream {
        private final long size;
        private long remaining;

        Body(long size) {
            this.size = size;
            this.remaining = size;
        }

        @Override public int read() throws IOException {
            byte[] one = new byte[1];
            int n = read(one, 0, 1);
            return n < 0 ? -1 : one[0] & 0xff;
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            if (remaining == 0) return -1;
            int n = in.read(b, off, (int) Math.min(len, remaining));
            if (n < 0) throw truncated();
            remaining -= n;
            return n;
        }
    }
}
