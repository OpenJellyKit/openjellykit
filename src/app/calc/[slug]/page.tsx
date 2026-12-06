import ToolHost from '@/generated/hosts/calc';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('calc');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('calc', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="calc" params={params} Host={ToolHost} />;
}
