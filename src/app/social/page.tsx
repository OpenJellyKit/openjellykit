import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('social');

export default function Page() {
  return <CategoryPage id="social" />;
}
