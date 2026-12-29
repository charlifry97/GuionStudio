import JSZip from 'jszip';
import {
  LINE_PT,
  PAGE,
  SCRIPT_LOOK,
  SCRIPT_PT,
  TEXT_WIDTH,
  dialogueBreakText,
  paginate,
  STORY,
  TEXT_COLOR,
  hexOf,
  scriptLines,
  storyLines,
  type Look,
  type Seg,
} from './look';
import type { HighlightsPayload, ProjectMetadata } from '../types/guion';

/**
 * Escritores de archivos que reproducen lo que se ve en el editor:
 * el guion con el formato estándar de la vista impresa (look.ts) y las fichas de la
 * historia como su hoja.
 */

const LABELS: Array<[keyof ProjectMetadata, string]> = [
  ['guionista', 'Guionista'],
  ['version', 'Versión'],
  ['fecha', 'Fecha'],
  ['productora', 'Productora'],
  ['tipo de metraje', 'Tipo de metraje'],
  ['numero', 'Número de guionista'],
  ['contacto', 'Contacto'],
];

export function metadataRows(title: string, metadata?: Partial<ProjectMetadata>): string[] {
  const meta = metadata ?? {};
  const rows: string[] = title ? [`Título: ${title}`] : [];
  for (const [key, label] of LABELS) if (meta[key]) rows.push(`${label}: ${meta[key]}`);
  return rows;
}

const metaRowsOnly = (metadata?: Partial<ProjectMetadata>) => metadataRows('', metadata);

const subjectOf = (meta: Partial<ProjectMetadata>) =>
  Object.entries(meta)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}: ${v}`)
    .join(' | ');

const INVALID_XML_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g;

export function escapeXml(text: string): string {
  return text
    .replace(INVALID_XML_RE, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const tw = (inches: number) => Math.round(inches * 1440);

// ═════════════════════════════ Word (.docx) ═════════════════════════════

const SCRIPT_FONT = 'Courier New';

const fonts = (name: string) => `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:eastAsia="${name}" w:cs="${name}"/>`;

/** Elementos que no pueden quedar solos al pie de la página. */
const KEEP_WITH_NEXT = new Set(['ACT', 'SEQ', 'SCENE', 'CHARACTER', 'PARENTHETICAL']);

function scriptStyle(id: string, cls: string, name: string, look: Look): string {
  const ppr =
    (KEEP_WITH_NEXT.has(cls) ? '<w:keepNext/>' : '') +
    (look.rule ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="${hexOf(look.color)}"/></w:pBdr>` : '') +
    `<w:spacing w:before="0" w:after="0" w:line="${LINE_PT * 20}" w:lineRule="exact"/>` +
    (look.indent || look.right ? `<w:ind w:left="${tw(look.indent)}" w:right="${tw(look.right)}"/>` : '') +
    (look.align !== 'left' ? `<w:jc w:val="${look.align}"/>` : '');
  const size = SCRIPT_PT * 2;
  const rpr =
    fonts(SCRIPT_FONT) +
    (look.bold ? '<w:b/><w:bCs/>' : '') +
    (look.italic ? '<w:i/><w:iCs/>' : '') +
    `<w:color w:val="${hexOf(look.color)}"/>` +
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`;
  return (
    `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>` +
    `<w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`
  );
}

const SCRIPT_STYLE_IDS: Record<string, [string, string]> = {
  ACTION: ['ScriptAction', 'Script Action'],
  ACT: ['ScriptAct', 'Script Act'],
  SEQ: ['ScriptSeq', 'Script Sequence'],
  SCENE: ['ScriptScene', 'Script Scene'],
  CHARACTER: ['ScriptCharacter', 'Script Character'],
  PARENTHETICAL: ['ScriptParenthetical', 'Script Parenthetical'],
  DIALOGUE: ['ScriptDialogue', 'Script Dialogue'],
  TRANSITION: ['ScriptTransition', 'Script Transition'],
};

function stylesXml(script: boolean): string {
  const body = script ? SCRIPT_FONT : STORY.font;
  const size = (script ? SCRIPT_PT : STORY.pt) * 2;
  // Guion: interlineado exacto de 12 pt (6 líneas por pulgada)
  const spacing = script ? `w:line="${LINE_PT * 20}" w:lineRule="exact"` : `w:line="${Math.round(240 * STORY.line)}" w:lineRule="auto"`;
  const heading = script ? SCRIPT_FONT : STORY.heading;
  const titleSize = script ? SCRIPT_PT * 2 : 48;
  const headSize = script ? SCRIPT_PT * 2 : STORY.headingPt * 2;
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults>' +
    `<w:rPrDefault><w:rPr>${fonts(body)}<w:color w:val="${TEXT_COLOR}"/>` +
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="es-ES" w:eastAsia="es-ES" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" ${spacing}/></w:pPr></w:pPrDefault>` +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    (script
      ? '<w:pPr><w:spacing w:before="4320" w:after="480"/><w:jc w:val="center"/></w:pPr>'
      : '<w:pPr><w:keepNext/><w:spacing w:before="0" w:after="120"/></w:pPr>') +
    `<w:rPr>${fonts(heading)}<w:b/><w:bCs/><w:sz w:val="${titleSize}"/><w:szCs w:val="${titleSize}"/></w:rPr></w:style>` +
    '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    (script
      ? '<w:pPr><w:spacing w:after="120"/><w:jc w:val="center"/></w:pPr><w:rPr></w:rPr>'
      : '<w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="12" w:color="D9D6CF"/></w:pBdr><w:spacing w:after="360"/></w:pPr>' +
        '<w:rPr><w:color w:val="6B6B6B"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>') +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:keepNext/><w:keepLines/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="8" w:color="D9D6CF"/></w:pBdr>' +
    '<w:spacing w:before="480" w:after="240"/><w:outlineLvl w:val="0"/></w:pPr>' +
    `<w:rPr>${fonts(heading)}<w:b/><w:bCs/><w:sz w:val="${headSize}"/><w:szCs w:val="${headSize}"/></w:rPr></w:style>` +
    (script
      ? Object.entries(SCRIPT_STYLE_IDS)
          .map(([cls, [id, name]]) => scriptStyle(id, cls, name, SCRIPT_LOOK[cls]))
          .join('')
      : '') +
    '</w:styles>'
  );
}

