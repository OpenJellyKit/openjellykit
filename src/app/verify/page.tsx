import type { Metadata } from 'next';
import { absoluteUrl, siteConfig } from '@/site.config';
import { CspSelfTest } from '@/site/CspSelfTest';
import { CSP_TEST_URL } from '@/site/csp-test';
import {
  breadcrumbSchema,
  JsonLd,
  ORGANIZATION_ID,
  organizationSchema,
  WEBSITE_ID,
} from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { PageHeader } from '@/site/PageHeader';
import { staticPageMetadata, staticPages } from '@/site/static-pages';
import vercelConfig from '../../../vercel.json';

export const metadata: Metadata = staticPageMetadata('verify');

/** Inlined at build time: see `errorReportsFlag` in scripts/lib/error-reports.mjs. */
const errorReportsOn = process.env.NEXT_PUBLIC_ERROR_REPORTS === 'true';

/**
 * The policy the host sends with every page, read from vercel.json at build time so that this
 * page can never quote a policy other than the one in force.
 */
function contentSecurityPolicy(): string[] {
  const value =
    vercelConfig.headers
      .flatMap((rule) => rule.headers)
      .find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
  return value
    .split(';')
    .map((directive) => directive.trim())
    .filter(Boolean);
}

/** What each directive that matters for privacy means, in plain words. */
const EXPLAINED: Record<string, string> = {
  'default-src':
    'Anything not covered by a more specific rule may only come from this site’s own address.',
  'connect-src':
    'Scripts may only send requests (fetch, XMLHttpRequest, WebSocket, beacons) to this site’s own address, or read data the page made itself (blob: and data:). A request to any other server is refused by the browser before it leaves your device.',
  'img-src':
    'Images may only load from this site or from data the page made itself, so a hidden “tracking pixel” on another server cannot be loaded.',
  'script-src':
    'Code may only be loaded from this site. No third-party script, analytics tag or ad network can be added to the page.',
  'form-action': 'A form can only be submitted to this site.',
  'frame-ancestors': 'No other site can put these pages inside a frame.',
};

/*
 * Every statement here must stay true of the production site. In particular, connect-src 'self'
 * does not stop requests to this site's own address: the page-view counter and the error
 * reports both use that, and this page says so rather than claiming the opposite.
 */
