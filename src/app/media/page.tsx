import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('media');

export default function Page() {
  return <CategoryPage id="media" />;
}
