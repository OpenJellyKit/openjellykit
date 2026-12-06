import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/html-formatter', {
  mode: 'Mode',
  format: 'Format',
  minify: 'Minify',
  indent: 'Indent',
  twoSpaces: '2 spaces',
  fourSpaces: '4 spaces',
  tabs: 'Tabs',
  lineWidth: 'Line width',
  chars80: '80',
  chars100: '100',
  chars120: '120',
  attributes: 'Long tags',
  attributesWrap: 'Wrap attributes',
  attributesEach: 'One attribute per line',
  removeComments: 'Remove comments',
  removeCommentsHelp: 'Conditional comments for old Internet Explorer are always kept.',
  minifyCss: 'Minify inline CSS',
  minifyJs: 'Minify inline JavaScript',
  minifyJsHelp: 'Uses Terser, which is a further download of about 300 KB the first time.',
  inputLabel: 'HTML',
  inputPlaceholder: 'Paste HTML here, or drop an .html file',
  outputLabel: 'Result',
  saved: (before: string, after: string, percent: string) =>
    `${before} down to ${after}: ${percent}% smaller.`,
  notSmaller: (size: string) =>
    `${size}. This HTML is already as small as the minifier can make it.`,
  styleKept: (line: number) =>
    `The <style> block on line ${line} has CSS that could not be read, so it was left as written.`,
  scriptKept: (line: number) =>
    `The <script> block on line ${line} has JavaScript that could not be read, so it was left as written.`,
  sample: `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"><title>Order confirmed</title>
<!-- styles for the confirmation page -->
<style>
body { font: 16px/1.5 system-ui, sans-serif; margin: 0 auto; max-width: 40rem; }
.total { font-weight: 600 }
</style>
</head>
<body>
<header class="site-header"><a href="/" class="logo">Home</a> <nav aria-label="Main"><ul><li><a href="/orders">Orders</a></li><li><a href="/help">Help</a></li></ul></nav></header>
<main>
<h1>Thank you, your order is on its way</h1>
<p>Order <strong>#4821</strong> was placed on <time datetime="2026-03-14">14 March</time>.</p>
<table><thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Price</th></tr></thead>
<tbody><tr><td>Mechanical keyboard</td><td>1</td><td>€89.50</td></tr><tr><td>USB-C cable</td><td>2</td><td>€24.00</td></tr></tbody></table>
<p class="total">Total: €113.50</p>
<pre>
  Tracking: PT 1234 5678
  Carrier:  Standard post
</pre>
<form action="/subscribe" method="post"><label for="email">Get updates by email</label> <input type="email" id="email" name="email" autocomplete="email" placeholder="you@example.com" required> <button type="submit">Subscribe</button></form>
</main>
<script>
  // Highlight the total when the page loads
  document.addEventListener('DOMContentLoaded', function () {
    const total = document.querySelector('.total');
    if (total) { total.classList.add('is-highlighted'); }
  });
</script>
</body>
</html>`,
});
