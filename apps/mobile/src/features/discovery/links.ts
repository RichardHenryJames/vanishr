import { Share } from 'react-native';
import { useMeta } from '@/api/meta';
import { publicUrl } from '@/util/share';

/** The public link for a page: the server's web address wins, then the build's configuration. */
export function usePublicUrl() {
  const base = useMeta().data?.webBaseUrl?.replace(/\/+$/, '');
  return (path: string) => (base ? `${base}${path}` : publicUrl(path));
}

/** System share sheet. The URL is in the message (Android ignores `url`) and in `url` for iOS. */
export async function shareUrl(title: string, url: string) {
  try {
    await Share.share({ message: `${title}\n${url}`, url, title });
  } catch {
    // The person closed the sheet or no app can receive it.
  }
}
