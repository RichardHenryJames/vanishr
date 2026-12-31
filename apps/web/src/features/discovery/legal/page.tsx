import 'server-only';
import type { Lang } from '@irl/shared';
import type { Metadata } from 'next';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cache, type ReactNode } from 'react';
import { getI18n } from '@/i18n/server';
import { LegalScreen } from './LegalScreen';
import { parseMarkdown, plainText, type Block } from './markdown';

export const LEGAL_PAGES = ['privacy', 'terms', 'community-guidelines', 'child-safety', 'delete-account', 'support', 'credits'] as const;
export type LegalSlug = (typeof LEGAL_PAGES)[number];

/** The page's Markdown in the reader's language, falling back to English. */
export const loadLegal = cache(async (slug: LegalSlug, locale: Lang): Promise<Block[]> => {
  const root = path.join(process.cwd(), 'src', 'content', 'legal');
  const read = (file: string) => readFile(file, 'utf8');
  const source = locale === 'en' ? await read(path.join(root, `${slug}.md`)) : await read(path.join(root, locale, `${slug}.md`)).catch(() => read(path.join(root, `${slug}.md`)));
  return parseMarkdown(source);
});

export async function legalMetadata(slug: LegalSlug): Promise<Metadata> {
  const { locale } = await getI18n();
  const blocks = await loadLegal(slug, locale);
  const title = blocks.find((b) => b.type === 'heading' && b.level === 1);
  // The second paragraph: the first is only the draft date.
  const description = blocks.filter((b) => b.type === 'paragraph')[1];
  return {
    title: { absolute: title && title.type === 'heading' ? plainText(title.text) : 'IRL Around' },
    description: description && description.type === 'paragraph' ? plainText(description.text).slice(0, 160) : undefined,
    alternates: { canonical: `/${slug}` },
  };
}

export async function LegalPage({ slug, children }: { slug: LegalSlug; children?: ReactNode }) {
  const { locale } = await getI18n();
  return (
    <LegalScreen slug={slug} blocks={await loadLegal(slug, locale)}>
      {children}
    </LegalScreen>
  );
}
