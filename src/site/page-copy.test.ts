import type { Metadata } from 'next';
import { describe, expect, it } from 'vitest';
import { categories } from '@/content/categories';
import { descriptionProblem, titleProblem } from '@/lib/page-copy';
import { toolPath } from '@/lib/tool';
import { siteConfig } from '@/site.config';
import { s as pages } from '@/strings/site/pages';
import { categoryMetadata } from './CategoryPage';
import { pageMetadata, toolDocumentTitle } from './metadata';
import { allTools } from './registry';
import {
  breadcrumbList,
  contactEmail,
  staticPageBreadcrumb,
  staticPageMetadata,
  staticPages,
  type StaticPageId,
} from './static-pages';

/*
 * The document title and meta description of every kind of page, measured as the browser and
 * a search engine will see them, with the configured site name. Tool pages are also covered
 * by the registry's validation (src/site/registry.ts), which runs in the build.
 */

function documentTitle(metadata: Metadata): string {
  const title = metadata.title as { absolute?: string } | string | null | undefined;
  return typeof title === 'string' ? title : (title?.absolute ?? '');
}

function problems(metadata: Metadata): string[] {
  return [
    titleProblem(documentTitle(metadata)),
    descriptionProblem(metadata.description ?? ''),
  ].filter((problem): problem is string => problem !== null);
}

describe('page titles and descriptions', () => {
  it('fit search results on every category page', () => {
    for (const category of categories) {
      expect(problems(categoryMetadata(category.id)), category.id).toEqual([]);
    }
  });

  it('name a category by what its tools are called, keeping acronyms upper case', () => {
    const pdf = categoryMetadata('pdf');
    expect(documentTitle(pdf)).toMatch(/^Free Offline PDF Tools · /);
    expect(pdf.description).toMatch(/^\d+ private offline PDF tools on /);
    expect(documentTitle(categoryMetadata('image'))).toMatch(/^Free Offline Image Tools · /);
    expect(categoryMetadata('calc').description).toMatch(/^\d+ private offline calculators on /);
  });

  it('fit search results on every page that is not a tool or a category', () => {
    for (const id of Object.keys(staticPages) as StaticPageId[]) {
      expect(problems(staticPageMetadata(id)), id).toEqual([]);
    }
  });

  it('keep tool counts out of every title, so titles do not change as tools are added', () => {
    for (const category of categories) {
      expect(documentTitle(categoryMetadata(category.id)), category.id).not.toMatch(/\d/);
    }
    for (const id of Object.keys(staticPages) as StaticPageId[]) {
      expect(documentTitle(staticPageMetadata(id)), id).not.toMatch(/\d/);
    }
    expect(pages.allToolsMetaTitle).not.toMatch(/\d/);
  });

  it('fit search results on the home page', () => {
    // The same title and description src/app/page.tsx gives the home page.
    const home = pageMetadata({
      title: pages.homeTitle(siteConfig.name, siteConfig.tagline),
      description: siteConfig.description,
      path: '/',
      absoluteTitle: true,
    });
    expect(problems(home)).toEqual([]);
  });

  it('fit search results on every tool page, presets included', () => {
    const report = allTools.flatMap((tool) =>
      [titleProblem(toolDocumentTitle(tool)), descriptionProblem(tool.description)]
        .filter((problem) => problem !== null)
        .map((problem) => `${toolPath(tool)} ${problem}`),
    );
    expect(report, report.join('\n')).toEqual([]);
  });

  it('give a short tool title its category before the site name', () => {
    expect(toolDocumentTitle({ title: 'Crop PDF', category: 'pdf' })).toBe(
      `Crop PDF · PDF Tools · ${siteConfig.name}`,
    );
    expect(toolDocumentTitle({ title: 'JSON Formatter & Validator', category: 'code' })).toBe(
      `JSON Formatter & Validator · ${siteConfig.name}`,
    );
  });

  it('use the same title for the document and its social cards', () => {
    const metadata = staticPageMetadata('terms');
    expect(metadata.openGraph?.title).toBe(documentTitle(metadata));
    expect(metadata.twitter?.title).toBe(documentTitle(metadata));
  });

  it('keep the browser-only pages out of search results', () => {
    for (const id of ['favorites', 'recent', 'settings', 'offline'] as const) {
      expect(staticPageMetadata(id).robots, id).toMatchObject({ index: false });
    }
  });
});

describe('breadcrumbs', () => {
  it('start at the home page and number every step', () => {
    const list = breadcrumbList([
      { name: 'Developer', path: '/code/' },
      { name: 'Base64', path: '/code/base64/' },
    ]);
    expect(list['@type']).toBe('BreadcrumbList');
    expect(list.itemListElement.map((item) => [item.position, item.name, item.item])).toEqual([
      [1, 'Home', `${siteConfig.url}/`],
      [2, 'Developer', `${siteConfig.url}/code/`],
      [3, 'Base64', `${siteConfig.url}/code/base64/`],
    ]);
  });

  it('name each static page by its short name', () => {
    const crumbs = staticPageBreadcrumb('methodology').itemListElement;
    expect(crumbs.at(-1)).toMatchObject({ name: 'Methodology' });
    expect(JSON.parse(JSON.stringify(crumbs))).toEqual(crumbs);
  });
});

describe('contactEmail', () => {
  it('writes hello@ on the configured domain, without www', () => {
    expect(contactEmail('https://www.example.org')).toBe('hello@example.org');
    expect(contactEmail('https://tools.example.org/')).toBe('hello@tools.example.org');
    expect(contactEmail('http://localhost:3000')).toBe('hello@localhost');
  });

  it('defaults to the site URL', () => {
    expect(contactEmail()).toBe(contactEmail(siteConfig.url));
  });
});
