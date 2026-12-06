// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { collect } from './collect';
import { browserReadout } from './logic';

describe('collect', () => {
  it('reads a minimal browser without throwing and reports missing APIs as absent', () => {
    const snap = collect(new Date(Date.UTC(2026, 11, 4, 12)));
    expect(snap.viewport.width).toBeGreaterThan(0);
    expect(snap.features.bluetooth).toBe(false);
    expect(snap.codecs.h264).toBeDefined();
    expect(browserReadout(snap, null).sections.length).toBeGreaterThan(4);
  });
});
