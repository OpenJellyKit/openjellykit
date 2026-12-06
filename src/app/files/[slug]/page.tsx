import ToolHost from '@/generated/hosts/files';
import { ToolPage, toolMetadata, toolStaticParams, type ToolPageProps } from '@/site/ToolPage';

export const dynamicParams = false;

export function generateStaticParams() {
  return toolStaticParams('files');
}

export function generateMetadata({ params }: ToolPageProps) {
  return toolMetadata('files', params);
}

export default function Page({ params }: ToolPageProps) {
  return <ToolPage category="files" params={params} Host={ToolHost} />;
}
