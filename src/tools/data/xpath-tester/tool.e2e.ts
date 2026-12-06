import { expect, openTool, test, watchPage } from '@e2e/support';

const FEED = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">
  <entry><title>One</title><media:thumbnail url="a.jpg"/></entry>
  <entry><title>Two</title></entry>
</feed>`;

test('evaluates XPath with namespaces, as XPath 1.0 says', async ({ page }) => {
  const watch = watchPage(page);
  await openTool(page, 'data/xpath-tester');
  await page.getByRole('textbox', { name: 'XML', exact: true }).fill(FEED);
  const expression = page.getByRole('textbox', { name: 'XPath expression' });

  await expression.fill('//d:entry/d:title');
  await expect(page.getByText('The expression matched 2 nodes.')).toBeVisible();
  await expect(page.getByRole('cell', { name: '/d:feed[1]/d:entry[2]/d:title[1]' })).toBeVisible();

  // An unprefixed name matches only elements in no namespace.
  await expression.fill('//entry');
  await expect(page.getByText('The expression matched nothing.')).toBeVisible();
  await expect(page.getByText(/write d:name to match its elements/)).toBeVisible();

  await expression.fill('//media:thumbnail/@url');
  await expect(page.getByRole('cell', { name: 'a.jpg' })).toBeVisible();

  await expression.fill('count(//d:entry) * 2');
  await expect(page.getByText('The expression returned a number.')).toBeVisible();

  await expression.fill('//nope:entry');
  await expect(page.getByText(/namespace prefix that the document does not declare/)).toBeVisible();

  await expression.fill('//d:entry[');
  await expect(page.getByText('That is not a valid XPath 1.0 expression.')).toBeVisible();
  watch.assertClean();
});

test('the path given for a node in a nested default namespace selects it', async ({ page }) => {
  await openTool(page, 'data/xpath-tester');
  await page
    .getByRole('textbox', { name: 'XML', exact: true })
    .fill('<html xmlns="urn:x"><body><svg xmlns="urn:svg"><rect/></svg></body></html>');
  const expression = page.getByRole('textbox', { name: 'XPath expression' });
  await expression.fill('//d:body/*/*');
  const path =
    "/d:html[1]/d:body[1]/*[local-name()='svg' and namespace-uri()='urn:svg'][1]/*[local-name()='rect' and namespace-uri()='urn:svg'][1]";
  await expect(page.getByRole('cell', { name: path })).toBeVisible();
  await expression.fill(path);
  await expect(page.getByText('The expression matched 1 node.')).toBeVisible();
});

test('the xml prefix needs no declaration', async ({ page }) => {
  await openTool(page, 'data/xpath-tester');
  await page
    .getByRole('textbox', { name: 'XML', exact: true })
    .fill('<r><p xml:lang="en">Hi</p></r>');
  await page.getByRole('textbox', { name: 'XPath expression' }).fill('//@xml:lang');
  await expect(page.getByText('The expression matched 1 node.')).toBeVisible();
  await expect(page.getByRole('cell', { name: '/r[1]/p[1]/@xml:lang' })).toBeVisible();
});
