/**
 * A three-slide sample presentation, written in the browser: a title slide,
 * a bulleted slide with speaker notes and a callout, and a table. Its titles
 * and bullets are placeholders with no position of their own, as in real
 * decks, so the sample shows the layout and master being followed.
 */
import { buildPptx, escapeXml } from '@/engines/pptx-slides';
import { s } from './strings';

const EMU = 12_700;

function xfrm(x: number, y: number, w: number, h: number): string {
  return `<a:xfrm><a:off x="${x * EMU}" y="${y * EMU}"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm>`;
}

function run(text: string, attrs = '', fill = ''): string {
  return `<a:r><a:rPr lang="en-US"${attrs}>${fill}</a:rPr><a:t>${escapeXml(text)}</a:t></a:r>`;
}

function placeholder(id: number, ph: string, paragraphs: string, spPr = '', bodyPr = ''): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Placeholder ${id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${spPr}</p:spPr><p:txBody><a:bodyPr${bodyPr}/><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

function shape(id: number, geometry: string, box: string, fill: string, text = ''): string {
  const body = text
    ? `<p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/>${run(text, ' sz="2000" b="1"', '<a:solidFill><a:schemeClr val="bg1"/></a:solidFill>')}</a:p></p:txBody>`
    : '';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${box}<a:prstGeom prst="${geometry}"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln></p:spPr>${body}</p:sp>`;
}

const accent = (name: string, mods = '') =>
  `<a:solidFill><a:schemeClr val="${name}">${mods}</a:schemeClr></a:solidFill>`;

function cell(text: string, header: boolean, shaded: boolean): string {
  const fill = header
    ? accent('accent1')
    : shaded
      ? accent('accent1', '<a:lumMod val="20000"/><a:lumOff val="80000"/>')
      : '';
  const color = header ? '<a:solidFill><a:schemeClr val="bg1"/></a:solidFill>' : '';
  return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${run(text, ` sz="1800"${header ? ' b="1"' : ''}`, color)}</a:p></a:txBody><a:tcPr anchor="ctr">${fill}</a:tcPr></a:tc>`;
}

function table(rows: readonly (readonly string[])[]): string {
  const width = 840;
  const columns = [360, 240, 240];
  const body = rows
    .map(
      (row, index) =>
        `<a:tr h="${48 * EMU}">${row.map((text) => cell(text, index === 0, index % 2 === 0)).join('')}</a:tr>`,
    )
    .join('');
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${60 * EMU}" y="${160 * EMU}"/><a:ext cx="${width * EMU}" cy="${rows.length * 48 * EMU}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${columns.map((w) => `<a:gridCol w="${w * EMU}"/>`).join('')}</a:tblGrid>${body}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

const title = (id: number, text: string, spPr = '', bodyPr = '') =>
  placeholder(id, '<p:ph type="title"/>', `<a:p>${run(text)}</a:p>`, spPr, bodyPr);

/** The sample as a .pptx file. */
export async function samplePresentation(): Promise<File> {
  const agenda = [s.sampleAgenda1, s.sampleAgenda2, s.sampleAgenda3, s.sampleAgenda4]
    .map((item) => `<a:p>${run(item)}</a:p>`)
    .join('');
  const bytes = await buildPptx({
    title: s.sampleTitle,
    slides: [
      {
        shapes:
          shape(10, 'rect', xfrm(0, 380, 960, 160), accent('accent1')) +
          shape(11, 'ellipse', xfrm(780, 300, 120, 120), accent('accent2')) +
          title(2, s.sampleTitle, xfrm(60, 150, 700, 120), ' anchor="b"') +
          placeholder(
            3,
            '<p:ph idx="1"/>',
            `<a:p><a:pPr marL="0" indent="0"><a:buNone/></a:pPr>${run(s.sampleSubtitle, ' sz="2400"', accent('tx2'))}</a:p>`,
            xfrm(60, 280, 700, 60),
          ),
      },
      {
        shapes:
          title(2, s.sampleAgendaTitle) +
          placeholder(3, '<p:ph idx="1"/>', agenda, xfrm(60, 146, 560, 334)) +
          shape(12, 'roundRect', xfrm(660, 200, 240, 120), accent('accent6'), s.sampleCallout) +
          `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="13" name="Arrow"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(600, 260, 56, 0)}<a:prstGeom prst="straightConnector1"><a:avLst/></a:prstGeom><a:ln w="28575">${accent('accent6')}<a:tailEnd type="triangle"/></a:ln></p:spPr></p:cxnSp>`,
        notes: [s.sampleNote1, s.sampleNote2],
      },
      {
        shapes:
          title(2, s.sampleTableTitle) +
          table([
            [s.sampleRegion, s.sampleRevenue, s.sampleChange],
            [s.sampleNorth, s.sampleNorthRevenue, s.sampleNorthChange],
            [s.sampleSouth, s.sampleSouthRevenue, s.sampleSouthChange],
            [s.sampleOsaka, s.sampleOsakaRevenue, s.sampleOsakaChange],
          ]),
      },
    ],
  });
  return new File([bytes as Uint8Array<ArrayBuffer>], s.sampleName, {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
}
