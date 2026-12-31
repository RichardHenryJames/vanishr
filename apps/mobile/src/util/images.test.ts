import type { ImageRef } from '@irl/shared';
import { shownImage } from './images';

const photo = (representative: boolean) => ({ id: 'p', representative }) as ImageRef;

describe('stand-in photos', () => {
  it('show only while the server turns them on; real photos always show', () => {
    expect(shownImage(photo(true), undefined)).toBeNull();
    expect(shownImage(photo(true), false)).toBeNull();
    expect(shownImage(photo(true), true)).toEqual(photo(true));
    expect(shownImage(photo(false), undefined)).toEqual(photo(false));
  });
});
