package app.irlaround.api.ota;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

/** One mapper with default settings, independent of the host application's Jackson configuration, so signed bytes are reproducible. */
final class OtaJson {
    static final ObjectMapper MAPPER = new ObjectMapper().disable(SerializationFeature.INDENT_OUTPUT);

    private OtaJson() { }
}
