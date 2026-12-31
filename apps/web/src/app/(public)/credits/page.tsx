import { PhotoCredits } from '@/features/discovery/legal/PhotoCredits';
import { legalMetadata, LegalPage } from '@/features/discovery/legal/page';
import { param, type SearchParams } from '@/lib/params';

export const generateMetadata = () => legalMetadata('credits');

export default async function CreditsPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  return (
    <LegalPage slug="credits">
      <PhotoCredits after={param(query.after, 600)} />
    </LegalPage>
  );
}
