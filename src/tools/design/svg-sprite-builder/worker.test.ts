import { describe, expect, it, vi } from 'vitest';
import { defaultValues } from '@/lib/fields';
import type { buildSprite } from './logic';
import meta from './meta';
import { fields } from './options';
import { SAMPLE_ICONS } from './sample';

const exposed = vi.hoisted(() => ({ api: undefined as unknown }));

vi.mock('@/lib/worker', () => ({
  exposeWorker: (api: unknown) => {
    exposed.api = api;
  },
}));

describe('the sprite runs in a worker', () => {
  // svgo is synchronous: hundreds of icons, or one large file, held the page still for seconds.
  it('exposes buildSprite from a worker module and declares it', async () => {
    await import('./sprite.worker');
    const api = exposed.api as { buildSprite: typeof buildSprite };
    const sprite = await api.buildSprite(SAMPLE_ICONS, defaultValues(fields));
    expect(sprite.icons.length).toBe(SAMPLE_ICONS.length);
    expect(meta.flags?.needsWorker).toBe(true);
  });
});
