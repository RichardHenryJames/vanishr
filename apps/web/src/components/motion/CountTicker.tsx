import { compactCount } from '@irl/shared';
import { cn } from '@/lib/cn';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function Digit({ value }: { value: number }) {
  return (
    <span className="ticker-digit" aria-hidden="true">
      <span className="ticker-strip" style={{ transform: `translateY(${-value * 1.2}em)` }}>
        {DIGITS.map((d) => (
          <span key={d} style={{ height: '1.2em' }}>
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Odometer counter: each digit is a strip that slides to its value with the bouncy spring. Digits are keyed by place from the
 * right, so changing 41 to 42 moves only the last strip. Large numbers (10k and up) show as compact text. Renders the final
 * value on the server and first paint, so it only animates when the value changes.
 */
export function CountTicker({ value, className }: { value: number; className?: string }) {
  const n = Math.max(0, Math.trunc(value));
  if (n >= 10_000) return <span className={cn('tabular', className)}>{compactCount(n)}</span>;
  const digits = String(n).split('');
  return (
    <span className={cn('inline-flex tabular', className)}>
      <span className="sr-only">{n}</span>
      {digits.map((d, i) => (
        <Digit key={digits.length - i} value={Number(d)} />
      ))}
    </span>
  );
}
