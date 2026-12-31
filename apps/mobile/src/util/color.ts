/** `amount` (0 to 1) of `top` over `base`, both `#rrggbb`; `base` when `top` is not one. */
export function mix(top: string, base: string, amount: number): string {
  const rgb = (hex: string) => /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)?.slice(1).map((x) => parseInt(x, 16));
  const a = rgb(top);
  const b = rgb(base);
  if (!a || !b) return base;
  return `#${a.map((v, i) => Math.round(v * amount + b[i]! * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
}

/** True when dark text reads better than light text on this `#rrggbb` background (relative luminance). */
export function prefersDarkText(hex: string): boolean {
  const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0;
  const linear = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear((n >> 16) & 255) + 0.7152 * linear((n >> 8) & 255) + 0.0722 * linear(n & 255) > 0.38;
}
