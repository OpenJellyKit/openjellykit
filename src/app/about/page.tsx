import type { Metadata } from 'next';
import { categories } from '@/content/categories';
import { absoluteUrl, siteConfig } from '@/site.config';
import {
  breadcrumbSchema,
  JsonLd,
  ORGANIZATION_ID,
  organizationSchema,
  WEBSITE_ID,
} from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { PageHeader } from '@/site/PageHeader';
import { toolCount } from '@/site/registry';
import { staticPageMetadata, staticPages } from '@/site/static-pages';

const TOTAL_TOOLS = toolCount();

export const metadata: Metadata = staticPageMetadata('about');

export default function AboutPage() {
  const url = absoluteUrl('/about/');

  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="About" title={`What ${siteConfig.name} is`}>
        A workbench of {TOTAL_TOOLS} free, focused browser tools across {categories.length}{' '}
        categories, built to stay open in a tab all day with zero uploads and no ads.
      </PageHeader>

      <div className="prose-site">
        <h2>Why it exists</h2>
        <p>
          Most quick jobs on a computer are tiny: join two PDFs, shrink a photo, check a token, tidy
          some JSON. The usual answer is a website that takes your file, sends it to a server you
          know nothing about, and hands back a result. That trade is rarely necessary. Browsers are
          capable enough to do this work themselves.
        </p>
        <p>
          {siteConfig.name} does each of those jobs locally. The page delivers the program; your
          device does the processing; the result never leaves it. You can browse the{' '}
          <Link href="/tools/">complete directory of all {TOTAL_TOOLS} tools</Link> at any time.
        </p>

        <h2>Principles</h2>
        <ul>
          <li>
            <strong>Local first.</strong> If a tool cannot run entirely in the browser, it does not
            belong here.
          </li>
          <li>
            <strong>One job each.</strong> Every tool does a single thing and gets out of the way.
            Related tools are one click apart.
          </li>
          <li>
            <strong>Fast to reach.</strong> Press <code>/</code> or <code>Ctrl K</code> anywhere to
            search. Star what you use often. In a tool, <code>Ctrl Enter</code> runs it and{' '}
            <code>Ctrl S</code> saves the result wherever the Run and Save buttons name those keys
            when you point at them (<code>⌘</code> in place of <code>Ctrl</code> on a Mac).
          </li>
          <li>
            <strong>Usable by everyone.</strong> Full keyboard operation, screen reader support,
            readable contrast in light and dark themes, and respect for reduced-motion settings.
          </li>
          <li>
            <strong>Nothing to buy into.</strong> No account, no ads, no install, and no artificial
            limits.
          </li>
        </ul>

        <h2>How heavier tools work</h2>
        <p>
          Some jobs, such as reading text from an image or locking a PDF with a password, need a
          substantial engine. Those engines are compiled to WebAssembly and downloaded from this
          site the first time you run a tool that needs one, then kept in your browser, so the tool
          also works offline from then on. Tools that do this say so at the top of the page.
        </p>

        <h2>Limits worth knowing</h2>
        <p>
          Because the work happens on your device, speed and maximum file size depend on your
          hardware and on how much memory your browser allows a tab. Very large videos or scans with
          hundreds of pages may be slow on a phone and comfortable on a laptop.
        </p>

        <h2>Privacy you can check</h2>
        <p>
          There are zero ads, zero sponsors, zero cookies and zero third-party trackers, and your
          files never leave your device.{' '}
          {siteConfig.analytics && process.env.NEXT_PUBLIC_ERROR_REPORTS === 'true' ? (
            <>
              The site counts page views without cookies through its host&rsquo;s first-party web
              analytics and sends a short report to its own address when a page breaks; the{' '}
              <Link href="/privacy/">privacy page</Link> lists every field.
            </>
          ) : siteConfig.analytics ? (
            <>
              The site counts page views without cookies through its host&rsquo;s first-party web
              analytics and does not send error reports; the{' '}
              <Link href="/privacy/">privacy page</Link> lists every field.
            </>
          ) : process.env.NEXT_PUBLIC_ERROR_REPORTS === 'true' ? (
            <>
              This copy of the site does not count page views and sends a short report to its own
              address only when a page breaks; the <Link href="/privacy/">privacy page</Link> lists
              every field.
            </>
          ) : (
            <>
              This copy of the site does not count page views and does not send error reports; see
              the <Link href="/privacy/">privacy page</Link> for details.
            </>
          )}{' '}
          A strict content security policy makes your browser refuse any request to another site,
          and you can <Link href="/verify/">test that yourself</Link>.
        </p>

        <h2>Who maintains {siteConfig.domainName}</h2>
        <p>
          {siteConfig.domainName} is built and maintained by the {siteConfig.teamName} as an
          independent, privacy-first browser toolbox.{' '}
          {siteConfig.repoUrl ? (
            <>
              Its source code is published under the MIT License on{' '}
              <a href={siteConfig.repoUrl} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
              .{' '}
            </>
          ) : null}
          For the details of what is and is not stored, read the{' '}
          <Link href="/privacy/">privacy page</Link> or review the{' '}
          <Link href="/licenses/">open-source licenses</Link>.
        </p>
        {siteConfig.namesake ? (
          <p id="not-affiliated">
            Looking for{' '}
            <a href={siteConfig.namesake.url} target="_blank" rel="noopener noreferrer">
              {siteConfig.namesake.domain}
            </a>
            ? That is the original viral {siteConfig.namesake.name} created by{' '}
            {siteConfig.namesake.creator}. {siteConfig.domainName} is an independent project and is
            not affiliated with {siteConfig.namesake.domain}.
          </p>
        ) : null}
      </div>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationSchema(),
            {
              '@type': 'AboutPage',
              '@id': `${url}#webpage`,
              name: `About ${siteConfig.domainName}`,
              description: staticPages.about.description,
              url,
              inLanguage: siteConfig.locale,
              isPartOf: { '@id': WEBSITE_ID },
              publisher: { '@id': ORGANIZATION_ID },
              mainEntity: { '@id': ORGANIZATION_ID },
            },
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'About', path: '/about/' },
            ]),
          ],
        }}
      />
    </div>
  );
}
