import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('credits');

export default function CreditsPage() {
  return <LegalPage slug="credits" />;
}
