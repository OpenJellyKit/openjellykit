// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Sanitising is asynchronous. Each call is held here until the test settles
 * it, so what the component shows in between can be checked.
 */
type Call = { html: string; resolve: (html: string) => void; reject: (error: unknown) => void };
const calls: Call[] = [];

vi.mock('@/lib/sanitize', () => ({
  sanitizeHtml: (html: string) =>
    new Promise<string>((resolve, reject) => {
      calls.push({ html, resolve, reject });
    }),
}));

const { SafeHtml } = await import('./SafeHtml');

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  calls.length = 0;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (html: string) =>
  act(() => root.render(createElement(SafeHtml, { html, className: 'preview' })));

async function settle(index: number, outcome: { html: string } | { error: unknown }) {
  const call = calls[index];
  if (!call) throw new Error(`No sanitise call ${index}`);
  await act(async () => {
    if ('html' in outcome) call.resolve(outcome.html);
    else call.reject(outcome.error);
  });
}

describe('SafeHtml', () => {
  it('shows nothing until the first sanitised result, then that result', async () => {
    render('<p>one</p>');
    expect(container.querySelector('.preview')?.innerHTML).toBe('');
    await settle(0, { html: '<p>one</p>' });
    expect(container.querySelector('.preview')?.innerHTML).toBe('<p>one</p>');
  });

  it('keeps the last sanitised HTML on screen while new input is sanitised', async () => {
    render('<p>one</p>');
    await settle(0, { html: '<p>one</p>' });
    render('<p>one two</p>');
    expect(container.querySelector('.preview')?.innerHTML).toBe('<p>one</p>');
    await settle(1, { html: '<p>one two</p>' });
    expect(container.querySelector('.preview')?.innerHTML).toBe('<p>one two</p>');
  });

  it('ignores a result that arrives after newer input', async () => {
    render('<p>a</p>');
    render('<p>ab</p>');
    await settle(1, { html: '<p>ab</p>' });
    await settle(0, { html: '<p>a</p>' });
    expect(container.querySelector('.preview')?.innerHTML).toBe('<p>ab</p>');
  });

  it('says so when sanitising cannot run, and never shows the raw HTML', async () => {
    render('<img src=x onerror=alert(1)>');
    await settle(0, { error: new Error('HTML sanitising is not supported in this environment.') });
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain(
      'This browser could not make the preview safe to show, so it is not shown.',
    );
    expect(container.innerHTML).not.toContain('onerror');
    expect(container.querySelector('img')).toBeNull();
  });

  it('recovers when a later input sanitises', async () => {
    render('<p>x</p>');
    await settle(0, { error: new Error('load failed') });
    render('<p>y</p>');
    await settle(1, { html: '<p>y</p>' });
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.querySelector('.preview')?.innerHTML).toBe('<p>y</p>');
  });
});
