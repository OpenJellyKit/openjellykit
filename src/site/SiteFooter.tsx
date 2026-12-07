import { categories } from '@/content/categories';
import { siteConfig } from '@/site.config';
import { GitHubMark, Star } from './icons';
import { Link } from './Link';
import { LogoMark } from './Logo';
import { s } from '@/strings/site/footer';

const LINK = 'text-ink-soft underline-offset-4 hover:text-ink hover:underline';

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line bg-sunken/45">
      <div className="mx-auto grid max-w-[84rem] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)_minmax(0,1fr)]">
        <div className="max-w-sm">
          <div className="flex items-center gap-2">
            <LogoMark className="size-5" />
            <span className="text-sm font-semibold text-ink">{siteConfig.name}</span>
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-ink-faint">
            {s.promise(siteConfig.tagline)}
          </p>
          {siteConfig.repoUrl ? (
            <>
              <p className="mt-3 text-[13px] leading-relaxed text-ink-faint">{s.openSource}</p>
              {/* As tall as a finger needs where there is one: the links around it are text. */}
              <a
                href={siteConfig.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex h-9 press items-center gap-2 rounded-full border border-line-strong bg-surface pr-3.5 pl-3 text-[13px] font-medium text-ink shadow-lift inset-shadow-lit hover:border-accent-line hover:bg-accent-soft max-sm:min-h-11 pointer-coarse:min-h-11"
              >
                <GitHubMark className="size-4 shrink-0" />
                <span>{s.starOnGitHub}</span>
                <Star fill="currentColor" className="size-3.5 shrink-0 text-accent-text" />
                <span className="sr-only">{s.opensInNewTab}</span>
              </a>
            </>
          ) : null}
          {siteConfig.namesake ? (
            <p className="mt-4 text-xs leading-relaxed text-ink-faint">
              {s.independentBefore}{' '}
              <a
                href={siteConfig.namesake.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-ink"
              >
                {siteConfig.namesake.domain}
              </a>
              .
            </p>
          ) : null}
        </div>

        <nav aria-label={s.allCategories}>
          <h2 className="label-caps mb-3">{s.categories}</h2>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-3">
            {categories.map((category) => (
              <li key={category.id}>
                <Link href={`/${category.id}/`} className={LINK}>
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label={s.aboutThisSite}>
          <h2 className="label-caps mb-3">{s.site}</h2>
          <ul className="flex flex-col gap-2 text-[13px]">
            <li>
              <Link href="/tools/" className={LINK}>
                {s.allTools}
              </Link>
            </li>
            <li>
              <Link href="/about/" className={LINK}>
                {s.about}
              </Link>
            </li>
            <li>
              <Link href="/methodology/" className={LINK}>
                {s.methodology}
              </Link>
            </li>
            <li>
              <Link href="/privacy/" className={LINK}>
                {s.privacy}
              </Link>
            </li>
            <li>
              <Link href="/verify/" className={LINK}>
                {s.verify}
              </Link>
            </li>
            <li>
              <Link href="/terms/" className={LINK}>
                {s.terms}
              </Link>
            </li>
            <li>
              <Link href="/contact/" className={LINK}>
                {s.contact}
              </Link>
            </li>
            <li>
              {/* The site's Link prefetches only on hover or touch, so the large
                  data of this page is not downloaded by every page that shows the footer. */}
              <Link href="/licenses/" className={LINK}>
                {s.licenses}
              </Link>
            </li>
            {siteConfig.repoUrl ? (
              <li>
                <a
                  href={siteConfig.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={LINK}
                >
                  {s.sourceCode}
                </a>
              </li>
            ) : null}
            <li>
              <Link href="/settings/" className={LINK}>
                {s.settings}
              </Link>
            </li>
            <li>
              <Link href="/favorites/" className={LINK}>
                {s.favorites}
              </Link>
            </li>
            <li>
              <Link href="/recent/" className={LINK}>
                {s.recentlyUsed}
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