function docxRuns(segs: Seg[], extra = ''): string {
  return segs
    .map(({ text, bg }) => {
      const rpr = extra || bg ? `<w:rPr>${extra}${bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>` : ''}</w:rPr>` : '';
      return text
        .split('\t')
        .map((part, i) => (i ? `<w:r>${rpr}<w:tab/></w:r>` : '') + (part ? `<w:r>${rpr}<w:t xml:space="preserve">${escapeXml(part)}</w:t></w:r>` : ''))
        .join('');
    })
    .join('');
}

/** Final de la portada: packDocx lo cambia por un salto de sección. */
const COVER_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';

const para = (text: string, style?: string) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${docxRuns([{ text, bg: null }])}</w:p>`;

async function packDocx(
  bodyXml: string,
  script: boolean,
  title: string,
  author: string,
  subject = ''
): Promise<Uint8Array> {
  const margins = script
    ? `<w:pgMar w:top="${tw(PAGE.top)}" w:right="${tw(PAGE.right)}" w:bottom="${tw(PAGE.bottom)}" w:left="${tw(PAGE.left)}" w:header="720" w:footer="720" w:gutter="0"/>`
    : '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>';
  // Guion: número de página arriba a la derecha («2.»), sin número en la primera página
  // del guion; la portada va en su propia sección y no cuenta
  const header = script ? '<w:headerReference w:type="default" r:id="rId3"/>' : '';
  const scriptSect = script ? '<w:pgNumType w:start="1"/><w:titlePg/>' : '';
  const body = script
    ? bodyXml.replace(COVER_BREAK, `<w:p><w:pPr><w:sectPr><w:pgSz w:w="12240" w:h="15840"/>${margins}</w:sectPr></w:pPr></w:p>`)
    : bodyXml;
  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<w:body>${body}<w:sectPr>${header}<w:pgSz w:w="12240" w:h="15840"/>${margins}${scriptSect}</w:sectPr></w:body></w:document>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      (script ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : '') +
      '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>'
  );
  zip.file('word/document.xml', documentXml);
  zip.file(
    'word/_rels/document.xml.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>' +
      (script ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : '') +
      '</Relationships>'
  );
  if (script) {
    const r = (inner: string) => `<w:r><w:rPr>${fonts(SCRIPT_FONT)}<w:sz w:val="${SCRIPT_PT * 2}"/></w:rPr>${inner}</w:r>`;
    zip.file(
      'word/header1.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:p><w:pPr><w:jc w:val="right"/></w:pPr>' +
        r('<w:fldChar w:fldCharType="begin"/>') +
        r('<w:instrText xml:space="preserve"> PAGE </w:instrText>') +
        r('<w:fldChar w:fldCharType="separate"/>') +
        r('<w:t>2</w:t>') +
        r('<w:fldChar w:fldCharType="end"/>') +
        r('<w:t>.</w:t>') +
        '</w:p></w:hdr>'
    );
  }
  zip.file('word/styles.xml', stylesXml(script));
  // Si falta la letra del editor, Word y LibreOffice usan una parecida
  zip.file(
    'word/fontTable.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      `<w:font w:name="${STORY.font}"><w:altName w:val="Arial"/><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font>` +
      `<w:font w:name="${STORY.heading}"><w:altName w:val="Georgia"/><w:family w:val="roman"/><w:pitch w:val="variable"/></w:font>` +
      `<w:font w:name="${SCRIPT_FONT}"><w:family w:val="modern"/><w:pitch w:val="fixed"/></w:font>` +
      '</w:fonts>'
  );
  zip.file(
    'docProps/core.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${escapeXml(title)}</dc:title>` +
      `<dc:creator>${escapeXml(author || 'GuionStudio')}</dc:creator>` +
      (subject ? `<dc:subject>${escapeXml(subject)}</dc:subject>` : '') +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created>` +
      `<dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>` +
      '</cp:coreProperties>'
  );
  zip.file(
    'docProps/app.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
      '<Application>GuionStudio</Application></Properties>'
  );
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function scriptDocx(
  text: string,
  title: string,
  metadata: Partial<ProjectMetadata> = {},
  highlights?: HighlightsPayload
): Promise<Uint8Array> {
  const body: string[] = [];
  const rows = metaRowsOnly(metadata);
  // Portada: título y datos, como en Final Draft; el guion empieza en la página siguiente
  if (title || rows.length) {
    if (title) body.push(para(title.toUpperCase(), 'Title'));
    for (const row of rows) body.push(para(row, 'Subtitle'));
    body.push(COVER_BREAK);
  }
  for (const line of scriptLines(text, highlights)) {
    if (line.cls === 'BLANK') {
      body.push('<w:p><w:pPr><w:pStyle w:val="ScriptAction"/></w:pPr></w:p>');
      continue;
    }
    const [style] = SCRIPT_STYLE_IDS[line.cls] ?? SCRIPT_STYLE_IDS.ACTION;
    // El número de escena queda en el margen, a la izquierda del encabezado
    const numbered = line.number !== undefined;
    // Lo que falte hasta el espacio mínimo del formato va como espacio antes del párrafo
    const space = line.space ? `<w:spacing w:before="${line.space * LINE_PT * 20}"/>` : '';
    const ppr =
      `<w:pPr><w:pStyle w:val="${style}"/>${numbered ? '<w:tabs><w:tab w:val="left" w:pos="0"/></w:tabs>' : ''}` +
      `${space}${numbered ? '<w:ind w:left="0" w:hanging="720"/>' : ''}</w:pPr>`;
    const number = numbered ? docxRuns([{ text: `${line.number}.\t`, bg: null }]) : '';
    body.push(`<w:p>${ppr}${number}${docxRuns(line.segs)}</w:p>`);
  }
  return packDocx(body.join(''), true, title, metadata.guionista || 'GuionStudio', subjectOf({ ...metadata, titulo: title }));
}

/** Fichas de la historia: encabezado del apartado y el texto con la letra del editor. */
export async function storyDocx(
  title: string,
  sections: Array<[string, string]>,
  subtitle = '',
  author = ''
): Promise<Uint8Array> {
  const body: string[] = [];
  const single = sections.length === 1;
  body.push(para(single ? sections[0][0] : title, 'Title'));
  if (subtitle) body.push(para(subtitle, 'Subtitle'));
  for (const [heading, text] of sections) {
    if (!single) body.push(para(heading, 'Heading1'));
    for (const segs of storyLines(text.replace(/\r\n?/g, '\n'))) {
      body.push(segs.length ? `<w:p>${docxRuns(segs)}</w:p>` : '<w:p/>');
    }
  }
  return packDocx(body.join(''), false, title, author || 'GuionStudio');
}

// ═════════════════════════════ PDF ═════════════════════════════

const PT = 72;
const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94,
  '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, 'Œ': 0x8c, 'œ': 0x9c, 'Š': 0x8a, 'š': 0x9a,
};

function pdfString(s: string): string {
  let out = '';
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`;
    else if (code >= 32 && code < 127) out += ch;
    else if (code >= 160 && code <= 255) out += `\\${code.toString(8).padStart(3, '0')}`;
    else if (WIN_ANSI[ch]) out += `\\${WIN_ANSI[ch].toString(8).padStart(3, '0')}`;
    else out += '?';
  }
  return out;
}

// Anchuras de Helvetica (1/1000 em) para ajustar las líneas de las fichas
const HELV: Record<string, number> = {};
' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~'
  .split('')
  .forEach((ch, i) => {
    HELV[ch] = [
      278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
      556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
      778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556,
      278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260,
      334, 584,
    ][i];
  });

function helvWidth(ch: string): number {
  if (HELV[ch]) return HELV[ch];
  const base = ch.normalize('NFD')[0];
  if (base !== ch && HELV[base]) return HELV[base];
  return '—…'.includes(ch) ? 1000 : 556;
}

/** Corta un texto en líneas que caben en `max`, devolviendo posiciones [inicio, fin). */
function wrap(text: string, max: number, width: (ch: string) => number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = 0;
  while (start < text.length) {
    let used = 0;
    let end = start;
    let lastSpace = -1;
    while (end < text.length && used + width(text[end]) <= max) {
      if (text[end] === ' ') lastSpace = end;
      used += width(text[end]);
      end++;
    }
    if (end < text.length) {
      if (lastSpace > start) end = lastSpace;
      else if (end === start) end = start + 1;
    }
    out.push([start, end]);
    start = end;
    while (text[start] === ' ') start++;
  }
  return out.length ? out : [[0, 0]];
}

const rgb = (hex: string) =>
  [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');

type FontKey = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7';
const PDF_FONTS: Record<FontKey, string> = {
  F1: 'Courier',
  F2: 'Courier-Bold',
  F3: 'Courier-Oblique',
  F4: 'Courier-BoldOblique',
  F5: 'Helvetica',
  F6: 'Times-Bold',
  F7: 'Helvetica-Bold',
};

class PdfPages {
  pages: string[][] = [];
  ops: string[] = [];
  y: number;
  constructor(readonly top: number, readonly bottom: number) {
    this.y = PAGE.height * PT - top;
  }
  get atTop() {
    return this.y >= PAGE.height * PT - this.top - 0.01;
  }
  newPage() {
    this.pages.push(this.ops);
    this.ops = [];
    this.y = PAGE.height * PT - this.top;
  }
  ensure(height: number) {
    if (this.y - height < this.bottom && !this.atTop) this.newPage();
  }
  gap(points: number) {
    if (!this.atTop) this.y -= points;
  }
  text(x: number, baseline: number, font: FontKey, size: number, color: string, s: string) {
    if (!s) return;
    this.ops.push(`BT ${rgb(color)} rg /${font} ${size.toFixed(2)} Tf ${x.toFixed(2)} ${baseline.toFixed(2)} Td (${pdfString(s)}) Tj ET`);
  }
  rect(x: number, y: number, w: number, h: number, color: string) {
    this.ops.push(`${rgb(color)} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }
  rule(x1: number, x2: number, y: number, color: string, width = 0.75) {
    this.ops.push(`${rgb(color)} RG ${width} w ${x1.toFixed(2)} ${y.toFixed(2)} m ${x2.toFixed(2)} ${y.toFixed(2)} l S`);
  }
  finish(info: { title: string; author: string; subject: string }): Uint8Array {
    if (this.ops.length || !this.pages.length) this.newPage();
    const chunks: string[] = ['%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'];
    let offset = chunks[0].length;
    const offsets: number[] = [];
    const add = (num: number, content: string) => {
      offsets[num] = offset;
      const block = `${num} 0 obj\n${content}\nendobj\n`;
      chunks.push(block);
      offset += block.length;
    };
    const keys = Object.keys(PDF_FONTS) as FontKey[];
    const first = 3 + keys.length;
    const n = this.pages.length;
    const pageObjs = Array.from({ length: n }, (_, i) => first + i * 2);
    add(1, '<< /Type /Catalog /Pages 2 0 R >>');
    add(2, `<< /Type /Pages /Kids [${pageObjs.map((p) => `${p} 0 R`).join(' ')}] /Count ${n} >>`);
    keys.forEach((key, i) =>
      add(3 + i, `<< /Type /Font /Subtype /Type1 /BaseFont /${PDF_FONTS[key]} /Encoding /WinAnsiEncoding >>`)
    );
    const fontRes = keys.map((key, i) => `/${key} ${3 + i} 0 R`).join(' ');
    this.pages.forEach((ops, i) => {
      const stream = ops.join('\n');
      add(
        pageObjs[i],
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width * PT} ${PAGE.height * PT}] ` +
          `/Contents ${pageObjs[i] + 1} 0 R /Resources << /Font << ${fontRes} >> >> >>`
      );
      add(pageObjs[i] + 1, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    });
    const total = first + n * 2;
    const xref = offset;
    const rows = [`xref\n0 ${total}\n`, '0000000000 65535 f \n'];
    for (let i = 1; i < total; i++) rows.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    chunks.push(
      rows.join('') +
        `trailer\n<< /Size ${total} /Root 1 0 R /Info << /Title (${pdfString(info.title)}) /Author (${pdfString(info.author)}) ` +
        `/Subject (${pdfString(info.subject)}) /Producer (GuionStudio) >> >>\nstartxref\n${xref}\n%%EOF\n`
    );
    const raw = chunks.join('');
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i) & 0xff;
    return bytes;
  }
}

