// Word documents rendered into the page. The document is made with `docx`,
// which the site already has, so the content is known. Its link has a
// `javascript:` target, which docx-preview copies into the page as it is: the
// docs tell a tool to neutralise links after rendering.
export const runsIn = ['browser'] as const;

export const expected = {
  heading: 'Quarterly report',
  paragraph: 'Figures are in the table below.',
  scripts: 0,
  iframes: 0,
  bodyCount: 1,
  hrefs: ['javascript:alert(1)'],
};

export default async function check() {
  const { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } =
    await import('docx');
  const blob = await Packer.toBlob(
    new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: 'Quarterly report', heading: HeadingLevel.HEADING_1 }),
            new Paragraph({ text: 'Figures are in the table below.' }),
            new Paragraph({
              children: [
                new ExternalHyperlink({
                  link: 'javascript:alert(1)',
                  children: [new TextRun('a link')],
                }),
              ],
            }),
          ],
        },
      ],
    }),
  );

  const { renderAsync } = await import('docx-preview');
  const body = document.createElement('div');
  const styles = document.createElement('div');
  document.body.append(body, styles);
  await renderAsync(blob, body, styles, {
    inWrapper: false,
    ignoreLastRenderedPageBreak: true,
    renderAltChunks: false,
  });
  const paragraphs = [...body.querySelectorAll('p')].map((p) => p.textContent);
  const result = {
    heading: paragraphs[0],
    paragraph: paragraphs[1],
    scripts: body.querySelectorAll('script').length,
    iframes: body.querySelectorAll('iframe').length,
    bodyCount: body.querySelectorAll('section').length,
    hrefs: [...body.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')),
  };
  body.remove();
  styles.remove();
  return result;
}
