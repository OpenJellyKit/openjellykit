import ToolHost from '@/generated/hosts/text';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('text');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('text', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="text" params={params} Host={ToolHost} />;
}
