'use client';

import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { cn } from '@/lib/cn';
import brandAssets from '@/generated/brand-assets.json';
import { Button } from './Button';
import { ThemedImg } from './ThemedImg';

export type EmptyArt = 'no-events' | 'no-plans' | 'no-communities' | 'no-activity' | 'no-results' | 'offline' | 'error' | 'nobody-going' | 'sign-in-required';

/**
 * One of the brand's nine empty-state illustrations (`brand/dist/empty-states`, light and dark, about 2 KB each). Decorative: the
 * screen's own sentence carries the meaning. When the illustration set is not synced the area simply collapses.
 */
export function Illustration({ art, className }: { art: EmptyArt; className?: string }) {
  if (!(brandAssets.emptyStates as string[]).includes(art)) return null;
  return (
    <ThemedImg light={`/brand/empty-states/${art}.svg`} dark={`/brand/empty-states/${art}-dark.svg`} width={320} height={240} className={cn('h-auto w-56 max-w-full', className)} />
  );
}

interface StateProps {
  title: string;
  body?: string;
  /** Which illustration to show. */
  art?: EmptyArt;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

/** Never a blank screen: what will appear here, what to do next, and a primary action. */
export function EmptyState({ title, body, art = 'no-results', action, className, compact }: StateProps) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'gap-3 py-8' : 'gap-4 py-12', className)}>
      <Illustration art={art} className={compact ? 'w-40' : undefined} />
      <div className="max-w-sm">
        <h2 className="text-subsection">{title}</h2>
        {body ? <p className="mt-1.5 text-body text-fg-2">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

interface ErrorStateProps extends Partial<StateProps> {
  onRetry?: () => void;
  /** The API could not be reached at all (as opposed to answering with an error). */
  offline?: boolean;
}

export function ErrorState({ title, body, onRetry, offline, action, className, compact }: ErrorStateProps) {
  const { t } = useT();
  return (
    <div role="alert" className={cn('flex flex-col items-center text-center', compact ? 'gap-3 py-8' : 'gap-4 py-12', className)}>
      <Illustration art={offline ? 'offline' : 'error'} className={compact ? 'w-40' : undefined} />
      <div className="max-w-sm">
        <h2 className="text-subsection">{title ?? (offline ? t('states.apiDownTitle') : t('states.errorTitle'))}</h2>
        <p className="mt-1.5 text-body text-fg-2">{body ?? (offline ? t('states.apiDownBody') : t('states.errorBody'))}</p>
      </div>
      {action ?? (onRetry ? <Button variant="secondary" onClick={onRetry} leading={<RefreshCw size={18} aria-hidden="true" />}>{t('common.retry')}</Button> : null)}
    </div>
  );
}
