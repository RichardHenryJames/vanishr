'use client';

import './charts.css';
import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { useI18n } from '@/i18n/client';
import { cn } from '@/lib/cn';

export function useNumber(): (value: number) => string {
  const { locale } = useI18n();
  const format = new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN');
  return (value) => format.format(value);
}

export function StatTile({ label, value, hint, icon, href }: { label: string; value: number; hint?: ReactNode; icon?: ReactNode; href?: string }) {
  const number = useNumber();
  const body = (
    <>
      <span className="flex items-center gap-2 text-meta font-extrabold text-fg-2">
        {icon}
        {label}
      </span>
      <span className="tabular mt-1 block text-headline">{number(value)}</span>
      {hint ? <span className="block text-caption text-fg-3">{hint}</span> : null}
    </>
  );
  const classes = 'block rounded-card bg-raised p-4 shadow-card';
  return href ? (
    <Link href={href} className={cn(classes, 'press hover:bg-sunken')}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}

export interface BarItem {
  id: string;
  label: string;
  value: number;
  note?: string;
  href?: string | null;
}

/** Horizontal bars with their numbers written out, so they read as a plain list too. */
export function BarList({ items, label, tone = 'accent' }: { items: BarItem[]; label: string; tone?: 'accent' | 'violet' }) {
  const number = useNumber();
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id}>
          <div className="flex items-baseline justify-between gap-3 text-secondary">
            {item.href ? (
              <Link href={item.href} className="min-w-0 truncate font-bold hover:underline">
                {item.label}
              </Link>
            ) : (
              <span className="min-w-0 truncate font-bold">{item.label}</span>
            )}
            <span className="tabular shrink-0 font-extrabold">
              {number(item.value)}
              {item.note ? <span className="ms-1 font-semibold text-fg-3">{item.note}</span> : null}
            </span>
          </div>
          <div aria-hidden="true" className="mt-1 h-2.5 rounded-full bg-sunken">
            {item.value > 0 ? <div className={cn('irl-bar h-full rounded-full', tone === 'accent' ? 'bg-accent' : 'bg-violet')} style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

const W = 600;
const H = 160;

/** A daily line with a soft area under it. The numbers are also in a table for screen readers. */
export function TimeSeries({ points, label, columns }: { points: { date: string; value: number }[]; label: string; columns: [string, string] }) {
  const { locale } = useI18n();
  const number = useNumber();
  const gradient = useId();
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => H - 4 - (v / max) * (H - 12);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const day = (date: string) => new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-meta font-extrabold">{label}</span>
        <span className="tabular text-subsection">{number(total)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="irl-series mt-2 h-36 w-full overflow-visible">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-violet)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--color-violet)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${line} L${x(points.length - 1)} ${H} L${x(0)} ${H} Z`} fill={`url(#${gradient})`} />
        <path d={line} fill="none" stroke="var(--color-violet)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        {points.length === 1 ? <circle cx={x(0)} cy={y(first.value)} r="4" fill="var(--color-violet)" /> : null}
      </svg>
      <div aria-hidden="true" className="flex justify-between text-caption text-fg-3">
        <span>{day(first.date)}</span>
        <span className="tabular">↑ {number(max)}</span>
        <span>{day(last.date)}</span>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{columns[0]}</th>
            <th scope="col">{columns[1]}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{day(p.date)}</th>
              <td>{number(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
