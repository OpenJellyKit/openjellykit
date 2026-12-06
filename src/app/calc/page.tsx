import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('calc');

export default function Page() {
  return <CategoryPage id="calc" />;
}
