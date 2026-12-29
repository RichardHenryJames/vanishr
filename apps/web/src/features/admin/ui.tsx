'use client';

import type { Page } from '@irl/shared';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Field, Select, TextInput } from '@/components/ui/Form';
import { useToast } from '@/components/ui/Toast';
import { ConfirmDialog } from '@/features/social/ui/ConfirmDialog';
import { useApiErrorText } from '@/features/social/lib/errors';
import { usePaged } from '@/features/social/lib/paged';
import { LoadMore, RowsSkeleton } from '@/features/social/ui/Layout';
import { TextArea } from '@/features/social/ui/TextArea';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

export function AdminHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-headline">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-secondary text-fg-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-end gap-3">{children}</div>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  const id = useId();
  return (
    <div className="relative min-w-52 flex-1">
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <Search size={18} aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-fg-3" />
      <TextInput id={id} type="search" value={value} autoComplete="off" onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="ps-11" />
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <div className="min-w-36">
      <label htmlFor={id} className="mb-1 block text-caption font-extrabold text-fg-2">
        {label}
      </label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** City filter by slug, "all cities" first. */
export function CitySelect({ value, onChange }: { value: string; onChange: (slug: string) => void }) {
  const { t } = useI18n();
  const { meta } = useMeta();
  return <FilterSelect label={t('admin.common.city')} value={value} onChange={onChange} options={[{ value: '', label: t('admin.common.allCities') }, ...meta.cities.map((c) => ({ value: c.slug, label: c.name }))]} />;
}

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

interface ListState {
  isPending: boolean;
  isError: boolean;
  refetch: () => unknown;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage?: () => unknown;
}

/** A table that scrolls sideways on narrow screens, with loading, error, empty and "show more" states. */
export function DataTable<T>({ caption, columns, rows, rowKey, state, empty }: { caption: string; columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string | number; state: ListState; empty?: { title: string; body?: string } }) {
  const { t } = useI18n();
  const hint = useId();
  if (state.isPending) return <RowsSkeleton rows={6} height="h-14" />;
  if (state.isError && rows.length === 0) return <ErrorState compact onRetry={() => void state.refetch()} />;
  if (rows.length === 0) return <EmptyState compact art="no-activity" title={empty?.title ?? t('admin.common.emptyTitle')} body={empty?.body ?? t('admin.common.emptyBody')} />;
  return (
    <>
      <p id={hint} className="sr-only">
        {t('admin.common.scrollHint')}
      </p>
      <div role="region" aria-label={caption} aria-describedby={hint} tabIndex={0} className="overflow-x-auto rounded-xl bg-raised shadow-card">
        <table className="w-full min-w-[640px] border-collapse text-secondary">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line">
              {columns.map((column) => (
                <th key={column.key} scope="col" className={cn('whitespace-nowrap px-3 py-3 text-start text-caption font-extrabold uppercase tracking-wide text-fg-3', column.className)}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line align-top last:border-0 hover:bg-surface">
                {columns.map((column) => (
                  <td key={column.key} className={cn('px-3 py-3', column.className)}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <LoadMore hasMore={state.hasNextPage} loading={Boolean(state.isFetchingNextPage)} onMore={() => void state.fetchNextPage?.()} />
    </>
  );
}

export function useAdminList<T>(key: QueryKey, fetch: (cursor: string | undefined) => Promise<Page<T>>, enabled = true) {
  return usePaged<T>({ queryKey: ['admin', ...key], fetch, enabled });
}

/** Runs a staff action, then refreshes every admin list (queues and counts change together). */
export function useAdminAction() {
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useApiErrorText();
  const run = async (action: () => Promise<unknown>, success: string) => {
    await action();
    toast({ tone: 'success', title: success });
    await client.invalidateQueries({ queryKey: ['admin'] });
  };
  const attempt = async (action: () => Promise<unknown>, success: string) => {
    try {
      await run(action, success);
    } catch (e) {
      toast({ tone: 'error', title: errorText(e) });
    }
  };
  return { run, attempt };
}

export interface ReasonRequest {
  title: string;
  body?: string;
  confirmLabel: string;
  danger?: boolean;
  /** A reason of at least 3 characters is required. */
  required?: boolean;
  /** Only confirm: the action takes no reason. */
  noReason?: boolean;
  label?: string;
  onConfirm: (reason: string | undefined) => Promise<unknown>;
}

function ReasonForm({ request, onClose }: { request: ReasonRequest; onClose: () => void }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const text = reason.trim();
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={request.title}
      body={request.body}
      confirmLabel={request.confirmLabel}
      danger={request.danger}
      disabled={request.required && text.length < 3}
      onConfirm={() => request.onConfirm(text || undefined)}
    >
      {request.noReason ? null : (
        <Field label={request.label ?? (request.required ? t('admin.common.reason') : t('admin.common.reasonOptional'))} hint={request.required ? t('admin.common.reasonHint') : undefined} required={request.required}>
          <TextArea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
    </ConfirmDialog>
  );
}

export function ReasonDialog({ request, onClose }: { request: ReasonRequest | null; onClose: () => void }) {
  return request ? <ReasonForm request={request} onClose={onClose} /> : null;
}

export function useDateText() {
  const { locale } = useI18n();
  const tag = locale === 'hi' ? 'hi-IN' : 'en-IN';
  return {
    date: (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : '—'),
    dateTime: (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—'),
  };
}
