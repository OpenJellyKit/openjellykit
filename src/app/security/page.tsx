import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('security');

export default function Page() {
  return <CategoryPage id="security" />;
}
