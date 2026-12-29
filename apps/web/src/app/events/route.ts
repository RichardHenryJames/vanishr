import { redirect } from 'next/navigation';

/** `/events?category=…` (a suggestion made without a city) opens Explore with the same filters. */
export function GET(request: Request) {
  redirect(`/explore${new URL(request.url).search}`);
}
