'use client';

import { useId, useState } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';

/** Long descriptions start clamped; the full text is always in the page for search engines. */
export function ReadMore({ text, lines = 8, threshold = 480 }: { text: string; lines?: number; threshold?: number }) {
  const { t } = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const long = text.length > threshold || text.split('\n').length > lines;
  return (
    <div>
      <p id={id} className={cn('whitespace-pre-line break-words text-body', long && !open && 'line-clamp-8')}>
        {text}
      </p>
      {long ? (
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="mt-1 min-h-11 text-meta font-extrabold underline decoration-line-strong underline-offset-4 hover:decoration-fg">
          {open ? t('discovery.event.readLess') : t('discovery.event.readMore')}
        </button>
      ) : null}
    </div>
  );
}
