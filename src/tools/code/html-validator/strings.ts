import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/html-validator', {
  inputLabel: 'HTML',
  placeholder: 'Paste HTML here, or drop an .html file',
  dropTitle: 'Drop an HTML file',
  resultTitle: 'Problems',
  emptyHint: 'Paste or drop HTML to check it for common mistakes.',
  sample: `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Spring menu</title>
</head>
<body>
  <header id="top">
    <img src="logo.png">
    <h1>Spring menu</h1>
  </header>
  <main>
    <section id="top">
      <h2>Starters</h2>
      <p>Asparagus with <b>wild garlic</p>
      <p>Pea soup, mint <center>new</center></p>
      <img src="" alt="Pea soup">
    </section>
    <form>
      <input type="email" id="email" name="email" name="address">
      <label for="email">Email</label>
    </form>
  </main>
</body>
</html>
`,

  // Options
  scope: 'Check as',
  scopePage: 'Whole page',
  scopeFragment: 'Fragment',
  scopeHelp: 'A fragment skips the rules that only make sense for a whole page.',

  // Rule names, as shown on the toggles and in the results
  ruleDoctypeFirst: 'Doctype first',
  ruleTitleRequire: 'Page has a title',
  ruleHtmlLangRequire: 'Page language declared',
  ruleMetaCharsetRequire: 'Character encoding declared',
  ruleTagPair: 'Tags closed and matched',
  ruleIdUnique: 'IDs unique',
  ruleAttrNoDuplication: 'No repeated attributes',
  ruleAltRequire: 'Images have alt text',
  ruleSrcNotEmpty: 'No empty src or href',
  ruleSpecCharEscape: 'Stray < and > escaped',
  ruleTagNoObsolete: 'No obsolete elements',
  ruleFrameTitleRequire: 'Frames have a title',
  ruleInputRequiresLabel: 'Form fields have a label',
  ruleInputRequiresLabelHelp:
    'Looks for a <label for> that names the field’s id. A field wrapped in its label is reported too.',

  // Messages, one or more per rule
  doctypeFirst: 'The page should start with <!DOCTYPE html>, before any other content.',
  titleMissing: 'The <head> has no <title>.',
  titleEmpty: 'The <title> is empty.',
  langMissing: 'The <html> element has no lang attribute.',
  langEmpty: 'The lang attribute of <html> is empty.',
  langInvalid: 'The lang attribute of <html> is not a valid language tag (such as en or pt-BR).',
  charsetMissing: 'The <head> has no <meta charset>.',
  charsetEmpty: 'The <meta charset> has no value.',
  tagNotClosed: (tags: string, openedOn: string) =>
    `Missing ${tags}: the element opened here, on line ${openedOn}, is still open when an element around it is closed.`,
  tagNotClosedAtEnd: (tags: string, openedOn: string) =>
    `Missing ${tags}: the element opened on line ${openedOn} is never closed.`,
  tagNoStart: (tag: string) => `${tag} closes an element that was never opened.`,
  tagPairOther: 'Tags are not closed in the order they were opened.',
  idDuplicate: (id: string) => `The id “${id}” is already used by another element.`,
  attrDuplicate: (name: string) => `The attribute ${name} appears twice on this element.`,
  altMissing: 'This <img> has no alt attribute. Use alt="" for an image that is only decoration.',
  altEmpty: (selector: string) => `This ${selector} needs a non-empty alt attribute.`,
  srcEmpty: (attribute: string, tag: string) =>
    `The ${attribute} attribute of this <${tag}> is empty.`,
  specChar: (char: string, entity: string) => `A stray “${char}” in text. Write it as ${entity}.`,
  obsolete: (tag: string) => `<${tag}> is obsolete and should not be used.`,
  frameTitle: (tag: string) => `This <${tag}> needs a title attribute that says what it shows.`,
  inputNoLabel: 'No <label for> names this field’s id.',
  ruleProblem: (rule: string) => `Breaks the rule “${rule}”.`,

  // Results
  colLine: 'Line',
  colColumn: 'Column',
  colSeverity: 'Severity',
  colRule: 'Rule',
  colProblem: 'Problem',
  colCode: 'Code',
  error: 'Error',
  warning: 'Warning',
  statErrors: 'Errors',
  statWarnings: 'Warnings',
  statLines: 'Lines checked',
  statRules: 'Rules on',
  found: (total: number, errors: number, warnings: number) =>
    `Found ${pluralize(total, 'problem')}: ${pluralize(errors, 'error')} and ${pluralize(warnings, 'warning')}.`,
  clean: (rules: number) =>
    rules === 1
      ? 'No problems found by the 1 rule that is on.'
      : `No problems found by the ${rules} rules that are on.`,
  noRules: 'Every rule is off, so nothing was checked. Turn at least one rule on.',
  truncated: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} problems. Fix these and check again to see the rest.`,
  notStandard:
    'This is a check for common mistakes, not a full conformance check against the HTML standard. HTML that passes can still have problems these rules do not look for.',
  tooSlow: 'Checking this HTML took too long and was stopped.',
  tooSlowDetail:
    'Very many stray < or > characters make the “Stray < and > escaped” rule slow: turn it off and try again. If it is still too slow, check the HTML in smaller pieces.',
});
