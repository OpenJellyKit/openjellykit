import { defineStrings, plural } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/html-to-jsx', {
  wrap: 'Output',
  wrapNone: 'JSX only',
  wrapComponent: 'Component',
  componentName: 'Component name',
  keepComments: 'Keep comments',
  uncontrolled: 'value and checked as defaults',
  uncontrolledHelp:
    'Writes defaultValue and defaultChecked on form fields, so React does not ask for an onChange handler.',
  inputLabel: 'HTML',
  inputPlaceholder: 'Paste an HTML snippet here, or drop an .html file',
  outputLabel: 'JSX',
  badComponentName: (name: string) =>
    `“${name}” cannot be a component name. Start with a capital letter and use only letters, digits, _ and $.`,
  tooDeep: (limit: number) =>
    `This HTML nests more than ${limit} elements deep, which is more than this tool converts.`,
  removedHandlers: (count: number, names: string) =>
    plural(count, {
      one: `Removed the inline event handler ${names}: JSX needs a function there, not a string of code.`,
      other: `Removed ${count} kinds of inline event handler (${names}): JSX needs functions there, not strings of code.`,
    }),
  removedAttributes: (count: number, names: string) =>
    plural(count, {
      one: `Removed the attribute ${names}: JSX cannot hold that name. Rewrite it as a prop by hand.`,
      other: `Removed ${count} attributes (${names}): JSX cannot hold those names. Rewrite them as props by hand.`,
    }),
  sample: `<!-- Sign-up card -->
<div class="card" style="max-width: 24rem; padding: 1.5rem; border-radius: 12px; -webkit-box-shadow: 0 1px 3px rgba(0,0,0,.2)">
  <h2 class="card-title">Join the newsletter</h2>
  <p>One email a month. <a href="/privacy" target="_blank" rel="noopener">Read our privacy notice</a>.</p>
  <form action="/subscribe" method="post" onsubmit="return check(this)">
    <label for="email">Email address</label>
    <input id="email" type="email" name="email" placeholder="you@example.com" autocomplete="email" required>
    <label><input type="checkbox" name="weekly" checked> Also send weekly tips</label>
    <button type="submit" tabindex="0">Subscribe</button>
  </form>
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path stroke-width="2" stroke-linecap="round" fill="none" stroke="currentColor" d="M4 12l5 5L20 6"/></svg>
</div>`,
});
