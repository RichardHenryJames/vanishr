package app.irlaround.api.net;

import java.io.IOException;
import java.util.Map;

/**
 * The only way platform code talks to external HTTP services (email, push, key sets), so tests replace it and never touch
 * the network. Implementations must not log URLs, headers or bodies: they carry API keys, tokens and addresses.
 */
public interface HttpTransport {
    record Response(int status, String body) {
        public boolean ok() { return status >= 200 && status < 300; }

        @Override public String toString() { return "Response[status=" + status + "]"; }
    }

    Response get(String url, Map<String, String> headers) throws IOException;

    Response postJson(String url, Map<String, String> headers, String json) throws IOException;
}
