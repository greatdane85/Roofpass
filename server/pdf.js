function escapePdf(text) {
  return String(text)
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201c|\u201d/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrap(text, width) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

const GRADE_RGB = {
  A: [0.12, 0.48, 0.3],
  B: [0.11, 0.31, 0.54],
  C: [0.54, 0.35, 0.03],
  D: [0.62, 0.17, 0.17],
};

function streamFor(doc) {
  const lines = [];
  const add = (text, opts = {}) => lines.push({ text, ...opts });
  add('RoofPass  ·  working title', { font: 'F3', size: 10, leading: 16, rgb: [0.55, 0.32, 0.16] });
  add('ROOF HEALTH CERTIFICATE', { font: 'F1', size: 22, leading: 30, rgb: [0.09, 0.15, 0.12] });
  add('Underwriting proof of roof age and condition', { font: 'F2', size: 12, leading: 18 });
  add(`${doc.number}    Issued ${doc.issuedLabel}`, { font: 'F3', size: 10, leading: 20 });
  add(`Prepared for ${doc.agencyName}`, { font: 'F1', size: 12, leading: 22 });
  add(doc.agencyArea, { font: 'F2', size: 11, leading: 15 });
  add(`Inspected by ${doc.partnerName}`, { font: 'F2', size: 11, leading: 15 });
  add(doc.partnerArea, { font: 'F2', size: 11, leading: 16 });
  add('Property', { font: 'F1', size: 13, leading: 24 });
  add(doc.homeownerName, { font: 'F2', size: 12, leading: 16 });
  add(doc.address, { font: 'F2', size: 12, leading: 15 });
  add(`${doc.city}, ${doc.state} ${doc.zip}`, { font: 'F2', size: 12, leading: 15 });
  add(doc.parish ? `${doc.parish} Parish` : '', { font: 'F2', size: 11, leading: 15 });
  add('Roof system', { font: 'F1', size: 13, leading: 22 });
  add(doc.roofLine, { font: 'F2', size: 12, leading: 16 });
  add(`Grade ${doc.grade}`, {
    font: 'F1',
    size: 20,
    leading: 32,
    rgb: GRADE_RGB[doc.grade] || [0.1, 0.1, 0.1],
  });
  add(doc.gradeLabel, { font: 'F2', size: 11, leading: 16 });
  add(doc.scoreLine, { font: 'F2', size: 11, leading: 16 });
  add('Tune-up on this visit', { font: 'F1', size: 13, leading: 22 });
  for (const task of doc.tasks.length ? doc.tasks : ['No repair tasks were required.']) {
    add(`- ${task}`, { font: 'F2', size: 11, leading: 15 });
  }
  add('Open aerial-risk items', { font: 'F1', size: 13, leading: 22 });
  const flags = doc.openFlags.length ? doc.openFlags : ['None open.'];
  for (const flag of flags) add(`- ${flag}`, { font: 'F2', size: 11, leading: 15 });
  add('What this certificate is', { font: 'F1', size: 12, leading: 22 });
  for (const line of wrap(doc.disclaimer, 88)) {
    add(line, { font: 'F2', size: 9, leading: 12 });
  }
  add(doc.service, { font: 'F3', size: 9, leading: 16 });

  const ops = ['0.106 0.200 0.169 RG', '1.5 w', '36 36 540 720 re S', '0.769 0.384 0.176 RG', '54 742 m 220 742 l S', 'BT'];
  let y = 734;
  for (const line of lines) {
    if (!line.text) continue;
    y -= line.leading || 14;
    if (y < 52) break;
    const [r, g, b] = line.rgb || [0.09, 0.13, 0.11];
    ops.push(`${r} ${g} ${b} rg`);
    ops.push(`/${line.font || 'F2'} ${line.size || 11} Tf`);
    ops.push(`1 0 0 1 54 ${y} Tm`);
    ops.push(`(${escapePdf(line.text)}) Tj`);
  }
  ops.push('ET');
  return ops.join('\n');
}

export function buildPdf(stream) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R /F3 7 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefPos = Buffer.byteLength(body, 'latin1');
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += xref;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

export function certificatePdf(doc) {
  return buildPdf(streamFor(doc));
}