export default function VerifyPage() {
  const url = absoluteUrl('/verify/');
  const directives = contentSecurityPolicy();
  const testHost = new URL(CSP_TEST_URL).host;

  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="Don’t take our word for it" title="Verify the privacy claims yourself">
        Your browser enforces a strict content security policy on every page of{' '}
        {siteConfig.domainName}. Here is what it allows, a live test you can run, and how to check
        it in your own developer tools.
      </PageHeader>

      <div className="prose-site">
        <h2>The short version</h2>
        <ul>
          <li>
            <strong>Zero</strong> ads, sponsors, cookies and third-party trackers.
          </li>
          <li>
            <strong>Your files never leave your device.</strong> Every tool runs in this browser
            tab; there is no upload step and no server that processes files.
          </li>
          <li>
            <strong>Third parties are blocked by your browser, not by a promise.</strong> The policy
            below forbids the page from connecting to, loading scripts from, or loading images from
            any other site.
          </li>
          <li>
            {siteConfig.analytics && errorReportsOn ? (
              <>
                <strong>Two first-party requests, disclosed in full.</strong> Cookieless page-view
                counting through Vercel Web Analytics, sent to this site&rsquo;s own address. Short
                error reports, sent to this site&rsquo;s own address only when a page breaks.
                Neither carries your files or anything you type. Both can be switched off in{' '}
                <Link href="/settings/">Settings</Link>.
              </>
            ) : siteConfig.analytics ? (
              <>
                <strong>One optional first-party request, disclosed in full.</strong> Cookieless
                page-view counting through Vercel Web Analytics, sent to this site&rsquo;s own
                address. This copy of the site does not send error reports. Page-view counts never
                carry your files or anything you type, and can be switched off in{' '}
                <Link href="/settings/">Settings</Link>.
              </>
            ) : errorReportsOn ? (
              <>
                <strong>One optional first-party request, disclosed in full.</strong> Short error
                reports, sent to this site&rsquo;s own address only when a page breaks. This copy of
                the site does not count page views. Error reports never carry your files or anything
                you type, and can be switched off in <Link href="/settings/">Settings</Link>.
              </>
            ) : (
              <>
                <strong>Zero background telemetry in this build.</strong> This copy of the site does
                not count page views and does not send error reports.
              </>
            )}
          </li>
        </ul>

        <h2>The policy this site is served with</h2>
        <p>
          Every page arrives with a <code>Content-Security-Policy</code> header. This is it, read
          from the site&rsquo;s own configuration when this page was built:
        </p>
        <pre className="rounded-md border border-line bg-sunken p-4 font-mono text-[13px] leading-relaxed break-all whitespace-pre-wrap text-ink">
          {directives.join(';\n')}
        </pre>
        <p>The rules that matter for privacy:</p>
        <ul>
          {directives
            .map((directive) => directive.split(/\s+/)[0] ?? '')
            .filter((name) => name in EXPLAINED)
            .map((name) => (
              <li key={name}>
                <code>{name}</code>: {EXPLAINED[name]}
              </li>
            ))}
        </ul>

        <h2>What the policy does not stop, and what we send</h2>
        <p>
          <code>connect-src &apos;self&apos;</code> blocks every third-party destination.{' '}
          {siteConfig.analytics && errorReportsOn
            ? 'It does not block requests to this site’s own address, and two features use that:'
            : siteConfig.analytics || errorReportsOn
              ? 'It does not block requests to this site’s own address, and one optional feature uses that alongside loading the site itself:'
              : 'This copy of the site only requests its own pages, code and engines from its own address:'}
        </p>
        <ul>
          {siteConfig.analytics ? (
            <li>
              <strong>Page-view counts</strong> go to <code>/_vercel/insights/</code>. This is the
              host&rsquo;s cookieless web analytics: the address of the page (without anything after{' '}
              <code>?</code> or <code>#</code>), the site you came from, and the counting
              script&rsquo;s version. No cookies, no cross-site identifier.
            </li>
          ) : null}
          {errorReportsOn ? (
            <li>
              <strong>Error reports</strong> go to <code>/_reports/errors/</code> only when
              something on a page breaks unexpectedly. The host passes them on to an error-reporting
              service. A report holds the kind of error and where it happened in the site&rsquo;s
              code, never your files, text or results.
            </li>
          ) : null}
          <li>
            <strong>Pages, code and engines</strong> are downloaded from this site like any website.
            Loading them reveals your IP address and browser type to the host.
          </li>
        </ul>
        <p>
          The <Link href="/privacy/">privacy page</Link> lists every field each request carries.
        </p>

        <h2>Run the test</h2>
        <p>
          This button asks your browser to fetch <code>{CSP_TEST_URL}</code>, an address on another
          site. With the policy in force, the browser refuses before anything is sent, and reports
          which rule stopped it. The test needs no server and sends nothing to {testHost}.
        </p>
        <CspSelfTest />

        <h2>Check it in your browser&rsquo;s developer tools</h2>
        <ol>
          <li>
            Open the developer tools: <code>F12</code>, or <code>Ctrl Shift I</code> (
            <code>⌘ ⌥ I</code> on a Mac), and choose the <strong>Network</strong> tab.
          </li>
          <li>
            Tick <strong>Preserve log</strong>, then reload the page so every request is listed.
          </li>
          <li>
            Open any tool, for example <Link href="/pdf/merge-pdf/">Merge PDF</Link>, and use it on
            a file. Watch the list: every request goes to this site&rsquo;s own domain, and none of
            them carries your file.
          </li>
          <li>
            Look at the <strong>Domain</strong> column (right-click the column headers to add it).
            You will see only this site. Press the test button above and the{' '}
            <strong>Console</strong> tab shows the browser refusing <code>{testHost}</code>.
          </li>
          <li>
            Select the page itself (the first row) and open <strong>Headers</strong> to read the{' '}
            <code>content-security-policy</code> response header quoted above.
          </li>
        </ol>
        <p>
          A simpler check: open a tool, disconnect from the internet, and reload. It still opens and
          works, because nothing it does depends on a server. The{' '}
          <Link href="/methodology/">methodology page</Link> explains how the tools are built and
          tested.
        </p>
        {siteConfig.repoUrl ? (
          <>
            <h2>Read the source</h2>
            <p>
              Every tool, shell, service worker and security header is open source under the MIT
              License. You can inspect the codebase or build your own static copy from{' '}
              <a href={siteConfig.repoUrl} target="_blank" rel="noopener noreferrer">
                the public repository on GitHub
              </a>
              .
            </p>
          </>
        ) : null}
      </div>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationSchema(),
            {
              '@type': 'WebPage',
              '@id': `${url}#webpage`,
              name: staticPages.verify.title,
              description: staticPages.verify.description,
              url,
              inLanguage: siteConfig.locale,
              isPartOf: { '@id': WEBSITE_ID },
              publisher: { '@id': ORGANIZATION_ID },
            },
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: staticPages.verify.name, path: '/verify/' },
            ]),
          ],
        }}
      />
    </div>
  );
}
