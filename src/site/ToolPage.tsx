import { ViewTransition } from 'react';
import { TITLE_MOVE } from '@/lib/motion';
import { titleMoveName } from '@/lib/motion-nav';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';
import { getCategory, type CategoryId } from '@/content/categories';
import { toolId, toolPath, type ResolvedTool } from '@/lib/tool';
import { absoluteUrl, siteConfig } from '@/site.config';
import { CategoryMark } from './CategoryIcon';
import { Faq } from './Faq';
import { ChevronRight, Cpu, Globe, HardDriveDownload, Lock, Save, SquareTerminal } from './icons';
import {
  breadcrumbSchema,
  JsonLd,
  ORGANIZATION_ID,
  organizationSchema,
  WEBSITE_ID,
} from './JsonLd';
import { Link } from './Link';
import { pageMetadata, toolDocumentTitle } from './metadata';
import { OfflineFact } from './OfflineFact';
import { getTool, relatedTools, toolRuntime, toolsInCategory } from './registry';
import { FavoriteButton, VisitRecorder } from './tool-client';
import type { ToolHostProps } from './tool-host';
import { ToolList } from './ToolList';
import { s as fileEntry } from '@/strings/site/file-entry';
import { s } from '@/strings/site/tool-page';

export type ToolPageProps = { params: Promise<{ slug: string }> };

export function toolStaticParams(category: CategoryId): { slug: string }[] {
  return toolsInCategory(category).map((tool) => ({ slug: tool.slug }));
}

export async function toolMetadata(
  category: CategoryId,
  params: ToolPageProps['params'],
): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(category, slug);
  if (!tool) return {};
  return {
    ...pageMetadata({
      title: toolDocumentTitle(tool),
      absoluteTitle: true,
      description: tool.description,
      path: toolPath(tool),
    }),
    keywords: tool.keywords,
  };
}

function structuredData(tool: ResolvedTool) {
  const category = getCategory(tool.category);
  const url = absoluteUrl(toolPath(tool));
  const graph: Record<string, unknown>[] = [
    organizationSchema(),
    {
      '@type': 'WebApplication',
      '@id': `${url}#app`,
      name: tool.title,
      description: tool.description,
      url,
      inLanguage: siteConfig.locale,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      browserRequirements: s.requiresAModernWeb,
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      isPartOf: { '@id': WEBSITE_ID },
      publisher: { '@id': ORGANIZATION_ID },
    },
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: category.name, path: `/${category.id}/` },
      { name: tool.title, path: toolPath(tool) },
    ]),
  ];
  if (tool.faq.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: tool.faq.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    });
  }
  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

/**
 * What is stated about a tool under its title: a row of small chips. The one
 * the service worker adds (OfflineFact) is handed the same class, so the two
 * cannot drift apart and the class stays out of that component's script.
 */
const FACT_CLASS =
  'flex min-h-6 items-center gap-1.5 rounded-full border border-line bg-surface py-0.5 pr-2.5 pl-2 text-xs text-ink-soft [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-accent-text';

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className={FACT_CLASS}>
      {icon}
      <span>{children}</span>
    </li>
  );
}

/**
 * The page around every tool: header, the tool itself (lazy, client-only),
 * explanatory copy from meta.ts, related tools and structured data. Rendered
 * by the twelve `app/<category>/[slug]/page.tsx` files, each passing its own
 * category's host so a page carries only that category's loader map.
 */
