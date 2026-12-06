import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildSignature,
  displayUrl,
  escapeHtml,
  isEmail,
  telHref,
  textColorOn,
  toHtml,
  toPlainText,
  webUrl,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const blank: Options = {
  ...defaults,
  name: '',
  jobTitle: '',
  company: '',
  phone: '',
  mobile: '',
  email: '',
  website: '',
  address: '',
  photoUrl: '',
  linkedin: '',
};

describe('helpers', () => {
  it('escapes HTML', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });

  it('accepts web addresses and adds https', () => {
    expect(webUrl('example.com')).toBe('https://example.com/');
    expect(webUrl('http://example.com/a')).toBe('http://example.com/a');
    expect(webUrl('http://example.com/a', true)).toBeNull();
    expect(webUrl('javascript:alert(1)')).toBeNull();
    expect(webUrl('data:text/html,hi')).toBeNull();
    expect(webUrl('not a url')).toBeNull();
    expect(webUrl('localhost')).toBeNull();
    expect(webUrl('  ')).toBeNull();
    expect(webUrl('bücher.de')).toBe('https://xn--bcher-kva.de/');
  });

  it('shows URLs without scheme, www and a trailing slash', () => {
    expect(displayUrl('https://www.example.com/')).toBe('example.com');
    expect(displayUrl('https://example.com/team/')).toBe('example.com/team');
  });

  it('recognises email addresses', () => {
    expect(isEmail('a.b@example.co.uk')).toBe(true);
    expect(isEmail('zoë@exämple.de')).toBe(true);
    expect(isEmail('nobody')).toBe(false);
    expect(isEmail('a@b')).toBe(false);
    expect(isEmail('"x"@example.com')).toBe(false);
  });

  it('builds tel: links', () => {
    expect(telHref('+44 20 7946 0958')).toBe('tel:+442079460958');
    expect(telHref('(555) 010-0100')).toBe('tel:5550100100');
    expect(telHref('1+2')).toBeNull();
    expect(telHref('call me')).toBeNull();
  });

  it('chooses readable text on the accent color', () => {
    expect(textColorOn('#ffffff')).toBe('#000000');
    expect(textColorOn('#000000')).toBe('#ffffff');
    expect(textColorOn('#0b6e69')).toBe('#ffffff');
    expect(textColorOn('#ffd400')).toBe('#000000');
    expect(textColorOn('nonsense')).toBe('#ffffff');
  });
});

describe('buildSignature', () => {
  it('writes the sample as an HTML table with inline styles only', () => {
    const html = toHtml(buildSignature(defaults).root);
    expect(html.startsWith('<table cellpadding="0" cellspacing="0" border="0"')).toBe(true);
    expect(html).toContain('Jordan Okafor');
    expect(html).toContain('href="tel:+442079460958"');
    expect(html).toContain('href="mailto:jordan.okafor@example.com"');
    expect(html).toContain('href="https://example.com/"');
    expect(html).toContain('href="https://www.linkedin.com/in/example"');
    expect(html).not.toContain('<style');
    expect(html).not.toContain('class=');
  });

  it('escapes everything the person types', () => {
    const html = toHtml(
      buildSignature({
        ...blank,
        name: '<script>alert(1)</script>',
        company: 'A & B "Co"',
        disclaimer: '<img src=x onerror=alert(1)>',
      }).root,
    );
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B &quot;Co&quot;');
  });

  it('keeps Unicode names and emoji', () => {
    const signature = buildSignature({ ...blank, name: 'Zoë 李 🚀' });
    expect(toHtml(signature.root)).toContain('Zoë 李 🚀');
    expect(toPlainText(signature.root)).toBe('Zoë 李 🚀');
  });

  it('leaves out links that are not web addresses, with a warning', () => {
    const signature = buildSignature({
      ...blank,
      name: 'A',
      linkedin: 'javascript:alert(1)',
      website: 'not a site',
    });
    const html = toHtml(signature.root);
    expect(html).not.toContain('javascript:');
    expect(signature.warnings).toEqual([
      s.badLink(s.website, 'not a site'),
      s.badLink(s.networkLinkedin, 'javascript:alert(1)'),
    ]);
  });

  it('shows a bad email without a link', () => {
    const signature = buildSignature({ ...blank, name: 'A', email: 'nobody' });
    expect(toHtml(signature.root)).not.toContain('mailto:');
    expect(signature.warnings).toEqual([s.badEmail('nobody')]);
  });

  it('needs a name', () => {
    expect(buildSignature(blank).warnings).toEqual([s.emptyWarning]);
  });

  it('includes an https image beside the details, and refuses http', () => {
    const withPhoto = buildSignature({
      ...blank,
      name: 'A',
      photoUrl: 'https://cdn.example.com/me.png',
      photoSize: 96,
    });
    const html = toHtml(withPhoto.root);
    expect(withPhoto.photo).toBe('https://cdn.example.com/me.png');
    expect(html).toContain(
      '<img src="https://cdn.example.com/me.png" alt="A" width="96" height="96"',
    );
    expect(html).toContain('border-radius:50%');
    expect(html).toContain('border-left:2px solid #0b6e69');

    const insecure = buildSignature({ ...blank, name: 'A', photoUrl: 'http://example.com/me.png' });
    expect(insecure.photo).toBeNull();
    expect(toHtml(insecure.root)).not.toContain('<img');
    expect(insecure.warnings).toEqual([s.badPhotoUrl('http://example.com/me.png')]);
  });

  it('stacks the image above in the stacked layout', () => {
    const html = toHtml(
      buildSignature({
        ...blank,
        name: 'A',
        photoUrl: 'https://example.com/me.png',
        layout: 'stacked',
        photoShape: 'square',
      }).root,
    );
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('>A<'));
    expect(html).not.toContain('border-left');
    expect(html).toContain('border-radius:6px');
  });

  it('writes social links as badges or text', () => {
    const options = { ...blank, name: 'A', github: 'github.com/example', x: 'x.com/example' };
    const badges = toHtml(buildSignature(options).root);
    expect(badges).toContain('title="X"');
    expect(badges).toContain('>GH</a>');
    const textLinks = toHtml(buildSignature({ ...options, socialStyle: 'text' }).root);
    expect(textLinks).toContain('>GitHub</a>');
    expect(textLinks).toContain(' · ');
  });

  it('keeps line breaks in the closing note', () => {
    const html = toHtml(buildSignature({ ...blank, name: 'A', disclaimer: 'One\nTwo' }).root);
    expect(html).toContain('One<br>Two');
  });

  it('falls back to the default accent for a malformed color', () => {
    const html = toHtml(buildSignature({ ...defaults, accent: 'red;background:url(x)' }).root);
    expect(html).not.toContain('url(x)');
  });
});

describe('toPlainText', () => {
  it('writes one item per line with social links spelled out', () => {
    expect(toPlainText(buildSignature(defaults).root)).toBe(
      [
        'Jordan Okafor',
        'Head of Partnerships | Harbourline Logistics',
        'T +44 20 7946 0958',
        'E jordan.okafor@example.com',
        'W example.com',
        '',
        'LinkedIn: https://www.linkedin.com/in/example',
      ].join('\n'),
    );
  });
});
