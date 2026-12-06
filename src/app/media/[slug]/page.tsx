import ToolHost from '@/generated/hosts/media';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('media');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('media', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="media" params={params} Host={ToolHost} />;
}
