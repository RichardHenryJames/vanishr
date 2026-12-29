'use client';

import type { VenueDetail } from '@irl/shared';
import { Camera } from 'lucide-react';
import { useState } from 'react';
import { useAuthGate } from '@/components/auth/AuthGate';
import { haptic } from '@/components/motion/haptics';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { useApiErrorText } from '@/features/social/lib/errors';
import { ImageUploader } from '@/features/social/ui/ImageUploader';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';

/** Visitors add their own photo of a place; it replaces the representative one. */
export function AddPhoto({ venueId, onAdded }: { venueId: string; onAdded: (venue: VenueDetail) => void }) {
  const { t } = useI18n();
  const gate = useAuthGate();
  const toast = useToast();
  const errorText = useApiErrorText();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button variant="secondary" className="self-start" leading={<Camera size={18} aria-hidden="true" />} onClick={() => gate.require(t('discovery.place.photoSignIn')) && setOpen(true)}>
        {t('discovery.place.addPhoto')}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-card bg-raised p-4 shadow-card">
      <p className="text-secondary text-fg-2">{t('discovery.place.addPhotoHint')}</p>
      <ImageUploader
        label={t('discovery.place.addPhoto')}
        aspect={4 / 3}
        value={null}
        onChange={async (image) => {
          if (!image) return;
          try {
            onAdded(await browserApi().venues.addPhoto(venueId, image.id));
            haptic('success');
            toast({ tone: 'success', title: t('discovery.place.photoAdded') });
            setOpen(false);
          } catch (e) {
            toast({ tone: 'error', title: errorText(e) });
          }
        }}
      />
    </div>
  );
}
