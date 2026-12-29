import * as WebBrowser from 'expo-web-browser';
import { showToast } from '@/ui/Toast';
import { tNow } from '@/i18n/useT';
import { openUrl } from '@/util/share';
import { legalUrl, type LegalPage } from './links';

/** Legal and help pages open in the in-app browser, keeping the person in the app. */
export async function openLegal(page: LegalPage) {
  const url = legalUrl(page);
  if (!url) {
    showToast({ message: tNow('settings.linkMissing'), icon: 'information-circle' });
    return;
  }
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    await openUrl(url);
  }
}