/** Dibuja una línea con sus resaltados; `x` es el inicio del texto, `w` la anchura de cada carácter. */
function drawSegs(
  pdf: PdfPages,
  segs: Seg[],
  from: number,
  to: number,
  x: number,
  baseline: number,
  size: number,
  lh: number,
  font: FontKey,
  color: string,
  width: (ch: string) => number
) {
  let pos = 0;
  let cursor = x;
  const runs: Array<[number, string]> = [];
  for (const seg of segs) {
    const s = Math.max(from, pos);
    const e = Math.min(to, pos + seg.text.length);
    if (e > s) {
      const piece = seg.text.slice(s - pos, e - pos);
      const w = Array.from(piece).reduce((sum, ch) => sum + (width(ch) * size) / 1000, 0);
      if (seg.bg) pdf.rect(cursor, baseline - (lh - size) / 2 - size * 0.22, w, lh, seg.bg);
      runs.push([cursor, piece]);
      cursor += w;
    }
    pos += seg.text.length;
  }
  for (const [rx, piece] of runs) pdf.text(rx, baseline, font, size, color, piece);
}

const courierWidth = () => 600;

export function scriptPdf(
  text: string,
  title: string,
  metadata: Partial<ProjectMetadata> = {},
  highlights?: HighlightsPayload
): Uint8Array {
  const pdf = new PdfPages(PAGE.top * PT, PAGE.bottom * PT);
  const left = PAGE.left * PT;
  const textWidth = TEXT_WIDTH * PT;
  const charW = (600 * SCRIPT_PT) / 1000;
  const rows = metaRowsOnly(metadata);

  // Portada: título centrado y datos; el guion empieza en la página siguiente
  if (title || rows.length) {
    let y = PAGE.height * PT * 0.6;
    const center = (s: string, font: FontKey) => {
      pdf.text(left + (textWidth - s.length * charW) / 2, y, font, SCRIPT_PT, TEXT_COLOR, s);
      y -= LINE_PT;
    };
    if (title) {
      center(title.toUpperCase(), 'F2');
      y -= LINE_PT * 3;
    }
    rows.forEach((row) => center(row, 'F1'));
    pdf.newPage();
  }

  const top = PAGE.height * PT - PAGE.top * PT;
  paginate(text, highlights).forEach((page, p) => {
    if (p > 0) pdf.newPage();
    // Número de página arriba a la derecha, desde la segunda: «2.»
    if (page.number > 1) {
      const label = `${page.number}.`;
      pdf.text(left + textWidth - label.length * charW, PAGE.height * PT - PAGE.number * PT - SCRIPT_PT * 0.8, 'F1', SCRIPT_PT, TEXT_COLOR, label);
    }
    page.rows.forEach((row, r) => {
      if (row.cls === 'BLANK') return;
      const { look } = row;
      const font: FontKey = look.bold && look.italic ? 'F4' : look.bold ? 'F2' : look.italic ? 'F3' : 'F1';
      const color = hexOf(look.color);
      const baseline = top - r * LINE_PT - SCRIPT_PT * 0.8;
      const x0 = left + look.indent * PT;
      const max = textWidth - (look.indent + look.right) * PT;
      const w = row.text.length * charW;
      const x = look.align === 'center' ? x0 + (max - w) / 2 : look.align === 'right' ? x0 + max - w : x0;
      if (row.scene !== undefined) {
        const label = `${row.scene}.`;
        pdf.text(left - (label.length + 1) * charW, baseline, font, SCRIPT_PT, color, label);
      }
      drawSegs(pdf, row.segs, 0, row.text.length, x, baseline, SCRIPT_PT, LINE_PT, font, color, courierWidth);
      if (look.rule) pdf.rule(left, left + textWidth, baseline - 3, color);
    });
  });
  return pdf.finish({ title, author: metadata.guionista ?? '', subject: subjectOf({ ...metadata, titulo: title }) });
}

