/**
 * Copies HTML as formatted text, so that pasting into a mail client's
 * signature box keeps the layout. The shared clipboard helpers copy plain text
 * and images only. Resolves to whether it worked; never throws.
 */
export async function copyFormatted(html: string, plain: string): Promise<boolean> {
  // The copy-event route runs synchronously inside the click, which Safari and
  // Firefox require, and it works in every current browser.
  if (copyThroughEvent(html, plain)) return true;
  try {
    if (typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function') {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // Refused: report failure below.
  }
  return false;
}

function copyThroughEvent(html: string, plain: string): boolean {
  let written = false;
  const listener = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/html', html);
    event.clipboardData.setData('text/plain', plain);
    event.preventDefault();
    written = true;
  };
  document.addEventListener('copy', listener);
  try {
    // execCommand returns false when the browser refuses; `written` says whether
    // our data went in.
    document.execCommand('copy');
  } catch {
    written = false;
  } finally {
    document.removeEventListener('copy', listener);
  }
  return written;
}
