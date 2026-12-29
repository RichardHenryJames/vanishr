import { Redirect } from 'expo-router';
import { isDevSurface } from '@/config/env';

/** Development and preview builds only. The require is constant-folded away in production, so no sample data ships. */
const DesignKit: React.ComponentType | null =
  process.env.EXPO_PUBLIC_APP_ENV !== 'production'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/features/shell/DesignKit').DesignKit
    : null;

export default function DesignRoute() {
  if (!isDevSurface || !DesignKit) return <Redirect href="/home" />;
  return <DesignKit />;
}
