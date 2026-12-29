/**
 * The small Markdown subset the legal drafts use: headings, paragraphs, bullet and numbered lists, tables, bold, italic and links.
 * Parsed into data first so it can be tested, then rendered as React elements (never as HTML strings).
 */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] };

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: Inline[]; id: string }
  | { type: 'paragraph'; text: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] };

/** Pages a legal document may link to by file name. */
const PAGES = ['privacy', 'terms', 'community-guidelines', 'child-safety', 'delete-account', 'support'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** `privacy.md` becomes `/privacy`; https and mail links are kept; anything else is dropped. */
export function resolveLink(href: string): string | null {
  const file = /^\.?\/?([a-z-]+)\.md(#.*)?$/.exec(href);
  if (file) return PAGES.includes(file[1]!) ? `/${file[1]}${file[2] ?? ''}` : null;
  if (/^https:\/\//.test(href) || /^mailto:/.test(href)) return href;
  return null;
}

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/;
  let rest = source;
  while (rest) {
    const match = pattern.exec(rest);
    if (!match) break;
    if (match.index > 0) out.push({ type: 'text', text: rest.slice(0, match.index) });
    if (match[1] !== undefined) {
      const inner = match[1];
      out.push(EMAIL.test(inner) ? { type: 'link', href: `mailto:${inner}`, children: [{ type: 'strong', children: [{ type: 'text', text: inner }] }] } : { type: 'strong', children: parseInline(inner) });
    } else if (match[2] !== undefined) out.push({ type: 'em', children: parseInline(match[2]) });
    else {
      const href = resolveLink(match[4]!);
      const children = parseInline(match[3]!);
      if (href) out.push({ type: 'link', href, children });
      else out.push(...children);
    }
    rest = rest.slice(match.index + match[0].length);
  }
  if (rest) out.push({ type: 'text', text: rest });
  return out;
}

export function plainText(nodes: Inline[]): string {
  return nodes.map((n) => (n.type === 'text' ? n.text : plainText(n.children))).join('');
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => parseInline(c.trim()));

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  let headings = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1]!.length as 1 | 2 | 3, text: parseInline(heading[2]!.trim()), id: `s${++headings}` });
      i++;
      continue;
    }
    if (line.trim().startsWith('|')) {
      const table: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith('|')) table.push(lines[i++]!);
      const [head = '', divider = '', ...rows] = table;
      const hasDivider = /^\|[\s|:-]+\|?$/.test(divider.trim());
      blocks.push({ type: 'table', head: cells(head), rows: (hasDivider ? rows : [divider, ...rows]).filter(Boolean).map(cells) });
      continue;
    }
    const item = /^\s*(?:([*-])|(\d+)\.)\s+(.*)$/.exec(line);
    if (item) {
      const ordered = item[2] !== undefined;
      const items: Inline[][] = [];
      while (i < lines.length) {
        const next = /^\s*(?:([*-])|(\d+)\.)\s+(.*)$/.exec(lines[i]!);
        if (!next || (next[2] !== undefined) !== ordered) break;
        items.push(parseInline(next[3]!));
        i++;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,3}\s|\s*\||\s*[*-]\s|\s*\d+\.\s)/.test(lines[i]!)) paragraph.push(lines[i++]!.trim());
    // Single line breaks in the drafts separate statements (operator, contact), so they are kept.
    paragraph.forEach((text) => blocks.push({ type: 'paragraph', text: parseInline(text) }));
  }
  return blocks;
}
