import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('image');

export default function Page() {
  return <CategoryPage id="image" />;
}
