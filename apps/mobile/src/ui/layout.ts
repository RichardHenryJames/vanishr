import { useWindowDimensions } from 'react-native';

/** Widest useful size of each surface on tablets and Chromebooks; phones are narrower than all of them. */
export const maxWidths = { feed: 1040, column: 720, sheet: 640, bar: 560 } as const;

/** Spread on a flex container to keep it centred and no wider than `max`. */
export const centred = (max: number) => ({ width: '100%', maxWidth: max, alignSelf: 'center' }) as const;

/** Cards per row: one on phones, two on small tablets, three on large screens. */
export function useColumns(): number {
  const { width } = useWindowDimensions();
  return width >= 840 ? 3 : width >= 600 ? 2 : 1;
}

/** Equal margins that hold an absolutely positioned surface to `max` wide, never closer than `min` to the edges. */
export function useSideInset(max: number, min = 0): number {
  const { width } = useWindowDimensions();
  return Math.max(min, (width - max) / 2);
}
