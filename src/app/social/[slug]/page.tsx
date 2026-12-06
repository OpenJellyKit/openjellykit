import ToolHost from '@/generated/hosts/social';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('social');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('social', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="social" params={params} Host={ToolHost} />;
}
