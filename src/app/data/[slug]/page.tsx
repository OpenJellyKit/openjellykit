import ToolHost from '@/generated/hosts/data';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('data');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('data', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="data" params={params} Host={ToolHost} />;
}
