import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * Removes everything in notebook HTML that would make the browser fetch
 * something: images, media and legacy background attributes that point
 * anywhere but an embedded data: URL. A notebook often links pictures from
 * the web, and loading them would tell that site someone opened the file.
 *
 * The HTML is parsed into an inert document (DOMParser runs no scripts and
 * loads nothing), cleaned, and serialised; <SafeHtml> sanitises it afterwards.
 */
const SOURCE_ATTRIBUTES = ['src', 'srcset', 'poster', 'background', 'data', 'href', 'xlink:href'];
const MEDIA = code`img, image, video, audio, source, track, picture, input`;

function isEmbedded(value: string): boolean {
  return /^\s*data:image\//i.test(value);
}

export function keepLocalOnly(html: string): { html: string; removed: number } {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  let removed = 0;
  for (const element of Array.from(doc.body.querySelectorAll(MEDIA))) {
    const remote = SOURCE_ATTRIBUTES.some((name) => {
      const value = element.getAttribute(name);
      return value !== null && !isEmbedded(value);
    });
    if (!remote) continue;
    removed++;
    const alt = element.getAttribute('alt')?.trim();
    const placeholder = doc.createElement('span');
    placeholder.textContent = alt ? s.remoteImageNamed(alt) : s.remoteImage;
    element.replaceWith(placeholder);
  }
  for (const element of Array.from(doc.body.querySelectorAll('[background]'))) {
    element.removeAttribute('background');
    removed++;
  }
  return { html: doc.body.innerHTML, removed };
}
