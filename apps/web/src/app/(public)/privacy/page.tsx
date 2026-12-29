import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('privacy');

export default function PrivacyPage() {
  return <LegalPage slug="privacy" />;
}
