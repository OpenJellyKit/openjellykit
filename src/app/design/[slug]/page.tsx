import ToolHost from '@/generated/hosts/design';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('design');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('design', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="design" params={params} Host={ToolHost} />;
}
