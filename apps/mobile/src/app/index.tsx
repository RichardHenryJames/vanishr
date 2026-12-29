import { Redirect } from 'expo-router';
import { prefs } from '@/state/prefs';

/** The front door: onboarding for someone new, otherwise Home. */
export default function Index() {
  const onboarded = prefs.use((s) => s.onboardingDone);
  return <Redirect href={onboarded ? '/home' : '/onboarding'} />;
}
