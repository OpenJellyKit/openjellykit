import ToolHost from '@/generated/hosts/business';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('business');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('business', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="business" params={params} Host={ToolHost} />;
}
