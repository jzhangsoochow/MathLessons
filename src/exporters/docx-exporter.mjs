/**
 * Pure Node.js OOXML (.docx) exporter with native Word OMML (<m:oMath>) equations.
 * Zero external dependencies — uses built-in node:zlib to produce valid ZIP archives
 * that open cleanly in Microsoft Word and WPS Office.
 */

import zlib from 'node:zlib';
import { teachingAppendix } from './classroom-materials.mjs';

/* -------------------- Minimal Standard ZIP Writer (CRC32 + Deflate) -------------------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    // Local file header (30 bytes + name)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(0x0800, 6); // UTF-8 flag
    lh.writeUInt16LE(8, 8); // deflate
    lh.writeUInt16LE(0, 10); // mod time
    lh.writeUInt16LE(0, 12); // mod date
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, compBuf);

    // Central directory header (46 bytes + name)
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt16LE(0, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);

    centralParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

/* -------------------- XML & LaTeX -> Word OMML Converter -------------------- */
function xmlEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[c]));
}

const SYMBOLS = {
  '\\pi': 'π', '\\omega': 'ω', '\\varphi': 'φ', '\\phi': 'φ', '\\Delta': 'Δ',
  '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\theta': 'θ', '\\lambda': 'λ',
  '\\mu': 'μ', '\\sigma': 'σ', '\\pm': '±', '\\mp': '∓', '\\times': '×', '\\div': '÷',
  '\\cdot': '·', '\\le': '≤', '\\leq': '≤', '\\leqslant': '≤', '\\ge': '≥',
  '\\geq': '≥', '\\geqslant': '≥', '\\neq': '≠', '\\ne': '≠', '\\approx': '≈',
  '\\infty': '∞', '\\in': '∈', '\\notin': '∉', '\\to': '→', '\\rightarrow': '→',
  '\\Rightarrow': '⇒', '\\Leftrightarrow': '⇔', '\\forall': '∀', '\\exists': '∃',
  '\\cup': '∪', '\\cap': '∩', '\\subseteq': '⊆', '\\subset': '⊂', '\\angle': '∠',
  '\\circ': '°', '\\perp': '⊥', '\\parallel': '∥', '\\cdots': '⋯', '\\ldots': '…',
  '\\lvert': '|', '\\rvert': '|', '\\{': '{', '\\}': '}',
  '\\quad': '  ', '\\qquad': '    ', '\\,': ' ', '\\;': ' ', '\\ ': ' ',
  '\\left': '', '\\right': '', '\\displaystyle': '',
};

function mRun(text, italic = false) {
  if (!text) return '';
  const rPr = italic ? '' : '<m:rPr><m:nor/></m:rPr>';
  return `<m:r>${rPr}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${xmlEsc(text)}</m:t></m:r>`;
}

/** Recursive parser turning common high-school LaTeX into valid Word OMML elements. */
function texToOmmlNodes(tex) {
  const s = String(tex || '');
  let i = 0;

  function readGroup() {
    while (i < s.length && s[i] === ' ') i++;
    if (s[i] === '{') {
      i++;
      let depth = 1;
      const start = i;
      while (i < s.length && depth > 0) {
        if (s[i] === '\\') { i += 2; continue; }
        if (s[i] === '{') depth++;
        else if (s[i] === '}') depth--;
        i++;
      }
      return s.slice(start, i - 1);
    }
    if (s[i] === '\\') {
      const start = i; i++;
      while (i < s.length && /[a-zA-Z]/.test(s[i])) i++;
      return s.slice(start, i);
    }
    return s[i++] || '';
  }

  const out = [];
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') { i++; continue; }

    let atom = '';
    if (ch === '\\') {
      const start = i; i++;
      if (i < s.length && !/[a-zA-Z]/.test(s[i])) {
        const cmd = s.slice(start, ++i);
        atom = mRun(SYMBOLS[cmd] ?? cmd.slice(1));
      } else {
        while (i < s.length && /[a-zA-Z]/.test(s[i])) i++;
        const cmd = s.slice(start, i);
        if (cmd === '\\frac' || cmd === '\\dfrac' || cmd === '\\tfrac') {
          const num = readGroup();
          const den = readGroup();
          atom = `<m:f><m:num>${texToOmmlNodes(num)}</m:num><m:den>${texToOmmlNodes(den)}</m:den></m:f>`;
        } else if (cmd === '\\sqrt') {
          const body = readGroup();
          atom = `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${texToOmmlNodes(body)}</m:e></m:rad>`;
        } else if (cmd === '\\text' || cmd === '\\mathrm' || cmd === '\\mathbf') {
          const body = readGroup();
          atom = mRun(body, false);
        } else if (cmd === '\\mathbb') {
          const body = readGroup();
          const map = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' };
          atom = mRun(map[body] || body, false);
        } else if (cmd === '\\textcolor') {
          readGroup(); // skip color name
          const body = readGroup();
          atom = texToOmmlNodes(body);
        } else if (Object.prototype.hasOwnProperty.call(SYMBOLS, cmd)) {
          atom = mRun(SYMBOLS[cmd], false);
        } else {
          // Functions like \sin, \cos, \lim, \ln, \log
          atom = mRun(cmd.slice(1), false);
        }
      }
    } else if (ch === '{') {
      const inner = readGroup();
      atom = texToOmmlNodes(inner);
    } else if (ch === '^' || ch === '_') {
      // Attach to previous atom if present
      const prev = out.pop() || mRun('');
      let sup = null, sub = null;
      while (i < s.length && (s[i] === '^' || s[i] === '_')) {
        const kind = s[i++];
        const grp = readGroup();
        if (kind === '^') sup = texToOmmlNodes(grp);
        else sub = texToOmmlNodes(grp);
      }
      if (sup && sub) {
        out.push(`<m:sSubSup><m:e>${prev}</m:e><m:sub>${sub}</m:sub><m:sup>${sup}</m:sup></m:sSubSup>`);
      } else if (sup) {
        out.push(`<m:sSup><m:e>${prev}</m:e><m:sup>${sup}</m:sup></m:sSup>`);
      } else if (sub) {
        out.push(`<m:sSub><m:e>${prev}</m:e><m:sub>${sub}</m:sub></m:sSub>`);
      }
      continue;
    } else {
      i++;
      atom = mRun(ch, /[a-zA-Z]/.test(ch));
    }

    if (atom) out.push(atom);
  }
  return out.join('');
}

