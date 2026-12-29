'use client';

import type { ImageRef } from '@irl/shared';
import { useCallback, useState, type CSSProperties, type ReactNode } from 'react';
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
  /** `overlay` prints the required credit in a corner; `tooltip` keeps it to a title and screen-reader text for tiny thumbnails. */
  credit?: 'overlay' | 'tooltip' | 'none';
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
 * fading in over it when it has loaded, srcset for the three CDN sizes, the required attribution, and a graceful fallback.
 * Server rendered images are visible immediately; the fade only applies to pictures that were not ready at hydration.
 */
export function Img({ image, sizes, ratio, alt, priority, className, imgClassName, fallback, credit = 'overlay', vtCover, viewTransitionName, style, children }: ImgProps) {
  const [state, setState] = useState<'ready' | 'loading' | 'error'>('ready');
  const { t } = useI18n();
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

  const showImage = image && state !== 'error';
  const tint = image?.color ?? undefined;
  const caption = [image?.representative ? t('common.representative') : null, image?.attribution].filter(Boolean).join(' · ');
  return (
    <div
      className={cn('relative overflow-hidden bg-sunken', className)}
      style={{ aspectRatio: ratio === 0 ? undefined : box, backgroundColor: tint, viewTransitionName, ...style }}
      data-state={image ? state : 'empty'}
      data-vt-cover={vtCover ? '' : undefined}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- the CDN already serves sm/md/lg renditions; next/image would add a second optimiser.
        <img
          ref={ref}
          src={image.urls.md}
          srcSet={srcSetOf(image)}
          sizes={sizes}
          width={image.width}
          height={image.height}
          alt={alt ?? image.alt ?? ''}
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
      {showImage && (image.attribution || image.representative) && credit !== 'none' ? (
        credit === 'overlay' ? (
          <span className="pointer-events-none absolute bottom-1.5 end-1.5 max-w-[80%] truncate rounded-xs bg-scrim px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-on-dark">
            {caption}
          </span>
        ) : (
          <span className="sr-only">{caption}</span>
        )
      ) : null}
      {showImage && caption && credit === 'tooltip' ? <span title={caption} className="absolute inset-0" aria-hidden="true" /> : null}
      {children}
    </div>
  );
}
