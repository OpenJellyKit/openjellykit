import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/javascript-minifier', {
  compress: 'Compress',
  compressHelp:
    'Rewrites code into shorter equivalents: removes dead code, joins declarations, folds constants.',
  mangle: 'Shorten names',
  mangleHelp: 'Renames local variables and parameters to one or two letters.',
  topLevel: 'Include top-level names',
  topLevelHelp:
    'Also shortens and drops unused top-level functions and variables. Leave off for scripts that other scripts call.',
  module: 'ES module',
  moduleHelp: 'Treat the code as a module: strict mode, with import and export at the top level.',
  dropConsole: 'Remove console calls',
  dropConsoleHelp: 'Deletes console.log, console.warn and the rest.',
  comments: 'Comments',
  commentsNone: 'None',
  commentsLicence: 'Licences',
  commentsAll: 'All',
  commentsHelp:
    'Licences keeps comments starting with /*! or containing @license or @preserve, which must usually stay.',
  sourceMap: 'Source map',
  mapNone: 'None',
  mapInline: 'Inline',
  mapFile: 'Map file',
  sourceMapHelp:
    'Inline appends the map to the code. Map file shows the map itself, to save next to the code.',
  inputLabel: 'JavaScript',
  inputPlaceholder: 'Paste JavaScript here, or drop a .js file',
  outputLabel: 'Result',
  invalid: 'This JavaScript could not be read, so it was not minified.',
  atLineColumn: (line: number, column: number, reason: string) =>
    `Line ${line}, column ${column}: ${reason}`,
  saved: (before: string, after: string, percent: string) =>
    `${before} down to ${after}: ${percent}% smaller.`,
  notSmaller: (size: string) =>
    `${size}. This code is already as small as the minifier can make it.`,
  mapNote: (mapName: string) =>
    `This is the source map. Save it as ${mapName} beside the minified file, whose last line should then be //# sourceMappingURL=${mapName}`,
  sample: `/*! tiny-tabs v1.2.0 | MIT License */
(function () {
  'use strict';

  // Turns every [data-tabs] element into an accessible set of tabs.
  function setUpTabs(container) {
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    const panels = tabs.map(function (tab) {
      return document.getElementById(tab.getAttribute('aria-controls'));
    });

    function select(index) {
      tabs.forEach(function (tab, position) {
        const isSelected = position === index;
        tab.setAttribute('aria-selected', String(isSelected));
        tab.tabIndex = isSelected ? 0 : -1;
        panels[position].hidden = !isSelected;
      });
      console.debug('Selected tab', index);
    }

    container.addEventListener('keydown', function (event) {
      const current = tabs.indexOf(document.activeElement);
      if (current < 0) return;
      if (event.key === 'ArrowRight') select((current + 1) % tabs.length);
      if (event.key === 'ArrowLeft') select((current - 1 + tabs.length) % tabs.length);
    });

    select(0);
  }

  document.querySelectorAll('[data-tabs]').forEach(setUpTabs);
})();
`,
});
