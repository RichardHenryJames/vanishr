package app.irlaround.api.auth;

import java.util.Locale;
import java.util.regex.Pattern;
import app.irlaround.api.common.ApiException;
import app.irlaround.api.common.RateLimits;
import app.irlaround.api.common.Text;
import app.irlaround.api.common.Viewer;
import app.irlaround.api.model.Dtos.AuthResult;
import app.irlaround.api.security.IrlSecurity;
import app.irlaround.api.security.Tokens;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Sign-in endpoints. Everything here is public; responses are never cached. */
@RestController
@RequestMapping("/v1/auth")
public class AuthController {
    private static final Logger log = LoggerFactory.getLogger(AuthController.class);
    private static final Pattern CODE = Pattern.compile("[0-9]{6}");
    private static final String BAD_CODE = "That code is not right or has expired. Request a new one.";
    private static final int DAY = 86_400;
    // Daily ceilings for sign-in email: per network (many phones share one behind carrier NAT), per address, and in total
    // (the free mail plan sends 300 a day).
    static final int CODES_PER_NETWORK_PER_DAY = 100;
    static final int CODES_PER_ADDRESS_PER_DAY = 10;
    static final int CODES_PER_DAY = 280;

    public record EmailStart(String email) { }

    public record EmailVerify(String email, String code, String referralCode, Boolean adultConfirmed) { }

    public record GoogleLogin(String idToken, String referralCode, Boolean adultConfirmed) { }

    public record AppleLogin(String identityToken, String fullName, String nonce, String referralCode, Boolean adultConfirmed) { }

    public record RefreshRequest(String refreshToken) { }

    private final AuthService auth;
    private final EmailOtps otps;
    private final RefreshTokens refreshTokens;
    private final MailSender mail;
    private final GoogleTokenVerifier google;
    private final AppleTokenVerifier apple;
    private final RateLimits limits;
    private final ReviewAccess review;

    public AuthController(AuthService auth, EmailOtps otps, RefreshTokens refreshTokens, MailSender mail, GoogleTokenVerifier google,
                          AppleTokenVerifier apple, RateLimits limits, ReviewAccess review) {
        this.review = review;
        this.auth = auth;
        this.otps = otps;
        this.refreshTokens = refreshTokens;
        this.mail = mail;
        this.google = google;
        this.apple = apple;
        this.limits = limits;
    }

    /** Always 204 for a well-formed address, so nobody can tell which addresses have accounts or are rate limited. */
    @PostMapping("/email/start")
    ResponseEntity<Void> start(@RequestBody EmailStart body, HttpServletRequest request) {
        String client = IrlSecurity.clientKey(request);
        limits.require("otp-ip:" + client, 10, 60);
        limits.require("otp-ip-day:" + client, CODES_PER_NETWORK_PER_DAY, DAY);
        String email = Text.email(body.email());
        if (review.covers(email)) return noContent();
        try {
            String address = java.util.HexFormat.of().formatHex(Tokens.sha256(email));
            limits.require("otp-addr:" + address, 3, 600);
            // With five tries per code this also bounds guessing to 50 a day for any address.
            limits.require("otp-addr-day:" + address, CODES_PER_ADDRESS_PER_DAY, DAY);
        } catch (ApiException limited) {
            return noContent();
        }
        limits.require("otp-all", CODES_PER_DAY, DAY);
        String code = otps.issue(email);
        try {
            mail.sendLoginCode(email, code);
        } catch (MailSender.MailDeliveryException e) {
            log.warn("Sign-in email was not delivered: {}", e.getMessage());
        }
        return noContent();
    }

    @PostMapping("/email/verify")
    ResponseEntity<AuthResult> verify(@RequestBody EmailVerify body, HttpServletRequest request) {
        limits.require("auth-ip:" + IrlSecurity.clientKey(request), 10, 60);
        String email = Text.email(body.email());
        String code = body.code() == null ? "" : body.code().strip();
        if (!CODE.matcher(code).matches()) throw ApiException.invalid("code", "Enter the 6-digit code.");
        var credential = new AuthService.Credential("email", email, email, true, null);
        if (review.covers(email)) {
            if (!review.accept(code)) throw ApiException.invalid("code", BAD_CODE);
            return ok(auth.signInForReview(credential, signUp(body.referralCode(), true, request)));
        }
        var otp = otps.check(email, code);
        if (otp == null) throw ApiException.invalid("code", BAD_CODE);
        return ok(auth.signIn(credential, signUp(body.referralCode(), body.adultConfirmed(), request), otp));
    }

    @PostMapping("/google")
    ResponseEntity<AuthResult> google(@RequestBody GoogleLogin body, HttpServletRequest request) {
        limits.require("auth-ip:" + IrlSecurity.clientKey(request), 10, 60);
        var profile = google.verify(body.idToken());
        var credential = new AuthService.Credential("google", profile.subject(), normalisedEmail(profile.email()), profile.emailVerified(), profile.name());
        return ok(auth.signIn(credential, signUp(body.referralCode(), body.adultConfirmed(), request), null));
    }

    @PostMapping("/apple")
    ResponseEntity<AuthResult> apple(@RequestBody AppleLogin body, HttpServletRequest request) {
        limits.require("auth-ip:" + IrlSecurity.clientKey(request), 10, 60);
        var profile = apple.verify(body.identityToken(), body.nonce());
        var credential = new AuthService.Credential("apple", profile.subject(), normalisedEmail(profile.email()), profile.emailVerified(), body.fullName());
        return ok(auth.signIn(credential, signUp(body.referralCode(), body.adultConfirmed(), request), null));
    }

    @PostMapping("/refresh")
    ResponseEntity<AuthResult> refresh(@RequestBody RefreshRequest body, HttpServletRequest request) {
        limits.require("renew-ip:" + IrlSecurity.clientKey(request), 30, 60);
        return ok(auth.refresh(requireToken(body.refreshToken())));
    }

    @PostMapping("/logout")
    ResponseEntity<Void> logout(@RequestBody RefreshRequest body, HttpServletRequest request) {
        limits.require("renew-ip:" + IrlSecurity.clientKey(request), 30, 60);
        refreshTokens.revoke(requireToken(body.refreshToken()));
        return noContent();
    }

    private static String requireToken(String token) {
        if (token == null || token.isBlank() || token.length() > 200) throw ApiException.unauthorized();
        return token.strip();
    }

    private static String normalisedEmail(String email) {
        if (email == null) return null;
        String value = email.strip().toLowerCase(Locale.ROOT);
        try {
            return Text.email(value);
        } catch (ApiException invalid) {
            return null;
        }
    }

    private static AuthService.SignUp signUp(String referralCode, Boolean adultConfirmed, HttpServletRequest request) {
        return new AuthService.SignUp(referralCode, adultConfirmed, Viewer.lang(), deviceLabel(request));
    }

    /** "X-Irl-Client" (set by the apps, for example "android 1.2.0"), else a coarse label from the user agent. */
    static String deviceLabel(HttpServletRequest request) {
        String client = Text.clean(request.getHeader("X-Irl-Client"));
        if (client != null) return client.length() > 60 ? client.substring(0, 60) : client;
        String agent = request.getHeader("User-Agent");
        if (agent == null) return null;
        if (agent.contains("Android")) return "Android";
        if (agent.contains("iPhone") || agent.contains("iPad")) return "iOS";
        return agent.startsWith("Mozilla") ? "Web browser" : null;
    }

    private static ResponseEntity<AuthResult> ok(AuthResult result) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    private static ResponseEntity<Void> noContent() {
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }
}
