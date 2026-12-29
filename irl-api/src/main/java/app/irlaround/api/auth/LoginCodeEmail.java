package app.irlaround.api.auth;

/** The sign-in email, in English and Hindi, shared by every mail provider. */
record LoginCodeEmail(String subject, String text, String html) {
    static LoginCodeEmail of(String code) {
        String subject = "Your IRL Around code is " + code + " · आपका IRL Around कोड " + code + " है";
        String text = "Your IRL Around code is " + code + ".\n"
                + "It works for 10 minutes. If you didn't ask for it, ignore this email: nobody can sign in without the code.\n\n"
                + "आपका IRL Around कोड " + code + " है।\n"
                + "यह 10 मिनट तक चलेगा। अगर आपने इसे नहीं मंगाया, तो इस ईमेल को अनदेखा कर दें। कोड के बिना कोई साइन इन नहीं कर सकता।\n";
        String html = "<div style=\"font-family:Arial,sans-serif;color:#171A2C\">"
                + "<p>Your IRL Around code is</p><p style=\"font-size:28px;letter-spacing:6px;font-weight:700\">" + code + "</p>"
                + "<p>It works for 10 minutes. If you didn't ask for it, ignore this email: nobody can sign in without the code.</p>"
                + "<hr><p>आपका IRL Around कोड</p><p style=\"font-size:28px;letter-spacing:6px;font-weight:700\">" + code + "</p>"
                + "<p>यह 10 मिनट तक चलेगा। अगर आपने इसे नहीं मंगाया, तो इस ईमेल को अनदेखा कर दें। कोड के बिना कोई साइन इन नहीं कर सकता।</p></div>";
        return new LoginCodeEmail(subject, text, html);
    }
}
