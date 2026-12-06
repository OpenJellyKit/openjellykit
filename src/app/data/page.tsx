import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('data');

export default function Page() {
  return <CategoryPage id="data" />;
}
