import { absoluteUrl, siteConfig } from '@/site.config';

export const ORGANIZATION_ID = absoluteUrl('/#organization');
export const WEBSITE_ID = absoluteUrl('/#website');

/** Canonical Organization node shared across structured data graphs. */
export function organizationSchema(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: siteConfig.name,
    alternateName: [...siteConfig.alternateNames],
    url: absoluteUrl('/'),
    logo: {
      '@type': 'ImageObject',
      url: absoluteUrl('/icon-512.png'),
      width: 512,
      height: 512,
    },
    description:
      siteConfig.namesake && siteConfig.independenceNote
        ? `${siteConfig.description} ${siteConfig.independenceNote}`
        : siteConfig.description,
    ...(siteConfig.sameAs.length > 0 ? { sameAs: [...siteConfig.sameAs] } : {}),
  };
}

/** BreadcrumbList node (without `@context` when nested inside `@graph`, or standalone). */
export function breadcrumbSchema(
  items: readonly { name: string; path: string }[],
  standalone = false,
): Record<string, unknown> {
  return {
    ...(standalone ? { '@context': 'https://schema.org' } : {}),
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

/**
 * Emits a JSON-LD block. The data is built from the site's own metadata, never
 * from user input, and `<` is escaped so the JSON cannot close the script tag.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
