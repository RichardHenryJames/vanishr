import Link from 'next/link';
import { Fragment } from 'react';
import { cn } from '@/lib/cn';
import { plainText, type Block, type Inline } from './markdown';

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((node, i) => {
        if (node.type === 'text') return <Fragment key={i}>{node.text}</Fragment>;
        if (node.type === 'strong')
          return (
            <strong key={i} className="font-extrabold">
              <Inlines nodes={node.children} />
            </strong>
          );
        if (node.type === 'em')
          return (
            <em key={i} className="text-fg-2">
              <Inlines nodes={node.children} />
            </em>
          );
        const cls = 'break-words font-bold underline decoration-line-strong underline-offset-4 hover:decoration-fg';
        return node.href.startsWith('/') ? (
          <Link key={i} href={node.href} className={cls}>
            <Inlines nodes={node.children} />
          </Link>
        ) : (
          <a key={i} href={node.href} className={cls} rel="noopener noreferrer">
            <Inlines nodes={node.children} />
          </a>
        );
      })}
    </>
  );
}

/** Renders parsed Markdown with the product's type scale. Tables scroll sideways on narrow screens. */
export function MarkdownView({ blocks, className }: { blocks: Block[]; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {blocks.map((block, i) => {
        if (block.type === 'heading') {
          if (block.level === 1)
            return (
              <h1 key={i} id={block.id} className="text-headline md:text-display">
                <Inlines nodes={block.text} />
              </h1>
            );
          const Tag = block.level === 2 ? 'h2' : 'h3';
          return (
            <Tag key={i} id={block.id} className={block.level === 2 ? 'mt-6 scroll-mt-20 text-section' : 'mt-3 scroll-mt-20 text-subsection'}>
              <Inlines nodes={block.text} />
            </Tag>
          );
        }
        if (block.type === 'paragraph')
          return (
            <p key={i} className="text-body">
              <Inlines nodes={block.text} />
            </p>
          );
        if (block.type === 'list') {
          const Tag = block.ordered ? 'ol' : 'ul';
          return (
            <Tag key={i} className={cn('flex flex-col gap-2 ps-6 text-body', block.ordered ? 'list-decimal' : 'list-disc marker:text-violet')}>
              {block.items.map((item, j) => (
                <li key={j}>
                  <Inlines nodes={item} />
                </li>
              ))}
            </Tag>
          );
        }
        return (
          <div key={i} className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0" tabIndex={0} role="region" aria-label={block.head.map(plainText).join(', ')}>
            <table className="w-full min-w-[34rem] border-separate border-spacing-0 overflow-hidden rounded-card bg-raised text-start text-secondary shadow-card">
              <thead>
                <tr>
                  {block.head.map((cell, j) => (
                    <th key={j} scope="col" className="border-b border-line bg-sunken px-4 py-3 text-start text-meta font-extrabold">
                      <Inlines nodes={cell} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, r) => (
                  <tr key={r} className="align-top">
                    {row.map((cell, j) => (
                      <td key={j} className="border-b border-line px-4 py-3 font-medium">
                        <Inlines nodes={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
