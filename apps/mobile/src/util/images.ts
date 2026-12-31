import type { ImageRef } from '@irl/shared';

/** Stand-in ("representative") photos appear only when the server allows them; anything else falls back to our art. */
export function shownImage(image: ImageRef | null | undefined, standInPhotos: boolean | undefined): ImageRef | null {
  return image && (standInPhotos === true || !image.representative) ? image : null;
}
