import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeoutSignal } from './abort';

afterEach(() => {
  vi.useRealTimers();
});

describe('withTimeoutSignal', () => {
  it('clears its timer and parent listener on dispose without aborting', () => {
    vi.useFakeTimers();
    const parent = new AbortController();
    const { signal, dispose } = withTimeoutSignal(parent.signal, 3000);

    expect(vi.getTimerCount()).toBe(1);
    expect(signal.aborted).toBe(false);

    dispose();
    expect(vi.getTimerCount()).toBe(0);

    // Advancing past the timeout and aborting the parent after dispose has no effect.
    vi.advanceTimersByTime(10_000);
    parent.abort(new Error('late'));
    expect(signal.aborted).toBe(false);

    // Calling dispose again is a safe no-op.
    expect(() => dispose()).not.toThrow();
  });

  it('aborts with a TimeoutError when the deadline elapses', () => {
    vi.useFakeTimers();
    const parent = new AbortController();
    const { signal, dispose } = withTimeoutSignal(parent.signal, 2500);

    vi.advanceTimersByTime(2499);
    expect(signal.aborted).toBe(false);

    vi.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(parent.signal.aborted).toBe(false);
    expect((signal.reason as { name?: string })?.name).toBe('TimeoutError');
    expect(vi.getTimerCount()).toBe(0);

    dispose();
  });

  it('propagates parent abort immediately with its reason and clears the timer', () => {
    vi.useFakeTimers();
    const parent = new AbortController();
    const { signal } = withTimeoutSignal(parent.signal, 5000);

    expect(vi.getTimerCount()).toBe(1);
    const reason = new DOMException('Cancelled by caller', 'AbortError');
    parent.abort(reason);

    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('aborts synchronously without starting a timer when parent is already aborted', () => {
    vi.useFakeTimers();
    const parent = new AbortController();
    const reason = new Error('already cancelled');
    parent.abort(reason);

    const { signal, dispose } = withTimeoutSignal(parent.signal, 5000);

    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
    expect(() => dispose()).not.toThrow();
  });

  it('works when no parent signal is provided', () => {
    vi.useFakeTimers();
    const { signal, dispose } = withTimeoutSignal(undefined, 1000);

    expect(signal.aborted).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(signal.aborted).toBe(true);
    expect((signal.reason as { name?: string })?.name).toBe('TimeoutError');
    dispose();
  });
});
