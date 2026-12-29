'use client';

import type { City, LatLng, VenueSummary } from '@irl/shared';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { PlaceCover, useVenueTypeInfo } from '@/components/cards/PlaceCards';
import { cityDisplayName } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Form';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { EntitySearch } from '../ui/EntitySearch';
import { insideCity, parseCoordinates, roundPoint } from './geo';

const PinMap = dynamic(() => import('./PinMap'), { ssr: false, loading: () => <div className="skeleton h-72 rounded-card sm:h-80" /> });

export interface LocationValue {
  mode: 'place' | 'pin';
  venue: VenueSummary | null;
  point: LatLng | null;
  locationName: string;
  address: string;
}

export const emptyLocation = (): LocationValue => ({ mode: 'place', venue: null, point: null, locationName: '', address: '' });

function ChosenVenue({ venue, onClear }: { venue: VenueSummary; onClear: () => void }) {
  const { t } = useI18n();
  const info = useVenueTypeInfo(venue.venueType);
  return (
    <div className="reveal flex items-center gap-3 rounded-card border-2 border-fg bg-accent-soft p-3">
      <PlaceCover venue={venue} sizes="64px" ratio={1} className="w-16 shrink-0 rounded-control" />
      <div className="min-w-0 flex-1">
        <p className="text-caption font-extrabold text-fg-2">{t('social.location.chosen')}</p>
        <p className="truncate text-body font-extrabold">{venue.name}</p>
        <p className="truncate text-caption text-fg-2">{[info.name, venue.locality].filter(Boolean).join(' · ')}</p>
      </div>
      <Button variant="secondary" size="sm" onClick={onClear}>
        {t('social.location.change')}
      </Button>
    </div>
  );
}

/** A venue from our places, or a pin on the map with a spot name. */
export function LocationPicker({ city, value, onChange, errors }: { city: City; value: LocationValue; onChange: (value: LocationValue) => void; errors: Record<string, string> }) {
  const { t, locale } = useI18n();
  const [pasted, setPasted] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const set = (change: Partial<LocationValue>) => onChange({ ...value, ...change });
  const cityName = cityDisplayName(city, locale);

  const place = (point: LatLng) => {
    setProblem(insideCity(point, city) ? null : t('social.location.tooFar', { city: cityName }));
    set({ point: roundPoint(point) });
  };

  const readPaste = () => {
    const point = parseCoordinates(pasted);
    if (!point) return setProblem(t('social.location.pasteError'));
    setPasted('');
    place(point);
  };

  const locate = () => {
    if (!navigator.geolocation) return setProblem(t('social.location.denied'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        place({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setProblem(t('social.location.denied'));
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };

  return (
    <div className="flex flex-col gap-3" data-field="location">
      <Segmented
        label={t('social.location.mode')}
        value={value.mode}
        onChange={(mode) => set({ mode })}
        fullWidth
        items={[
          {
            id: 'place',
            label: (
              <>
                <Search size={16} aria-hidden="true" />
                {t('social.location.search')}
              </>
            ),
          },
          {
            id: 'pin',
            label: (
              <>
                <MapPin size={16} aria-hidden="true" />
                {t('social.location.pin')}
              </>
            ),
          },
        ]}
      />
      {value.mode === 'place' ? (
        <div data-field="venueId">
          {value.venue ? (
            <ChosenVenue venue={value.venue} onClear={() => set({ venue: null })} />
          ) : (
            <EntitySearch citySlug={city.slug} kinds={['venue']} onPick={(picked) => picked.type === 'venue' && set({ venue: picked.venue })} />
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-caption text-fg-2">{t('social.location.pinHint')}</p>
          <PinMap key={city.id} center={city.center} value={value.point} onChange={place} />
          <p role="status" className="text-caption font-bold text-fg-2">
            {value.point ? t('social.location.pinned', { lat: value.point.lat.toFixed(5), lng: value.point.lng.toFixed(5) }) : t('social.location.noPin')}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Field label={t('social.location.paste')} hint={t('social.location.pasteHint')} className="flex-1">
              <TextInput
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    readPaste();
                  }
                }}
              />
            </Field>
            <div className="flex gap-2 sm:pb-6">
              <Button variant="secondary" onClick={readPaste} disabled={!pasted.trim()}>
                {t('social.common.add')}
              </Button>
              <Button variant="ghost" loading={locating} onClick={locate} leading={<LocateFixed size={18} aria-hidden="true" />}>
                {t('social.location.useMyLocation')}
              </Button>
            </div>
          </div>
          <div data-field="locationName">
            <Field label={t('social.location.spotName')} error={errors.locationName}>
              <TextInput value={value.locationName} maxLength={120} onChange={(e) => set({ locationName: e.target.value })} />
            </Field>
          </div>
          <div data-field="address">
            <Field label={t('social.location.address')} error={errors.address}>
              <TextInput value={value.address} maxLength={300} autoComplete="street-address" onChange={(e) => set({ address: e.target.value })} />
            </Field>
          </div>
        </div>
      )}
      {problem || errors.location || errors.venueId ? (
        <p role="alert" className="text-caption font-bold text-danger">
          {problem ?? errors.location ?? errors.venueId}
        </p>
      ) : null}
    </div>
  );
}
