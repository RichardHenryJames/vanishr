'use client';

import type { ImageRef } from '@irl/shared';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Img } from '@/components/motion/Img';
import { prefersReducedMotion } from '@/components/motion/useReducedMotion';
import { sharedElementName } from '@/components/motion/ViewTransition';
import { useFeature } from '@/components/providers/MetaProvider';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

/** Cover first, then the other photos, without duplicates. */
export function galleryImages(cover: ImageRef | null, images: ImageRef[]): ImageRef[] {
  const all = [cover, ...images].filter((i): i is ImageRef => i !== null);
  return all.filter((image, i) => all.findIndex((other) => other.id === image.id) === i);
}

interface GalleryProps {
  /** Id shared with the card this page was opened from. */
  sharedId: string;
  title: string;
  images: ImageRef[];
  /** Shown when there is no photo. */
  art: ReactNode;
  /** Aspect classes of the hero. */
  ratio?: string;
  /** Aspect classes when there is no photo: shorter, so the details start higher. */
  artRatio?: string;
  className?: string;
  /** A control drawn over the bottom corner of the photo on screen (e.g. report it). */
  action?: (image: ImageRef) => ReactNode;
}

/**
 * The hero of a detail page: one photo (or the branded art), or a snap slider when there are several, with dots and a counter. The
 * first slide is the shared element that the card morphed into.
 */
export function Gallery({ sharedId, title, images: allImages, art, ratio = 'aspect-[4/3] md:aspect-[16/9]', artRatio = 'aspect-[16/9] md:aspect-[21/9]', className, action }: GalleryProps) {
  const { t } = useI18n();
  const standIns = useFeature('standInPhotos');
  const images = standIns ? allImages : allImages.filter((image) => !image.representative);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const onScroll = useCallback(() => {
    const el = track.current;
    if (el) setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
  }, []);

  const current = images[Math.min(index, images.length - 1)];
  const overlay = current && action ? <div className="absolute bottom-2 start-2">{action(current)}</div> : null;

  if (images.length <= 1) {
    return (
      <div className={cn('relative', className)}>
        <Img
          image={images[0]}
          sizes="(min-width: 1024px) 1024px, 100vw"
          ratio={0}
          priority
          credit="button"
          viewTransitionName={sharedElementName(sharedId)}
          fallback={art}
          className={images.length ? ratio : artRatio}
        />
        {overlay}
      </div>
    );
  }

  return (
    <div className={cn('relative', className)} role="group" aria-roledescription="carousel" aria-label={t('discovery.event.photos', { title })}>
      <div ref={track} onScroll={onScroll} tabIndex={0} className="hero-track" style={{ viewTransitionName: sharedElementName(sharedId) }}>
        {images.map((image, i) => (
          <div key={image.id} className="hero-slide" role="group" aria-roledescription="slide" aria-label={t('discovery.event.photo', { n: i + 1, total: images.length })}>
            <Img image={image} sizes="(min-width: 1024px) 1024px, 100vw" ratio={0} priority={i === 0} credit="button" fallback={art} className={ratio} />
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
        {images.map((image, i) => (
          <button
            key={image.id}
            type="button"
            aria-label={t('a11y.goToSlide', { n: i + 1 })}
            aria-current={i === index ? 'true' : undefined}
            onClick={() => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })}
            className={cn('pointer-events-auto relative h-2 rounded-full shadow-card transition-all duration-300 before:absolute before:-inset-3', i === index ? 'w-6 bg-accent' : 'w-2 bg-on-dark/80')}
          />
        ))}
      </div>
      <span className="pointer-events-none absolute bottom-3 end-12 rounded-full bg-scrim px-2 py-0.5 text-caption font-extrabold text-on-dark tabular" aria-hidden="true">
        {index + 1}/{images.length}
      </span>
      {overlay}
    </div>
  );
}
