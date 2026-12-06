/**
 * HTML sanitising with DOMPurify (loaded on demand).
 *
 * Any HTML that comes from user input (rendered Markdown, a pasted document, an
 * SVG to preview) must pass through here before it reaches the DOM. Use the
 * <SafeHtml> component from @/ui rather than calling this directly when you
 * simply need to display the result.
 */
import { lazyLib } from './lazy';

const XLINK = 'http://www.w3.org/1999/xlink';

const loadPurifier = lazyLib(async () => {
  const { default: createDOMPurify } = await import('dompurify');
  const purifier = createDOMPurify(window);
  // Where DOMPurify cannot run it returns its input untouched. Fail closed instead.
  if (!purifier.isSupported)
    throw new Error('HTML sanitising is not supported in this environment.');
  // Links may not carry the opener or leak the page address, and scripts,
  // forms and embedded documents never survive. An SVG link keeps a lowercase
  // tag name and may carry its address as xlink:href, so both are checked.
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (
      node instanceof Element &&
      node.localName === 'a' &&
      (node.hasAttribute('href') || node.hasAttributeNS(XLINK, 'href'))
    ) {
      node.setAttribute('rel', 'noopener noreferrer nofollow');
      node.setAttribute('target', '_blank');
    }
  });
  return purifier;
});

export type SanitizeProfile = 'html' | 'svg';

export async function sanitizeHtml(
  dirty: string,
  profile: SanitizeProfile = 'html',
): Promise<string> {
  const purifier = await loadPurifier();
  return purifier.sanitize(dirty, {
    USE_PROFILES: profile === 'svg' ? { svg: true, svgFilters: true } : { html: true },
    FORBID_TAGS: [
      'style',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'iframe',
      'object',
      'embed',
    ],
    FORBID_ATTR: ['style', 'srcset', 'ping', 'formaction'],
    ALLOW_DATA_ATTR: false,
  });
}
