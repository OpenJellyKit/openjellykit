import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { categories, categoryHues } from '@/content/categories';
import { categoryExampleIds, popularToolIds } from '@/content/popular';
import { toolPath } from '@/lib/tool-path';
import { absoluteUrl, siteConfig } from '@/site.config';
import { CategoryDot, CategoryMark } from '@/site/CategoryIcon';
import { Faq } from '@/site/Faq';
import { HomeHero } from '@/site/HomeHero';
import {
  ArrowRight,
  ArrowUpRight,
  GitHubMark,
  History,
  MonitorSmartphone,
  ShieldCheck,
  Star,
  WifiOff,
} from '@/site/icons';
import { JsonLd, ORGANIZATION_ID, organizationSchema, WEBSITE_ID } from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { pageMetadata } from '@/site/metadata';
import { HomePins } from '@/site/PinnedTools';
import { exampleTools, getToolById, toolCount, toolsInCategory } from '@/site/registry';
import { ToolList } from '@/site/ToolList';
import { homeFaq, s } from '@/strings/site/pages';
import { s as pinnedStrings } from '@/strings/site/pinned';
import { buttonClass } from '@/ui/Button';

const HOME_TOOL_COUNT = toolCount();
const HOME_TITLE = s.homeTitle(siteConfig.name, siteConfig.tagline);
const HOME_DESCRIPTION = siteConfig.description;
/** The home page's structured data says what the site is and, when a namesake exists, what it is not. */
const HOME_SCHEMA_DESCRIPTION =
  siteConfig.namesake && siteConfig.independenceNote
    ? `${siteConfig.description} ${siteConfig.independenceNote}`
    : siteConfig.description;

export const metadata: Metadata = pageMetadata({
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  path: '/',
  absoluteTitle: true,
});

function Promise3({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3.5">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-accent-line bg-accent-soft text-accent-text inset-shadow-lit [&>svg]:size-[1.125rem]">
        {icon}
      </span>
      <div>
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{children}</p>
      </div>
    </div>
  );
}

/** `owner/name`, as the repository is written wherever it is hosted. */
function repositoryName(repoUrl: string): string {
  return new URL(repoUrl).pathname.replace(/^\/+|\/+$/g, '');
}

const INLINE_LINK =
  'inline-flex min-h-6 items-center gap-1 text-[13px] font-medium text-accent-text hover:underline';

/**
 * The line under the hero that says the whole site can be read: one small key, under the lead
 * and not over the card, so the place to drop a file stays where it was on every screen. Its
 * words never break; on a 320 px phone it is set a size smaller to stay on one line, and on
 * anything narrower still its parts fall to a second line rather than push the page sideways.
 */