export async function ToolPage({
  category,
  params,
  Host,
}: ToolPageProps & { category: CategoryId; Host: ComponentType<ToolHostProps> }) {
  const { slug } = await params;
  const tool = getTool(category, slug);
  if (!tool) notFound();

  const categoryMeta = getCategory(category);
  const related = relatedTools(tool);
  const id = toolId(tool);
  const runtime = toolRuntime(tool);

  return (
    // On a phone the page's own furniture is kept short, here and in the header
    // below: the first screen is for the tool.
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
            <ChevronRight className="size-3.5" />
          </li>
          <li>
            <Link
              href={`/${category}/`}
              className="inline-flex min-h-6 items-center rounded-xs hover:text-ink hover:underline"
            >
              {categoryMeta.name}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-3.5" />
          </li>
          <li aria-current="page" className="font-medium text-ink-soft">
            {tool.title}
          </li>
        </ol>
      </nav>

      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5 sm:mb-6 sm:gap-y-3">
        <div className="flex min-w-0 items-start gap-3.5">
          <CategoryMark id={category} size="lg" className="mt-0.5 max-sm:hidden" />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-[1.75rem] sm:leading-9">
              {/* Arrives from the card that was followed here, where there was one. */}
              <ViewTransition
                name={titleMoveName(category, slug)}
                share={{ [TITLE_MOVE]: TITLE_MOVE, default: 'none' }}
                default="none"
              >
                <span className="inline-block">{tool.title}</span>
              </ViewTransition>
            </h1>
            <p className="mt-1 max-w-2xl text-[15px] text-ink-soft sm:leading-relaxed">
              {tool.description}
            </p>
            <ul className="mt-2.5 flex flex-wrap gap-1.5 sm:mt-3">
              {/* A tool that sends requests is the one kind that does not run on the device alone. */}
              {tool.flags.network ? (
                <Fact icon={<Globe aria-hidden="true" />}>{s.sendsYourRequests}</Fact>
              ) : (
                <Fact icon={<Lock aria-hidden="true" />}>{s.runsOnYourDevice}</Fact>
              )}
              {tool.flags.needsWorker ? (
                <Fact icon={<Cpu aria-hidden="true" />}>{s.worksInTheBackground}</Fact>
              ) : null}
              {tool.flags.heavy ? (
                <Fact icon={<HardDriveDownload aria-hidden="true" />}>
                  {s.loadsAnEngineOnFirst}
                </Fact>
              ) : null}
              {tool.flags.sandbox ? (
                <Fact icon={<SquareTerminal aria-hidden="true" />}>{s.runsCodeIsolated}</Fact>
              ) : null}
              {tool.flags.persists ? (
                <Fact icon={<Save aria-hidden="true" />}>{s.keepsYourWork}</Fact>
              ) : null}
              <OfflineFact path={toolPath(tool)} className={FACT_CLASS} />
            </ul>
          </div>
        </div>
        <FavoriteButton id={id} title={tool.title} />
      </header>

      <section
        aria-label={tool.title}
        data-tool={id}
        data-tool-host={tool.host}
        // Focus lands here when "Try again" replaces the error notice.
        tabIndex={-1}
        className="focus-visible:outline-none"
        // Read by the file layer: a file dropped anywhere on this page is the tool's.
        data-drop-label={runtime.files ? fileEntry.dropToUseIn(tool.title) : undefined}
      >
        {/* Where the file layer says so when files meant for the tool could not be brought. */}
        <div data-file-notice="" />
        <Host slug={slug} runtime={runtime} />
      </section>

      <div className="mt-10 grid gap-x-14 gap-y-12 border-t border-line pt-10 sm:mt-14 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <article className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight text-ink">
            {s.aboutTool(tool.title)}
          </h2>
          <div className="prose-site mt-3">
            {tool.intro.split(/\n{2,}/).map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          <h2 className="mt-12 text-xl font-semibold tracking-tight text-ink">{s.howItWorks}</h2>
          <ol className="mt-4 flex max-w-[68ch] flex-col gap-3">
            {tool.howItWorks.map((step, index) => (
              <li key={step} className="flex gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface font-mono text-2xs text-ink-soft tabular shadow-lift"
                >
                  {index + 1}
                </span>
                <span className="text-[15px] leading-relaxed text-ink-soft">{step}</span>
              </li>
            ))}
          </ol>

          <h2 className="mt-12 text-xl font-semibold tracking-tight text-ink">{s.questions}</h2>
          <div className="mt-4">
            <Faq items={tool.faq} />
          </div>

          <p className="mt-8 flex max-w-[68ch] items-start gap-2.5 rounded-lg border border-line bg-sunken/60 px-4 py-3 text-[13px] leading-relaxed text-ink-soft">
            <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent-text" />
            <span>
              <span>
                {`${tool.flags.network ? s.privacyNetwork : s.everythingYouEnterHere} ${tool.flags.persists ? `${s.privacyPersists} ` : ''}`}
              </span>
              <Link href="/privacy/" className="text-accent-text underline underline-offset-2">
                {s.howPrivacyWorksHere}
              </Link>
              <span>.</span>
            </span>
          </p>
        </article>

        <aside aria-labelledby="related-heading" className="min-w-0">
          <h2 id="related-heading" className="label-caps mb-3">
            {s.relatedTools}
          </h2>
          {related.length > 0 ? (
            <ToolList
              tools={related}
              columns={2}
              showCategory
              carriesTitles={false}
              className="sm:grid-cols-2 lg:grid-cols-1"
            />
          ) : null}
          <Link
            href={`/${category}/`}
            className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline"
          >
            <span>{s.allInCategory(categoryMeta.name)}</span>
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </Link>
        </aside>
      </div>

      <JsonLd data={structuredData(tool)} />
      <VisitRecorder id={id} title={tool.title} />
    </div>
  );
}
