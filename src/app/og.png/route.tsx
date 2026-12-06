import { categories } from '@/content/categories';
import { socialCardResponse } from '@/site/brand-image';
import { toolCount } from '@/site/registry';

export const dynamic = 'force-static';

export function GET() {
  return socialCardResponse({ tools: toolCount(), categories: categories.length });
}
