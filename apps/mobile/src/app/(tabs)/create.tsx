import { Redirect } from 'expo-router';

/** The Create tab never shows a screen (the tab bar opens the quick-action sheet); a direct link lands on Home. */
export default function CreateTab() {
  return <Redirect href="/home" />;
}
