import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('text');

export default function Page() {
  return <CategoryPage id="text" />;
}
