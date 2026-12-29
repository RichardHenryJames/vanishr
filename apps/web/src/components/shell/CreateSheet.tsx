'use client';

import Link from 'next/link';
import { Sheet } from '@/components/motion/Sheet';
import { StatusBadge } from '@/components/ui/Badge';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import { CREATE_ACTIONS, createHref } from './create-actions';

/** The Create button's quick-action sheet: Event, Squad plan, Community, I'm going. */
export default function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} title={t('create.title')} description={t('create.subtitle')}>
      <ul className="grid grid-cols-2 gap-3 pb-2 pt-1">
        {CREATE_ACTIONS.map((action, i) => {
          const Icon = action.icon;
          const inner = (
            <>
              <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', action.id === 'going' ? 'bg-accent text-on-accent' : 'bg-sunken text-fg')}>
                <Icon size={24} aria-hidden="true" />
              </span>
              <span className="mt-3 block text-body font-extrabold">{t(action.title)}</span>
              <span className="mt-0.5 block text-caption text-fg-2">{t(action.hint)}</span>
              {!action.built ? <StatusBadge kind="soon" className="mt-2" /> : null}
            </>
          );
          return (
            <li key={action.id} className="reveal" style={{ animationDelay: `${i * 40}ms` }}>
              <Link href={createHref(action.id)} onClick={onClose} className="press block h-full rounded-card bg-surface p-4 shadow-card transition-colors hover:bg-sunken">
                {inner}
              </Link>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
