import type { Metadata } from 'next';
import { JsonLd } from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { PageHeader } from '@/site/PageHeader';
import { contactEmail, staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';

export const metadata: Metadata = staticPageMetadata('contact');

/*
 * There is no server, so there is no form: the page gives the address and says what makes a
 * message useful. The address is built from the configured site URL, never written by hand.
 */
export default function ContactPage() {
  const email = contactEmail();
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="Get in touch" title="Contact">
        Email is the way to reach us. There is no account, no form and no support desk, just an
        inbox.
      </PageHeader>

      <div className="prose-site">
        <p className="text-lg">
          <a href={`mailto:${email}`} className="font-semibold break-all">
            {email}
          </a>
        </p>

        <h2>What to write in about</h2>
        <ul>
          <li>
            <strong>A tool that does not work.</strong> Say which tool (its address is enough), what
            you did, what happened instead, and which browser and device you used.
          </li>
          <li>
            <strong>A result you believe is wrong.</strong> Give the input that produces it, the
            answer you expected, and where that answer comes from: a standard, a reference or
            another program.
          </li>
          <li>
            <strong>A licence question.</strong> Every third-party component and its licence is on
            the <Link href="/licenses/">licenses page</Link>; write if something there is missing or
            unclear.
          </li>
          <li>
            <strong>A request.</strong> A tool you would like to see, or an option an existing tool
            is missing.
          </li>
        </ul>

        <h2>Before you send a file</h2>
        <p>
          The tools never send your files anywhere, and an email is the one thing here that does
          leave your device. Please do not attach confidential documents. A small sample that shows
          the problem, or a description of the file, is usually all that is needed.
        </p>

        <h2>What to expect</h2>
        <p>
          This is a small, free site, so there are no tickets and no promised response time. How the
          tools are checked is described on the <Link href="/methodology/">methodology page</Link>.
        </p>
      </div>
      <JsonLd data={staticPageBreadcrumb('contact')} />
    </div>
  );
}