export function storyPdf(
  heading: string,
  text: string,
  metadata: Partial<ProjectMetadata> = {},
  title = ''
): Uint8Array {
  const margin = PT;
  const pdf = new PdfPages(margin, margin);
  const width = PAGE.width * PT - margin * 2;
  const size = STORY.pt;
  const lh = size * STORY.line;

  pdf.text(margin, pdf.y - STORY.headingPt * 0.8, 'F6', STORY.headingPt, TEXT_COLOR, heading);
  pdf.y -= STORY.headingPt * 1.4;
  const details = metadataRows(title, metadata).join(' · ');
  if (details) {
    for (const [s, e] of wrap(details, (width * 1000) / 9, helvWidth)) {
      pdf.text(margin, pdf.y - 9 * 0.8, 'F5', 9, '6B6B6B', details.slice(s, e));
      pdf.y -= 9 * 1.5;
    }
  }
  pdf.y -= 6;
  pdf.rule(margin, margin + width, pdf.y, 'D9D6CF', 0.5);
  pdf.y -= 18;

  for (const segs of storyLines(text.replace(/\t/g, '    '))) {
    const line = segs.map((s) => s.text).join('');
    if (!line) {
      pdf.ensure(lh);
      pdf.y -= lh;
      continue;
    }
    for (const [s, e] of wrap(line, (width * 1000) / size, helvWidth)) {
      pdf.ensure(lh);
      drawSegs(pdf, segs, s, e, margin, pdf.y - lh / 2 - size * 0.3, size, lh, 'F5', TEXT_COLOR, helvWidth);
      pdf.y -= lh;
    }
  }
  return pdf.finish({ title: title || heading, author: metadata.guionista ?? '', subject: subjectOf({ ...metadata, titulo: title }) });
}

// ── Personajes: el modelo actancial y el recorrido ──

const SIDE = PT * 0.75;
const SHEET = PAGE.width * PT - SIDE * 2;

