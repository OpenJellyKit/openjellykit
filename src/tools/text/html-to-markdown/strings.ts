import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/html-to-markdown', {
  headingStyle: 'Headings',
  atx: '# Hash marks',
  setext: 'Underlined',
  headingHelp: 'Underlining applies to the top two levels; lower headings always use hash marks.',
  bullet: 'Bullet',
  codeBlocks: 'Code blocks',
  fenced: 'Fenced ```',
  indented: 'Indented',
  gfm: 'GitHub Flavored Markdown',
  gfmHelp: 'Pipe tables and ~~strikethrough~~. Off: tables stay as HTML.',
  inputLabel: 'HTML',
  inputPlaceholder: 'Paste HTML source',
  outputLabel: 'Markdown',
  removed:
    'Unsafe parts of the HTML (scripts, styles, event handlers, forms or frames) were removed first.',
  tooDeep:
    'This HTML is nested too deeply to convert. Remove some of the wrapping elements and try again.',
  sample:
    '<h1>Quarterly update</h1>\n<p>Revenue grew <strong>18%</strong> on the previous quarter, led by the <a href="https://example.com/pricing">new pricing</a>.</p>\n<h2>Next steps</h2>\n<ul>\n  <li>Hire two support engineers</li>\n  <li>Ship the <em>mobile</em> app <del>in May</del> in June</li>\n</ul>\n<table>\n  <thead><tr><th>Region</th><th align="right">Customers</th></tr></thead>\n  <tbody>\n    <tr><td>Europe</td><td align="right">1,240</td></tr>\n    <tr><td>Americas</td><td align="right">980</td></tr>\n  </tbody>\n</table>\n<pre><code class="language-bash">npm run release</code></pre>\n<script>trackVisit()</script>',
});
