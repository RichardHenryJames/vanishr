package app.irlaround.api.auth;

/** Sends the one-time sign-in code. Implementations never log the address or the code. */
public interface MailSender {
    /** @throws MailDeliveryException when the provider did not accept the message */
    void sendLoginCode(String toEmail, String code);

    /** False for the sender used when no provider is configured: codes cannot be delivered. */
    default boolean enabled() { return true; }

    /** The provider refused or could not be reached. The message holds a status only, never the address or the code. */
    final class MailDeliveryException extends RuntimeException {
        public MailDeliveryException(String message) {
            super(message, null, false, false);
        }
    }
}
