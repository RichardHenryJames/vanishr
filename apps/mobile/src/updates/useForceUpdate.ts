import * as Application from 'expo-application';
import { Platform } from 'react-native';
import { useMeta } from '@/api/meta';
import { isUpdateRequired } from './logic';

/** Non-null only when the installed BINARY is older than the server's minimum version. */
export function useForceUpdate(): { installed: string; required: string } | null {
  const meta = useMeta();
  const installed = Application.nativeApplicationVersion;
  const required = Platform.OS === 'ios' ? meta.data?.minAppVersion.ios : meta.data?.minAppVersion.android;
  return installed && required && isUpdateRequired(installed, required) ? { installed, required } : null;
}
