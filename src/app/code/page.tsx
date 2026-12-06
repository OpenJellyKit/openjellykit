import { CategoryPage, categoryMetadata } from '@/site/CategoryPage';

export const metadata = categoryMetadata('code');

export default function Page() {
  return <CategoryPage id="code" />;
}
