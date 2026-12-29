import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { env } from '@/config/env';

/**
 * Google and Apple sign-in. Each returns the body for the matching API call, or null when the person closed the sheet.
 * The Google SDK is loaded only when used, so a build without a web client id never touches it.
 */
export const googleSignInAvailable = () => Boolean(env.googleWebClientId);

export const appleSignInAvailable = async () => Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false));

let configured = false;

async function google() {
  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  if (!configured) {
    GoogleSignin.configure({ webClientId: env.googleWebClientId });
    configured = true;
  }
  return GoogleSignin;
}

export async function signInWithGoogle(): Promise<{ idToken: string } | null> {
  const client = await google();
  await client.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const result = await client.signIn();
  if (result.type !== 'success') return null;
  if (!result.data.idToken) throw new Error('Google returned no ID token');
  return { idToken: result.data.idToken };
}

/** So the account chooser appears again after signing out. */
export async function forgetGoogleAccount(): Promise<void> {
  if (!googleSignInAvailable()) return;
  try {
    await (await google()).signOut();
  } catch {
    // Not signed in with Google, or Play services are missing.
  }
}

export async function signInWithApple(): Promise<{ identityToken: string; fullName?: string; nonce: string } | null> {
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
    if (!credential.identityToken) throw new Error('Apple returned no identity token');
    const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
    return { identityToken: credential.identityToken, nonce, ...(name ? { fullName: name } : {}) };
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw error;
  }
}
