import { cn } from '@/lib/cn';
import { ThemedImg } from './ThemedImg';

/** The brand symbol (ring with its lime spark), swapped for dark backgrounds. From `brand/dist/logo/svg`, synced by `npm run assets:sync`. */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return <ThemedImg light="/brand/logo/irl-symbol-small-light-bg.svg" dark="/brand/logo/irl-symbol-small-dark-bg.svg" width={size} height={size} className={cn('shrink-0', className)} priority />;
}

/** Horizontal lock-up (symbol and wordmark). Aspect ratio 4.235:1. */
export function LogoLockup({ height = 32, className }: { height?: number; className?: string }) {
  return (
    <ThemedImg
      light="/brand/logo/irl-around-horizontal-light-bg.svg"
      dark="/brand/logo/irl-around-horizontal-dark-bg.svg"
      width={Math.round(height * 4.235)}
      height={height}
      alt="IRL Around"
      className={cn('shrink-0', className)}
      priority
    />
  );
}

export function Logo({ size = 32, wordmark = true, className }: { size?: number; wordmark?: boolean; className?: string }) {
  return wordmark ? (
    <span className={cn('inline-flex', className)}>
      <LogoLockup height={size} />
    </span>
  ) : (
    <LogoMark size={size} className={className} />
  );
}
