import { cx } from '@/lib/cx';
import type { ResolvedTool } from '@/lib/tool';
import { toolPath } from '@/lib/tool-path';
import { Link } from './Link';

export type ShortcutChip = Pick<ResolvedTool, 'slug' | 'category' | 'title'>;

/**
 * Preset routes as a wrapping row of small links: a name and nothing else, where a card would
 * spend three lines on each. Every chip is a plain link in the page's HTML, so a visitor and a
 * crawler both reach every preset from here in one step.
 */
export function ShortcutChips({
  tools,
  className,
}: {
  tools: readonly ShortcutChip[];
  className?: string;
}) {
  return (
    <ul className={cx('flex min-w-0 flex-wrap gap-1.5', className)}>
      {tools.map((tool) => (
        <li key={`${tool.category}/${tool.slug}`} className="max-w-full">
          <Link
            href={toolPath(tool)}
            className="inline-flex min-h-8 max-w-full press items-center rounded-md border border-line bg-canvas px-2.5 py-1 text-[13px] leading-snug text-ink-soft hover:border-line-strong hover:bg-accent-soft hover:text-ink"
          >
            {tool.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