function OpenSourceLine({ repoUrl }: { repoUrl: string }) {
  return (
    <p className="mt-5 flex justify-center">
      <a
        href={repoUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="group inline-flex min-h-9 press flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-line-strong bg-surface py-1 pr-3 pl-2.5 text-[13px] font-medium whitespace-nowrap text-ink shadow-lift inset-shadow-lit hover:border-accent-line hover:bg-accent-soft max-[22.5rem]:gap-x-1.5 max-[22.5rem]:text-xs pointer-coarse:min-h-11"
      >
        <GitHubMark className="size-4 shrink-0" />
        <span>{s.heroOpenSourceBefore}</span>
        <span className="rounded-sm border border-line bg-canvas px-1.5 font-mono text-2xs tracking-wide text-ink-soft group-hover:border-accent-line group-hover:bg-surface">
          {s.heroOpenSourceLicense}
        </span>
        <span className="text-ink-soft">{s.heroOpenSourceAfter}</span>
        <ArrowUpRight className="-ml-0.5 size-3.5 shrink-0 text-accent-text" />
        <span className="sr-only">{s.opensInNewTab}</span>
      </a>
    </p>
  );
}

/**
 * The open-source section: what is public and why that matters here on one side, and on the
 * other the repository as a nameplate, with the two things to do with it. Nothing in it is
 * fetched: no star count, no badge, only what the site knows about itself when it is built.
 */
function OpenSource({ repoUrl }: { repoUrl: string }) {
  return (
    <section
      aria-label={s.openSourceHeading}
      className="mt-14 grid grid-cols-1 overflow-hidden rounded-xl border border-line bg-surface shadow-lift md:grid-cols-[minmax(0,1fr)_minmax(0,23rem)]"
    >
      <div className="min-w-0 p-6 sm:p-8">
        <p className="label-caps">{s.openSourceEyebrow}</p>
        <h2 id="open-source-heading" className="mt-2 text-xl font-semibold tracking-tight text-ink">
          {s.openSourceHeading}
        </h2>
        <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
          {s.openSourcePitch(siteConfig.name)}
        </p>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
          {s.openSourceStarInvite}
        </p>
        <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-1">
          <li>
            <Link href="/verify/" className={INLINE_LINK}>
              <span>{s.openSourceVerify}</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </li>
          <li>
            <Link href="/licenses/" className={INLINE_LINK}>
              <span>{s.openSourceLicenses}</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </li>
        </ul>
      </div>
      <div className="flex min-w-0 flex-col justify-center border-t border-line bg-sunken/60 p-6 sm:p-8 md:border-t-0 md:border-l">
        <div className="rounded-lg border border-line-strong bg-surface p-4 shadow-lift inset-shadow-lit">
          <div className="flex items-center gap-3">
            {/* Ink on paper in either theme, so the mark is as crisp as type. */}
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-ink text-surface">
              <GitHubMark className="size-6" />
            </span>
            <div className="min-w-0">
              <p translate="no" className="truncate font-mono text-[13px] font-medium text-ink">
                {repositoryName(repoUrl)}
              </p>
              <p className="mt-0.5 text-xs text-ink-soft">{s.repositoryFacts}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass('primary', 'md', 'flex-1')}
            >
              <Star fill="currentColor" className="-ml-0.5 size-4" />
              <span>{s.starOnGitHub}</span>
              <span className="sr-only">{s.opensInNewTab}</span>
            </a>
            <a
              href={repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass('secondary', 'md', 'flex-1')}
            >
              <span>{s.browseTheCode}</span>
              <ArrowUpRight className="-mr-0.5 size-4 text-ink-soft" />
              <span className="sr-only">{s.opensInNewTab}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Every category with three typical jobs and its size, as a server-rendered table: a
 * visitor (or a search engine) can see the whole site's range in one scan.
 */
function CategoryJobs() {
  return (
    <section aria-label={s.whatYouCanDoHere} className="mt-14">
      <h2 id="jobs-heading" className="text-xl font-semibold tracking-tight text-ink">
        {s.whatYouCanDoHere}
      </h2>
      <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
        {s.everyCategoryAtAGlance}
      </p>
      <div className="mt-4 overflow-hidden rounded-lg border border-line shadow-lift">
        <table className="w-full border-collapse text-left text-[13px] leading-snug">
          <caption className="sr-only">{s.jobsTableCaption}</caption>
          <thead className="bg-sunken text-ink-soft">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-medium sm:px-4">
                {s.columnCategory}
              </th>
              <th scope="col" className="px-3 py-2.5 font-medium sm:px-4">
                {s.columnTypicalJobs}
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium sm:px-4">
                {s.columnTools}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-surface">
            {categories.map((category) => (
              <tr key={category.id} className="align-top shade hover:bg-sunken/50">
                <th scope="row" className="px-3 py-2 font-semibold text-ink sm:px-4">
                  <Link
                    href={`/${category.id}/`}
                    className="inline-flex min-h-6 items-center gap-2 hover:underline"
                  >
                    <CategoryDot id={category.id} />
                    <span>{category.name}</span>
                  </Link>
                </th>
                <td className="px-3 py-2 text-ink-soft sm:px-4">
                  <ul className="flex flex-col gap-x-4 sm:flex-row sm:flex-wrap">
                    {exampleTools(category.id, categoryExampleIds[category.id]).map((tool) => (
                      <li key={tool.slug}>
                        <Link
                          href={toolPath(tool)}
                          className="inline-flex min-h-6 items-center hover:text-ink hover:underline"
                        >
                          {tool.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="px-3 py-2 text-right font-mono text-ink-soft tabular sm:px-4">
                  <span className="inline-flex min-h-6 items-center">
                    {toolsInCategory(category.id).length}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function HomePage() {
  const total = HOME_TOOL_COUNT;
  const popular = popularToolIds
    .map((id) => getToolById(id))
    .filter((tool) => tool !== undefined)
    .slice(0, 12);
  const faq = homeFaq({
    name: siteConfig.name,
    teamName: siteConfig.teamName,
    domainName: siteConfig.domainName,
    namesake: siteConfig.namesake,
    analytics: siteConfig.analytics,
    errorReports: process.env.NEXT_PUBLIC_ERROR_REPORTS === 'true',
    tools: total,
    categories: categories.length,
  });
  const homeUrl = absoluteUrl('/');

  return (
    <>
      <section className="relative overflow-x-clip border-b border-line">
        <div aria-hidden="true" className="bench-grid pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-[52rem] px-4 pt-6 pb-9 sm:px-6 sm:pt-12 sm:pb-14">
          {/* The name line says what the site is; the drop target under it is what to do. */}
          <div className="text-center">
            {/* Set tighter on a phone, where at full spacing its last figure falls to a line of its own. */}
            <p className="label-caps tabular max-sm:tracking-[0.02em]">
              {s.homeStats(total, categories.length)}
            </p>
            <h1 className="mx-auto mt-3 max-w-2xl text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-ink sm:text-[2.625rem]">
              {s.homeHeading(siteConfig.tagline)}
            </h1>
          </div>
          <div className="mt-10 sm:mt-12">
            <HomeHero toolCount={total} />
          </div>
          <p className="mx-auto mt-6 max-w-xl text-center text-[15px] leading-relaxed text-ink-soft sm:text-base">
            {s.homeLead(siteConfig.name, total)}
          </p>
          {siteConfig.repoUrl ? <OpenSourceLine repoUrl={siteConfig.repoUrl} /> : null}
        </div>
      </section>

      {/* Steps back while a file is held over the window: the hero is where it goes. */}
      <div className="mx-auto max-w-[84rem] px-4 pt-10 transition-opacity duration-(--motion-short) sm:px-6 dragging:opacity-40">
        <HomePins
          hues={categoryHues}
          favoritesIcon={<Star aria-hidden="true" />}
          recentIcon={<History aria-hidden="true" />}
          words={{
            yourTools: pinnedStrings.yourTools,
            favorites: pinnedStrings.favorites,
            recent: pinnedStrings.recent,
          }}
        />

        {/*
          The sections are named in words, not by pointing at their headings with
          aria-labelledby: with the file launcher answering in this page, resolving
          that reference crashes the Firefox build the tests run in (the launcher
          names itself the same way, for the same reason). The words are the same.
        */}
        <section aria-label={s.browseByCategory}>
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="categories-heading" className="text-xl font-semibold tracking-tight text-ink">
              {s.browseByCategory}
            </h2>
            <Link
              href="/tools/"
              className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-accent-text hover:underline"
            >
              <span>{s.browseAllTools(total)}</span>
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
          <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line shadow-lift grid-ruled sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {categories.map((category) => {
              const count = toolsInCategory(category.id).length;
              return (
                <li key={category.id} className="flex min-w-0 bg-surface">
                  <Link
                    href={`/${category.id}/`}
                    className="group flex min-w-0 flex-1 items-start gap-3.5 p-4 shade hover:bg-accent-soft focus-visible:-outline-offset-2"
                  >
                    <CategoryMark id={category.id} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-ink">
                          {category.name}
                        </span>
                        <span className="shrink-0 rounded-full border border-line bg-canvas px-1.5 font-mono text-2xs text-ink-soft tabular group-hover:border-accent-line group-hover:bg-surface">
                          {count}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-ink-soft">
                        {category.blurb}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {popular.length > 0 ? (
          <section aria-label={s.popularTools} className="mt-14">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <h2 id="popular-heading" className="text-xl font-semibold tracking-tight text-ink">
                {s.popularTools}
              </h2>
              <p className="text-[13px] text-ink-faint max-sm:hidden touch:hidden">
                <span>{`${s.pressKeyBefore} `}</span>
                <kbd
                  translate="no"
                  className="rounded-sm border border-line-strong bg-surface px-1 text-2xs"
                >
                  /
                </kbd>
                <span>{` ${s.pressKeyAfter}`}</span>
              </p>
            </div>
            <ToolList tools={popular} showCategory />
          </section>
        ) : null}

        <section
          aria-label={s.privateByConstruction(siteConfig.name)}
          className="mt-14 rounded-xl border border-line bg-surface p-6 shadow-lift sm:p-8"
        >
          <h2 id="promise-heading" className="text-xl font-semibold tracking-tight text-ink">
            {s.privateByConstruction(siteConfig.name)}
          </h2>
          <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            {s.thereIsNoServer(siteConfig.name)}
          </p>
          <div className="mt-6 grid gap-6 border-t border-line pt-6 md:grid-cols-3 md:gap-8">
            <Promise3 icon={<ShieldCheck aria-hidden="true" />} title={s.yourFilesStayPut}>
              {s.documentsPhotosAndRecordings}
            </Promise3>
            <Promise3 icon={<WifiOff aria-hidden="true" />} title={s.worksOffline}>
              {s.everyToolYouOpen}
            </Promise3>
            <Promise3 icon={<MonitorSmartphone aria-hidden="true" />} title={s.nothingToSetUp}>
              {s.noAccountNoInstall}
            </Promise3>
          </div>
          <Link
            href="/privacy/"
            className="mt-6 inline-flex items-center gap-1 text-[13px] font-medium text-accent-text hover:underline"
          >
            <span>{s.readHowPrivacyWorksHere}</span>
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </section>

        {siteConfig.repoUrl ? <OpenSource repoUrl={siteConfig.repoUrl} /> : null}

        <CategoryJobs />
        <section aria-label={s.faqHeading(siteConfig.name)} className="mt-14">
          <h2 id="faq-heading" className="text-xl font-semibold tracking-tight text-ink">
            {s.faqHeading(siteConfig.name)}
          </h2>
          <div className="mt-4">
            <Faq items={faq} />
          </div>
        </section>
      </div>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationSchema(),
            {
              '@type': 'WebSite',
              '@id': WEBSITE_ID,
              name: siteConfig.name,
              alternateName: [...siteConfig.alternateNames],
              url: homeUrl,
              description: HOME_SCHEMA_DESCRIPTION,
              inLanguage: siteConfig.locale,
              publisher: { '@id': ORGANIZATION_ID },
              potentialAction: {
                '@type': 'SearchAction',
                target: {
                  '@type': 'EntryPoint',
                  urlTemplate: `${homeUrl}?q={search_term_string}`,
                },
                'query-input': 'required name=search_term_string',
              },
            },
            {
              '@type': 'WebApplication',
              '@id': absoluteUrl('/#app'),
              name: HOME_TITLE,
              url: homeUrl,
              description: HOME_SCHEMA_DESCRIPTION,
              inLanguage: siteConfig.locale,
              applicationCategory: 'UtilitiesApplication',
              operatingSystem: 'Any',
              isAccessibleForFree: true,
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
              featureList: categories.map((category) => `${category.name}: ${category.blurb}`),
              isPartOf: { '@id': WEBSITE_ID },
              publisher: { '@id': ORGANIZATION_ID },
            },
            {
              '@type': 'ItemList',
              name: s.browseByCategory,
              numberOfItems: categories.length,
              itemListElement: categories.map((category, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: category.name,
                description: category.blurb,
                url: absoluteUrl(`/${category.id}/`),
              })),
            },
            {
              '@type': 'FAQPage',
              mainEntity: faq.map((item) => ({
                '@type': 'Question',
                name: item.q,
                acceptedAnswer: { '@type': 'Answer', text: item.a },
              })),
            },
          ],
        }}
      />
    </>
  );
}