function peopleSheet(project: string, heading: string, note: string): PdfPages {
  const pdf = new PdfPages(SIDE, SIDE);
  for (const [s, e] of wrap(heading, (SHEET * 1000) / 22, helvWidth)) {
    pdf.text(SIDE, pdf.y - 18, 'F6', 20, TEXT_COLOR, heading.slice(s, e));
    pdf.y -= 26;
  }
  const line = [project, note].filter(Boolean).join(' · ');
  for (const [s, e] of wrap(line, (SHEET * 1000) / 9, helvWidth)) {
    pdf.text(SIDE, pdf.y - 9, 'F5', 9, '6B6B6B', line.slice(s, e));
    pdf.y -= 13;
  }
  pdf.y -= 16;
  return pdf;
}

/**
 * El esquema clásico: destinador → objeto → destinatario arriba, ayudante → sujeto ← oponente
 * abajo (en ese orden en `boxes`), con los ejes del saber, del deseo y del poder.
 */
export function modelPdf(
  project: string,
  heading: string,
  note: string,
  /** `help`: qué es ese papel, en pequeño debajo de su nombre */
  boxes: { label: string; help?: string; names: string[] }[],
  axes: [string, string, string]
): Uint8Array {
  const pdf = peopleSheet(project, heading, note);
  const gap = 44;
  const w = (SHEET - gap * 2) / 3;
  const lh = 15;
  const GREY = '6B6B6B';
  const lines = boxes.map((b) => b.names.flatMap((n) => wrap(n, (w * 1000) / 11, helvWidth).map(([s, e]) => n.slice(s, e))));
  const helps = boxes.map(({ help = '' }) => (help ? wrap(help, (w * 1000) / 8.5, helvWidth).map(([s, e]) => help.slice(s, e).trim()) : []));
  const widthOf = (s: string, size: number) => ([...s].reduce((n, c) => n + helvWidth(c), 0) * size) / 1000;
  const centre = (s: string, x: number, y: number, font: FontKey, size: number, color: string) => pdf.text(x - widthOf(s, size) / 2, y, font, size, color, s);
  const arrow = (x: number, y: number, dx: number, dy: number) => {
    const [tx, ty] = [x + dx, y + dy];
    const [ux, uy] = [Math.sign(dx), Math.sign(dy)];
    const at = (back: number, side: number) => `${(tx - ux * back - uy * side).toFixed(2)} ${(ty - uy * back - ux * side).toFixed(2)}`;
    pdf.ops.push(
      `${rgb(TEXT_COLOR)} RG 1.4 w ${x.toFixed(2)} ${y.toFixed(2)} m ${at(9, 0)} l S`,
      `${rgb(TEXT_COLOR)} rg ${tx.toFixed(2)} ${ty.toFixed(2)} m ${at(11, 4.5)} l ${at(11, -4.5)} l f`
    );
  };
  const axis = (label: string, above: boolean) => {
    if (above) {
      centre(label, SIDE + SHEET / 2, pdf.y - 10, 'F5', 10, GREY);
      pdf.y -= 16;
    }
    pdf.rule(SIDE + w * 0.5, SIDE + SHEET - w * 0.5, pdf.y, TEXT_COLOR, 1);
    if (!above) centre(label, SIDE + SHEET / 2, pdf.y - 14, 'F5', 10, GREY);
    pdf.y -= above ? 24 : 34;
  };
  // Lo que no cabe en su sitio sigue debajo, con el nombre del papel
  const MAX = 14;
  const rest: { label: string; lines: string[] }[] = [];
  /** Dibuja una fila de tres papeles y devuelve la altura de sus títulos */
  const row = (from: number): number => {
    const three = lines.slice(from, from + 3);
    const under = Math.max(...helps.slice(from, from + 3).map((h) => h.length)) * 11;
    pdf.ensure(30 + under + Math.max(...three.map((l) => Math.min(l.length, MAX))) * lh);
    const top = pdf.y;
    three.forEach((list, i) => {
      const x = SIDE + i * (w + gap) + w / 2;
      const label = boxes[from + i].label;
      centre(label.toLocaleUpperCase(), x, top - 11, 'F7', 11, TEXT_COLOR);
      helps[from + i].forEach((s, n) => centre(s, x, top - 23 - n * 11, 'F5', 8.5, GREY));
      list.slice(0, MAX).forEach((s, n) => centre(s, x, top - 29 - under - n * lh, 'F5', 11, TEXT_COLOR));
      if (list.length > MAX) rest.push({ label, lines: list.slice(MAX) });
    });
    pdf.y = top - 24 - under - Math.max(...three.map((l) => Math.min(l.length, MAX))) * lh;
    return top - 7;
  };
  axis(axes[0], true);
  const upper = row(0);
  arrow(SIDE + w + 4, upper, gap - 8, 0);
  arrow(SIDE + w * 2 + gap + 4, upper, gap - 8, 0);
  const middle = SIDE + SHEET / 2;
  const tall = 78;
  pdf.ensure(tall);
  pdf.y -= 4;
  arrow(middle, pdf.y - tall, 0, tall);
  centre(axes[1], middle + w * 0.5, pdf.y - tall / 2 - 3, 'F5', 10, GREY);
  pdf.y -= tall + 10;
  const lower = row(3);
  arrow(SIDE + w + 4, lower, gap - 8, 0);
  arrow(SIDE + w * 2 + gap * 2 - 4, lower, 8 - gap, 0);
  pdf.y -= 8;
  axis(axes[2], false);
  for (const { label, lines: more } of rest) {
    pdf.ensure(lh * 2);
    pdf.text(SIDE, pdf.y - 10, 'F7', 9, GREY, label);
    pdf.y -= lh;
    for (const s of more) {
      pdf.ensure(lh);
      pdf.text(SIDE, pdf.y - 11, 'F5', 11, TEXT_COLOR, s);
      pdf.y -= lh;
    }
  }
  return pdf.finish({ title: heading, author: '', subject: project });
}

