import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('pdf');

export default function Page() {
  return <CategoryPage id="pdf" />;
}
