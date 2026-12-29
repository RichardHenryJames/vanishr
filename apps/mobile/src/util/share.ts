import { Linking, Share } from 'react-native';
import { env } from '@/config/env';

export function publicUrl(path: string): string {
  const base = env.webBaseUrl || (env.webHost ? `https://${env.webHost}` : '');
  return base ? `${base}${path}` : `irlaround:/${path}`;
}

/** System share sheet. The URL is in the message (Android ignores `url`) and in `url` for iOS. */
export async function shareLink(title: string, path: string) {
  const url = publicUrl(path);
  try {
    await Share.share({ message: `${title}\n${url}`, url, title });
  } catch {
    // The person closed the sheet or no app can receive it.
  }
}

export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
