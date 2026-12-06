import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/css-playground', {
  page: 'Sample page',
  article: 'Article',
  form: 'Form',
  cards: 'Cards',
  width: 'Preview width',
  fill: 'Fill',
  tablet: 'Tablet 768',
  phone: 'Phone 375',

  cssPane: 'CSS',
  cssLabel: 'CSS to apply to the sample page',
  cssPlaceholder: 'body { font-family: system-ui; }',
  previewPane: 'Preview',
  previewTitle: 'Live preview of the sample page with your CSS',
  loadSample: 'Load the sample CSS',
  clearCss: 'Clear the CSS',
  copyCss: 'CSS',
  downloadCss: 'Save CSS',
  downloadPage: 'Save page',
  openFile: 'Open a CSS file',
  openFileHint: 'Drop, choose or paste a .css file to edit it here.',
  readFailed: (name: string) => `${name} could not be read as text.`,
  noCss: 'No CSS yet, so the preview shows the browser’s default styles.',

  summary: (lines: number, blocks: number) =>
    `${pluralize(lines, 'line')} · ${pluralize(blocks, 'block')}`,
  issuesTitle: (count: number) => `${pluralize(count, 'possible problem')} in the CSS`,
  moreIssues: (count: number) => `And ${pluralize(count, 'more')}.`,
  unclosedComment: (line: number) => `Line ${line}: a comment starts here and is never closed.`,
  unclosedString: (line: number) => `Line ${line}: a quoted string is not closed on its line.`,
  unclosedBlock: (line: number) => `Line ${line}: a “{” opened here has no matching “}”.`,
  strayClose: (line: number) => `Line ${line}: a “}” here has no “{” to close.`,

  documentTitle: 'CSS playground preview',

  sampleArticle: `<header class="site-header">
  <a class="brand" href="#top">Field Notes</a>
  <nav aria-label="Sections">
    <a href="#top">Journal</a>
    <a href="#top">Maps</a>
    <a href="#top">About</a>
  </nav>
</header>
<main id="top">
  <article class="post">
    <p class="kicker">Walking guide</p>
    <h1>Three days along the coast path</h1>
    <p class="lede">Cliffs, fishing villages and one very steep valley: a route for people who like a long walk and a late lunch.</p>
    <p>The path keeps close to the edge for most of the first day. Waymarks are frequent, but the fog rolls in fast after noon, so start early and carry a paper map.</p>
    <blockquote>
      <p>The best view is always one more headland away.</p>
    </blockquote>
    <h2>What to pack</h2>
    <ul>
      <li>Boots that are already broken in</li>
      <li>A waterproof layer, even in summer</li>
      <li>Two litres of water and something salty</li>
    </ul>
    <p>Each night ends in a village with a bus stop, so any day can be cut short. <a href="#top">See the full timetable</a>.</p>
    <table>
      <caption>Daily distances</caption>
      <thead><tr><th scope="col">Day</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Kilometres</th></tr></thead>
      <tbody>
        <tr><td>1</td><td>Harbour End</td><td>Gull Point</td><td>14</td></tr>
        <tr><td>2</td><td>Gull Point</td><td>Saltmarsh</td><td>18</td></tr>
        <tr><td>3</td><td>Saltmarsh</td><td>Northcove</td><td>11</td></tr>
      </tbody>
    </table>
  </article>
</main>
<footer class="site-footer"><p>Written on foot. Updated every spring.</p></footer>`,

  sampleForm: `<main id="top">
  <form class="panel" action="#top">
    <h1>Book a workshop place</h1>
    <p class="lede">Weekend pottery classes for beginners. Clay, tools and aprons are provided.</p>
    <div class="field">
      <label for="name">Full name</label>
      <input id="name" name="name" autocomplete="name" placeholder="Ada Lovelace">
    </div>
    <div class="field">
      <label for="email">Email address</label>
      <input id="email" name="email" type="email" autocomplete="email" placeholder="ada@example.com">
      <p class="hint">We send the confirmation and directions here.</p>
    </div>
    <div class="field">
      <label for="session">Session</label>
      <select id="session" name="session">
        <option>Saturday morning</option>
        <option>Saturday afternoon</option>
        <option>Sunday morning</option>
      </select>
    </div>
    <fieldset>
      <legend>Experience</legend>
      <label class="choice"><input type="radio" name="level" checked> First time</label>
      <label class="choice"><input type="radio" name="level"> I have used a wheel before</label>
    </fieldset>
    <div class="field">
      <label for="notes">Anything we should know?</label>
      <textarea id="notes" name="notes" rows="3"></textarea>
    </div>
    <label class="choice"><input type="checkbox" name="updates"> Tell me about new classes</label>
    <div class="actions">
      <button type="submit">Reserve my place</button>
      <button type="reset" class="secondary">Start again</button>
    </div>
  </form>
</main>`,

  sampleCards: `<main id="top">
  <h1>Plans for every team size</h1>
  <p class="lede">Every plan includes unlimited projects. Change or cancel whenever you like.</p>
  <div class="grid">
    <section class="card">
      <h2>Starter</h2>
      <p class="price">$0 <span>per month</span></p>
      <ul><li>Up to 3 people</li><li>Community support</li><li>1 GB storage</li></ul>
      <a class="button" href="#top">Start free</a>
    </section>
    <section class="card featured">
      <p class="badge">Most popular</p>
      <h2>Team</h2>
      <p class="price">$12 <span>per person, per month</span></p>
      <ul><li>Unlimited people</li><li>Email support</li><li>100 GB storage</li></ul>
      <a class="button" href="#top">Try it for 14 days</a>
    </section>
    <section class="card">
      <h2>Organisation</h2>
      <p class="price">$29 <span>per person, per month</span></p>
      <ul><li>Single sign-on</li><li>Audit history</li><li>1 TB storage</li></ul>
      <a class="button" href="#top">Talk to us</a>
    </section>
  </div>
</main>`,

  sampleCss: `/* A small stylesheet for all three sample pages. Edit anything. */
:root {
  --ink: #1d2433;
  --muted: #5b6475;
  --accent: #0b6e69;
  --paper: #fbfaf7;
  --line: #e3e0d8;
  color-scheme: light;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  padding: 2rem 1.25rem;
  font: 17px/1.6 system-ui, sans-serif;
  color: var(--ink);
  background: var(--paper);
}

main, .site-header, .site-footer {
  max-width: 44rem;
  margin: 0 auto;
}

h1, h2 { line-height: 1.2; }
h1 { font-size: clamp(1.8rem, 5vw, 2.6rem); margin: 0.2em 0 0.4em; }

a { color: var(--accent); }

.site-header {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  justify-content: space-between;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--line);
}
.site-header nav { display: flex; gap: 1rem; }
.brand { font-weight: 700; text-decoration: none; }

.kicker {
  margin: 2rem 0 0;
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent);
}
.lede { font-size: 1.2rem; color: var(--muted); }

blockquote {
  margin: 1.5rem 0;
  padding-left: 1rem;
  border-left: 4px solid var(--accent);
  font-style: italic;
}

table { width: 100%; border-collapse: collapse; margin: 1.5rem 0; }
caption { text-align: left; font-weight: 600; padding-bottom: 0.5rem; }
th, td { padding: 0.5rem; border-bottom: 1px solid var(--line); text-align: left; }

.panel, .card {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 1.5rem;
}
.field { margin-bottom: 1rem; }
label { display: block; font-weight: 600; margin-bottom: 0.25rem; }
input:not([type]), input[type="email"], select, textarea {
  width: 100%;
  padding: 0.6rem 0.75rem;
  font: inherit;
  border: 1px solid #8a8f99;
  border-radius: 8px;
}
.hint { margin: 0.25rem 0 0; font-size: 0.9rem; color: var(--muted); }
fieldset { border: 1px solid var(--line); border-radius: 8px; margin: 0 0 1rem; }
.choice { font-weight: 400; }
.actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1.5rem; }

button, .button {
  display: inline-block;
  padding: 0.65rem 1.1rem;
  font: inherit;
  font-weight: 600;
  color: #fff;
  background: var(--accent);
  border: 0;
  border-radius: 8px;
  text-decoration: none;
}
button.secondary { color: var(--accent); background: transparent; border: 1px solid var(--accent); }

.grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
}
.card.featured { border: 2px solid var(--accent); }
.badge { margin: 0; font-size: 0.8rem; font-weight: 700; color: var(--accent); }
.price { font-size: 2rem; font-weight: 700; margin: 0.5rem 0; }
.price span { font-size: 0.9rem; font-weight: 400; color: var(--muted); }

.site-footer { margin-top: 2rem; color: var(--muted); font-size: 0.9rem; }
`,
});
