import type { Metadata } from 'next';
import { categoryHues } from '@/content/categories';
import { JsonLd } from '@/site/JsonLd';
import { PageHeader } from '@/site/PageHeader';
import { PinnedList } from '@/site/PinnedList';
import { staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';
import { s } from '@/strings/site/pages';

export const metadata: Metadata = staticPageMetadata('favorites');

export default function FavoritesPage() {
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader eyebrow={s.yourTools} title={s.favorites}>
        {s.toolsYouHaveStarred}
      </PageHeader>
      <PinnedList kind="favorites" hues={categoryHues} />
      <JsonLd data={staticPageBreadcrumb('favorites')} />
    </div>
  );
}
