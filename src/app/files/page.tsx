import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('files');

export default function Page() {
  return <CategoryPage id="files" />;
}
