import { code } from '@/lib/strings';
import { escapeHtml as x } from './convert';
import { s } from './strings';

/*
 * A small but genuine .odt package, built in memory for the sample button and
 * the tests: a mimetype entry stored first and uncompressed, as the format
 * requires, then content, styles and metadata.
 */

const NS = code`xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"`;

export function sampleContent(): string {
  const row = (time: string, activity: string) =>
    code`<table:table-row><table:table-cell><text:p>${x(time)}</text:p></table:table-cell><table:table-cell><text:p>${x(activity)}</text:p></table:table-cell></table:table-row>`;
  const item = (text: string) => code`<text:list-item><text:p>${x(text)}</text:p></text:list-item>`;
  return code`<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${NS} office:version="1.3"><office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style><text:list-style style:name="L1"><text:list-level-style-bullet text:level="1" text:bullet-char="•"/></text:list-style></office:automatic-styles><office:body><office:text><text:h text:outline-level="1">${x(s.sampleTitle)}</text:h><text:p>${x(s.sampleIntro)}</text:p><text:h text:outline-level="2">${x(s.sampleMeetHeading)}</text:h><text:p>${x(s.sampleMeet)} <text:span text:style-name="T1">${x(s.sampleMeetBold)}</text:span> ${x(s.sampleMeetEnd)}</text:p><text:h text:outline-level="2">${x(s.sampleBringHeading)}</text:h><text:list text:style-name="L1">${item(s.sampleBring1)}${item(s.sampleBring2)}${item(s.sampleBring3)}</text:list><text:h text:outline-level="2">${x(s.sampleScheduleHeading)}</text:h><table:table table:name="Schedule"><table:table-column table:number-columns-repeated="2"/><table:table-header-rows>${row(s.sampleTime, s.sampleActivity)}</table:table-header-rows>${row(s.sampleRow1Time, s.sampleRow1)}${row(s.sampleRow2Time, s.sampleRow2)}${row(s.sampleRow3Time, s.sampleRow3)}</table:table><text:p>${x(s.sampleClosing)}<text:note text:id="ftn1" text:note-class="footnote"><text:note-citation>1</text:note-citation><text:note-body><text:p>${x(s.sampleNote)}</text:p></text:note-body></text:note></text:p></office:text></office:body></office:document-content>`;
}

function sampleMeta(): string {
  return code`<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${NS} office:version="1.3"><office:meta><dc:title>${x(s.sampleTitle)}</dc:title><dc:creator>${x(s.sampleAuthor)}</dc:creator><meta:creation-date>2026-03-02T10:15:00</meta:creation-date><dc:date>2026-03-09T16:40:00</dc:date><meta:document-statistic meta:page-count="1"/></office:meta></office:document-meta>`;
}

/** Builds a package from its parts. */
export async function buildOdt(parts: Record<string, string>): Promise<Uint8Array> {
  const { strToU8, zipSync } = await import('fflate');
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    mimetype: [strToU8(code`application/vnd.oasis.opendocument.text`), { level: 0 }],
  };
  for (const [name, text] of Object.entries(parts)) files[name] = [strToU8(text), { level: 6 }];
  return zipSync(files);
}

export function buildSampleOdt(): Promise<Uint8Array> {
  return buildOdt({ 'content.xml': sampleContent(), 'meta.xml': sampleMeta() });
}
