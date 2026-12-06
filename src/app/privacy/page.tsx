import type { Metadata } from 'next';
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
import { staticPageMetadata, staticPages } from '@/site/static-pages';

export const metadata: Metadata = staticPageMetadata('privacy');

/**
 * The page-view part of this section describes exactly what
 * src/site/SiteAnalytics.tsx and src/lib/analytics.ts do. If either changes,
 * change this text with it.
 */
function PageViewCounts() {
  if (!siteConfig.analytics) {
    return (
      <>
        <h2 id="counting">Page-view counts and hosting</h2>
        <p>
          Loading any website involves a request for its pages, which reveals an IP address and
          browser type to whoever hosts it. That is the full extent of it here: which pages were
          requested, never what was done on them.
        </p>
        <p data-analytics="off">
          This copy of the site does not count page views. It contains no analytics script and sends
          nothing else about your visit anywhere.
        </p>
      </>
    );
  }

  return (
    <>
      <h2 id="counting">Page-view counts and hosting</h2>
      <p>
        Loading any website involves a request for its pages, which reveals an IP address and
        browser type to whoever hosts it. This site also records cookieless, aggregated page-view
        counts from its own address so we can see which tools are used. No cookies are set, no
        cross-site tracking takes place, and nothing you enter or process inside a tool is ever
        included.
      </p>
      <p data-analytics="on">
        The counter is the web analytics service of the company that hosts the site. It sees that a
        page was opened. It does not see anything you do on it.
      </p>
      <p>
        When you open a page, your browser sends one small request to this site&rsquo;s own address
        (<code>/_vercel/insights/view</code>). This is everything in it:
      </p>
      <ul>
        <li>
          the address of the page, cut off before any <code>?</code> or <code>#</code>: for example{' '}
          <code>/calc/unit-converter/</code>, never the values in a shared link,
        </li>
        <li>
          the kind of page it is, such as <code>/pdf/[slug]/</code>,
        </li>
        <li>
          the website you came from, if you followed a link from another site: its name only, such
          as <code>https://www.example.org/</code>, never the page you were on there (first page of
          a visit only),
        </li>
        <li>the name and version of the counting script.</li>
      </ul>
      <p>
        From the request itself, the host also works out an approximate location (country, region
        and city, from the IP address) and your browser, operating system and device type. The host
        states in its own privacy terms that the figures are stored without being tied to an IP
        address, and that it tells one visitor from another only by a hash of the request that is
        discarded after 24 hours. We see totals: pages, countries, browsers, referring sites.
      </p>
      <p>
        <strong>Never sent:</strong> your files, anything you type or paste, results, option values,
        what you search for on this site, the part of an address after <code>?</code> or{' '}
        <code>#</code>, which page of another website you came from, clicks, scrolling, or how long
        you stay. The counter records page views and nothing else.
      </p>
      <p>
        You can switch it off for this browser in <Link href="/settings/">Settings</Link>. A content
        blocker that blocks <code>/_vercel/insights/</code> has the same effect. The site works
        identically either way, and nothing is counted while you are offline.
      </p>
    </>
  );
}

/** Inlined at build time: see `errorReportsFlag` in scripts/lib/error-reports.mjs. */
const errorReportsOn = process.env.NEXT_PUBLIC_ERROR_REPORTS === 'true';

/**
 * Describes exactly what src/site/error-reporter.ts sends, after
 * `scrubEvent` and its message gate, `ALLOWED_MESSAGES`
 * (src/lib/error-reports.ts), and when the boot script lets it
 * (src/site/error-reports-boot-script.ts). e2e/error-reports.spec.ts holds
 * each statement to what a real report contains. If any of them changes,
 * change this text with it.
 */
