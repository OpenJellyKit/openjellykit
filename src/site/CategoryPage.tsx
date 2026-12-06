import type { Metadata } from 'next';
import { categories, getCategory, type CategoryId } from '@/content/categories';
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
import { toolCount, toolsInCategory } from './registry';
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

/** A category index. Rendered by the twelve `app/<category>/page.tsx` files. */
export function CategoryPage({ id }: { id: CategoryId }) {
  const category = getCategory(id);
  const tools = toolsInCategory(id);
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

      <header className="mb-8 flex items-start gap-4">
        <CategoryMark id={id} size="lg" />
        <div className="min-w-0">
          <p className="label-caps">{s.toolCount(tools.length)}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-3xl">
            {category.name}
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            {category.description}
          </p>
        </div>
      </header>

      <ToolList tools={tools} />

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
