import { iconResponse } from '@/site/brand-image';

export const dynamic = 'force-static';

export function GET() {
  return iconResponse(512, { maskable: true });
}