function wTextRun(text, { bold = false, color = null, size = null } = {}) {
  if (!text) return '';
  const rPr = [
    '<w:rFonts w:ascii="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:hAnsi="Microsoft YaHei"/>',
    bold ? '<w:b/>' : '',
    color ? `<w:color w:val="${color}"/>` : '',
    size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : '',
  ].filter(Boolean).join('');
  return `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

/** Render mixed text with **bold** and $LaTeX$ / $$LaTeX$$ into Word runs + OMML. */
function richToWordContent(text, style = {}) {
  const s = String(text || '');
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$|\*\*(.+?)\*\*/g;
  let out = '', last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) out += wTextRun(s.slice(last, m.index), style);
    if (m[1] != null || m[2] != null) {
      const tex = m[1] ?? m[2];
      out += `<m:oMath>${texToOmmlNodes(tex)}</m:oMath>`;
    } else if (m[3] != null) {
      out += wTextRun(m[3], { ...style, bold: true });
    }
    last = re.lastIndex;
  }
  if (last < s.length) out += wTextRun(s.slice(last), style);
  return out;
}

function wPara(innerXml, { align = null, spaceBefore = 60, spaceAfter = 100, borderBottom = false, shading = null } = {}) {
  const pPr = [
    align ? `<w:jc w:val="${align}"/>` : '',
    `<w:spacing w:before="${spaceBefore}" w:after="${spaceAfter}" w:line="320" w:lineRule="auto"/>`,
    borderBottom ? '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="4338CA"/></w:pBdr>' : '',
    shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${shading}"/>` : '',
  ].filter(Boolean).join('');
  return `<w:p><w:pPr>${pPr}</w:pPr>${innerXml}</w:p>`;
}

function wHeading(title) {
  return wPara(wTextRun(title, { bold: true, color: '312E81', size: 26 }), {
    spaceBefore: 220,
    spaceAfter: 100,
    shading: 'EEF2FF',
  });
}