function ErrorReports() {
  if (!errorReportsOn) {
    return (
      <>
        <h2 id="error-reports">Error reports</h2>
        <p data-error-reports="off">
          This copy of the site does not send error reports. It contains no error-reporting code.
        </p>
      </>
    );
  }

  return (
    <>
      <h2 id="error-reports">Error reports</h2>
      <p>
        When something on a page breaks in a way the site did not expect, your browser sends a short
        technical report so that the problem can be found and fixed. A page on which nothing goes
        wrong sends nothing: the code that sends reports is not even downloaded until an error has
        happened.
      </p>
      <p data-error-reports="on">
        A report is posted to this site&rsquo;s own address (<code>/_reports/errors/</code>), which
        passes it on to an error-reporting service that keeps it for us. This is everything in it:
      </p>
      <ul>
        <li>
          the kind of error, such as <code>TypeError</code>, and its text only when that text
          matches a fixed list of browser error templates that cannot carry any text or numbers you
          typed, such as <code>x is not a function</code>. Any other text is replaced by{' '}
          <code>[message withheld]</code> and the report is marked as withheld, so all it says about
          the error is its kind and where it happened,
        </li>
        <li>
          where in the site&rsquo;s own code it happened: the addresses of the site&rsquo;s scripts,
          with line and column numbers,
        </li>
        <li>
          the address of the page, cut off before any <code>?</code> or <code>#</code>: for example{' '}
          <code>/calc/unit-converter/</code>,
        </li>
        <li>
          which tool was open, such as <code>calc/unit-converter</code>,
        </li>
        <li>
          when it happened, and a random number that tells one report from another (it is made anew
          for each report and says nothing about you),
        </li>
        <li>the version of the site, and the name and version of the reporting code.</li>
      </ul>
      <p>
        The service also reads your browser, operating system and device type from the request
        itself, as any website can. Like any request, this one reveals an IP address to the host
        that passes it on; the report itself contains no IP address and no identifier for you, and
        it asks the service not to record one.
      </p>
      <p>
        <strong>Never sent:</strong> your files, anything you type or paste, results, option values,
        the part of an address after <code>?</code> or <code>#</code>, what you clicked or did
        before the error, cookies, or anything stored in this browser. Errors the site expects, such
        as a file it cannot read, are explained to you on the page and never reported, and neither
        are errors from browser extensions or other sites. At most five reports leave one page load,
        the same error is sent only once, and nothing is sent while you are offline or saved to be
        sent later.
      </p>
      <p>
        You can switch error reports off for this browser in <Link href="/settings/">Settings</Link>
        . Then nothing is recorded and the reporting code is never downloaded. The site works
        identically either way.
      </p>
    </>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="Plain answers" title="Privacy">
        The short version: {siteConfig.name} has no way to receive what you put into it.
      </PageHeader>

      <div className="prose-site">
        <p>
          <strong>
            Zero ads, zero sponsors, zero cookies, zero third-party trackers, and your files never
            leave your device.
          </strong>
          {siteConfig.analytics
            ? ' The site does count page views, without cookies, through its host’s first-party web analytics'
            : ''}
          {siteConfig.analytics && errorReportsOn ? ', and it' : errorReportsOn ? ' The site' : ''}
          {errorReportsOn ? ' sends a short report to its own address when a page breaks' : ''}
          {siteConfig.analytics || errorReportsOn ? '. Both are described in full below.' : ''} You
          can <Link href="/verify/">test the browser-enforced policy yourself</Link>.
        </p>

        <h2>Where your data goes</h2>
        <p>
          Nowhere. Every tool on this site is a program that runs inside your browser. When you
          choose a file, the browser reads it from your disk into the memory of this tab. The result
          is created in the same place and handed back to you as a download. There is no upload step
          because there is no server-side processing to upload to.
        </p>
        <p>
          The same goes for text you type or paste: it is transformed on your device and discarded
          when you close or reload the tab.
        </p>

        <h2>What the site stores</h2>
        <p>Only small conveniences, and only in this browser&rsquo;s local storage:</p>
        <ul>
          <li>the tools you marked as favorites,</li>
          <li>the names of tools you opened recently,</li>
          <li>
            your theme and motion preferences
            {siteConfig.analytics ? ', whether you switched page-view counting off' : ''}
            {errorReportsOn ? ', whether you switched error reports off' : ''}, and a few per-tool
            option choices.
          </li>
          <li>
            whether you have seen the note that explains Share (a yes or no, nothing about what you
            shared).
          </li>
        </ul>
        <p>
          The browser also keeps a copy of each page you open, with the code and any engine it uses,
          so that the page works without a connection. Those are copies of this site, not of
          anything you did on it.
        </p>
        <p>
          None of this leaves your device, and none of it includes your files or text. You can
          review and erase it at any time in <Link href="/settings/">Settings</Link>.
        </p>

        <h2>What the site does not do</h2>
        <ul>
          <li>No accounts and no sign-in.</li>
          <li>
            No advertising, no sponsors, no third-party scripts, cross-site tracking pixels or
            fingerprinting.
          </li>
          <li>No cookies.</li>
          <li>
            No requests to any other address. Fonts, code and processing engines
            {siteConfig.analytics ? ', and the page-view counter,' : ''} are all served from this
            site&rsquo;s own address.
          </li>
        </ul>

        <h2>How this is enforced</h2>
        <p>
          A promise is easier to trust when the browser backs it up. Pages are served with a content
          security policy that only permits connections to this site&rsquo;s own origin, so the
          browser itself refuses a request to anyone else&rsquo;s server, even one made by mistake.
          That policy does not cover direct peer-to-peer (WebRTC) connections, so those are kept out
          another way: no tool opens one, and the checks every change to the site must pass refuse a
          tool written to open one in any of the usual ways.
          {errorReportsOn
            ? ' The one address on this site that passes anything on is the one for error reports, and what the site sends there is described below.'
            : ''}
        </p>
        <p>
          You can also check for yourself. Open a tool, then disconnect from the internet and
          reload: it opens and keeps working. Or open your browser&rsquo;s developer tools and watch
          the network tab while you use it.
        </p>

        <h2>Shared links</h2>
        <p>
          Calculators keep their inputs in the part of the address after the <code>#</code> sign so
          that you can bookmark or share a result. Browsers do not send that part of an address to
          any server
          {siteConfig.analytics
            ? ', and the page-view counter removes it before it reports a page'
            : ''}
          . Anyone you give the link to will see the same inputs, so treat such a link the way you
          would treat the numbers themselves.
        </p>

        <PageViewCounts />

        <ErrorReports />
      </div>

      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationSchema(),
            {
              '@type': 'WebPage',
              '@id': `${absoluteUrl('/privacy/')}#webpage`,
              name: `Privacy · ${siteConfig.name}`,
              description: staticPages.privacy.description,
              url: absoluteUrl('/privacy/'),
              inLanguage: siteConfig.locale,
              isPartOf: { '@id': WEBSITE_ID },
              publisher: { '@id': ORGANIZATION_ID },
            },
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Privacy', path: '/privacy/' },
            ]),
          ],
        }}
      />
    </div>
  );
}
