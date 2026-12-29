import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('child-safety');

export default function ChildSafetyPage() {
  return <LegalPage slug="child-safety" />;
}
