export const dynamic = 'force-dynamic';

/** Liveness probe for the container platform. Deliberately does not call the API or the database. */
export function GET() {
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}

export function HEAD() {
  return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
