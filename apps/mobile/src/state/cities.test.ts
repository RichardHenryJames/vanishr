import type { City } from '@irl/shared';
import { cityDefaults } from './cities';

jest.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'Europe/Lisbon' }] }));

describe('city defaults', () => {
  it("use the city's, else the phone's time zone and no currency", () => {
    expect(cityDefaults({ timezone: 'Asia/Kolkata', currency: 'INR' } as City)).toEqual({ timezone: 'Asia/Kolkata', currency: 'INR' });
    expect(cityDefaults(null)).toEqual({ timezone: 'Europe/Lisbon', currency: null });
  });
});
