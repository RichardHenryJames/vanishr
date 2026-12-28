package app.irlaround.api.ota;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Streaming multipart/form-data reader (RFC 7578). Each part is one file whose upload name is the form field name. Memory use is a
 * fixed buffer regardless of part size; the container is parsed here because the host application disables Spring's multipart support.
 */
final class MultipartUploadReader implements UploadReader {
    private static final Pattern DISPOSITION_NAME = Pattern.compile("(?i)[;\\s]name=\"((?:[^\"\\\\]|\\\\.)*)\"");
    private static final int MAX_HEADER_BYTES = 8 * 1024;

    private final InputStream in;
    private final byte[] delimiter;
    private final long maxEntryBytes;
    private final byte[] buffer;
    private int position;
    private int limit;
    private boolean eof;
    private Part current;
    private boolean started;
    private boolean finished;

    MultipartUploadReader(InputStream in, String boundary, long maxEntryBytes) {
        if (boundary == null || boundary.isBlank() || boundary.length() > 200)
            throw OtaException.badRequest("invalid_multipart", "The multipart boundary is missing or invalid.");
        this.in = in;
        this.delimiter = ("\r\n--" + boundary).getBytes(StandardCharsets.ISO_8859_1);
        this.maxEntryBytes = maxEntryBytes;
        this.buffer = new byte[32 * 1024 + delimiter.length];
        // The first boundary is not preceded by a line break; pretend it is so one delimiter pattern serves every part.
        buffer[0] = '\r';
        buffer[1] = '\n';
        this.limit = 2;
    }

    @Override
    public Entry next() throws IOException {
        if (finished) return null;
        if (current != null) {
            current.drain();
            current = null;
        } else if (!started) {
            started = true;
            skipPreamble();
        }
        // After a delimiter: "--" ends the body, otherwise the rest of the line is ignored and the part headers follow.
        String line = readLine();
        if (line.startsWith("--")) {
            finished = true;
            return null;
        }
        String name = null;
        int headerBytes = 0;
        while (true) {
            String header = readLine();
            headerBytes += header.length() + 2;
            if (headerBytes > MAX_HEADER_BYTES) throw invalid();
            if (header.isEmpty()) break;
            int colon = header.indexOf(':');
            if (colon > 0 && header.substring(0, colon).strip().equalsIgnoreCase("content-disposition")) {
                Matcher matcher = DISPOSITION_NAME.matcher(";" + header.substring(colon + 1));
                if (matcher.find()) name = matcher.group(1).replace("\\\"", "\"").replace("\\\\", "\\");
            }
        }
        if (name == null || name.isEmpty()) throw OtaException.badRequest("invalid_multipart", "Every part needs a name (the file path).");
        current = new Part();
        return new Entry(name, current);
    }

    @Override
    public void close() { }

    private OtaException invalid() {
        return OtaException.badRequest("invalid_multipart", "The multipart body is not valid.");
    }

    /** Reads up to the first delimiter; everything before it is the preamble and is discarded. */
    private void skipPreamble() throws IOException {
        Part preamble = new Part();
        preamble.drain();
    }

    private String readLine() throws IOException {
        StringBuilder line = new StringBuilder();
        while (true) {
            if (position >= limit && !fill()) throw invalid();
            byte b = buffer[position++];
            if (b == '\n') {
                int length = line.length();
                if (length > 0 && line.charAt(length - 1) == '\r') line.setLength(length - 1);
                return line.toString();
            }
            line.append((char) (b & 0xff));
            if (line.length() > MAX_HEADER_BYTES) throw invalid();
        }
    }

    /** Compacts and refills the buffer; false at the end of the stream with nothing new. */
    private boolean fill() throws IOException {
        if (eof) return false;
        if (position > 0) {
            System.arraycopy(buffer, position, buffer, 0, limit - position);
            limit -= position;
            position = 0;
        }
        int n = in.read(buffer, limit, buffer.length - limit);
        if (n < 0) {
            eof = true;
            return false;
        }
        limit += n;
        return true;
    }

    private int indexOfDelimiter() {
        outer:
        for (int i = position; i <= limit - delimiter.length; i++) {
            for (int j = 0; j < delimiter.length; j++) if (buffer[i + j] != delimiter[j]) continue outer;
            return i;
        }
        return -1;
    }

    private final class Part extends InputStream {
        private boolean done;
        private long total;

        @Override public int read() throws IOException {
            byte[] one = new byte[1];
            int n = read(one, 0, 1);
            return n < 0 ? -1 : one[0] & 0xff;
        }

        @Override public int read(byte[] out, int off, int len) throws IOException {
            if (done) return -1;
            if (len == 0) return 0;
            while (true) {
                int index = indexOfDelimiter();
                if (index >= 0) {
                    int n = Math.min(len, index - position);
                    if (n == 0) {
                        position = index + delimiter.length;
                        done = true;
                        return -1;
                    }
                    return emit(out, off, n);
                }
                int safe = limit - position - (delimiter.length - 1);
                if (safe > 0) return emit(out, off, Math.min(len, safe));
                if (!fill()) throw OtaException.badRequest("truncated_upload", "The multipart body ended before the closing boundary.");
            }
        }

        private int emit(byte[] out, int off, int n) {
            System.arraycopy(buffer, position, out, off, n);
            position += n;
            total += n;
            if (total > maxEntryBytes) throw OtaException.tooLarge("file_too_large", "A file in the upload is larger than any allowed file.");
            return n;
        }

        void drain() throws IOException {
            byte[] sink = new byte[8192];
            while (read(sink, 0, sink.length) >= 0) { }
        }
    }
}
