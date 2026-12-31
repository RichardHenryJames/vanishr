import { cache } from 'react';

/**
 * One of 16 feed rotations, picked per visit so returning visitors see different places; the API caches each one.
 * Cached per request, so page metadata and body share one feed call.
 */
export const freshVariant = cache((): number => Math.floor(Math.random() * 16));
