'use client';

import type { ImageRef } from '@irl/shared';
import { Info } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState, type CSSProperties, type ReactNode } from 'react';
import { useFeature } from '@/components/providers/MetaProvider';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

export interface ImgProps {
  image: ImageRef | null | undefined;
  /** `sizes` attribute for the srcset (what width the image is shown at). */
  sizes: string;
  /** Aspect ratio of the box (width / height). Defaults to the image's own. Fixed so nothing shifts while loading. `0` fills the parent instead. */
  ratio?: number;
  alt?: string;
  /** Load eagerly with high priority: the one LCP image of a page. */
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  /** Shown when there is no image or it fails to load (usually a PlaceArt or a calm gradient). */
  fallback?: ReactNode;
  /** `button` adds a small "i" that reveals the photo's credit (detail pages). Cards and lists show no credit; /credits lists all. */
  credit?: 'button' | 'none';
  /** Marks this box as the shared element of a card-to-detail view transition (see TransitionLink). */
  vtCover?: boolean;
  viewTransitionName?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export function srcSetOf(image: ImageRef): string {
  return `${image.urls.sm} 480w, ${image.urls.md} 960w, ${image.urls.lg} 1600w`;
}

/**
 * ImageRef renderer: a fixed aspect box tinted with the image's dominant colour (so there is no layout shift), the picture
 * fading in over it when it has loaded, srcset for the three CDN sizes, and a graceful fallback. Stand-in photos (of somewhere
 * else) are replaced by the fallback artwork unless the `standInPhotos` switch is on. Server rendered images are visible
 * immediately; the fade only applies to pictures that were not ready at hydration.
 */
export function Img({ image, sizes, ratio, alt, priority, className, imgClassName, fallback, credit = 'none', vtCover, viewTransitionName, style, children }: ImgProps) {
  const [state, setState] = useState<'ready' | 'loading' | 'error'>('ready');
  const [credited, setCredited] = useState(false);
  const { t } = useI18n();
  const standIns = useFeature('standInPhotos');
  const photo = image && (standIns || !image.representative) ? image : null;
  const box = ratio ?? (image ? image.width / image.height : 4 / 3);

  // A ref callback runs on hydration: pictures that are still downloading start hidden and fade in on `load`.
  const ref = useCallback((el: HTMLImageElement | null) => {
    if (!el) return;
    if (el.complete) {
      if (el.naturalWidth === 0) setState('error');
    } else {
      setState((s) => (s === 'ready' ? 'loading' : s));
    }
  }, []);

  const showImage = photo && state !== 'error';
  return (
    <div
      className={cn('relative overflow-hidden bg-sunken', className)}
      style={{ aspectRatio: ratio === 0 ? undefined : box, backgroundColor: photo?.color ?? undefined, viewTransitionName, ...style }}
      data-state={photo ? state : 'empty'}
      data-vt-cover={vtCover ? '' : undefined}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- the CDN already serves sm/md/lg renditions; next/image would add a second optimiser.
        <img
          ref={ref}
          src={photo.urls.md}
          srcSet={srcSetOf(photo)}
          sizes={sizes}
          width={photo.width}
          height={photo.height}
          alt={alt ?? photo.alt ?? ''}
          loading={priority ? 'eager' : 'lazy'}
          decoding={priority ? 'sync' : 'async'}
          fetchPriority={priority ? 'high' : 'auto'}
          onLoad={() => setState('ready')}
          onError={() => setState('error')}
          className={cn('absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ease-standard', state === 'loading' ? 'opacity-0' : 'opacity-100', imgClassName)}
        />
      ) : (
        fallback
      )}
      {showImage && photo.representative ? (
        <span className={cn('pointer-events-none absolute bottom-1.5 rounded-xs bg-scrim px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-on-dark', credit === 'button' ? 'end-12' : 'end-1.5')}>{t('common.representative')}</span>
      ) : null}
      {showImage && credit === 'button' && photo.attribution ? (
        <>
          <button
            type="button"
            aria-expanded={credited}
            aria-label={t('common.photoCredit')}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setCredited((v) => !v);
            }}
            className="absolute bottom-2 end-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-scrim text-on-dark backdrop-blur-sm"
          >
            <Info size={15} aria-hidden="true" />
          </button>
          {credited ? (
            <span className="absolute bottom-12 end-2 z-10 max-w-[min(20rem,90%)] rounded-control bg-scrim px-3 py-2 text-caption text-on-dark">
              {photo.attribution} ·{' '}
              <Link href="/credits" className="underline">
                {t('common.allCredits')}
              </Link>
            </span>
          ) : null}
        </>
      ) : null}
      {children}
    </div>
  );
}
