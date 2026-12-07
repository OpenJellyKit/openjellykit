import type { Metadata } from 'next';
import { categories } from '@/content/categories';
import { toolPath } from '@/lib/tool';
import { absoluteUrl, siteConfig } from '@/site.config';
import { CategoryMark } from '@/site/CategoryIcon';
import {
  breadcrumbSchema,
  JsonLd,
  ORGANIZATION_ID,
  organizationSchema,
  WEBSITE_ID,
} from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { pageMetadata } from '@/site/metadata';
import { PageHeader } from '@/site/PageHeader';
import {
  allTools,
  presetToolsInCategory,
  primaryToolsInCategory,
  toolCount,
} from '@/site/registry';
import { ShortcutChips } from '@/site/ShortcutChips';
import { ToolList } from '@/site/ToolList';
import { s } from '@/strings/site/pages';

const TOTAL_TOOLS = toolCount();
const TITLE = s.allToolsMetaTitle;
const DESCRIPTION = s.allToolsDescription(siteConfig.name, TOTAL_TOOLS, categories.length);

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: '/tools/',
});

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

/**
 * Complete static directory of every tool, grouped by category, for users and crawlers. A
 * category's own tools are cards; its preset routes follow as a strip of small links, so the
 * page names every route of the site without a card for each.
 */
export default function AllToolsPage() {
  const url = absoluteUrl('/tools/');

  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-5 pb-4 sm:px-6">
      <nav aria-label={s.breadcrumb} className="mb-4">
        <ol className="flex flex-wrap items-center gap-1 text-[13px] text-ink-faint">
          <li>
            <Link href="/" className="rounded-xs hover:text-ink hover:underline">
              {s.home}
            </Link>
          </li>
          <li aria-hidden="true">
            <BreadcrumbChevron />
          </li>
          <li aria-current="page" className="text-ink-soft">
            {s.allToolsTitle}
          </li>
        </ol>
      </nav>

      <PageHeader eyebrow={s.allToolsEyebrow(TOTAL_TOOLS, categories.length)} title={TITLE}>
        {s.allToolsLead(siteConfig.name)}
      </PageHeader>

      <nav aria-labelledby="jump-to-category" className="mb-12">
        <h2 id="jump-to-category" className="label-caps mb-3">
          {s.jumpToCategory}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <li key={category.id}>
              <a
                href={`#${category.id}`}
                className="flex h-9 items-center gap-2 rounded-md border border-line bg-surface pr-3 pl-1.5 text-[13px] font-medium text-ink-soft shade hover:border-line-strong hover:text-ink"
              >
                <CategoryMark id={category.id} size="sm" />
                {category.name}
                <span className="font-mono text-2xs text-ink-faint tabular">
                  {toolCount(category.id)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex flex-col gap-14">
        {categories.map((category) => {
          const tools = primaryToolsInCategory(category.id);
          const presets = presetToolsInCategory(category.id);
          return (
            <section
              key={category.id}
              id={category.id}
              aria-labelledby={`category-${category.id}`}
              className="scroll-mt-20"
            >
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-center gap-3">
                  <CategoryMark id={category.id} />
                  <div>
                    <h2
                      id={`category-${category.id}`}
                      className="text-lg font-semibold tracking-tight text-ink"
                    >
                      <Link href={`/${category.id}/`} className="hover:underline">
                        {category.name}
                      </Link>
                    </h2>
                    <p className="text-[13px] text-ink-soft">{category.blurb}</p>
                  </div>
                </div>
                <span className="font-mono text-xs text-ink-faint tabular">
                  {s.categoryCounts(tools.length, presets.length)}
                </span>
              </div>
              <ToolList tools={tools} />
              {presets.length > 0 ? (
                <div className="mt-3 grid gap-x-5 gap-y-2 px-1 md:grid-cols-[8.5rem_minmax(0,1fr)] md:items-baseline">
                  <h3 className="label-caps">{s.quickShortcuts}</h3>
                  <ShortcutChips tools={presets} />
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationSchema(),
            {
              '@type': 'CollectionPage',
              '@id': `${url}#webpage`,
              name: `${TITLE} · ${siteConfig.name}`,
              description: DESCRIPTION,
              url,
              inLanguage: siteConfig.locale,
              isPartOf: { '@id': WEBSITE_ID },
              publisher: { '@id': ORGANIZATION_ID },
              mainEntity: {
                '@type': 'ItemList',
                numberOfItems: allTools.length,
                itemListElement: allTools.map((tool, index) => ({
                  '@type': 'ListItem',
                  position: index + 1,
                  name: tool.title,
                  url: absoluteUrl(toolPath(tool)),
                })),
              },
            },
            breadcrumbSchema([
              { name: s.home, path: '/' },
              { name: s.allToolsTitle, path: '/tools/' },
            ]),
          ],
        }}
      />
    </div>
  );
}