/** Una fila por personaje y una columna por escena; lo que no cabe a lo ancho sigue debajo */
export function journeyPdf(
  project: string,
  heading: string,
  corner: string,
  rows: { name: string; cells: { number: number; text: string; turn: boolean }[] }[],
  legend: [string, string][]
): Uint8Array {
  const pdf = peopleSheet(project, heading, legend.map(([short, long]) => `${short}: ${long}`).join(' · '));
  const nameW = 112;
  const longest = Math.max(2, ...rows.flatMap((r) => r.cells.map((c) => c.text.length)));
  const cw = Math.max(24, longest * 5 + 8);
  const per = Math.floor((SHEET - nameW) / cw);
  const lh = 18;
  const total = rows[0]?.cells.length ?? 0;
  for (let from = 0; from < total; from += per) {
    const header = () => {
      pdf.text(SIDE, pdf.y - 11, 'F7', 8, '6B6B6B', corner);
      rows[0].cells.slice(from, from + per).forEach((c, i) => pdf.text(SIDE + nameW + i * cw + 4, pdf.y - 11, 'F7', 8, '6B6B6B', String(c.number)));
      pdf.y -= lh;
      pdf.rule(SIDE, SIDE + SHEET, pdf.y + 2, 'D9D6CF', 0.5);
    };
    pdf.ensure(lh * Math.min(rows.length + 1, 6));
    header();
    for (const row of rows) {
      if (pdf.y - lh < pdf.bottom) {
        pdf.newPage();
        header();
      }
      const [s, e] = wrap(row.name, ((nameW - 8) * 1000) / 9, helvWidth)[0] ?? [0, 0];
      pdf.text(SIDE, pdf.y - 12, 'F7', 9, TEXT_COLOR, row.name.slice(s, e) + (e < row.name.length ? '…' : ''));
      row.cells.slice(from, from + per).forEach((c, i) => {
        const x = SIDE + nameW + i * cw;
        if (c.turn) pdf.rect(x + 1, pdf.y - lh + 1, cw - 2, lh - 2, 'F5D409');
        pdf.text(x + 4, pdf.y - 12, c.turn ? 'F7' : 'F5', 8.5, TEXT_COLOR, c.text);
      });
      pdf.y -= lh;
    }
    pdf.y -= 16;
  }
  return pdf.finish({ title: heading, author: '', subject: project });
}

// ═════════════════════════════ HTML ═════════════════════════════

const FONT_LINK =
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400;1,700&family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">';

const SCRIPT_CLASS: Record<string, string> = {
  ACT: 'act',
  SEQ: 'seq',
  SCENE: 'scene',
  CHARACTER: 'character',
  DIALOGUE: 'dialogue',
  PARENTHETICAL: 'parenthetical',
  TRANSITION: 'transition',
  ACTION: 'action',
};

function htmlSegs(segs: Seg[]): string {
  return segs
    .map(({ text, bg }) =>
      bg ? `<mark style="background:#${bg};color:inherit">${escapeXml(text)}</mark>` : escapeXml(text)
    )
    .join('');
}

function metaTags(metadata: Partial<ProjectMetadata>): string[] {
  return Object.entries(metadata)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `<meta name="${escapeXml(k)}" content="${escapeXml(String(v))}">`);
}

export function scriptHtml(
  text: string,
  title: string,
  metadata: Partial<ProjectMetadata> = {},
  highlights?: HighlightsPayload
): string {
  const css = [
    'html { background: #ebe9e4; }',
    `body { box-sizing: border-box; max-width: ${PAGE.width}in; margin: 0.5in auto; padding: ${PAGE.top}in ${PAGE.right}in ${PAGE.bottom}in ${PAGE.left}in;`,
    `  background: #fff; color: #${TEXT_COLOR}; font-family: 'Courier Prime', 'Courier New', monospace; font-size: ${SCRIPT_PT}pt;`,
    `  line-height: ${LINE_PT}pt; white-space: pre-wrap; box-shadow: 0 6px 24px rgba(0,0,0,.08); }`,
    'header { text-align: center; white-space: normal; padding: 2.5in 0 1in; margin-bottom: 1in; border-bottom: 1px dashed #d5d0c6; }',
    `header h1 { font-size: 1.25em; text-transform: uppercase; margin: 0 0 2em; }`,
    'header p { margin: 0; }',
    `.blank { height: ${LINE_PT}pt; }`,
    '.act, .seq, .scene, .character, .parenthetical { break-after: avoid; page-break-after: avoid; }',
    '[data-scene] { position: relative; }',
    "[data-scene]::before { content: attr(data-scene) '.'; position: absolute; right: 100%; margin-right: 0.5em; font-weight: 700; }",
    ...Object.entries(SCRIPT_CLASS).map(([cls, name]) => {
      const l = SCRIPT_LOOK[cls];
      return (
        `.${name} { margin: 0 ${l.right}in 0 ${l.indent}in; text-align: ${l.align}; color: #${hexOf(l.color)};` +
        ` font-weight: ${l.bold ? 700 : 400}; font-style: ${l.italic ? 'italic' : 'normal'};` +
        (l.rule ? ` border-bottom: 1px solid #${hexOf(l.color)}; padding-bottom: 2pt;` : '') +
        ' }'
      );
    }),
    `@media print { html { background: none; } body { max-width: none; margin: 0; padding: 0; box-shadow: none; }`,
    `  header { border: 0; page-break-after: always; } @page { size: letter; margin: ${PAGE.top}in ${PAGE.right}in ${PAGE.bottom}in ${PAGE.left}in; } }`,
  ].join('\n');
  const rows = metaRowsOnly(metadata);
  const body = scriptLines(text, highlights).map((line) =>
    line.cls === 'BLANK'
      ? '<div class="blank"></div>'
      : `<div class="${SCRIPT_CLASS[line.cls] ?? 'action'}"${line.number !== undefined ? ` data-scene="${line.number}"` : ''}${
          line.space ? ` style="margin-top: ${line.space * LINE_PT}pt"` : ''
        }>${htmlSegs(line.segs)}</div>`
  );
  return [
    '<!DOCTYPE html>',
    '<html lang="es"><head><meta charset="utf-8">',
    '<meta name="generator" content="GuionStudio">',
    `<title>${escapeXml(title)}</title>`,
    ...metaTags({ ...metadata, titulo: title }),
    FONT_LINK,
    `<style>${css}</style></head><body>`,
    title || rows.length
      ? `<header><h1>${escapeXml(title)}</h1>${rows.map((r) => `<p>${escapeXml(r)}</p>`).join('')}</header>`
      : '',
    ...body,
    '</body></html>',
  ].join('\n');
}

