import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('support');

export default function SupportPage() {
  return <LegalPage slug="support" />;
}
