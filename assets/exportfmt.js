/* SoMeMetric · downloads in every common format
   One routine writes any list of row objects as Excel (.xlsx), OpenDocument (.ods), CSV, TSV, JSON,
   JSON Lines, HTML or Markdown. Every data table on the page also receives a small download bar, and the
   bulk exporter writes the whole result set in all formats at once (ZIP). */
'use strict';
const XF_FORMATS = [
  ['xlsx', 'Excel (.xlsx)', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['csv', 'CSV', 'text/csv'],
  ['tsv', 'TSV', 'text/tab-separated-values'],
  ['ods', 'OpenDocument (.ods)', 'application/vnd.oasis.opendocument.spreadsheet'],
  ['json', 'JSON', 'application/json'],
  ['jsonl', 'JSON Lines', 'application/x-ndjson'],
  ['html', 'HTML table', 'text/html'],
  ['md', 'Markdown', 'text/markdown']
];
function xfHeaders(rows) { const h = []; const seen = new Set(); rows.forEach(r => Object.keys(r || {}).forEach(k => { if (!seen.has(k)) { seen.add(k); h.push(k); } })); return h; }
function toDelim(rows, sep = ',') {
  if (!rows || !rows.length) return '';
  const h = xfHeaders(rows);
  const cell = v => { v = v ?? ''; if (typeof v === 'object') v = JSON.stringify(v); v = String(v); if (sep === '\t') return v.replace(/[\t\r\n]+/g, ' '); return /[",\n\r]/.test(v) || v.includes(sep) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return (sep === ',' ? '\ufeff' : '') + [h.map(cell).join(sep), ...rows.map(r => h.map(k => cell(r[k])).join(sep))].join(sep === ',' ? '\n' : '\r\n');
}
function toMarkdown(rows) {
  if (!rows || !rows.length) return '';
  const h = xfHeaders(rows); const c = v => String(v ?? '').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
  return ['| ' + h.map(c).join(' | ') + ' |', '| ' + h.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + h.map(k => c(r[k])).join(' | ') + ' |')].join('\n') + '\n';
}
function toHtmlTable(rows, title = 'SoMeMetric export') {
  const h = xfHeaders(rows); const e = s => esc(s ?? '');
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${e(title)}</title><style>body{font-family:Arial,sans-serif;font-size:13px}table{border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef2f7}</style></head><body><h1 style="font-size:16px">${e(title)}</h1><p>Exported from SoMeMetric ${e(SP_VERSION)} on ${e(new Date().toISOString())}</p><table><thead><tr>${h.map(k => `<th>${e(k)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${h.map(k => `<td>${e(typeof r[k] === 'object' && r[k] !== null ? JSON.stringify(r[k]) : r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
}
/* returns { name, blob } for one format, so the same output can be downloaded or zipped */
function xfBlob(rows, base, fmt, sheet = 'Data') {
  rows = rows && rows.length ? rows : [{ Note: 'No records' }];
  const mime = (XF_FORMATS.find(f => f[0] === fmt) || [])[2] || 'application/octet-stream';
  const nm = `${base}.${fmt}`;
  if (fmt === 'xlsx' || fmt === 'ods') {
    if (!window.XLSX) throw new Error('The spreadsheet library is still loading; try again in a moment');
    const wb = XLSX.utils.book_new(); const ws = XLSX.utils.json_to_sheet(rows, { header: xfHeaders(rows) });
    if (fmt === 'xlsx') ws['!autofilter'] = { ref: ws['!ref'] };
    XLSX.utils.book_append_sheet(wb, ws, String(sheet).replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Data');
    const buf = XLSX.write(wb, { bookType: fmt, type: 'array' });
    return { name: nm, blob: new Blob([buf], { type: mime }) };
  }
  const txt = fmt === 'csv' ? toDelim(rows, ',') : fmt === 'tsv' ? toDelim(rows, '\t') : fmt === 'json' ? JSON.stringify(rows, null, 2)
    : fmt === 'jsonl' ? rows.map(r => JSON.stringify(r)).join('\n') + '\n' : fmt === 'html' ? toHtmlTable(rows, base) : fmt === 'md' ? toMarkdown(rows) : '';
  return { name: nm, blob: new Blob([txt], { type: mime + ';charset=utf-8' }) };
}
function xfDownload(rows, base, fmt, sheet) {
  try { const { name, blob } = xfBlob(rows, base, fmt, sheet); download(name, blob); toast(`Saved ${name}`); }
  catch (e) { toast(e.message); }
}
/* bibliographic formats for reference managers (metadata from the Dimensions record / DataCite) */
function toRIS(results) {
  return results.filter(r => r.m).map(r => { const m = r.m; const L = [['TY', /book/.test(m.type) ? 'BOOK' : m.type === 'dataset' ? 'DATA' : 'JOUR']];
    m.authors.forEach(a => L.push(['AU', a.fam ? `${a.fam}, ${a.giv || ''}`.trim().replace(/,$/, '') : a.name]));
    L.push(['TI', m.title], ['T2', m.journal], ['PY', m.year || ''], ['VL', m.volume], ['IS', m.issue], ['SP', String(m.page || '').split('-')[0]], ['EP', String(m.page || '').split('-')[1] || ''], ['PB', m.publisher], ['SN', m.issn], ['DO', r.doi], ['UR', 'https://doi.org/' + r.doi]);
    if (isNum(m.dimensions)) L.push(['N1', `Dimensions times cited: ${m.dimensions}; FCR: ${m.fcr ?? 'n/a'}`]);
    if (isNum(m.altmetric)) L.push(['N1', `Altmetric Attention Score: ${isNum(m.altRaw) ? m.altRaw : m.altmetric} (shown rounded as ${m.altmetric} on altmetric.com)`]);
    return L.filter(x => x[1] !== '' && x[1] !== null && x[1] !== undefined).map(([k, v]) => `${k}  - ${v}`).join('\r\n') + '\r\nER  - \r\n'; }).join('\r\n');
}
function toBibTeX(results) {
  const used = {};
  return results.filter(r => r.m).map(r => { const m = r.m; let k = ((m.authors[0]?.fam || m.authors[0]?.name || 'anon').split(' ').slice(-1)[0] + (m.year || 'nd')).replace(/[^A-Za-z0-9]/g, '');
    used[k] = (used[k] || 0) + 1; if (used[k] > 1) k += String.fromCharCode(95 + used[k]);
    const b = s => String(s ?? '').replace(/[{}]/g, '');
    const f = [['author', m.authors.map(a => a.fam ? `${b(a.fam)}, ${b(a.giv)}`.replace(/, $/, '') : b(a.name)).join(' and ')], ['title', `{${b(m.title)}}`], ['journal', b(m.journal)], ['year', m.year || ''], ['volume', b(m.volume)], ['number', b(m.issue)], ['pages', b(m.page).replace('-', '--')], ['publisher', b(m.publisher)], ['issn', b(m.issn)], ['doi', r.doi]];
    return `@article{${k},\n` + f.filter(x => x[1]).map(([a, v]) => `  ${a} = {${v}}`).join(',\n') + '\n}'; }).join('\n\n') + '\n';
}
/* every data table on the page gets a download bar (CSV, Excel, JSON and more) */
function tableRows(tbl) {
  const head = [...tbl.querySelectorAll('thead th')].map(th => (th.innerText || th.textContent).replace(/[↑↓]/g, '').replace(/\s+/g, ' ').trim());
  const body = [...tbl.querySelectorAll('tbody tr')];
  if (!head.length) return [];
  const used = {}; const keys = head.map(h => { h = h || 'Column'; used[h] = (used[h] || 0) + 1; return used[h] > 1 ? `${h} (${used[h]})` : h; });
  const out = [];
  body.forEach(tr => {
    const cells = [...tr.children]; if (!cells.length) return; const o = {}; let ci = 0;
    cells.forEach(td => { const span = +td.getAttribute('colspan') || 1; const v = (td.innerText || td.textContent).replace(/\s+/g, ' ').trim(); o[keys[ci] || 'Column ' + (ci + 1)] = v === '–' ? '' : (/^-?[\d,]+(\.\d+)?$/.test(v) ? +v.replace(/,/g, '') : v); ci += span; });
    out.push(o);
  });
  return out;
}
function tblTools(root = document) {
  (root.querySelectorAll ? root : document).querySelectorAll('table.tbl:not([data-notools])').forEach(tbl => {
    if (tbl.dataset.tools) return; if (!tbl.querySelector('thead th') || !tbl.querySelector('tbody tr')) return;
    tbl.dataset.tools = '1';
    const anchor = tbl.closest('.overflow-x-auto, .overflow-auto') || tbl;
    const bar = document.createElement('div'); bar.className = 'xf-bar';
    bar.innerHTML = '<span class="xf-l">Download table:</span>' + ['csv', 'xlsx', 'json', 'tsv', 'ods', 'md'].map(f => `<button type="button" class="xf-b" data-xf="${f}">${{ csv: 'CSV', xlsx: 'Excel', json: 'JSON', tsv: 'TSV', ods: 'ODS', md: 'Markdown' }[f]}</button>`).join('');
    anchor.parentNode.insertBefore(bar, anchor);
    bar.addEventListener('click', e => { const b = e.target.closest('[data-xf]'); if (!b) return;
      const title = (tbl.dataset.file || tbl.closest('section')?.querySelector('h2,h3')?.textContent || 'table').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
      xfDownload(typeof tbl._xfRows === 'function' ? tbl._xfRows() : tableRows(tbl), `somemetric_${title}_${new Date().toISOString().slice(0, 10)}`, b.dataset.xf, title); });
  });
}
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.body) {
  let pend = null; new MutationObserver(() => { if (pend) return; pend = setTimeout(() => { pend = null; tblTools(document); }, 120); }).observe(document.body, { childList: true, subtree: true });
}
/* the whole batch result set in every format at once */
async function xfBulkZip(results, base) {
  if (!window.JSZip) return toast('ZIP library still loading');
  const R = results.map(flatRow); const z = new JSZip(); const L = labelled(R);
  /* 4.9.12: above 1,000 DOIs the ZIP keeps the indicator table in Excel, CSV and JSON only (the other formats are on the
     Export tab one by one) and the raw JSON is not indented, so that the ZIP fits in the browser's memory */
  const big = !longOk(R), pause = () => new Promise(r => setTimeout(r, 0)); if (big) toast(`Building the ZIP for ${R.length.toLocaleString('en-GB')} DOIs…`);
  for (const [f] of XF_FORMATS.filter(x => !big || ['xlsx', 'csv', 'json'].includes(x[0]))) { const x = xfBlob(L, `${base}_indicators`, f, 'Indicators'); z.file(x.name, x.blob); }
  await pause(); const td = tidy(R); for (const f of (longOk(R) ? ['csv', 'xlsx', 'json'] : ['csv', 'json'])) { const x = xfBlob(td, `${base}_tidy_long`, f, 'Tidy_long'); z.file(x.name, x.blob); }
  const alt = results.filter(r => r.m).map(r => { const m = r.m, c = m.altCounts || {}, has = isNum(m.altmetric), o = { DOI: r.doi, Title: m.title, 'Altmetric Attention Score (unrounded)': has ? (isNum(m.altRaw) ? m.altRaw : m.altmetric) : null, 'Altmetric Attention Score (rounded, as on altmetric.com)': m.altmetric }; for (const [k, , l] of ALT_SOURCES) o[l] = has ? (c[k] ?? 0) : null; for (const [k, , l] of ALT_TOTALS) o[l] = has ? (c[k] ?? 0) : null; return o; });
  for (const f of ['csv', 'xlsx']) { const x = xfBlob(alt, `${base}_altmetric_23_sources`, f, 'Altmetric'); z.file(x.name, x.blob); }
  const cx = contextRows(results); if (cx.length) for (const f of ['csv', 'xlsx']) { const x = xfBlob(cx, `${base}_altmetric_journal_context`, f, 'Context'); z.file(x.name, x.blob); }
  { const mr = mendeleyRows(results); if (mr.length) for (const f of ['csv', 'xlsx']) { const x = xfBlob(mr, `${base}_mendeley_readers`, f, 'Mendeley'); z.file(x.name, x.blob); } }
  const dm = demoRows(results); if (dm.length) for (const [rows, nm, sh] of [[dm, 'mendeley_x_demographics', 'Demographics'], [demoSummaryRows(results), 'readership_summary', 'Readership']]) for (const f of ['csv', 'xlsx']) { const x = xfBlob(rows, `${base}_${nm}`, f, sh); z.file(x.name, x.blob); }
  if (typeof explorerRows === 'function') { { const x = xfBlob(explorerRows(results), `${base}_explorer_format`, 'csv', 'Explorer_format'); z.file(x.name, x.blob); } z.file(`${base}_explorer_format.xlsx`, new Blob([XLSX.write(explorerBook(results, XLSX.utils.book_new()), { type: 'array', bookType: 'xlsx' })])); z.file(`${base}_explorer_additions.csv`, toCSVrows(explorerExtraRows(results))); z.file(`${base}_explorer_format_notes.csv`, toCSVrows(explorerNotesRows()));
    const xc = xCountryRows(results); if (xc.length) for (const [rows, nm, sh] of [[xc, 'x_countries', 'X_countries'], [xRegionRows(results), 'x_regions', 'X_regions'], [xTypeRows(results), 'x_types', 'X_types']]) for (const f of ['csv', 'xlsx']) { const x = xfBlob(rows, `${base}_${nm}`, f, sh); z.file(x.name, x.blob); } }
    if (typeof sizeRows === 'function') { const sz = sizeRows(results); if (sz.length) { for (const f of ['csv', 'xlsx']) { const x = xfBlob(sz, `${base}_country_size_analysis`, f, 'Country_size'); z.file(x.name, x.blob); } z.file(`${base}_country_size_method.csv`, toCSVrows(sizeNotes())); } }
  z.file(`${base}_references.ris`, toRIS(results)); z.file(`${base}_references.bib`, toBibTeX(results));
  await pause(); z.file(`${base}_raw.json`, big ? JSON.stringify(results) : JSON.stringify(results, null, 1));
  z.file('README.txt', `SoMeMetric ${SP_VERSION} export, ${new Date().toISOString()}\r\n${results.length} outputs. Indicators: Dimensions (citations, FCR, RCR) and Altmetric (Attention Score, 23 sources, journal context). Bibliographic metadata: Dimensions record / DataCite. Altmetric Attention Score: unrounded value in the data files, with the rounded altmetric.com value alongside.\r\nExplorer-format file: columns in the order of an Altmetric Explorer export; subscription-only fields are marked Not available (see explorer_format_notes.csv). X demographics by country, UN region and type, where the Altmetric details page was read.\r\nFormats: xlsx, csv, tsv, ods, json, jsonl, html, md; references as RIS and BibTeX; raw provider responses as JSON.\r\n`);
  if (big) z.file('LARGE_SET_NOTE.txt', `This set has ${R.length} DOIs. Above ${XL_LONG_MAX} DOIs this ZIP holds the indicator table in Excel, CSV and JSON only, the tidy long table in CSV and JSON only, and the raw JSON without indentation, so that it fits in the browser's memory. TSV, OpenDocument, JSON Lines, HTML and Markdown can be downloaded one at a time from the Export tab.\r\n`);
  await pause(); download(`${base}_all_formats.zip`, await z.generateAsync(big ? { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } } : { type: 'blob' })); toast('All formats saved in one ZIP');
}
window.tblTools = tblTools; window.xfDownload = xfDownload; window.xfBulkZip = xfBulkZip;
