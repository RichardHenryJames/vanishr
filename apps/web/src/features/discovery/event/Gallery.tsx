'use client';

import type { EventDetail, ImageRef } from '@irl/shared';
import { useCallback, useRef, useState } from 'react';
import { Img } from '@/components/motion/Img';
import { PlaceArt } from '@/components/motion/PlaceArt';
import { prefersReducedMotion } from '@/components/motion/useReducedMotion';
import { sharedElementName } from '@/components/motion/ViewTransition';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

/** Cover first, then the other photos, without duplicates. */
export function galleryImages(cover: ImageRef | null, images: ImageRef[]): ImageRef[] {
  const all = [cover, ...images].filter((i): i is ImageRef => i !== null);
  return all.filter((image, i) => all.findIndex((other) => other.id === image.id) === i);
}

/**
 * The hero of an event: one photo (or the category art), or a snap slider when there are several, with dots and a counter. The first
 * slide is the shared element that the card morphed into.
 */
export function Gallery({ event, className }: { event: EventDetail; className?: string }) {
  const { t } = useI18n();
  const images = galleryImages(event.cover, event.images);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const art = <PlaceArt seed={event.id} icon={event.category.icon} color={event.category.color} className="absolute inset-0" />;
  const ratio = 'aspect-[4/3] md:aspect-[16/9]';

  const onScroll = useCallback(() => {
    const el = track.current;
    if (el) setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
  }, []);

  if (images.length <= 1) {
    return (
      <Img
        image={images[0]}
        sizes="(min-width: 1024px) 1024px, 100vw"
        ratio={0}
        priority
        viewTransitionName={sharedElementName(event.id)}
        fallback={art}
        className={cn(ratio, className)}
      />
    );
  }

  return (
    <div className={cn('relative', className)} role="group" aria-roledescription="carousel" aria-label={t('discovery.event.photos', { title: event.title })}>
      <div ref={track} onScroll={onScroll} tabIndex={0} className="hero-track" style={{ viewTransitionName: sharedElementName(event.id) }}>
        {images.map((image, i) => (
          <div key={image.id} className="hero-slide" role="group" aria-roledescription="slide" aria-label={t('discovery.event.photo', { n: i + 1, total: images.length })}>
            <Img image={image} sizes="(min-width: 1024px) 1024px, 100vw" ratio={0} priority={i === 0} fallback={art} className={ratio} />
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
      <span className="pointer-events-none absolute bottom-3 end-3 rounded-full bg-scrim px-2 py-0.5 text-caption font-extrabold text-on-dark tabular" aria-hidden="true">
        {index + 1}/{images.length}
      </span>
    </div>
  );
}
