import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('delete-account');

export default function DeleteAccountPage() {
  return <LegalPage slug="delete-account" />;
}
