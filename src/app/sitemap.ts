import type { MetadataRoute } from 'next';
import { categories } from '@/content/categories';
import lastmod from '@/content/sitemap-lastmod.json';
import { toolPath } from '@/lib/tool';
import { absoluteUrl } from '@/site.config';
import { allTools } from '@/site/registry';

export const dynamic = 'force-static';

const dates: Readonly<Record<string, string>> = lastmod.pages;

/**
 * When the page last changed: the date of the last commit to the files it is made from, from
 * src/content/sitemap-lastmod.json (scripts/sitemap-lastmod.mjs). A page added since that file
 * was last written takes its newest date. Never the time of the build, so a deploy that changes
 * nothing changes no date.
 */
function lastModifiedFor(path: string): Date {
  return new Date(dates[path] ?? lastmod.fallback);
}

export default function sitemap(): MetadataRoute.Sitemap {
  const entry = (
    path: string,
    changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>,
    priority: number,
  ) => ({ url: absoluteUrl(path), lastModified: lastModifiedFor(path), changeFrequency, priority });
  return [
    entry('/', 'weekly', 1),
    entry('/tools/', 'weekly', 0.9),
    ...categories.map((category) => entry(`/${category.id}/`, 'weekly', 0.8)),
    ...allTools.map((tool) => entry(toolPath(tool), 'monthly', 0.7)),
    entry('/about/', 'yearly', 0.3),
    entry('/privacy/', 'yearly', 0.3),
    entry('/verify/', 'yearly', 0.3),
    entry('/terms/', 'yearly', 0.3),
    entry('/contact/', 'yearly', 0.3),
    entry('/methodology/', 'yearly', 0.3),
    entry('/licenses/', 'monthly', 0.2),
  ];
}
