import { followListMetadata, FollowListPage } from '@/features/social/profile/server';

type Params = Promise<{ username: string }>;

export const generateMetadata = ({ params }: { params: Params }) => followListMetadata(params);

export default function FollowersPage({ params }: { params: Params }) {
  return <FollowListPage params={params} list="followers" />;
}
