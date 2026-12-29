'use client';

import type { EventSourceRow, ImportResult } from '@irl/shared';
import { Download, FileUp, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { useMeta } from '@/components/providers/MetaProvider';
import { Button } from '@/components/ui/Button';
import { Field, Select } from '@/components/ui/Form';
import { useApiErrorText } from '@/features/social/lib/errors';
import { useI18n } from '@/i18n/client';
import { browserApi } from '@/lib/api/browser';
import { useAdminAction } from './ui';

const IMPORT_KINDS = ['csv', 'editorial', 'partner_api', 'manual', 'admin'];
const MAX_BYTES = 2 * 1024 * 1024;
const TEMPLATE = [
  'title,description,category,starts_at,ends_at,venue,address,lat,lng,price_min,price_max,currency,booking_url,organizer,external_id,image_url',
  'Open mic night,Bring your poems,comedy,2027-01-15 19:30,2027-01-15 21:30,,12th Main Indiranagar,12.9716,77.6412,0,,INR,,,open-mic-1,',
].join('\n');

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([`${TEMPLATE}\n`], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'irl-events-template.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Result({ result, checked }: { result: ImportResult; checked: boolean }) {
  const { t } = useI18n();
  const warnings = result.errors.filter((e) => e.message.startsWith('Warning:'));
  const problems = result.errors.filter((e) => !e.message.startsWith('Warning:'));
  const counts = [
    ['created', result.created],
    ['updated', result.updated],
    ['skipped', result.skipped],
    ['duplicates', result.duplicates],
  ] as const;
  return (
    <div className="reveal flex flex-col gap-3 rounded-card bg-surface p-3" role="status">
      <p className="text-body font-extrabold">{checked ? t('admin.importer.checked') : t('admin.importer.done')}</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {counts.map(([key, value]) => (
          <div key={key} className="rounded-card bg-raised p-3 shadow-card">
            <dt className="text-caption font-extrabold text-fg-2">{t(`admin.importer.${key}`)}</dt>
            <dd className="tabular text-subsection">{value}</dd>
          </div>
        ))}
      </dl>
      {[
        { key: 'errors' as const, rows: problems, tone: 'text-danger' },
        { key: 'warnings' as const, rows: warnings, tone: 'text-fg-2' },
      ].map(({ key, rows, tone }) =>
        rows.length > 0 ? (
          <div key={key}>
            <p className={`text-meta font-extrabold ${tone}`}>
              {t(`admin.importer.${key}`)} ({rows.length})
            </p>
            <ul className="mt-1 max-h-56 overflow-y-auto rounded-card bg-raised p-2 text-secondary">
              {rows.map((row, i) => (
                <li key={`${row.row}-${i}`} className="flex gap-2 py-1">
                  <span className="shrink-0 font-extrabold">{t('admin.importer.row', { row: row.row })}</span>
                  <span className="break-words">{row.message}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
    </div>
  );
}

/** Dry run first: the file is checked and nothing is saved until the second button. */
export function Importer({ sources }: { sources: EventSourceRow[] }) {
  const { t, tn } = useI18n();
  const { meta, city } = useMeta();
  const errorText = useApiErrorText();
  const { run } = useAdminAction();
  const usable = sources.filter((s) => IMPORT_KINDS.includes(s.kind));
  const [sourceId, setSourceId] = useState('');
  const [cityId, setCityId] = useState(city.id);
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [done, setDone] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'check' | 'apply' | null>(null);
  const chosenSource = sourceId || usable[0]?.id || '';

  const reset = () => {
    setCheck(null);
    setDone(null);
    setError(null);
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    reset();
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setCsv(null);
      return setError(t('admin.importer.errorTooLarge'));
    }
    setCsv({ name: file.name, text: await file.text() });
  };

  const submit = async (dryRun: boolean) => {
    if (!chosenSource) return setError(t('admin.importer.errorSource'));
    if (!csv) return setError(t('admin.importer.errorFile'));
    setError(null);
    setBusy(dryRun ? 'check' : 'apply');
    try {
      const query = { sourceId: chosenSource, cityId, dryRun };
      if (dryRun) {
        setCheck(await browserApi().admin.importCsv(csv.text, query));
        setDone(null);
      } else {
        await run(async () => setDone(await browserApi().admin.importCsv(csv.text, query)), t('admin.importer.done'));
        setCheck(null);
        setCsv(null);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const ready = check ? check.created + check.updated : 0;

  return (
    <section aria-labelledby="importer" className="mt-6 rounded-xl bg-raised p-5 shadow-card">
      <h2 id="importer" className="flex items-center gap-2 text-subsection">
        <Upload size={20} aria-hidden="true" />
        {t('admin.importer.title')}
      </h2>
      <p className="mt-1 max-w-3xl break-words text-secondary text-fg-2">{t('admin.importer.hint')}</p>
      {usable.length === 0 ? (
        <p className="mt-3 rounded-card bg-sunken p-3 text-secondary font-bold">{t('admin.importer.noSources')}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('admin.importer.source')}>
              <Select
                value={chosenSource}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  reset();
                }}
              >
                {usable.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('admin.common.city')}>
              <Select
                value={cityId}
                onChange={(e) => {
                  setCityId(e.target.value);
                  reset();
                }}
              >
                {meta.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="press inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-button font-bold focus-within:ring-2 focus-within:ring-fg hover:bg-sunken">
              <FileUp size={18} aria-hidden="true" />
              {t('admin.importer.file')}
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void pick(e)} />
            </label>
            {csv ? <span className="max-w-full truncate text-secondary font-bold">{csv.name}</span> : null}
            <Button variant="ghost" onClick={downloadTemplate} leading={<Download size={18} aria-hidden="true" />}>
              {t('admin.importer.template')}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-secondary font-bold text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={!csv || busy !== null} loading={busy === 'check'} onClick={() => void submit(true)}>
              {t('admin.importer.check')}
            </Button>
            {check && ready > 0 ? (
              <Button loading={busy === 'apply'} disabled={busy !== null} onClick={() => void submit(false)}>
                {tn('admin.importer.apply', ready)}
              </Button>
            ) : null}
          </div>
          {check ? <Result result={check} checked /> : null}
          {done ? <Result result={done} checked={false} /> : null}
        </div>
      )}
    </section>
  );
}
