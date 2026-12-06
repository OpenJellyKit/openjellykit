/**
 * Whether a key press belongs to an input method that is composing text (the
 * candidate window of a Japanese, Chinese or Korean keyboard, for instance).
 * Enter then commits the composition and the arrows pick a candidate; a search
 * box must not take them as "open the result" or "move the highlight".
 *
 * Browsers flag it with `isComposing`; WebKit sends the Enter that ends a
 * composition after `compositionend`, unflagged but with the legacy key code
 * 229, so both are checked.
 */
export function isComposing(event: { isComposing: boolean; keyCode: number }): boolean {
  return event.isComposing || event.keyCode === 229;
}
