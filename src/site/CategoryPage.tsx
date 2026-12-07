import type { Metadata } from 'next';
import { categories, getCategory, type CategoryId } from '@/content/categories';
import { groupTools } from '@/content/category-groups';
import { cx } from '@/lib/cx';
import { toolId, toolPath } from '@/lib/tool-path';
import { absoluteUrl, siteConfig } from '@/site.config';
import { CategoryMark } from './CategoryIcon';
import {
  breadcrumbSchema,
  JsonLd,
  ORGANIZATION_ID,
  organizationSchema,
  WEBSITE_ID,
} from './JsonLd';
import { Link } from './Link';
import { pageMetadata } from './metadata';
import {
  presetShelvesInCategory,
  presetsOf,
  presetToolsInCategory,
  primaryToolsInCategory,
  toolCount,
  toolsInCategory,
} from './registry';
import { ShortcutChips } from './ShortcutChips';
import { ToolList } from './ToolList';
import { s } from '@/strings/site/pages';

export function categoryMetadata(id: CategoryId): Metadata {
  const category = getCategory(id);
  const count = toolsInCategory(id).length;
  return pageMetadata({
    title: s.categoryMetaTitle(category.label),
    description: s.categoryMetaDescription(siteConfig.name, category.label, count, category.blurb),
    path: `/${id}/`,
  });
}

function BreadcrumbChevron() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

/** A section's heading with its count, and a hairline that runs to the edge of the page. */
function SectionHeading({ id, title, count }: { id: string; title: string; count: string }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <h2 id={id} className="text-lg font-semibold tracking-[-0.015em] text-ink">
        {title}
      </h2>
      <span className="shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 font-mono text-2xs text-ink-soft tabular">
        {count}
      </span>
      <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-line" />
    </div>
  );
}

const JUMP_PILL =
  'flex min-h-9 items-center gap-2 rounded-md border px-3 py-1.5 text-[13px] font-medium text-ink-soft shade hover:border-line-strong hover:text-ink';

/**
 * A category index. Rendered by the twelve `app/<category>/page.tsx` files.
 *
 * The category's own tools are cards, sorted into task groups (`content/category-groups.ts`)
 * with a bar of anchors to jump between them. Its preset routes are not cards: they are links
 * in one "Quick shortcuts" section, gathered under the tool each one opens. Every route of the
 * category is still a link in this page's HTML and an entry in its JSON-LD. No script of its
 * own: the page is HTML from the server, and the jump bar is plain anchors.
 */
