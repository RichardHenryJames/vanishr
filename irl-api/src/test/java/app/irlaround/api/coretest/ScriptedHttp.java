package app.irlaround.api.coretest;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import app.irlaround.api.net.HttpTransport;

/** An {@link HttpTransport} that never touches the network: it records every call and answers with whatever the handler says. */
public final class ScriptedHttp implements HttpTransport {
    public record Call(String method, String url, Map<String, String> headers, String body) { }

    @FunctionalInterface
    public interface Handler {
        Response answer(Call call) throws IOException;
    }

    public final List<Call> calls = new CopyOnWriteArrayList<>();
    private volatile Handler handler = call -> new Response(200, "{}");

    public ScriptedHttp(Handler handler) {
        this.handler = handler;
    }

    public static ScriptedHttp always(int status, String body) {
        return new ScriptedHttp(call -> new Response(status, body));
    }

    public void handler(Handler next) {
        this.handler = next;
    }

    @Override
    public Response get(String url, Map<String, String> headers) throws IOException {
        return record(new Call("GET", url, Map.copyOf(headers), null));
    }

    @Override
    public Response postJson(String url, Map<String, String> headers, String json) throws IOException {
        return record(new Call("POST", url, Map.copyOf(headers), json));
    }

    private Response record(Call call) throws IOException {
        calls.add(call);
        return handler.answer(call);
    }
}
