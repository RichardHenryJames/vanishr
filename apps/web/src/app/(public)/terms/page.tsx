import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('terms');

export default function TermsPage() {
  return <LegalPage slug="terms" />;
}
