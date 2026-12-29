import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { api } from '@/api/client';

const exportFile = () => new File(Paths.cache, 'irl-around-data.json');

/** Everything the server stores about the person, as a JSON file handed to the system share sheet. */
export async function shareDataExport(title: string) {
  const text = JSON.stringify(await api.me.export(), null, 2);
  if (!(await Sharing.isAvailableAsync())) {
    await Share.share({ message: text, title });
    return;
  }
  const file = exportFile();
  file.create({ overwrite: true });
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: title, UTI: 'public.json' });
}

/** The export holds personal data: it is removed when the person signs out or deletes the account. */
export function removeDataExport() {
  try {
    const file = exportFile();
    if (file.exists) file.delete();
  } catch {
    // The system clears the cache directory anyway.
  }
}
