import type { Metadata } from 'next';
import { categoryHues } from '@/content/categories';
import { JsonLd } from '@/site/JsonLd';
import { PageHeader } from '@/site/PageHeader';
import { PinnedList } from '@/site/PinnedList';
import { staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';
import { s } from '@/strings/site/pages';

export const metadata: Metadata = staticPageMetadata('recent');

export default function RecentPage() {
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow={s.yourTools} title={s.recentlyUsed}>
        {s.theLastToolsYou}
      </PageHeader>
      <PinnedList kind="recents" hues={categoryHues} />
      <JsonLd data={staticPageBreadcrumb('recent')} />
    </div>
  );
}
