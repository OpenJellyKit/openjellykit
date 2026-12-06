// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dragWords, showDragWords, watchDrags } from './file-drag-words';

describe('what a drop target says about the files held over it', () => {
  it('names one file by its family', () => {
    expect(dragWords(['application/pdf'])).toEqual({
      kind: 'A PDF.',
      hint: 'Drop it to see what you can do.',
      family: 'pdf',
    });
    expect(dragWords(['image/heic'])?.kind).toBe('An image.');
    expect(dragWords(['audio/mpeg'])?.kind).toBe('An audio file.');
    expect(dragWords(['video/mp4'])?.kind).toBe('A video.');
    expect(dragWords(['text/csv'])?.kind).toBe('A data file.');
    expect(
      dragWords(['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])?.kind,
    ).toBe('A spreadsheet.');
    expect(dragWords(['application/zip'])?.kind).toBe('An archive.');
  });

  it('knows a kind by the other names browsers give it', () => {
    expect(dragWords(['application/x-zip-compressed'])?.family).toBe('archive');
    expect(dragWords(['IMAGE/PNG'])?.family).toBe('image');
  });

  it('counts several of one family, in the plural', () => {
    expect(dragWords(['image/png', 'image/jpeg', 'image/webp'])).toEqual({
      kind: '3 images.',
      hint: 'Drop them to see what you can do.',
      family: 'image',
    });
    expect(dragWords(['application/pdf', 'application/pdf'])?.kind).toBe('2 PDFs.');
  });

  it('calls a mixed set files, and lights no tab for it', () => {
    expect(dragWords(['application/pdf', 'image/png'])).toEqual({
      kind: '2 files.',
      hint: 'Drop them to see what you can do.',
      family: null,
    });
    // One of them could be anything: no family is claimed for the set.
    expect(dragWords(['image/png', ''])?.family).toBeNull();
    expect(dragWords(['', '', ''])?.kind).toBe('3 files.');
  });

  it('adds nothing when it cannot tell what one file is', () => {
    expect(dragWords([''])).toBeNull();
    expect(dragWords(['application/x-moz-file'])).toBeNull();
    expect(dragWords(['application/octet-stream'])).toBeNull();
    expect(dragWords([])).toBeNull();
  });

  it('says thousands the way the rest of the site does', () => {
    expect(dragWords(Array.from({ length: 1200 }, () => 'image/png'))?.kind).toBe('1,200 images.');
  });
});

describe('writing the words into the page', () => {
  const page = () => {
    document.body.innerHTML = `
      <div data-hero>
        <span data-kind-tab="pdf"></span><span data-kind-tab="image"></span>
        <p data-drop-kind>Drop it here.</p>
        <p data-drop-hint>You will see everything you can do with it.</p>
      </div>
      <div id="file-drop"><p data-drop-kind>Drop it here.</p><p data-drop-hint>Hint.</p></div>`;
  };
  const text = (selector: string) =>
    [...document.querySelectorAll(selector)].map((element) => element.textContent);
  const lit = () =>
    [...document.querySelectorAll('[data-kind-tab][data-on]')].map((tab) =>
      tab.getAttribute('data-kind-tab'),
    );

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('fills every drop target on the page and lights the tab of the family held', () => {
    page();
    showDragWords(dragWords(['application/pdf']));
    expect(text('[data-drop-kind]')).toEqual(['A PDF.', 'A PDF.']);
    expect(text('[data-drop-hint]')).toEqual([
      'Drop it to see what you can do.',
      'Drop it to see what you can do.',
    ]);
    expect(lit()).toEqual(['pdf']);
  });

  it('goes back to the words the page came with when the next drag cannot be told', () => {
    page();
    showDragWords(dragWords(['image/png']));
    expect(lit()).toEqual(['image']);
    showDragWords(dragWords(['']));
    expect(text('[data-drop-kind]')).toEqual(['Drop it here.', 'Drop it here.']);
    expect(text('[data-drop-hint]')).toEqual([
      'You will see everything you can do with it.',
      'Hint.',
    ]);
    expect(lit()).toEqual([]);
  });

  it('writes text only: a type is never markup', () => {
    page();
    showDragWords({ kind: '<img src=x onerror=alert(1)>', hint: '<b>x</b>', family: null });
    expect(document.querySelector('[data-hero] img')).toBeNull();
    expect(text('[data-drop-kind]')[0]).toBe('<img src=x onerror=alert(1)>');
  });

  it('follows a drag by the types of its files, and stops when told to', () => {
    page();
    const drag = (types: string[]) => {
      const event = new Event('dragover', { bubbles: true });
      Object.defineProperty(event, 'dataTransfer', {
        value: {
          items: [
            ...types.map((type) => ({ kind: 'file', type })),
            // Text dragged along with the files is not a file.
            { kind: 'string', type: 'text/plain' },
          ],
        },
      });
      document.body.dispatchEvent(event);
    };
    const stop = watchDrags();
    drag(['application/pdf']);
    expect(text('[data-hero] [data-drop-kind]')).toEqual(['A PDF.']);
    drag(['image/png', 'image/png']);
    expect(text('[data-hero] [data-drop-kind]')).toEqual(['2 images.']);
    stop();
    drag(['application/pdf']);
    expect(text('[data-hero] [data-drop-kind]')).toEqual(['2 images.']);
  });
});