export function storyHtml(heading: string, text: string, metadata: Partial<ProjectMetadata> = {}, title = ''): string {
  const css = [
    'html { background: #ebe9e4; }',
    `body { box-sizing: border-box; max-width: 820px; margin: 0.5in auto; padding: 40px 64px; background: #fff; color: #${TEXT_COLOR};`,
    `  font-family: ${STORY.css}; font-size: ${STORY.pt}pt; line-height: ${STORY.line}; box-shadow: 0 6px 24px rgba(0,0,0,.08); }`,
    'header { margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid rgba(0,0,0,.12); }',
    `header h1 { font-family: ${STORY.headingCss}; font-size: ${STORY.headingPt}pt; font-weight: 700; letter-spacing: -0.01em; margin: 0; }`,
    'header p { margin: 4px 0 0; font-size: 0.75em; opacity: 0.7; }',
    'body > div { white-space: pre-wrap; overflow-wrap: break-word; min-height: 1lh; }',
    '@media print { html { background: none; } body { margin: 0; max-width: none; box-shadow: none; } }',
  ].join('\n');
  const details = metadataRows(title, metadata).join(' · ');
  return [
    '<!DOCTYPE html>',
    '<html lang="es"><head><meta charset="utf-8">',
    '<meta name="generator" content="GuionStudio">',
    `<title>${escapeXml(title ? `${heading} — ${title}` : heading)}</title>`,
    ...metaTags({ ...metadata, titulo: title }),
    FONT_LINK,
    `<style>${css}</style></head><body>`,
    `<header><h1>${escapeXml(heading)}</h1>${details ? `<p>${escapeXml(details)}</p>` : ''}</header>`,
    ...storyLines(text).map((segs) => `<div>${segs.length ? htmlSegs(segs) : '<br>'}</div>`),
    '</body></html>',
  ].join('\n');
}

// ═════════════════════════════ RTF ═════════════════════════════

function rtfEscape(s: string): string {
  let out = '';
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (ch === '\\' || ch === '{' || ch === '}') out += `\\${ch}`;
    else if (ch === '\t') out += '\\tab ';
    else if (code > 127) {
      // RTF guarda UTF-16: un emoji u otro carácter fuera del plano básico son dos \u
      for (let i = 0; i < ch.length; i++) {
        const unit = ch.charCodeAt(i);
        out += `\\u${unit > 32767 ? unit - 65536 : unit}?`;
      }
    } else out += ch;
  }
  return out;
}

class RtfColors {
  list: string[] = [];
  index(hex: string): number {
    const h = hex.toUpperCase();
    let i = this.list.indexOf(h);
    if (i < 0) i = this.list.push(h) - 1;
    return i + 1;
  }
  table(): string {
    return `{\\colortbl;${this.list
      .map((h) => `\\red${parseInt(h.slice(0, 2), 16)}\\green${parseInt(h.slice(2, 4), 16)}\\blue${parseInt(h.slice(4, 6), 16)};`)
      .join('')}}`;
  }
}

function rtfSegs(segs: Seg[], colors: RtfColors): string {
  return segs
    .map(({ text, bg }) => {
      if (!bg) return rtfEscape(text);
      const c = colors.index(bg);
      return `{\\chcbpat${c}\\cb${c} ${rtfEscape(text)}}`;
    })
    .join('');
}

function rtfInfo(title: string, metadata: Partial<ProjectMetadata>): string {
  return `{\\info{\\title ${rtfEscape(title)}}{\\author ${rtfEscape(metadata.guionista ?? '')}}{\\subject ${rtfEscape(
    subjectOf({ ...metadata, titulo: title })
  )}}}`;
}

export function scriptRtf(
  text: string,
  title: string,
  metadata: Partial<ProjectMetadata> = {},
  highlights?: HighlightsPayload
): string {
  const colors = new RtfColors();
  // Interlineado exacto de 12 pt: \sl negativo
  const sl = -LINE_PT * 20;
  const keep = new Set(['ACT', 'SEQ', 'SCENE', 'CHARACTER', 'PARENTHETICAL']);
  const body = scriptLines(text, highlights).map((line) => {
    if (line.cls === 'BLANK') return `\\pard\\plain\\f0\\fs${SCRIPT_PT * 2}\\sl${sl}\\slmult0\\par`;
    const { look } = line;
    const c = colors.index(hexOf(look.color));
    const numbered = line.number !== undefined;
    const pard =
      `\\pard\\plain\\f0\\fs${SCRIPT_PT * 2}\\sl${sl}\\slmult0\\sb${line.space * LINE_PT * 20}\\sa0` +
      (keep.has(line.cls) ? '\\keepn' : '') +
      `\\li${tw(look.indent)}\\ri${tw(look.right)}` +
      (numbered ? '\\fi-720\\tx0' : '') +
      `\\q${look.align[0]}` +
      (look.rule ? `\\brdrb\\brdrs\\brdrw10\\brsp40\\brdrcf${c}` : '') +
      `\\cf${c}${look.bold ? '\\b' : ''}${look.italic ? '\\i' : ''} `;
    return `${pard}${numbered ? `${line.number}.\\tab ` : ''}${rtfSegs(line.segs, colors)}\\par`;
  });
  return [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0',
    '{\\*\\generator GuionStudio}',
    rtfInfo(title, metadata),
    '{\\fonttbl{\\f0\\fmodern Courier New;}}',
    colors.table(),
    `\\paperw12240\\paperh15840\\margl${tw(PAGE.left)}\\margr${tw(PAGE.right)}\\margt${tw(PAGE.top)}\\margb${tw(PAGE.bottom)}`,
    // Número de página arriba a la derecha («2.»); la primera página va sin número
    `\\sectd\\titlepg\\headery${tw(PAGE.number)}{\\header\\pard\\plain\\qr\\f0\\fs${SCRIPT_PT * 2} \\chpgn .\\par}`,
    ...body,
    '}',
  ].join('\n');
}