export function CategoryPage({ id }: { id: CategoryId }) {
  const category = getCategory(id);
  const tools = toolsInCategory(id);
  const primary = primaryToolsInCategory(id);
  const presets = presetToolsInCategory(id);
  const groups = groupTools(id, primary);
  const shelves = presetShelvesInCategory(id);
  const singles = shelves.filter((shelf) => shelf.presets.length === 1).length;
  const badges = Object.fromEntries(
    primary
      .map((tool) => [toolId(tool), presetsOf(toolId(tool)).length] as const)
      .filter(([, count]) => count > 0)
      .map(([tool, count]) => [tool, s.shortcutBadge(count)]),
  );
  const others = categories.filter((other) => other.id !== id);
  const url = absoluteUrl(`/${id}/`);

  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-3 pb-4 sm:px-6 sm:pt-5">
      <nav aria-label={s.breadcrumb} className="mb-2.5 sm:mb-4">
        <ol className="flex flex-wrap items-center gap-1 text-[13px] text-ink-faint">
          <li>
            <Link
              href="/"
              className="inline-flex min-h-6 items-center rounded-xs hover:text-ink hover:underline"
            >
              {s.home}
            </Link>
          </li>
          <li aria-hidden="true">
            <BreadcrumbChevron />
          </li>
          <li aria-current="page" className="font-medium text-ink-soft">
            {category.name}
          </li>
        </ol>
      </nav>

      <header className="mb-6 flex items-start gap-4">
        <CategoryMark id={id} size="lg" />
        <div className="min-w-0">
          <p className="label-caps">{s.categoryCounts(primary.length, presets.length)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
            {category.name}
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            {category.description}
          </p>
        </div>
      </header>

      <nav aria-labelledby="jump-to-task" className="mb-9">
        <h2 id="jump-to-task" className="label-caps mb-2.5">
          {s.jumpToTask}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {groups.map((group) => (
            <li key={group.id} className="max-w-full">
              <a
                href={`#${group.id}`}
                className={`${JUMP_PILL} border-line bg-surface shadow-lift`}
              >
                {group.label}
                <span className="font-mono text-2xs text-ink-faint tabular">
                  {group.tools.length}
                </span>
              </a>
            </li>
          ))}
          {presets.length > 0 ? (
            <li className="max-w-full">
              <a href="#presets" className={`${JUMP_PILL} border-dashed border-line-strong`}>
                {s.quickShortcuts}
                <span className="font-mono text-2xs text-ink-faint tabular">{presets.length}</span>
              </a>
            </li>
          ) : null}
        </ul>
      </nav>

      <div className="flex flex-col gap-10">
        {groups.map((group) => (
          <section
            key={group.id}
            id={group.id}
            aria-labelledby={`${group.id}-heading`}
            // The document already keeps anchors clear of the fixed header (scroll-padding-top).
            className="scroll-mt-4"
          >
            <SectionHeading
              id={`${group.id}-heading`}
              title={group.label}
              count={s.toolCount(group.tools.length)}
            />
            <ToolList tools={group.tools} badges={badges} />
          </section>
        ))}
      </div>

      {presets.length > 0 ? (
        <section id="presets" aria-labelledby="presets-heading" className="mt-14 scroll-mt-4">
          <SectionHeading
            id="presets-heading"
            title={s.quickShortcuts}
            count={s.shortcutCount(presets.length)}
          />
          <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
            {s.quickShortcutsLead}
          </p>
          <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line shadow-lift grid-ruled xl:grid-cols-2">
            {shelves.map(({ host, presets: shelf }, index) => (
              <li
                key={shelf[0] ? toolId(shelf[0]) : ''}
                className={cx(
                  'grid min-w-0 gap-x-6 gap-y-2 bg-surface px-4 py-3 md:grid-cols-[13.5rem_minmax(0,1fr)] md:items-baseline',
                  // A tool with several shortcuts takes the full width. The ones with a single
                  // shortcut come last and pair up on a wide screen, so the tail of the list
                  // stays short; an odd one out keeps the full width rather than leave a hole.
                  (shelf.length > 1 || (singles % 2 === 1 && index === shelves.length - 1)) &&
                    'xl:col-span-2',
                )}
              >
                <h3 className="min-w-0 text-[13px] leading-snug font-semibold text-ink">
                  {host ? (
                    <Link href={toolPath(host)} className="rounded-xs hover:underline">
                      {host.title}
                    </Link>
                  ) : (
                    s.quickShortcuts
                  )}
                </h3>
                <ShortcutChips tools={shelf} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <nav aria-labelledby="other-categories" className="mt-14">
        <h2 id="other-categories" className="label-caps mb-3">
          {s.otherCategories}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {others.map((other) => (
            <li key={other.id}>
              <Link
                href={`/${other.id}/`}
                className="flex h-9 press items-center gap-2 rounded-md border border-line bg-surface pr-3 pl-1.5 text-[13px] font-medium text-ink-soft shadow-lift hover:border-line-strong hover:text-ink"
              >
                <CategoryMark id={other.id} size="sm" />
                {other.name}
                <span className="font-mono text-2xs text-ink-faint tabular">
                  {toolCount(other.id)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationSchema(),
            {
              '@type': 'CollectionPage',
              '@id': `${url}#webpage`,
              name: s.tools(category.name),
              description: category.description,
              url,
              inLanguage: siteConfig.locale,
              isPartOf: { '@id': WEBSITE_ID },
              publisher: { '@id': ORGANIZATION_ID },
              mainEntity: {
                '@type': 'ItemList',
                numberOfItems: tools.length,
                itemListElement: tools.map((tool, index) => ({
                  '@type': 'ListItem',
                  position: index + 1,
                  name: tool.title,
                  url: absoluteUrl(`/${tool.category}/${tool.slug}/`),
                })),
              },
            },
            breadcrumbSchema([
              { name: s.home, path: '/' },
              { name: category.name, path: `/${id}/` },
            ]),
          ],
        }}
      />
    </div>
  );
}
