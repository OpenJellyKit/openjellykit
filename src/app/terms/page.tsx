import type { Metadata } from 'next';
import { siteConfig } from '@/site.config';
import { JsonLd } from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { PageHeader } from '@/site/PageHeader';
import { contactEmail, staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';

export const metadata: Metadata = staticPageMetadata('terms');

/** Change this date whenever the text below changes. */
const LAST_UPDATED = { iso: '2026-12-06', text: '6 December 2026' };

/*
 * Every statement here describes what the site's code does (see /privacy/ and /methodology/
 * for the detail). Any legal entity or governing-law clause is for each deployment's operator to
 * add; nothing here invents them.
 */
export default function TermsPage() {
  const email = contactEmail();
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="The rules, in plain words" title="Terms of use">
        {siteConfig.name} is a free collection of tools that run in your browser. These terms are
        short because the arrangement is simple.
      </PageHeader>

      <div className="prose-site">
        <p>
          Last updated <time dateTime={LAST_UPDATED.iso}>{LAST_UPDATED.text}</time>. By using the
          site you accept these terms. If you do not accept them, please do not use it.
        </p>

        <h2>What you get</h2>
        <p>
          Every tool can be used without an account, without payment and without installing
          anything. A tool is a program your browser downloads from this site and runs on your
          device. Once you have opened a page, your browser keeps a copy so it also works offline; a
          tool that uses a large engine keeps the engine after its first run.
        </p>

        <h2>Your files stay yours</h2>
        <p>
          The files and text you give a tool are processed on your own device. They are not uploaded
          to us, we do not receive a copy, and we claim no rights over them or over anything you
          make with the tools. What you create is yours to use as you see fit.
        </p>
        <p>
          You are responsible for having the right to use the material you process, and for what you
          do with the results.
        </p>

        <h2>Provided as is</h2>
        <p>
          The tools are provided as they are and as available, without any warranty, express or
          implied, including warranties of accuracy, fitness for a particular purpose and
          non-infringement. We test the tools carefully (the{' '}
          <Link href="/methodology/">methodology page</Link> explains how), but we cannot promise
          that a tool is free of errors, suits your situation or will always be available.
        </p>
        <p>
          Check results that matter before you rely on them, especially figures for money, health,
          legal or safety decisions, and keep your own copy of any file you cannot afford to lose.
        </p>

        <h2>Limits of our responsibility</h2>
        <p>
          As far as the law allows, we are not liable for any loss or damage that comes from using
          the site or from being unable to use it, including lost data, lost profits and indirect or
          consequential loss. Nothing in these terms limits a responsibility that the law does not
          allow to be limited.
        </p>

        <h2>Acceptable use</h2>
        <p>Use the site lawfully and fairly. In particular, do not:</p>
        <ul>
          <li>use a tool to break the law or to infringe someone else&rsquo;s rights,</li>
          <li>
            try to disrupt the site, overload it, or get around the protections it is served with,
          </li>
          <li>
            misrepresent your relationship with the site, or claim that we endorse something we do
            not.
          </li>
        </ul>

        <h2>Third-party software</h2>
        <p>
          The tools are built with open-source components, each under its own licence. The{' '}
          <Link href="/licenses/">licenses page</Link> lists every one the site ships, with its
          version and the full text of its licence. Those licences govern the components, and
          nothing in these terms takes away a right they give you.
        </p>

        <h2>Privacy</h2>
        <p>
          What the site stores, and what it never sees, is set out on the{' '}
          <Link href="/privacy/">privacy page</Link>. You can check the browser-enforced limits on
          what pages may send on the <Link href="/verify/">verify page</Link>.
        </p>

        <h2>Changes</h2>
        <p>
          Tools may be improved, changed or retired at any time. These terms may change too: the
          date at the top says when they last did, and using the site after a change means you
          accept the new version.
        </p>

        <h2>Questions</h2>
        <p>
          Write to <a href={`mailto:${email}`}>{email}</a>, or see the{' '}
          <Link href="/contact/">contact page</Link> for what to include.
        </p>
      </div>
      <JsonLd data={staticPageBreadcrumb('terms')} />
    </div>
  );
}
