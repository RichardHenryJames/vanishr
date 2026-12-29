import { redirect } from 'next/navigation';
import { seeAllHref } from '@/features/discovery/home/links';

/** `/hangouts?city=…`, as the API names it, is the city's places page. */
export function GET(request: Request) {
  redirect(seeAllHref(`/hangouts${new URL(request.url).search}`) ?? '/explore?tab=places');
}
