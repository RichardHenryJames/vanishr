import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router, useLocalSearchParams } from 'expo-router';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { FadeIn, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, space, type AuthResult } from '@irl/shared';
import { api, ApiError } from '@/api/client';
import { track } from '@/analytics/track';
import { clearPendingAction, runPendingAction } from '@/auth/gate';
import { appleSignInAvailable, googleSignInAvailable, signInWithApple, signInWithGoogle } from '@/auth/providers';
import { session, sessionStore } from '@/auth/session';
import { openLegal } from '@/features/shell/openLegal';
import type { TKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { PressableScale } from '@/motion/PressableScale';
import { prefs } from '@/state/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { haptics } from '@/util/haptics';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { CodeInput } from '@/ui/CodeInput';
import { Icon } from '@/ui/Icon';
import { IconButton } from '@/ui/IconButton';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';

const RESEND_SECONDS = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REASONS: Record<string, TKey> = {
  save: 'auth.reasonSave',
  going: 'auth.reasonGoing',
  create: 'auth.reasonCreate',
  follow: 'auth.reasonFollow',
  message: 'auth.reasonMessage',
  join: 'auth.reasonJoin',
  generic: 'auth.reasonGeneric',
};

type Busy = 'email' | 'code' | 'google' | 'apple' | null;
interface Errors {
  email?: TKey;
  code?: TKey;
  adult?: TKey;
  referral?: TKey;
  form?: TKey;
}

/** Turns a failed request into the field it belongs to and a friendly sentence. */
function authErrors(error: unknown, fallback: TKey): Errors {
  if (!(error instanceof ApiError)) return { form: 'errors.network' };
  if (error.status === 429) return { form: 'auth.tooMany' };
  if (error.fields?.adultConfirmed) return { adult: 'auth.adultRequired' };
  if (error.fields?.code) return { code: 'auth.wrongCode' };
  if (error.fields?.email) return { email: 'auth.emailInvalid' };
  if (error.fields?.referralCode) return { referral: 'auth.referralInvalid' };
  return { form: fallback };
}

export default function AuthScreen() {
  const params = useLocalSearchParams<{ reason?: string; ref?: string }>();
  const { colors, isDark } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const notice = sessionStore.use((s) => s.notice);

  const [alreadySignedIn] = useState(() => sessionStore.get().status === 'signedIn');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [adult, setAdult] = useState(() => prefs.get().ageConfirmed);
  const [referral, setReferral] = useState(typeof params.ref === 'string' ? params.ref.slice(0, 32) : '');
  const [showReferral, setShowReferral] = useState(Boolean(params.ref));
  const [busy, setBusy] = useState<Busy>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [countdown, setCountdown] = useState(0);
  const [apple, setApple] = useState(false);
  const succeeded = useRef(false);

  useEffect(() => {
    void appleSignInAvailable().then(setApple);
    return () => session.clearNotice();
  }, []);

  // Leaving without signing in (close, back or swipe) drops the action that was waiting.
  useEffect(
    () => () => {
      if (!succeeded.current) clearPendingAction();
    },
    [],
  );

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (alreadySignedIn) router.replace('/home');
  }, [alreadySignedIn]);

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  };

  const finish = (result: AuthResult) => {
    succeeded.current = true;
    prefs.update({ ageConfirmed: true });
    if (result.isNewUser) track('registration_completed');
    session.completeSignIn(result);
    haptics.success();
    showToast({ message: t(result.isNewUser ? 'auth.welcomeNew' : 'auth.welcomeBack'), icon: 'checkmark-circle' });
    close();
    setTimeout(runPendingAction, 350);
  };

  const referralCode = () => referral.trim().toUpperCase() || undefined;

  const needsAdult = (): boolean => {
    if (adult) return false;
    haptics.warning();
    setErrors({ adult: 'auth.adultRequired' });
    return true;
  };

  const sendCode = async (resend = false) => {
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) {
      haptics.warning();
      setErrors({ email: 'auth.emailInvalid' });
      return;
    }
    if (needsAdult()) return;
    setBusy('email');
    setErrors({});
    try {
      await api.auth.startEmail(address);
      setEmail(address);
      setStep('code');
      setCode('');
      setCountdown(RESEND_SECONDS);
      if (resend) showToast({ message: t('auth.resent'), icon: 'mail' });
    } catch (error) {
      haptics.error();
      setErrors(authErrors(error, 'auth.generic'));
    } finally {
      setBusy(null);
    }
  };

  const verify = async (value: string) => {
    if (busy) return;
    if (value.length !== 6) {
      setErrors({ code: 'auth.codeInvalid' });
      return;
    }
    setBusy('code');
    setErrors({});
    try {
      finish(await api.auth.verifyEmail({ email, code: value, adultConfirmed: true, referralCode: referralCode() }));
    } catch (error) {
      haptics.error();
      const next = authErrors(error, 'auth.generic');
      setErrors(next);
      if (next.code) setCode('');
      if (next.referral) {
        setStep('email');
        setShowReferral(true);
      }
    } finally {
      setBusy(null);
    }
  };

  const withProvider = async (provider: 'google' | 'apple') => {
    if (busy || needsAdult()) return;
    setBusy(provider);
    setErrors({});
    try {
      const extra = { adultConfirmed: true, referralCode: referralCode() };
      if (provider === 'google') {
        const token = await signInWithGoogle();
        if (token) finish(await api.auth.google({ ...token, ...extra }));
      } else {
        const token = await signInWithApple();
        if (token) {
          const body = { ...token, ...extra };
          finish(await api.auth.apple(body));
        }
      }
    } catch (error) {
      haptics.error();
      const fallback: TKey = provider === 'google' ? 'auth.googleFailed' : 'auth.appleFailed';
      setErrors(error instanceof ApiError ? authErrors(error, fallback) : { form: fallback });
    } finally {
      setBusy(null);
    }
  };

  const reason = params.reason ? REASONS[params.reason] : undefined;
  const banner: TKey | undefined = notice === 'forced' ? 'auth.signedOutNotice' : reason;

  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={[styles.top, { paddingTop: insets.top + space[1] }]}>
        {step === 'code' ? (
          <IconButton icon="arrow-back" label={t('common.back')} onPress={() => { setStep('email'); setErrors({}); }} />
        ) : (
          <View style={styles.spacer} />
        )}
        <IconButton testID="auth-close" icon="close" label={t('auth.close')} onPress={close} background={colors.surfaceSunken} />
      </View>
      <KeyboardAwareScrollView
        bottomOffset={space[6]}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[7] }]}>
        <Image
          source={isDark ? require('../../assets/brand/symbol-dark.png') : require('../../assets/brand/symbol-light.png')}
          style={styles.symbol}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        {step === 'email' ? (
          <Animated.View key="email" entering={FadeIn.duration(220)} style={styles.stack}>
            <Text variant="headline" accessibilityRole="header">
              {t('auth.title')}
            </Text>
            <Text tone="secondary">{t('auth.subtitle')}</Text>
            {banner ? (
              <View style={[styles.banner, { backgroundColor: colors.accentSoft }]}>
                <Icon name={notice === 'forced' ? 'lock-closed' : 'sparkles'} size={18} />
                <Text variant="meta" style={styles.flex}>
                  {t(banner)}
                </Text>
              </View>
            ) : null}
            <TextField
              testID="auth-email"
              label={t('auth.email')}
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                if (errors.email) setErrors((e) => ({ ...e, email: undefined }));
              }}
              placeholder={t('auth.emailPlaceholder')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="go"
              onSubmitEditing={() => void sendCode()}
              error={errors.email ? t(errors.email) : null}
              style={styles.field}
            />
            <Checkbox
              testID="auth-adult"
              checked={adult}
              onChange={(value) => {
                setAdult(value);
                if (value) setErrors((e) => ({ ...e, adult: undefined }));
              }}
              label={t('auth.adult')}
              error={errors.adult ? t(errors.adult) : null}
            />
            {showReferral ? (
              <Animated.View entering={FadeIn.duration(180)}>
                <TextField
                  label={t('auth.referral')}
                  value={referral}
                  onChangeText={setReferral}
                  placeholder={t('auth.referralPlaceholder')}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={32}
                  error={errors.referral ? t(errors.referral) : null}
                />
              </Animated.View>
            ) : (
              <PressableScale onPress={() => setShowReferral(true)} accessibilityLabel={t('auth.showReferral')} style={styles.link}>
                <Icon name="gift-outline" size={18} color={colors.violet} />
                <Text variant="meta" tone="violet">
                  {t('auth.showReferral')}
                </Text>
              </PressableScale>
            )}
            {errors.form ? (
              <Text variant="secondary" tone="danger" accessibilityLiveRegion="polite">
                {t(errors.form)}
              </Text>
            ) : null}
            <Button testID="auth-continue" label={t('auth.continueEmail')} icon="mail" loading={busy === 'email'} disabled={busy !== null && busy !== 'email'} onPress={() => void sendCode()} />

            {googleSignInAvailable() || apple ? (
              <View style={styles.divider}>
                <View style={[styles.rule, { backgroundColor: colors.border }]} />
                <Text variant="caption" tone="tertiary">
                  {t('auth.or')}
                </Text>
                <View style={[styles.rule, { backgroundColor: colors.border }]} />
              </View>
            ) : null}
            {googleSignInAvailable() ? (
              <Button testID="auth-google" label={t('auth.google')} icon="logo-google" variant="secondary" loading={busy === 'google'} disabled={busy !== null && busy !== 'google'} onPress={() => void withProvider('google')} />
            ) : null}
            {apple ? (
              <AppleAuthentication.AppleAuthenticationButton
                key={`${isDark}-${lang}`}
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                buttonStyle={isDark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={radius.md}
                style={styles.apple}
                onPress={() => void withProvider('apple')}
              />
            ) : null}

            <Text variant="caption" tone="tertiary" align="center" style={styles.terms}>
              {t('auth.terms')}
            </Text>
            <View style={styles.legal}>
              <PressableScale accessibilityRole="link" accessibilityLabel={t('auth.termsLink')} onPress={() => void openLegal('terms')} style={styles.link}>
                <Text variant="meta" tone="violet">
                  {t('auth.termsLink')}
                </Text>
              </PressableScale>
              <PressableScale accessibilityRole="link" accessibilityLabel={t('auth.privacyLink')} onPress={() => void openLegal('privacy')} style={styles.link}>
                <Text variant="meta" tone="violet">
                  {t('auth.privacyLink')}
                </Text>
              </PressableScale>
            </View>
          </Animated.View>
        ) : (
          <Animated.View key="code" entering={FadeInRight.duration(260)} style={styles.stack}>
            <Text variant="headline" accessibilityRole="header">
              {t('auth.codeTitle')}
            </Text>
            <Text tone="secondary">{t('auth.codeBody', { email })}</Text>
            <View style={styles.field}>
              <CodeInput
                testID="auth-code"
                label={t('auth.codeLabel')}
                value={code}
                error={errors.code ? t(errors.code) : null}
                onChange={(value) => {
                  setCode(value);
                  if (errors.code) setErrors({});
                  if (value.length === 6) void verify(value);
                }}
              />
            </View>
            {errors.form || errors.adult ? (
              <Text variant="secondary" tone="danger" align="center" accessibilityLiveRegion="polite">
                {t(errors.form ?? errors.adult!)}
              </Text>
            ) : null}
            <Button testID="auth-verify" label={t('auth.verify')} loading={busy === 'code'} onPress={() => void verify(code)} />
            <Button
              label={countdown > 0 ? t('auth.resendIn', { seconds: countdown }) : t('auth.resend')}
              variant="ghost"
              disabled={countdown > 0 || busy !== null}
              onPress={() => void sendCode(true)}
            />
            <Button label={t('auth.changeEmail')} variant="ghost" size="md" onPress={() => { setStep('email'); setErrors({}); }} />
            <Text variant="caption" tone="tertiary" align="center">
              {t('auth.codeHint')}
            </Text>
          </Animated.View>
        )}
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space[3] },
  spacer: { width: 44, height: 44 },
  content: { paddingHorizontal: space[5], paddingTop: space[2], flexGrow: 1 },
  symbol: { width: 64, height: 64, marginBottom: space[4] },
  stack: { gap: space[3], maxWidth: 460, width: '100%' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderRadius: radius.md, padding: space[3] },
  field: { marginTop: space[2] },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start', paddingHorizontal: space[1] },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  apple: { height: 52, alignSelf: 'stretch' },
  terms: { marginTop: space[2] },
  legal: { flexDirection: 'row', justifyContent: 'center', gap: space[5], marginTop: -space[2] },
});
