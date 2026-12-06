import type { MetadataRoute } from 'next';
import { absoluteUrl, siteConfig } from '@/site.config';

export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  // Indexing is opt-in: see NEXT_PUBLIC_ALLOW_INDEXING in src/site.config.ts.
  if (!siteConfig.allowIndexing) {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  // Nothing is disallowed on purpose. The per-device pages (favorites, recent,
  // settings) stay out of search through their own `noindex` tag, and a crawler
  // can only read that tag on a page it is allowed to fetch.
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
