import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { licenseReport } from '@/generated/licenses';
import { formatBytes, pluralize } from '@/lib/format';
import { siteConfig } from '@/site.config';
import type {
  BundledComponent,
  BundledNotice,
  EngineComponent,
  EngineNotice,
  EnginePackage,
  LgplNotice,
  NoticeLink,
  PackageNotice,
  SourceReference,
} from '@/site/licenses';
import { JsonLd } from '@/site/JsonLd';
import { PageHeader } from '@/site/PageHeader';
import { staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';

/*
 * A server component on purpose. Everything on this page comes from
 * src/generated/licenses.ts, which scripts/generate-licenses.mjs rebuilds from
 * the installed dependencies before every build. The license texts are plain
 * files this page links to, so no other page and no script bundle carries them.
 *
 * Two things keep its cost to itself. It uses only utility classes that other
 * pages already use, so the shared stylesheet does not grow; and the long
 * lists put their styling on the list, not on each of several hundred items.
 */

export const metadata: Metadata = staticPageMetadata('licenses');

const LINK = 'text-accent-text underline';
const NAME = 'font-semibold text-ink';
const SECTION_TITLE = 'text-lg font-semibold tracking-tight text-ink';
const LEAD = 'mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-soft';
/** Hairline-ruled cells, as in the tool lists. */
const CELLS =
  'grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-line text-[13px] leading-relaxed text-ink-soft';
const CELL = 'min-w-0 break-words bg-surface px-4 py-3';

function links(items: readonly NoticeLink[]): ReactNode[] {
  return items.flatMap((item, index) => [
    index > 0 ? ', ' : '',
    <a key={item.href} href={item.href} className={LINK}>
      {item.label}
    </a>,
  ]);
}

function Source({ source, sentence }: { source: SourceReference; sentence?: boolean }) {
  return (
    <>
      <a href={source.href} rel="noopener noreferrer" className={LINK}>
        {source.label}
      </a>
      {sentence
        ? `. ${source.basis} Commit `
        : `${source.basis ? ` (${source.basis})` : ''}, commit `}
      <span className="font-mono break-words">{source.commit}</span>
    </>
  );
}

/** Stated in words, so that nothing depends on color or position alone. */
function Copyleft() {
  return (
    <>
      {' '}
      <span className="label-caps rounded-sm border border-line-strong px-1.5">Copyleft</span>
    </>
  );
}

function EnginePackageCell({ pkg }: { pkg: EnginePackage }) {
  return (
    <li className={CELL}>
      <span className={NAME}>{pkg.name}</span> <span className="font-mono">{pkg.version}</span>
      {` · ${pkg.license}`}
      <div>
        The {pkg.role}, served from <span className="font-mono">{pkg.folder}</span>
      </div>
      <div className="mt-1">Beside the files: {links(pkg.texts)}</div>
      <div className="mt-1">
        Source: <Source source={pkg.source} sentence />
      </div>
      {pkg.build ? (
        <div className="mt-1">
          Built with <span className="font-mono">{pkg.build.command}</span>, using{' '}
          {links(pkg.build.files)} at that commit
        </div>
      ) : null}
      {pkg.note ? <div className="mt-1">{pkg.note}</div> : null}
    </li>
  );
}

function EngineComponentCell({ component }: { component: EngineComponent }) {
  return (
    <li className={CELL}>
      <span className={NAME}>{component.name}</span>{' '}
      <span className="font-mono">{component.version}</span>
      {component.copyleft ? <Copyleft /> : null}
      <div>{component.license}</div>
      {component.source ? (
        <div className="mt-1">
          Source: <Source source={component.source} />
        </div>
      ) : null}
      <div className="mt-1">License text: {links(component.texts)}</div>
      {component.note ? <div className="mt-1">{component.note}</div> : null}
    </li>
  );
}

function Engine({ engine }: { engine: EngineNotice }) {
  return (
    <section aria-labelledby={`engine-${engine.id}`} className="mt-10">
      <h3 id={`engine-${engine.id}`} className="text-base font-semibold text-ink">
        {engine.title}
      </h3>
      <p className={LEAD}>{engine.summary}</p>

      <h4 className="label-caps mt-4 mb-2">Files served</h4>
      {/* One row when there are three, so no cell is left empty. */}
      <ul className={`${CELLS} ${engine.packages.length > 2 ? 'lg:grid-cols-3' : ''}`}>
        {engine.packages.map((pkg) => (
          <EnginePackageCell key={pkg.name} pkg={pkg} />
        ))}
      </ul>

      {engine.toolchain || engine.options || engine.buildNote ? (
        <div className="mt-3 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
          {engine.toolchain ? <p>Toolchain: {engine.toolchain}.</p> : null}
          {engine.options ? (
            <p className="mt-1">
              Configured with{' '}
              <span className="font-mono break-words">{engine.options.join(' ')}</span>
            </p>
          ) : null}
          {engine.buildNote ? <p className="mt-1">{engine.buildNote}</p> : null}
        </div>
      ) : null}

      <h4 className="label-caps mt-4 mb-2">What is inside it ({engine.components.length})</h4>
      <ul className={`${CELLS} sm:grid-cols-2 lg:grid-cols-3`}>
        {engine.components.map((component) => (
          <EngineComponentCell key={component.name} component={component} />
        ))}
      </ul>
    </section>
  );
}

/**
 * An engine with LGPL libraries in it. Everything the LGPL asks a site to say
 * when it conveys a library this way is here: that the library is used and is
 * under the LGPL, its notice, the licence texts, where the source is, and that
 * the file is the unmodified library, loaded at run time, so it can be replaced.
 */
function Lgpl({ notice }: { notice: LgplNotice }) {
  return (
    <section aria-labelledby={`lgpl-${notice.id}`} className="mt-6">
      <h3 id={`lgpl-${notice.id}`} className="text-base font-semibold text-ink">
        {notice.libraries.map((library) => library.name).join(' and ')}
      </h3>
      <p className={LEAD}>In {notice.title}.</p>
      <ul className={`${CELLS} mt-3 sm:grid-cols-2`}>
        {notice.libraries.map((library) => (
          <li key={library.name} className={CELL}>
            <span className={NAME}>{library.name}</span>{' '}
            <span className="font-mono">{library.version}</span>
            <Copyleft />
            <div>{library.license}</div>
            {library.copyright.map((entry) => (
              <div key={entry.notice} className="mt-1">
                {entry.notice} (as stated in{' '}
                <a href={entry.href} rel="noopener noreferrer" className={LINK}>
                  {entry.label}
                </a>
                )
              </div>
            ))}
            <div className="mt-1">
              Source code: <Source source={library.source} />
            </div>
            <div className="mt-1">License texts: {links(library.texts)}</div>
          </li>
        ))}
      </ul>
      <div className="mt-3 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
        <p>
          Served as{' '}
          {notice.files.flatMap((file, index) => [
            index > 0 ? ' and ' : '',
            <span key={file.href} className="font-mono">
              {file.label}
            </span>,
            ` (${formatBytes(file.bytes)}, SHA-256 `,
            <span key={`${file.href}-sha`} className="font-mono break-all">
              {file.sha256}
            </span>,
            ')',
          ])}
          {notice.files.length === 1 ? ', exactly as ' : ', each exactly as '}
          {notice.build.basis} publishes it. Built from <Source source={notice.build} />; the{' '}
          <a href={notice.sourceRecord.href} className={LINK}>
            source record
          </a>{' '}
          beside the files names the build files, the command and everything compiled in.
        </p>
        <p className="mt-1">Condition: {notice.condition}</p>
      </div>
    </section>
  );
}

function PackageCell({ pkg }: { pkg: PackageNotice }) {
  return (
    <li className={CELL}>
      <a href={pkg.notice} className={`${LINK} font-semibold break-words`}>
        {pkg.name}
      </a>{' '}
      <span className="font-mono">{pkg.version}</span>
      {pkg.copyleft ? <Copyleft /> : null}
      <div>
        {pkg.license}
        {pkg.declared ? ` (declared as ${pkg.declared})` : null}
      </div>
      {pkg.credit ? <div className="break-words text-ink-faint">{pkg.credit}</div> : null}
      {pkg.note ? <div className="mt-1">{pkg.note}</div> : null}
    </li>
  );
}

function BundledCell({ component }: { component: BundledComponent }) {
  return (
    <li className={CELL}>
      <a href={component.notice} className={`${LINK} font-semibold break-words`}>
        {component.name}
      </a>{' '}
      <span className="font-mono break-words">{component.version}</span>
      <div>{component.license}</div>
      {component.credit ? (
        <div className="break-words text-ink-faint">{component.credit}</div>
      ) : null}
      <div className="mt-1">{component.note}</div>
      {component.source ? (
        <div className="mt-1">
          Source: <Source source={component.source} />
        </div>
      ) : null}
    </li>
  );
}

function Bundled({ group }: { group: BundledNotice }) {
  return (
    <section aria-labelledby={`bundled-${group.id}`} className="mt-14">
      <h2 id={`bundled-${group.id}`} className={SECTION_TITLE}>
        {group.title} ({group.components.length})
      </h2>
      <p className={LEAD}>
        {group.summary} The copies are those inside {group.carrier.name}{' '}
        <span className="font-mono">{group.carrier.version}</span>. Each name opens its license
        text.
      </p>
      <ul className={`${CELLS} mt-3 sm:grid-cols-2 lg:grid-cols-3`}>
        {group.components.map((component) => (
          <BundledCell key={component.name} component={component} />
        ))}
      </ul>
    </section>
  );
}

export default function LicensesPage() {
  const { packages, engines, lgpl, bundled, counts, fontsAndIcons, allNotices, manifest } =
    licenseReport;
  const direct = packages.filter((pkg) => pkg.direct).length;
  const featured = fontsAndIcons.flatMap((entry) => {
    const pkg = packages.find((candidate) => candidate.name === entry.name);
    return pkg ? [{ ...entry, pkg }] : [];
  });

  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow="Credits" title="Open-source licenses">
        {siteConfig.name} is built on open-source software. This page names every third-party
        component that can reach your browser, with its exact version, its license and the full
        license text.
      </PageHeader>

      <div className="prose-site">
        <h2>How this list is made</h2>
        <p>
          It is generated each time the site is built, from the packages that are actually
          installed, so it describes this build and no other. It covers{' '}
          {pluralize(packages.length, 'package')} ({direct} that the site uses directly and
          everything they bring with them), {pluralize(engines.length, 'engine')} served as separate
          files, the copies of other projects that Next.js puts into the site&rsquo;s scripts, and
          the fonts and icons.
        </p>
        <p>
          A package is listed if any part of the site could load it. That includes libraries kept
          ready for tools that are not built yet, and packages with parts that only run while the
          site is being built.
        </p>
        <ul>
          <li>
            <a href={allNotices.href}>Every package notice in one file</a> (
            {formatBytes(allNotices.bytes)})
          </li>
          <li>
            <a href={manifest.href}>
              Checksums of the {manifest.files} files served under /vendor/
            </a>
            , so anyone can compare them with the published packages
          </li>
        </ul>
      </div>

      <section aria-labelledby="license-counts" className="mt-10">
        <h2 id="license-counts" className={SECTION_TITLE}>
          Licenses in use
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2 text-[13px] text-ink-soft">
          {counts.map((row) => (
            <li key={row.license} className="rounded-md border border-line bg-surface px-2.5 py-1">
              {row.license} <span className="font-mono text-ink">{row.packages}</span>
            </li>
          ))}
        </ul>
      </section>

      {lgpl.length > 0 ? (
        <section aria-labelledby="lgpl" className="mt-14">
          <h2 id="lgpl" className={SECTION_TITLE}>
            Libraries under the GNU LGPL
          </h2>
          <div className={LEAD}>
            <p>
              {siteConfig.name} uses {lgpl.length === 1 ? 'one engine' : `${lgpl.length} engines`}{' '}
              with libraries under the GNU Lesser General Public License (LGPL) in them. Each
              library is served from this site as its own file, exactly as its package publishes it,
              and the site&rsquo;s code loads that file by its address when a tool first needs it,
              in a Web Worker. None of a library&rsquo;s code is part of the site&rsquo;s own
              scripts: every build checks this and fails if it finds any.
            </p>
            <p className="mt-2">
              Because the library is a separate file loaded at run time, it can be replaced: any
              build of it that keeps the same interface works when served at that address in its
              place, for example through the local overrides of your browser&rsquo;s developer
              tools. Nothing on this site restricts you from changing or replacing these libraries,
              or from reverse engineering the site&rsquo;s code to debug such changes. Each
              library&rsquo;s source code is at the repository and tag listed with it, and the
              license texts, including the GNU General Public License that version 3 of the LGPL
              builds on, are served beside the files.
            </p>
          </div>
          {lgpl.map((notice) => (
            <Lgpl key={notice.id} notice={notice} />
          ))}
        </section>
      ) : null}

      <section aria-labelledby="engines" className="mt-14">
        <h2 id="engines" className={SECTION_TITLE}>
          Engines served as separate files
        </h2>
        <p className={LEAD}>
          The heaviest work is done by programs that are not part of the site&rsquo;s own scripts.
          Each is downloaded from this site&rsquo;s address the first time a tool needs it and runs
          in a Web Worker. Its folder holds its license text and a source record that identifies the
          exact code it was built from.
        </p>
        {engines.map((engine) => (
          <Engine key={engine.id} engine={engine} />
        ))}
      </section>

      {bundled.map((group) => (
        <Bundled key={group.id} group={group} />
      ))}

      <section aria-labelledby="fonts-and-icons" className="mt-14">
        <h2 id="fonts-and-icons" className={SECTION_TITLE}>
          Fonts and icons
        </h2>
        <ul className={`${CELLS} mt-3 sm:grid-cols-2`}>
          {featured.map(({ pkg, summary }) => (
            <li key={pkg.name} className={CELL}>
              <span className={NAME}>{pkg.name}</span>{' '}
              <span className="font-mono">{pkg.version}</span>
              {` · ${pkg.license}`}
              <div>{summary}</div>
              {pkg.credit ? <div className="text-ink-faint">{pkg.credit}</div> : null}
              <div className="mt-1">
                <a href={pkg.notice} className={LINK}>
                  Full license text for {pkg.name}
                </a>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="packages" className="mt-14">
        <h2 id="packages" className={SECTION_TITLE}>
          Packages ({packages.length})
        </h2>
        <p className={LEAD}>
          Each name opens that package&rsquo;s own license and notice files, copied unchanged from
          the version listed.
        </p>
        <ul className={`${CELLS} mt-3 sm:grid-cols-2 lg:grid-cols-3`}>
          {packages.map((pkg) => (
            <PackageCell key={`${pkg.name}@${pkg.version}`} pkg={pkg} />
          ))}
        </ul>
      </section>
      <JsonLd data={staticPageBreadcrumb('licenses')} />
    </div>
  );
}
