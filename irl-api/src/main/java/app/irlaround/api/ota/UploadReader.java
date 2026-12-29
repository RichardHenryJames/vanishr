package app.irlaround.api.ota;

import java.io.Closeable;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

/** A stream of named files from an upload (tar or multipart/form-data). Each entry must be read or is skipped by the next call. */
interface UploadReader extends Closeable {
    record Entry(String name, InputStream body) { }

    /** The next file or null at the end. Throws OtaException (400) for a malformed container. */
    Entry next() throws IOException;

    /** Fails with 413 once more than the limit has been read from the underlying stream, whatever the declared Content-Length said. */
    final class Bounded extends FilterInputStream {
        private long remaining;
        private final String message;

        Bounded(InputStream in, long limit, String message) {
            super(in);
            this.remaining = limit;
            this.message = message;
        }

        private void take(long n) {
            remaining -= n;
            if (remaining < 0) throw OtaException.tooLarge("release_too_large", message);
        }

        @Override public int read() throws IOException {
            int value = super.read();
            if (value >= 0) take(1);
            return value;
        }

        @Override public int read(byte[] b, int off, int len) throws IOException {
            int n = super.read(b, off, len);
            if (n > 0) take(n);
            return n;
        }

        @Override public long skip(long n) throws IOException {
            long skipped = super.skip(n);
            if (skipped > 0) take(skipped);
            return skipped;
        }
    }
}
