/**
 * The text of the boot script that catches a palette shortcut pressed before
 * the app is listening (see palette-shortcut.ts). Import it only from server
 * components: anything a client component imports ships in its JavaScript.
 */

import { code } from '@/lib/strings';
import { EARLY } from './palette-shortcut';

/**
 * Inline, dependency-free copy of `paletteShortcut` for the boot script. It
 * runs before any bundle loads, so it cannot import; keep the two in step (the
 * e2e suite presses both shortcuts before and after hydration).
 */
export const earlyPaletteScript = code`(function () {
  var state = {
    requested: false,
    typed: '',
    stop: function () {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('focusin', onFocus);
    },
  };
  function typing(target) {
    return !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  }
  function onKey(event) {
    try {
      var key = typeof event.key === 'string' ? event.key : '';
      var plain = !event.metaKey && !event.ctrlKey && !event.altKey && !typing(event.target);
      if ((event.metaKey || event.ctrlKey) && !event.altKey && key.toLowerCase() === 'k') {
        event.preventDefault();
        state.requested = !state.requested;
        state.typed = '';
      } else if (state.requested && plain && key.length === 1) {
        // Typed into the palette that is about to open: kept for its field.
        event.preventDefault();
        state.typed += key;
      } else if (state.requested && plain && key === 'Backspace') {
        state.typed = state.typed.slice(0, -1);
      } else if (key === '/' && !event.metaKey && !event.ctrlKey && !typing(event.target)) {
        event.preventDefault();
        state.requested = true;
      } else if (key === 'Escape') {
        state.requested = false;
        state.typed = '';
      }
    } catch (ignored) {}
  }
  // Moving into a field means the visitor has given up on the palette; opening
  // it later would take their focus mid-word.
  function onFocus(event) {
    try {
      if (typing(event.target)) {
        state.requested = false;
        state.typed = '';
      }
    } catch (ignored) {}
  }
  window.addEventListener('keydown', onKey);
  window.addEventListener('focusin', onFocus);
  window[${JSON.stringify(EARLY)}] = state;
})();`;
