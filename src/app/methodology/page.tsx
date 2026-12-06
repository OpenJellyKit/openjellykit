import type { Metadata } from 'next';
import { categories } from '@/content/categories';
import { JsonLd } from '@/site/JsonLd';
import { Link } from '@/site/Link';
import { PageHeader } from '@/site/PageHeader';
import { toolCount } from '@/site/registry';
import { staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';

export const metadata: Metadata = staticPageMetadata('methodology');

/**
 * Public specifications the tools follow, each one cited because tools on this site read,
 * write or compute what it defines. Kept to standards bodies and specifications: this page
 * names no library, vendor or internal tooling.
 */
const STANDARDS = [
  {
    name: 'ISO 32000-2, the PDF specification',
    href: 'https://www.iso.org/standard/75839.html',
    use: 'the document format the PDF tools read and write',
  },
  {
    name: 'Portable Network Graphics (PNG), W3C',
    href: 'https://www.w3.org/TR/png/',
    use: 'lossless images with transparency, written by the image converters',
  },
  {
    name: 'JPEG, the Joint Photographic Experts Group',
    href: 'https://jpeg.org/jpeg/',
    use: 'the photo format most image tools read and write',
  },
  {
    name: 'RFC 4180, comma-separated values',
    href: 'https://www.rfc-editor.org/rfc/rfc4180',
    use: 'how the data tools quote and split CSV fields',
  },
  {
    name: 'RFC 8259, JSON',
    href: 'https://www.rfc-editor.org/rfc/rfc8259',
    use: 'what the JSON formatters and converters accept as valid',
  },
  {
    name: 'RFC 4648, Base64, Base32 and Base16',
    href: 'https://www.rfc-editor.org/rfc/rfc4648',
    use: 'the encoders and decoders, including the URL-safe alphabet',
  },
  {
    name: 'RFC 9562, universally unique identifiers',
    href: 'https://www.rfc-editor.org/rfc/rfc9562',
    use: 'the layout of version 4 and version 7 UUIDs',
  },
  {
    name: 'FIPS 180-4, the Secure Hash Standard, NIST',
    href: 'https://csrc.nist.gov/pubs/fips/180-4/upd1/final',
    use: 'the SHA-1 and SHA-2 checksums, tested against its published examples',
  },
  {
    name: 'The Unicode Standard',
    href: 'https://www.unicode.org/versions/latest/',
    use: 'how text in every script is counted, split and converted',
  },
  {
    name: 'Web Content Accessibility Guidelines (WCAG) 2.2, W3C',
    href: 'https://www.w3.org/TR/WCAG22/',
    use: 'the contrast ratios the color tools report, and the bar every page is built to',
  },
] as const;

export default function MethodologyPage() {
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="How the tools work" title="Methodology">
        How {toolCount()} tools in {categories.length} categories produce their results, and how we
        check that those results are right.
      </PageHeader>

      <div className="prose-site">
        <h2>The work happens in your browser</h2>
        <p>
          Each tool is a program that your browser downloads from this site and runs on your own
          device. A file you choose is read into the memory of the tab, processed there, and handed
          back as a download; text you type is transformed in the same place. Nothing is sent to a
          server for processing, which is why the tools also work with no connection once a page has
          been opened. The <Link href="/privacy/">privacy page</Link> sets out what that means for
          your data, and the <Link href="/verify/">verify page</Link> lets you test the content
          security policy that enforces it.
        </p>
        <p>
          Audio and video are decoded by your browser itself. A few heavier jobs, such as rendering
          PDF pages and reading text from images, use established open-source engines compiled to
          WebAssembly. They are served from this site like everything else, and each one is credited
          with its licence on the <Link href="/licenses/">licenses page</Link>. A tool that uses a
          large engine works offline after its first run, once your browser has kept the engine.
        </p>

        <h2>Formats and calculations follow public standards</h2>
        <p>
          Where a tool reads or writes a format, it follows the published specification rather than
          the habits of one program, and where it computes a figure, it uses the definition a
          standard gives. These are the main specifications the tools rely on:
        </p>
        <ul>
          {STANDARDS.map((standard) => (
            <li key={standard.href}>
              <a href={standard.href} rel="noopener noreferrer">
                {standard.name}
              </a>
              : {standard.use}.
            </li>
          ))}
        </ul>
        <p>
          Dates and times are worked out with the time-zone rules your browser carries, and several
          calculators show the formula they used next to the answer, so the working can be checked
          by hand.
        </p>

        <h2>How results are checked</h2>
        <p>
          The logic of every tool is kept apart from its page and has its own automated tests, which
          run on every change to the site. They check:
        </p>
        <ul>
          <li>
            answers known in advance: examples published with a standard, such as the test values
            for hash functions, and worked examples computed independently for calculators and
            converters,
          </li>
          <li>the options the tool offers,</li>
          <li>
            the edges: empty input, very large input, unusual characters, and damaged or hostile
            files,
          </li>
          <li>every error message, so a failure is explained in words rather than hidden.</li>
        </ul>
        <p>
          Every page is also opened in each of the three major browser engines, at desktop size and
          at phone size with touch. Each page is scanned for accessibility problems and for content
          that spills sideways, and reloaded with the connection cut to prove it works offline. All
          of these checks run again whenever the site changes.
        </p>

        <h2>What the results depend on</h2>
        <p>
          A tool works with what your browser can do. Some image formats can be read everywhere but
          written only by some browsers, and very large files are limited by the memory a browser
          gives one tab. When a browser lacks something a tool needs, the tool says so instead of
          failing quietly. Where a tool limits the size or number of files, it checks before it
          reads anything and tells you the limit.
        </p>
        <p>
          Found a result you believe is wrong? <Link href="/contact/">Tell us</Link>, with the input
          and the answer you expected.
        </p>
      </div>
      <JsonLd data={staticPageBreadcrumb('methodology')} />
    </div>
  );
}
