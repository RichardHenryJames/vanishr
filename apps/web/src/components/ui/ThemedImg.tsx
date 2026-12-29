import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

interface ThemedImgProps {
  /** Public URL used on light surfaces. */
  light: string;
  /** Public URL used on dark surfaces. */
  dark: string;
  width?: number;
  height?: number;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  priority?: boolean;
}

/**
 * Renders a brand image that has a light and a dark version. Both `<img>` tags are in the HTML and CSS (globals.css, driven by
 * `data-theme` or `prefers-color-scheme`) shows one, so there is no flash and no JavaScript. The hidden one is `display: none`,
 * so a lazy-loaded image is never downloaded for the wrong theme. Decorative unless `alt` is given.
 */
export function ThemedImg({ light, dark, width, height, alt = '', className, style, priority }: ThemedImgProps) {
  const common = { width, height, loading: priority ? ('eager' as const) : ('lazy' as const), decoding: 'async' as const, style };
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG from brand/dist */}
      <img src={light} alt={alt} className={cn('art-light', className)} {...common} aria-hidden={alt ? undefined : true} />
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG from brand/dist */}
      <img src={dark} alt={alt} className={cn('art-dark', className)} {...common} aria-hidden={alt ? undefined : true} />
    </>
  );
}
