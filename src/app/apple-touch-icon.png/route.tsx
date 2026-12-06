import { iconResponse } from '@/site/brand-image';

export const dynamic = 'force-static';

export function GET() {
  return iconResponse(180, { fullBleed: true });
}
