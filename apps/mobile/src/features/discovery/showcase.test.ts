import type { HangoutCard, VenueType } from '@irl/shared';
import { placeTypeChips, splitShowcase } from './showcase';

const place = (id: string, cover: 'own' | 'stand-in' | null) => ({ id, cover: cover ? { representative: cover === 'stand-in' } : null }) as HangoutCard;
const ids = (items: { id: string }[]) => items.map((p) => p.id);

describe('places gallery', () => {
  it('pictures only places with a photo of their own, once, and lists the others', () => {
    // An older server ignores `photo`, and pages can overlap.
    const photos = [place('a', 'own'), place('b', null), place('c', 'stand-in'), place('a', 'own')];
    const popular = [place('a', 'own'), place('b', null), place('c', 'stand-in')];
    const { pictured, rest } = splitShowcase(photos, popular);
    expect(ids(pictured)).toEqual(['a']);
    expect(ids(rest)).toEqual(['b', 'c']);
  });

  it('keeps the rows short', () => {
    expect(splitShowcase([], Array.from({ length: 30 }, (_, i) => place(`p${i}`, null))).rest).toHaveLength(12);
  });
});

describe('place type chips', () => {
  const types = ['bowling', 'park', 'cafe', 'bar'].map((id) => ({ id, categoryId: id === 'park' ? 'outdoors' : 'food' }) as VenueType);

  it('offers the common kinds, or every kind of a chosen category', () => {
    expect(ids(placeTypeChips(types, null))).toEqual(['cafe', 'park', 'bar']);
    expect(ids(placeTypeChips(types, 'food'))).toEqual(['bowling', 'cafe', 'bar']);
  });
});