function wCell(innerXml, { widthDxa = 1500, shading = null } = {}) {
  return `<w:tc><w:tcPr><w:tcW w:w="${widthDxa}" w:type="dxa"/>${shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${shading}"/>` : ''}<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>${innerXml}</w:tc>`;
}

export function buildLessonDocxBuffer(lesson) {
  const d = lesson.design || {};
  const totalMin = (d.process || []).reduce((s, p) => s + (Number(p.minutes) || 0), 0);

  const body = [];

  // Title + Meta
  body.push(
    wPara(wTextRun(`${lesson.topic} · 教学设计`, { bold: true, color: '1E1B4B', size: 36 }), {
      align: 'center',
      spaceBefore: 0,
      spaceAfter: 120,
    })
  );
  const metaLine = [
    `教材：${lesson.textbook || '人教A版（2024）'}`,
    `册次：${lesson.grade || ''}`,
    lesson.chapter ? `章节：${lesson.chapter}` : '',
    `课型：${lesson.type || '新授课'}`,
    `课时：${lesson.duration || 45} 分钟`,
  ].filter(Boolean).join('    |    ');
  body.push(
    wPara(wTextRun(metaLine, { color: '475569', size: 20 }), {
      align: 'center',
      spaceAfter: 200,
      borderBottom: true,
    })
  );

  // Sections 1 - 5
  body.push(wHeading('一、教材分析'));
  body.push(wPara(richToWordContent(d.textbook || '', { size: 21 })));

  body.push(wHeading('二、学情分析'));
  body.push(wPara(richToWordContent(d.students || '', { size: 21 })));

  body.push(wHeading('三、教学目标与核心素养'));
  if ((d.literacy || []).length) {
    body.push(
      wPara(
        wTextRun('核心素养：', { bold: true, color: '4338CA', size: 21 }) +
        wTextRun((d.literacy || []).join(' · '), { color: '312E81', size: 21 })
      )
    );
  }
  (d.objectives || []).forEach((o, i) => {
    body.push(wPara(wTextRun(`${i + 1}. `, { bold: true, size: 21 }) + richToWordContent(o, { size: 21 })));
  });

  body.push(wHeading('四、教学重难点'));
  (d.keyPoints || []).forEach((k) => {
    body.push(wPara(wTextRun('【重点】', { bold: true, color: '4338CA', size: 21 }) + richToWordContent(k, { size: 21 })));
  });
  (d.difficulties || []).forEach((k) => {
    body.push(wPara(wTextRun('【难点】', { bold: true, color: 'E11D48', size: 21 }) + richToWordContent(k, { size: 21 })));
  });

  body.push(wHeading('五、教法学法与教学资源'));
  body.push(wPara(wTextRun('教法与学法：', { bold: true, size: 21 }) + richToWordContent(d.methods || '', { size: 21 })));
  body.push(wPara(wTextRun('教学资源：', { bold: true, size: 21 }) + richToWordContent(d.resources || '', { size: 21 })));

  // Section 6: Teaching Process Table
  body.push(wHeading(`六、教学过程（合计 ${totalMin} 分钟）`));
  const colWidths = [1300, 700, 2600, 2300, 1900, 800]; // sum ~9600 dxa (A4 usable width)
  const headers = ['教学环节', '时长', '教师活动', '学生活动', '设计意图', '课件页'];
  const tblRows = [];
  tblRows.push(
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>${headers
      .map((h, i) => wCell(wPara(wTextRun(h, { bold: true, color: '1E1B4B', size: 20 }), { spaceBefore: 20, spaceAfter: 20 }), { widthDxa: colWidths[i], shading: 'E0E7FF' }))
      .join('')}</w:tr>`
  );
  for (const st of d.process || []) {
    const cells = [
      wPara(wTextRun(st.stage || '', { bold: true, size: 19 }), { spaceBefore: 20, spaceAfter: 20 }),
      wPara(wTextRun(`${st.minutes || 0}′`, { size: 19 }), { align: 'center', spaceBefore: 20, spaceAfter: 20 }),
      wPara(richToWordContent(st.teacher || '', { size: 19 }), { spaceBefore: 20, spaceAfter: 20 }),
      wPara(richToWordContent(st.student || '', { size: 19 }), { spaceBefore: 20, spaceAfter: 20 }),
      wPara(richToWordContent(st.intent || '', { size: 19 }), { spaceBefore: 20, spaceAfter: 20 }),
      wPara(wTextRun((st.slides || []).map((n) => `P${n}`).join('、'), { size: 19 }), { align: 'center', spaceBefore: 20, spaceAfter: 20 }),
    ];
    tblRows.push(`<w:tr>${cells.map((c, i) => wCell(c, { widthDxa: colWidths[i] })).join('')}</w:tr>`);
  }
  body.push(
    `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="6" w:color="94A3B8"/><w:bottom w:val="single" w:sz="6" w:color="94A3B8"/><w:left w:val="single" w:sz="6" w:color="94A3B8"/><w:right w:val="single" w:sz="6" w:color="94A3B8"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders></w:tblPr><w:tblGrid>${colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${tblRows.join('')}</w:tbl>`
  );

  // Sections 7 - 9
  body.push(wHeading('七、板书设计'));
  (d.board || []).forEach((b) => {
    body.push(wPara(wTextRun('• ', { bold: true, size: 21 }) + richToWordContent(b, { size: 21 })));
  });

  body.push(wHeading('八、作业布置'));
  (d.homework || []).forEach((h) => {
    body.push(wPara(wTextRun('• ', { bold: true, size: 21 }) + richToWordContent(h, { size: 21 })));
  });

  body.push(wHeading('九、教学反思（预设）'));
  body.push(wPara(richToWordContent(d.reflection || '', { size: 21 })));

  const appendix = teachingAppendix(lesson);
  if (appendix.length) body.push(wHeading('附录　逐页授课提示'));
  for (const row of appendix) {
    body.push(wPara(richToWordContent(row.title, {bold:true,size:23,color:'20477E'}), {spaceBefore:180}));
    for (const [label,text] of row.entries) {
      body.push(wPara(wTextRun(label + '　', {bold:true, size:21}) + richToWordContent(text, {size:21})));
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
<w:body>
${body.join('\n')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>
</w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:eastAsia="Microsoft YaHei" w:hAnsi="Microsoft YaHei"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  return buildZip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', content: docRelsXml },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/document.xml', content: documentXml },
  ]);
}
