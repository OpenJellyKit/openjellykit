import { GeistMono } from 'geist/font/mono';
import { GeistSans } from 'geist/font/sans';
import type { Metadata, Viewport } from 'next';
import { ViewTransition, type ReactNode } from 'react';
import { PAGE_MOVE } from '@/lib/motion';
import { siteConfig } from '@/site.config';
import { BootScript } from '@/site/BootScript';
import { FileEntrySurface } from '@/site/FileEntry';
import { FileLayer } from '@/site/FileLayer';
import { GitHubMark, Search, Star, X } from '@/site/icons';
import { rootMetadata } from '@/site/metadata';
import { PALETTE_LOOK } from '@/site/palette-look';
import { PaletteMount } from '@/site/PaletteMount';
import { SiteFooter } from '@/site/SiteFooter';
import { SiteHeader } from '@/site/SiteHeader';
import { StarPromptMount, ThemeSync } from '@/site/ThemeControls';
import { THEME_COLORS } from '@/site/theme-color';
import { Toaster } from '@/ui/toast';
import './globals.css';
import { s as header } from '@/strings/site/header';
import { s as starPrompt } from '@/strings/site/star-prompt';
import { s as storage } from '@/strings/ui/storage';
import { s } from '@/strings/site/pages';

/*
 * Page-view counting is imported only in builds that have it switched on, so
 * that every other build ships no analytics code at all. The condition is
 * written against process.env directly (not siteConfig.analytics) because the
 * bundler can only drop the import when it sees a compile-time constant here.
 */
const SiteAnalytics =
  process.env.NEXT_PUBLIC_ANALYTICS === 'true'
    ? (await import('@/site/SiteAnalytics')).SiteAnalytics
    : null;

export const metadata: Metadata = rootMetadata;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLORS.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLORS.dark },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The boot script sets data-theme before hydration, hence the suppression.
    <html
      lang={siteConfig.locale}
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <BootScript />
      </head>
      <body>
        <a
          href="#main"
          className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-surface focus-visible:px-3 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:shadow-pop"
        >
          {s.skipToContent}
        </a>
        <SiteHeader />
        {/* Moving between pages: a link marks its navigation as a page move
            (src/site/Link.tsx) and the page cross-fades. Any other update in
            here, such as a tool redrawing itself, is left alone. */}
        <ViewTransition default="none" update={{ [PAGE_MOVE]: PAGE_MOVE, default: 'none' }}>
          <main id="main" tabIndex={-1} className="focus-visible:outline-none">
            {children}
          </main>
        </ViewTransition>
        <SiteFooter />
        <Toaster notSaved={storage.notSaved} />
        {siteConfig.repoUrl ? (
          <StarPromptMount
            repoUrl={siteConfig.repoUrl}
            githubIcon={<GitHubMark aria-hidden="true" />}
            starIcon={<Star aria-hidden="true" />}
            closeIcon={<X aria-hidden="true" />}
            words={{
              regionLabel: starPrompt.regionLabel(siteConfig.name),
              badge: starPrompt.badge,
              title: starPrompt.title(siteConfig.name),
              body: starPrompt.body,
              starOnGitHub: starPrompt.starOnGitHub,
              starTitle: starPrompt.starTitle(siteConfig.name),
              dismiss: starPrompt.dismiss,
            }}
          />
        ) : null}
        <PaletteMount
          searchIcon={<Search aria-hidden="true" />}
          closeIcon={<X aria-hidden="true" />}
          look={PALETTE_LOOK}
          words={{
            label: header.searchLabel,
            placeholder: header.paletteSearchPlaceholder,
            close: header.closeSearch,
            esc: header.esc,
            couldNotLoad: header.searchCouldNotLoad,
          }}
        />
        <FileEntrySurface />
        <FileLayer />
        <ThemeSync />
        {SiteAnalytics ? <SiteAnalytics /> : null}
      </body>
    </html>
  );
}
