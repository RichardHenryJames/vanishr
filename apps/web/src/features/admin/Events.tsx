'use client';

import { useState } from 'react';
import { Segmented } from '@/components/ui/Tabs';
import { useI18n } from '@/i18n/client';
import { Duplicates } from './Duplicates';
import { EventList } from './EventList';
import { Featured } from './Featured';
import { AdminHeader } from './ui';

export type EventsView = 'list' | 'featured' | 'duplicates';

export function Events({ initialView, initialStatus }: { initialView: EventsView; initialStatus: string }) {
  const { t } = useI18n();
  const [view, setView] = useState<EventsView>(initialView);

  const choose = (next: EventsView) => {
    setView(next);
    window.history.replaceState(null, '', next === 'list' ? '/admin/events' : `/admin/events?view=${next}`);
  };

  return (
    <>
      <AdminHeader
        title={t('admin.events.title')}
        actions={
          <Segmented
            label={t('admin.events.views')}
            value={view}
            onChange={choose}
            items={[
              { id: 'list', label: t('admin.events.viewList') },
              { id: 'featured', label: t('admin.events.viewFeatured') },
              { id: 'duplicates', label: t('admin.events.viewDuplicates') },
            ]}
          />
        }
      />
      {view === 'list' ? <EventList initialStatus={initialStatus} /> : view === 'featured' ? <Featured /> : <Duplicates />}
    </>
  );
}
