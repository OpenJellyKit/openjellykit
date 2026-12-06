import ToolHost from '@/generated/hosts/image';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('image');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('image', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="image" params={params} Host={ToolHost} />;
}
