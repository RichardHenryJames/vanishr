import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';

export const generateMetadata = () => legalMetadata('community-guidelines');

export default function CommunityGuidelinesPage() {
  return <LegalPage slug="community-guidelines" />;
}
