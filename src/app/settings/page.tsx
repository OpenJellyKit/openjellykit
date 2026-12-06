import type { Metadata } from 'next';
import { JsonLd } from '@/site/JsonLd';
import { PageHeader } from '@/site/PageHeader';
import { SettingsPanel } from '@/site/SettingsPanel';
import { staticPageBreadcrumb, staticPageMetadata } from '@/site/static-pages';
import { s } from '@/strings/site/settings';

export const metadata: Metadata = staticPageMetadata('settings');

export default function SettingsPage() {
  return (
    <div className="mx-auto max-w-[84rem] px-4 pt-8 sm:px-6">
      <PageHeader title={s.settings}>{s.preferencesApplyToThis}</PageHeader>
      <SettingsPanel />
      <JsonLd data={staticPageBreadcrumb('settings')} />
    </div>
  );
}