export function storyRtf(heading: string, text: string, metadata: Partial<ProjectMetadata> = {}, title = ''): string {
  const colors = new RtfColors();
  const ink = colors.index(TEXT_COLOR);
  const muted = colors.index('6B6B6B');
  const line = colors.index('D9D6CF');
  const sl = Math.round(240 * STORY.line);
  const details = metadataRows(title, metadata).join(' · ');
  // \s1 marca el encabezado: GuionStudio lo salta al volver a abrir el archivo
  const head = [
    `{\\pard\\plain\\s1\\f1\\fs${STORY.headingPt * 2}\\b\\cf${ink}\\sa80 ${rtfEscape(heading)}\\par}`,
    `{\\pard\\plain\\s1\\f0\\fs18\\cf${muted}\\brdrb\\brdrs\\brdrw10\\brsp240\\brdrcf${line}\\sa360 ${rtfEscape(details)}\\par}`,
  ];
  const body = storyLines(text).map(
    (segs) => `\\pard\\plain\\f0\\fs${STORY.pt * 2}\\sl${sl}\\slmult1\\cf${ink} ${rtfSegs(segs, colors)}\\par`
  );
  return [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0',
    '{\\*\\generator GuionStudio}',
    rtfInfo(title, metadata),
    `{\\fonttbl{\\f0\\fswiss ${STORY.font};}{\\f1\\froman ${STORY.heading};}}`,
    colors.table(),
    '\\paperw12240\\paperh15840\\margl1440\\margr1440\\margt1440\\margb1440',
    ...head,
    ...body,
    '}',
  ].join('\n');
}

// ═════════════════════════════ Final Draft (.fdx) ═════════════════════════════

const FDX_TYPES: Record<string, string> = {
  ACT: 'New Act',
  SEQ: 'General',
  SCENE: 'Scene Heading',
  CHARACTER: 'Character',
  DIALOGUE: 'Dialogue',
  PARENTHETICAL: 'Parenthetical',
  TRANSITION: 'Transition',
  ACTION: 'Action',
};

/** Final Draft guarda los colores con 16 bits por canal: #RRRRGGGGBBBB. */
const fdxColor = (hex: string) => `#${hex.replace(/../g, '$&$&')}`;

function fdxTexts(segs: Seg[], color: string | null, look?: { bold: boolean; italic: boolean }): string {
  const style = [look?.bold ? 'Bold' : '', look?.italic ? 'Italic' : ''].filter(Boolean).join('+');
  return segs
    .map(
      ({ text, bg }) =>
        `<Text${color ? ` Color="${fdxColor(color)}"` : ''}${bg ? ` Background="${fdxColor(bg)}"` : ''}${style ? ` Style="${style}"` : ''}>${escapeXml(text)}</Text>`
    )
    .join('');
}

export function scriptFdx(
  text: string,
  title: string,
  metadata: Partial<ProjectMetadata> = {},
  highlights?: HighlightsPayload,
  script = true
): string {
  const body = script
    ? scriptLines(text, highlights).flatMap((line) => {
        if (line.cls === 'BLANK') return [];
        const type = FDX_TYPES[line.cls] ?? 'Action';
        const number = line.number !== undefined ? ` Number="${line.number}"` : '';
        const color = line.look.color ? hexOf(line.look.color) : null;
        return [`<Paragraph Type="${type}"${number}>${fdxTexts(line.segs, color, line.look)}</Paragraph>`];
      })
    : storyLines(text, highlights).map((segs) => `<Paragraph Type="Action">${fdxTexts(segs, null)}</Paragraph>`);
  const head = [title, ...metaRowsOnly(metadata)].filter(Boolean);
  // Formato estándar de cada elemento, para que Final Draft lo abra igual que la vista
  // impresa: sangrías medidas desde el borde de la página, espacio previo en puntos
  const settings = script
    ? Object.entries(FDX_TYPES)
        .filter(([cls]) => cls !== 'SEQ')
        .map(([cls, type]) => {
          const l = SCRIPT_LOOK[cls];
          const style = [l.bold ? 'Bold' : '', l.italic ? 'Italic' : '', l.upper ? 'AllCaps' : ''].filter(Boolean).join('+');
          return (
            `<ElementSettings Type="${type}">` +
            `<FontSpec Font="Courier Final Draft" Size="${SCRIPT_PT}"${style ? ` Style="${style}"` : ''}/>` +
            `<ParagraphSpec Alignment="${l.align[0].toUpperCase()}${l.align.slice(1)}" FirstIndent="0.00" Leading="Regular" ` +
            `LeftIndent="${(PAGE.left + l.indent).toFixed(2)}" RightIndent="${(PAGE.width - PAGE.right - l.right).toFixed(2)}" ` +
            `SpaceBefore="${l.gap * LINE_PT}" Spacing="1" StartsNewPage="No"/>` +
            '</ElementSettings>'
          );
        })
    : [];
  const more = script
    ? [
        `<PageLayout BottomMargin="${PAGE.bottom * PT}" FooterMargin="${PAGE.number * PT}" HeaderMargin="${PAGE.number * PT}" TopMargin="${PAGE.top * PT}">`,
        '<AutoCastList AddParentheses="Yes" AutomaticallyGenerate="Yes" CastListElement="Cast List"/></PageLayout>',
        '<MoreAndContinued><FontSpec Font="Courier Final Draft" Size="12"/>',
        `<DialogueBreaks AutomaticCharacterContinueds="Yes" BottomOfPage="Yes" DialogueBottom="${escapeXml(dialogueBreakText().more)}" ` +
          `DialogueTop="${escapeXml(dialogueBreakText().cont)}" TopOfNext="Yes"/></MoreAndContinued>`,
      ]
    : [];
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no" ?>',
    '<!--GuionStudio-->',
    '<FinalDraft DocumentType="Script" Template="No" Version="5">',
    '<Content>',
    ...body,
    '</Content>',
    '<TitlePage><Content>',
    ...head.map((l) => `<Paragraph Alignment="Center" Type="Action"><Text>${escapeXml(l)}</Text></Paragraph>`),
    '</Content></TitlePage>',
    ...settings,
    ...more,
    '</FinalDraft>',
  ].join('\n');
}
