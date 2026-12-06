import type { Metadata } from 'next';
import { JsonLd } from '@/site/JsonLd';
import { PageHeader } from '@/site/PageHeader';
import { SavedPages } from '@/site/SavedPages';
import { staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';
import { s } from '@/strings/site/offline-page';

export const metadata: Metadata = staticPageMetadata('offline');

/**
 * Lists what is saved for offline use. The service worker also serves this
 * page, at the address that was asked for, when a page that is not saved is
 * opened with no connection (see `handleNavigation` in src/sw/sw.js).
 */
export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow={s.offline} title={s.savedOnThisDevice}>
        {s.everyPageYouOpen}
      </PageHeader>
      <SavedPages />
      <JsonLd data={staticPageBreadcrumb('offline')} />
    </div>
  );
}
