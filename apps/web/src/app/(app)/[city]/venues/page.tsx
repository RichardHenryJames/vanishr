import { redirect } from 'next/navigation';
import { param, type SearchParams } from '@/lib/params';

/** `/{city}/venues?q=…`, as the API names places lists, lives at `/{city}/places`. */
export default async function VenuesRedirect({ params, searchParams }: { params: Promise<{ city: string }>; searchParams: SearchParams }) {
  const [{ city }, query] = await Promise.all([params, searchParams]);
  const q = param(query.q, 80);
  redirect(q ? `/${encodeURIComponent(city)}/places?q=${encodeURIComponent(q)}` : `/${encodeURIComponent(city)}/places`);
}
