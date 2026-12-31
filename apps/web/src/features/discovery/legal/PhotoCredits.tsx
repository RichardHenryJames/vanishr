import 'server-only';
import Link from 'next/link';
import { getI18n } from '@/i18n/server';
import { load, serverApi } from '@/lib/api/server';

const https = (url: string | null | undefined) => (url?.startsWith('https://') ? url : null);

/** Every third-party photo with its author, licence and original, as CC BY and BY-SA ask. */
export async function PhotoCredits({ after }: { after?: string }) {
  const [{ t }, result] = await Promise.all([getI18n(), load(() => serverApi({ revalidate: 3600 }).credits.photos(after, 100))]);
  if (!result.ok || result.data.items.length === 0) return null;
  const { items, nextCursor } = result.data;
  return (
    <section aria-labelledby="photo-credits" className="mt-8 flex flex-col gap-3">
      <h2 id="photo-credits" className="text-subsection">
        {t('discovery.legal.photoList')}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((c) => {
          const license = https(c.licenseUrl);
          const source = https(c.sourceUrl);
          return (
            <li key={c.id} className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- a small rendition from the API, which is already sized. */}
              <img src={c.thumbnailUrl} alt={c.alt ?? ''} width={56} height={56} loading="lazy" className="h-14 w-14 shrink-0 rounded-xs bg-sunken object-cover" />
              <p className="min-w-0 break-words text-caption text-fg-2">
                {c.author}
                {c.license ? <> · {license ? <a href={license} rel="noreferrer" className="underline">{c.license}</a> : c.license}</> : null}
                {source ? <> · <a href={source} rel="noreferrer" className="underline">{t('discovery.legal.photoSource')}</a></> : null}
              </p>
            </li>
          );
        })}
      </ul>
      {nextCursor ? (
        <Link href={`/credits?after=${encodeURIComponent(nextCursor)}#photo-credits`} prefetch={false} className="press self-start rounded-full bg-raised px-4 py-2 text-meta font-extrabold shadow-card">
          {t('discovery.legal.morePhotos')}
        </Link>
      ) : null}
    </section>
  );
}
