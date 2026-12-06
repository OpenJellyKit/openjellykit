'use client';

import { Notice } from '@/ui';
import { linkText, type Block, type SectionBody } from './logic';
import { s } from './strings';

/*
 * The preview is drawn from the same parts as the Markdown file rather than by rendering the
 * Markdown, so the page loads no Markdown parser and fetches nothing. Headings sit one level
 * below the page's own title.
 */

function paragraphs(text: string) {
  return text.split(/\n\s*\n/).map((paragraph, index) => (
    <p key={index} className="my-3 whitespace-pre-wrap">
      {paragraph}
    </p>
  ));
}

function Body({ body }: { body: SectionBody }) {
  switch (body.kind) {
    case 'list':
      return (
        <ul className="my-3 list-disc pl-6">
          {body.items.map((item, index) => (
            <li key={index} className="my-0.5">
              {item}
            </li>
          ))}
        </ul>
      );
    case 'links':
      return (
        <ul className="my-3 list-disc pl-6">
          {body.items.map((item) => (
            <li key={item.anchor} className="my-0.5">
              {item.text}
            </li>
          ))}
        </ul>
      );
    case 'code':
      return (
        <pre
          tabIndex={0}
          className="my-3 overflow-x-auto rounded-md bg-sunken p-3 font-mono text-[13px] leading-6"
        >
          <code>{body.code}</code>
        </pre>
      );
    case 'text':
      return <>{paragraphs(linkText(body.text))}</>;
  }
}

function Part({ block }: { block: Block }) {
  switch (block.kind) {
    case 'title':
      return (
        <h2 className="mb-3 border-b border-line pb-1 text-2xl font-semibold">{block.text}</h2>
      );
    case 'badges':
      return (
        <p className="my-3 flex flex-wrap gap-2">
          {block.badges.map((badge) => (
            <span
              key={badge.alt}
              className="rounded border border-line bg-sunken px-2 py-0.5 font-mono text-[13px]"
            >
              {badge.alt}
            </span>
          ))}
        </p>
      );
    case 'text':
      return <>{paragraphs(block.text)}</>;
    case 'section':
      return (
        <section>
          <h3 className="mt-5 mb-2 border-b border-line pb-1 text-xl font-semibold">
            {block.heading}
          </h3>
          <Body body={block.body} />
        </section>
      );
  }
}

export function ReadmePreview({ blocks }: { blocks: Block[] }) {
  return (
    <div className="w-full">
      {/* Focusable so the scrolling area can be scrolled from the keyboard. */}
      <div
        role="region"
        aria-label={s.previewLabel}
        tabIndex={0}
        className="max-h-[70vh] min-w-0 overflow-auto rounded-md border border-line bg-surface p-4 text-[15px] leading-7 break-words text-ink"
      >
        {blocks.map((block, index) => (
          <Part key={index} block={block} />
        ))}
      </div>
      <Notice tone="info" className="mt-3">
        {s.previewNote}
      </Notice>
    </div>
  );
}
