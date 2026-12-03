// docxTools.js - reads the uploaded Word file and writes edited cells back into it.
// Only the LAST cell of a data row (not the header row) can ever be changed.
const JSZip = require('jszip');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

const kids = (el, name) =>
  Array.from(el.childNodes).filter(n => n.nodeType === 1 && n.localName === name && n.namespaceURI === W);

// true when the element sits inside another table cell (nested table)
function insideCell(el) {
  for (let p = el.parentNode; p; p = p.parentNode) if (p.localName === 'tc' && p.namespaceURI === W) return true;
  return false;
}

async function open(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const file = zip.file('word/document.xml');
  if (!file) throw new Error('This is not a valid Word (.docx) file');
  const doc = new DOMParser().parseFromString(await file.async('string'), 'text/xml');
  // top-level tables only, in document order (the browser view uses the same order)
  const tables = Array.from(doc.getElementsByTagNameNS(W, 'tbl')).filter(t => !insideCell(t));
  return { zip, doc, tables };
}

// "03-Dec-2026 20:41"
function formatStamp(d) {
  const m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${m[d.getMonth()]}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function setCell(doc, tc, value, stamp) {
  const paras = kids(tc, 'p');
  let p = paras[0];
  if (!p) { p = doc.createElementNS(W, 'w:p'); tc.appendChild(p); }

  // keep the look (font, size, bold...) of the first original run
  const firstRun = p.getElementsByTagNameNS(W, 'r')[0];
  const rPr = firstRun ? kids(firstRun, 'rPr')[0] : null;

  Array.from(p.childNodes).forEach(n => { if (!(n.localName === 'pPr' && n.namespaceURI === W)) p.removeChild(n); });
  paras.slice(1).forEach(x => tc.removeChild(x));

  const run = doc.createElementNS(W, 'w:r');
  if (rPr) run.appendChild(rPr.cloneNode(true));
  const t = doc.createElementNS(W, 'w:t');
  t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  t.appendChild(doc.createTextNode(value));
  run.appendChild(t);
  p.appendChild(run);

  // small grey line with date & time
  const sp = doc.createElementNS(W, 'w:p');
  const sr = doc.createElementNS(W, 'w:r');
  const pr = doc.createElementNS(W, 'w:rPr');
  [['w:i', null], ['w:color', '666666'], ['w:sz', '16']].forEach(([n, v]) => {
    const e = doc.createElementNS(W, n);
    if (v) e.setAttributeNS(W, 'w:val', v);
    pr.appendChild(e);
  });
  sr.appendChild(pr);
  const st = doc.createElementNS(W, 'w:t');
  st.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  st.appendChild(doc.createTextNode(stamp));
  sr.appendChild(st);
  sp.appendChild(sr);
  tc.appendChild(sp);
}

// edits = [{tbl, row, value, edited_at, edited_by}]
async function applyEdits(buffer, edits) {
  const { zip, doc, tables } = await open(buffer);
  for (const e of edits) {
    const tbl = tables[e.tbl];
    if (!tbl) continue;
    const row = kids(tbl, 'tr')[e.row];
    if (!row || e.row < 1) continue;
    const tc = kids(row, 'tc').pop();
    if (!tc) continue;
    setCell(doc, tc, e.value, `Edited: ${formatStamp(new Date(e.edited_at))} by ${e.edited_by}`);
  }
  zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

module.exports = { open, applyEdits, kids };
