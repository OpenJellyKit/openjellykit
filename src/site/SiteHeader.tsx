import { categories } from '@/content/categories';
import { siteConfig } from '@/site.config';
import { CategoryNav } from './CategoryNav';
import { OpenFileButton } from './FileEntry';
import { History, Moon, RotateCw, Search, Star, Sun, WifiOff } from './icons';
import { Link } from './Link';
import { Logo } from './Logo';
import { OfflineStatus } from './OfflineStatus';
import { SearchTrigger } from './SearchTrigger';
import { ThemeToggle } from './ThemeControls';
import { s } from '@/strings/site/header';
import { s as offline } from '@/strings/site/offline-status';

const NAV_LINK =
  'flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-ink-soft press hover:bg-sunken hover:text-ink';

export function SiteHeader() {
  return (
    <>
      {/* Named so that it holds still while a page cross-fades beneath it. */}
      <header
        style={{ viewTransitionName: 'site-header' }}
        className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md"
      >
        <div className="mx-auto flex h-14 max-w-[84rem] items-center gap-3 px-3 max-[20rem]:gap-2 sm:px-5">
          <Link
            href="/"
            aria-label={s.home(siteConfig.name)}
            className="mr-1 flex shrink-0 items-center rounded-md py-1 pr-1"
          >
            <Logo />
          </Link>
          <div className="flex min-w-0 flex-1 justify-end sm:justify-center">
            <SearchTrigger
              icon={<Search aria-hidden="true" />}
              label={s.searchLabel}
              placeholder={s.searchPlaceholder}
              ctrl={s.ctrl}
            />
          </div>
          <nav aria-label={s.yourTools} className="flex shrink-0 items-center">
            <OpenFileButton />
            <Link href="/favorites/" className={NAV_LINK}>
              <Star aria-hidden="true" className="size-4" />
              <span className="max-md:sr-only">{s.favorites}</span>
            </Link>
            <Link href="/recent/" className={NAV_LINK}>
              <History aria-hidden="true" className="size-4" />
              <span className="max-md:sr-only">{s.recent}</span>
            </Link>
            <ThemeToggle
              sun={<Sun aria-hidden="true" />}
              moon={<Moon aria-hidden="true" />}
              label={s.switchBetweenLightAndDark}
              title={s.switchTheme}
            />
          </nav>
        </div>
        <OfflineStatus
          staleText={<span>{offline.aNewerVersionOf}</span>}
          reloadLabel={
            <>
              <RotateCw aria-hidden="true" />
              <span>{offline.reloadToUpdate}</span>
            </>
          }
          offlineNotice={
            <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-t border-line bg-warn-soft px-4 py-1.5 text-[13px] text-ink">
              <span className="flex shrink-0 [&>svg]:size-3.5">
                <WifiOff aria-hidden="true" />
              </span>
              <span>{offline.youAreOfflinePages}</span>
              <Link
                href="/offline/"
                className="font-medium text-accent-text underline underline-offset-2"
              >
                {offline.seeWhatIsSaved}
              </Link>
            </p>
          }
        />
      </header>
      <CategoryNav
        label={s.categories}
        items={categories.map((category) => ({
          id: category.id,
          label: category.short,
          hue: category.hue,
        }))}
      />
    </>
  );
}
