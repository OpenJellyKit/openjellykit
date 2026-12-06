// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { localeGroupSeparator } from '@/lib/number-text';
import { NumberInput, Select, TextArea, TextInput, type NumberInputProps } from './controls';

/*
 * The form controls every tool's options are drawn with, driven through a real
 * DOM the way a person types into them.
 */

let root: Root;
let container: HTMLElement;
let changes: number[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  changes = [];
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** A NumberInput with its value held by a parent, as FieldsForm holds it. */
function NumberHost(props: Partial<NumberInputProps> & { start: number }) {
  const { start, ...rest } = props;
  const [value, setValue] = useState(start);
  return createElement(NumberInput, {
    label: 'Amount',
    ...rest,
    value,
    onChange: (next: number) => {
      changes.push(next);
      setValue(next);
    },
  });
}

function mountNumber(props: Partial<NumberInputProps> & { start: number }) {
  act(() => root.render(createElement(NumberHost, props)));
  return container.querySelector('input') as HTMLInputElement;
}

/** Sets the field's text the way typing or pasting does, so React sees it. */
function type(input: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const errorText = () => container.querySelector('p.text-danger')?.textContent ?? null;
const signButton = () => container.querySelector('button');

describe('NumberInput reads what is typed', () => {
  it('keeps every digit of a grouped number', () => {
    const input = mountNumber({ start: 1000 });
    type(input, '1,234,567');
    expect(changes.at(-1)).toBe(1234567);
    expect(input.value).toBe('1,234,567');
    type(input, '1.234.567,89');
    expect(changes.at(-1)).toBe(1234567.89);
    type(input, '1 000 000');
    expect(changes.at(-1)).toBe(1000000);
  });

  it('reads "250,000" as the visitor’s own locale writes it, never dropping to 250 where commas group', () => {
    const input = mountNumber({ start: 1000 });
    type(input, '250,000');
    expect(changes.at(-1)).toBe(localeGroupSeparator() === ',' ? 250000 : 250);
    expect(input.value).toBe('250,000');
  });

  it('takes a comma or a dot as the decimal sign where it can only be one', () => {
    const input = mountNumber({ start: 0 });
    type(input, '1,5');
    expect(changes.at(-1)).toBe(1.5);
    type(input, '2.75');
    expect(changes.at(-1)).toBe(2.75);
  });

  it('reads a paste with spaces around it and a typographic minus', () => {
    const input = mountNumber({ start: 0 });
    type(input, '  42 ');
    expect(changes.at(-1)).toBe(42);
    type(input, '−12.5');
    expect(changes.at(-1)).toBe(-12.5);
  });

  it('waits quietly on half-typed numbers', () => {
    const input = mountNumber({ start: 3 });
    for (const text of ['', '-', '.', '1e']) {
      type(input, text);
      expect(input.value).toBe(text);
      expect(errorText()).toBeNull();
    }
    expect(changes).toEqual([]);
  });

  it('keeps text that is not a number in view with a message, and shows the value in use on leaving', () => {
    const input = mountNumber({ start: 7 });
    type(input, '$1,200');
    expect(input.value).toBe('$1,200');
    expect(errorText()).toBe('Enter a number.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(container.querySelector('p')?.id);
    expect(changes).toEqual([]);
    // React's onBlur listens for focusout.
    act(() => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(input.value).toBe('7');
    expect(errorText()).toBeNull();
  });

  it('still reports a value out of range', () => {
    const input = mountNumber({ start: 5, min: 0, max: 10 });
    type(input, '12');
    expect(changes.at(-1)).toBe(12);
    expect(errorText()).toBe('Enter a value between 0 and 10.');
  });
});

describe('NumberInput on a touch screen', () => {
  it('always asks for the decimal keypad, with autocorrect off', () => {
    for (const min of [undefined, -100, 0, 1]) {
      const input = mountNumber({ start: 1, min });
      expect(input.inputMode).toBe('decimal');
      expect(input.getAttribute('autocorrect')).toBe('off');
      expect(input.getAttribute('autocapitalize')).toBe('off');
      expect(input.getAttribute('spellcheck')).toBe('false');
    }
  });

  it('offers a sign button only where negatives are allowed', () => {
    mountNumber({ start: 1, min: 0 });
    expect(signButton()).toBeNull();
    mountNumber({ start: 1, min: 1 });
    expect(signButton()).toBeNull();
    mountNumber({ start: 1, min: -5 });
    expect(signButton()).not.toBeNull();
    mountNumber({ start: 1 });
    const button = signButton();
    expect(button?.getAttribute('aria-label')).toBe('Switch between positive and negative');
    expect(button?.type).toBe('button');
    // Shown only to coarse pointers; the class is the whole of that rule.
    expect(button?.className).toMatch(/\bhidden\b/);
    expect(button?.className).toMatch(/pointer-coarse:flex/);
  });

  it('switches the sign of what is in the field, and back', () => {
    const input = mountNumber({ start: 12.5 });
    const button = signButton() as HTMLButtonElement;
    act(() => button.click());
    expect(changes.at(-1)).toBe(-12.5);
    expect(input.value).toBe('-12.5');
    act(() => button.click());
    expect(changes.at(-1)).toBe(12.5);
    expect(input.value).toBe('12.5');
  });

  it('starts a negative number in an empty field', () => {
    const input = mountNumber({ start: 4 });
    type(input, '');
    act(() => (signButton() as HTMLButtonElement).click());
    expect(input.value).toBe('-');
    type(input, '-3');
    expect(changes.at(-1)).toBe(-3);
  });

  it('switches a typed grouped number without losing digits', () => {
    const input = mountNumber({ start: 0 });
    type(input, '1,234,567');
    act(() => (signButton() as HTMLButtonElement).click());
    expect(changes.at(-1)).toBe(-1234567);
    expect(input.value).toBe('-1,234,567');
  });

  it('keeps the focus in the field when pressed', () => {
    const input = mountNumber({ start: 2 });
    input.focus();
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    act(() => signButton()?.dispatchEvent(press));
    expect(press.defaultPrevented).toBe(true);
  });

  it('is disabled with the field', () => {
    mountNumber({ start: 2, disabled: true });
    expect(signButton()?.disabled).toBe(true);
  });
});

describe('a control whose label is hidden', () => {
  /** Every id aria-describedby names, with the element it finds (or null). */
  function described(control: Element) {
    const ids = (control.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    return ids.map((id) => document.getElementById(id)?.textContent ?? null);
  }

  it('still shows a text field’s error, and describes the field with it', () => {
    act(() =>
      root.render(
        createElement(TextInput, {
          label: 'Key',
          hideLabel: true,
          value: 'x',
          onChange: () => {},
          error: 'Bad value',
        }),
      ),
    );
    const input = container.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(described(input)).toEqual(['Bad value']);
    expect(container.querySelector('label')).toBeNull();
  });

  it('still shows a text field’s hint', () => {
    act(() =>
      root.render(
        createElement(TextInput, {
          label: 'Key',
          hideLabel: true,
          value: '',
          onChange: () => {},
          hint: 'Sixteen characters',
        }),
      ),
    );
    expect(described(container.querySelector('input') as Element)).toEqual(['Sixteen characters']);
  });

  it('still shows a menu’s hint', () => {
    act(() =>
      root.render(
        createElement(Select, {
          label: 'Mode',
          hideLabel: true,
          value: 'a',
          onChange: () => {},
          options: [{ value: 'a', label: 'A' }],
          hint: 'hinty',
        }),
      ),
    );
    expect(described(container.querySelector('select') as Element)).toEqual(['hinty']);
  });

  it('still shows a text area’s hint, with the layout classes on the wrapper', () => {
    act(() =>
      root.render(
        createElement(TextArea, {
          label: 'Text',
          hideLabel: true,
          value: '',
          hint: 'Up to 1 MB',
          className: 'flex-1',
        }),
      ),
    );
    const area = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(described(area)).toEqual(['Up to 1 MB']);
    expect(area.classList.contains('flex-1')).toBe(false);
    expect(area.parentElement?.classList.contains('flex-1')).toBe(true);
  });

  it('keeps the markup it has always had when there is nothing to describe', () => {
    act(() =>
      root.render(
        createElement(TextArea, { label: 'Text', hideLabel: true, value: '', className: 'flex-1' }),
      ),
    );
    const area = container.firstElementChild as HTMLElement;
    expect(area.tagName).toBe('TEXTAREA');
    expect(area.classList.contains('flex-1')).toBe(true);
    expect(area.hasAttribute('aria-describedby')).toBe(false);
    act(() =>
      root.render(
        createElement(TextInput, { label: 'Key', hideLabel: true, value: '', onChange: () => {} }),
      ),
    );
    expect(container.querySelectorAll('p')).toHaveLength(0);
    expect(container.querySelector('input')?.hasAttribute('aria-describedby')).toBe(false);
  });
});
