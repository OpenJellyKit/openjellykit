import ToolHost from '@/generated/hosts/pdf';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('pdf');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('pdf', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="pdf" params={params} Host={ToolHost} />;
}
