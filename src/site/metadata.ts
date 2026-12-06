import type { Metadata } from 'next';
import { getCategory, type CategoryId } from '@/content/categories';
import { composeTitle, descriptionProblem, titleProblem } from '@/lib/page-copy';
import { absoluteUrl, siteConfig } from '@/site.config';

export const OG_IMAGE = {
  url: '/og.png',
  width: 1200,
  height: 630,
  alt: `${siteConfig.name}: ${siteConfig.tagline}`,
};

/** The document title of a tool's page. Validation measures the same string. */
export function toolDocumentTitle(tool: { title: string; category: CategoryId }): string {
  return composeTitle(tool.title, siteConfig.name, [getCategory(tool.category).label]);
}

/**
 * Metadata for one page: title, description, canonical URL and social cards.
 * `path` is the site path with a trailing slash, e.g. `/code/json-formatter/`.
 *
 * The document title is `title` and the site name, with the first of `descriptors` that is
 * needed to bring it to a length search results show in full (src/lib/page-copy.ts). The
 * production build stops on a page whose title or description is out of range.
 */
export function pageMetadata(options: {
  title: string;
  description: string;
  path: string;
  /** Words that may go between the title and the site name when the title is short. */
  descriptors?: readonly string[];
  /** Use the title exactly as given instead of appending the site name. */
  absoluteTitle?: boolean;
  /** Keep this page out of search results even when indexing is on. */
  noindex?: boolean;
  /** Optional topic keywords for the page. */
  keywords?: string[];
}): Metadata {
  const { title, description, path } = options;
  const fullTitle = options.absoluteTitle
    ? title
    : composeTitle(title, siteConfig.name, options.descriptors);
  if (process.env.NODE_ENV === 'production') {
    const problems = [titleProblem(fullTitle), descriptionProblem(description)].filter(Boolean);
    if (problems.length > 0) throw new Error(`Page ${path}: ${problems.join('; ')}`);
  }
  return {
    title: { absolute: fullTitle },
    description,
    ...(options.keywords?.length ? { keywords: options.keywords } : {}),
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      title: fullTitle,
      description,
      url: absoluteUrl(path),
      images: [OG_IMAGE],
    },
    twitter: { card: 'summary_large_image', title: fullTitle, description, images: [OG_IMAGE.url] },
    ...(options.noindex || !siteConfig.allowIndexing
      ? { robots: { index: false, follow: false } }
      : {}),
  };
}

/** Site-wide defaults, set once in the root layout. */
export const rootMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name}: ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  creator: siteConfig.teamName,
  publisher: siteConfig.name,
  manifest: '/manifest.webmanifest',
  icons: {
    // Include PNG icons alongside SVG so search engines (which require raster
    // favicons >= 48px for SERP display) reliably show the brand mark.
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
      { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  formatDetection: { telephone: false, email: false, address: false },
  // Off by default. See NEXT_PUBLIC_ALLOW_INDEXING in src/site.config.ts.
  robots: siteConfig.allowIndexing
    ? {
        index: true,
        follow: true,
        googleBot: {
          index: true,
          follow: true,
          'max-image-preview': 'large',
          'max-snippet': -1,
          'max-video-preview': -1,
        },
      }
    : { index: false, follow: false, nocache: true },
  openGraph: {
    type: 'website',
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    title: `${siteConfig.name}: ${siteConfig.tagline}`,
    description: siteConfig.description,
    url: absoluteUrl('/'),
    images: [OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteConfig.name}: ${siteConfig.tagline}`,
    description: siteConfig.description,
    images: [OG_IMAGE.url],
  },
};
