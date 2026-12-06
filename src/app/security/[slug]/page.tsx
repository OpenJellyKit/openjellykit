import ToolHost from '@/generated/hosts/security';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('security');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('security', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="security" params={params} Host={ToolHost} />;
}
