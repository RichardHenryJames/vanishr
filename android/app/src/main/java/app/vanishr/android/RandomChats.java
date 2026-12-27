package app.vanishr.android;

import java.util.UUID;

/**
 * Random chat: an adult is paired with whoever else is searching right now, shared interests first. The chat is end-to-end
 * encrypted like any other; the relay only pairs. Strangers see each other's nickname, never their username.
 */
final class RandomChats {
    record Search(String nickname, long interests, boolean adult) { }

    /** {@code status} is idle, waiting, matched, ended or friends. */
    record State(String status, UUID sessionId, UUID userId, String nickname, long interests, int sharedInterests,
                 boolean peerReady, boolean kept, boolean peerKept) {
        boolean is(String value) { return value.equals(status); }
    }

    static final class Api {
        private final ChatEngine engine;

        Api(ChatEngine engine) { this.engine = engine; }

        State next(Search search) throws Exception { return call("POST", "/random/next", search); }

        State waiting() throws Exception { return call("GET", "/random/waiting", null); }

        void stop() throws Exception { engine.groupApi().call("DELETE", "/random/waiting", null, Void.class); }

        /** The pairing, or an ended one when the relay no longer knows it. */
        State state(UUID session) throws Exception {
            try { return call("GET", "/random/sessions/" + session, null); }
            catch (RelayApi.ApiFailure failure) {
                if (failure.status == 404) return new State("ended", session, null, null, 0, 0, false, false, false);
                throw failure;
            }
        }

        State ready(UUID session) throws Exception { return call("POST", "/random/sessions/" + session + "/ready", null); }

        State keep(UUID session) throws Exception { return call("POST", "/random/sessions/" + session + "/keep", null); }

        void end(UUID session) throws Exception {
            try { engine.groupApi().call("DELETE", "/random/sessions/" + session, null, Void.class); }
            catch (RelayApi.ApiFailure failure) { if (failure.status != 404) throw failure; }
        }

        private State call(String method, String path, Object body) throws Exception {
            State state = engine.groupApi().call(method, path, body, State.class);
            if (state == null || state.status() == null) throw new SecurityException("Invalid random chat response");
            return state;
        }
    }

    private RandomChats() { }
}
