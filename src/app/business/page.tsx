import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('business');

export default function Page() {
  return <CategoryPage id="business" />;
}
