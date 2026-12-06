import type { Metadata } from 'next';
import { absoluteUrl, siteConfig } from '@/site.config';
import { s } from '@/strings/site/page-meta';
import { pageMetadata } from './metadata';
import { toolCount } from './registry';

export type StaticPage = {
  path: `/${string}/`;
  /** What the page is called in a breadcrumb. */
  name: string;
  /** The page's title; the site name follows it in the document title. */
  title: string;
  description: string;
  /** Pages about this browser's own data stay out of search results. */
  noindex?: boolean;
  /** The title is complete as it is: the site name is not appended. */
  absoluteTitle?: boolean;
};

/**
 * Every page that is neither a tool, a category nor the home page, with the copy search
 * results show for it. Each page takes its metadata and its breadcrumb from here, so a test
 * can hold all of them to the title and description ranges.
 */
export const staticPages = {
  about: {
    path: '/about/',
    name: s.aboutName,
    title: s.aboutTitle(siteConfig.domainName),
    description: s.aboutDescription(siteConfig.name, toolCount()),
    absoluteTitle: true,
  },
  privacy: {
    path: '/privacy/',
    name: s.privacyName,
    title: s.privacyTitle,
    description: s.privacyDescription(siteConfig.name),
  },
  terms: {
    path: '/terms/',
    name: s.termsName,
    title: s.termsTitle,
    description: s.termsDescription,
  },
  contact: {
    path: '/contact/',
    name: s.contactName,
    title: s.contactTitle,
    description: s.contactDescription,
  },
  verify: {
    path: '/verify/',
    name: s.verifyName,
    title: s.verifyTitle,
    description: s.verifyDescription,
  },
  methodology: {
    path: '/methodology/',
    name: s.methodologyName,
    title: s.methodologyTitle,
    description: s.methodologyDescription,
  },
  licenses: {
    path: '/licenses/',
    name: s.licensesName,
    title: s.licensesTitle,
    description: s.licensesDescription,
  },
  favorites: {
    path: '/favorites/',
    name: s.favoritesName,
    title: s.favoritesTitle,
    description: s.favoritesDescription,
    noindex: true,
  },
  recent: {
    path: '/recent/',
    name: s.recentName,
    title: s.recentTitle,
    description: s.recentDescription,
    noindex: true,
  },
  settings: {
    path: '/settings/',
    name: s.settingsName,
    title: s.settingsTitle,
    description: s.settingsDescription,
    noindex: true,
  },
  offline: {
    path: '/offline/',
    name: s.offlineName,
    title: s.offlineTitle,
    description: s.offlineDescription,
    noindex: true,
  },
} as const satisfies Record<string, StaticPage>;

export type StaticPageId = keyof typeof staticPages;

export function staticPageMetadata(id: StaticPageId): Metadata {
  const page: StaticPage = staticPages[id];
  return pageMetadata({
    title: page.title,
    description: page.description,
    path: page.path,
    ...(page.noindex ? { noindex: true } : {}),
    ...(page.absoluteTitle ? { absoluteTitle: true } : {}),
  });
}

/** BreadcrumbList structured data for a trail that starts at the home page. */
export function breadcrumbList(trail: readonly { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [{ name: s.home, path: '/' }, ...trail].map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

/** The breadcrumb of a static page: Home, then the page. */
export function staticPageBreadcrumb(id: StaticPageId) {
  const page: StaticPage = staticPages[id];
  return breadcrumbList([{ name: page.name, path: page.path }]);
}

/** The address people write to, on the site's own domain: hello@ the configured host. */
export function contactEmail(url: string = siteConfig.url): string {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return `hello@${host}`;
}
