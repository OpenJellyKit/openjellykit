import ToolHost from '@/generated/hosts/code';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('code');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('code', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="code" params={params} Host={ToolHost} />;
}
