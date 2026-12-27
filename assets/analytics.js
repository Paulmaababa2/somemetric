/* SoMeMetric analytics: indicators table, statistics, figures, exports */
'use strict';
/* a source counts as returned when it answered, including Altmetric pages with demographics but no Attention Score yet */
const anReturned = st => st === 'ok' || st === 'Tracked; no Attention Score yet (demographics only)';

/* ---------------- data dictionary (column, label, description, source) ---------------- */
const COLS = [
  ['doi', 'DOI', 'Digital Object Identifier (lower-case)', 'Input'],
  ['title', 'Title', 'Title of the output', 'Dimensions record (DataCite for DataCite DOIs)'],
  ['year', 'Year', 'Publication year', 'Dimensions record (DataCite for DataCite DOIs)'],
  ['date', 'Publication date', 'Publication date (YYYY-MM-DD) in the Dimensions record', 'Dimensions record'],
  ['journal', 'Source title', 'Journal, proceedings or repository', 'Dimensions record (DataCite for DataCite DOIs)'],
  ['nAuthors', 'Authors (n)', 'Number of listed authors', 'Dimensions record'],
  ['firstAuthor', 'First author', '', 'Dimensions record'],
  ['authorList', 'Authors', 'All authors, semicolon separated', 'Dimensions record'],
  ['pmid', 'PMID', 'PubMed identifier', 'Altmetric / Dimensions record'], ['arxiv', 'arXiv ID', '', 'Altmetric'],
  ['dimensions', 'Citations: Dimensions', 'Times cited', 'Dimensions Metrics API'],
  ['recent', 'Recent citations: Dimensions', 'Citations in the last two years', 'Dimensions Metrics API'],
  ['fcr', 'Field Citation Ratio', 'Citations relative to field and year (1 = average)', 'Dimensions Metrics API'],
  ['rcr', 'Relative Citation Ratio', 'NIH-style RCR (PubMed records)', 'Dimensions Metrics API'],
  ['views', 'Repository views', 'DataCite DOIs only', 'DataCite'], ['downloads', 'Repository downloads', 'DataCite DOIs only', 'DataCite'],
  ['altExact', 'Altmetric Attention Score (unrounded)', 'Altmetric Attention Score exactly as calculated by Altmetric, before it is rounded up for display; blank = no Altmetric attention recorded (see altStatus)', 'Altmetric badge / API'],
  ['altmetric', 'Altmetric Attention Score (rounded, as on altmetric.com)', 'Whole number shown on altmetric.com and the Altmetric badge', 'Altmetric badge / API'],
  ['altStatus', 'Altmetric status', 'Returned, No Altmetric attention recorded, or the retrieval error', 'Altmetric badge / API'],
  ...ALT_SOURCES.map(([k, f, l, fl, w, n]) => [f, l + ' (Altmetric)', `Altmetric count (${fl.map(x => 'cited_by_' + x + '_count').join(' + ')})${n === 'historical' ? '; historical source, no longer tracked' : ''}`, 'Altmetric']),
  ...ALT_TOTALS.map(([k, f, l]) => [f, l, k === 'posts' || k === 'accounts' ? 'Altmetric total across all sources' : 'Altmetric reader count; not part of the score', 'Altmetric']),
  ['altSourcesN', 'Altmetric sources with attention (of 23)', 'Number of the 23 Altmetric source types with at least one mention', 'Altmetric'], ['altId', 'Altmetric ID', '', 'Altmetric'],
  ['altUrl', 'Altmetric details page', '', 'Altmetric'],
  ['ctxJournal', 'Journal (Altmetric context)', 'Journal named by Altmetric in "Attention Score in Context"', 'Altmetric details page'],
  ['ctxJournalRank', 'Rank in journal (Altmetric)', 'Rank among all outputs from the same journal', 'Altmetric details page'],
  ['ctxJournalOf', 'Journal outputs tracked (Altmetric)', 'Outputs from the journal tracked by Altmetric', 'Altmetric details page'],
  ['ctxJournalPct', 'Percentile in journal (Altmetric)', 'Percentile among outputs from the same journal', 'Altmetric details page'],
  ['ctxJournalMean', 'Journal mean Attention Score (Altmetric)', 'Mean Attention Score of all tracked outputs from the journal', 'Altmetric details page'],
  ['ctxAgeJournalRank', 'Rank in journal, similar age (Altmetric)', 'Rank among outputs from the same journal published within six weeks either side', 'Altmetric details page'],
  ['ctxAgeJournalOf', 'Journal outputs of similar age (Altmetric)', '', 'Altmetric details page'],
  ['ctxAgeJournalPct', 'Percentile in journal, similar age (Altmetric)', '', 'Altmetric details page'],
  ['ctxAllPct', 'Percentile among all outputs (Altmetric)', '', 'Altmetric details page'],
  ['ctxAgePct', 'Percentile among outputs of similar age (Altmetric)', '', 'Altmetric details page'],
  ['ctxDate', 'Context calculated on', 'Altmetric calculates the context when the output was last mentioned', 'Altmetric details page'],
  ['mdlReaders', 'Mendeley readers (Altmetric demographics)', 'Readers counted in Altmetric\'s Mendeley demographics tab', 'Altmetric details page'],
  ['mdlTopStatus', 'Largest Mendeley reader group', 'Professional status with most readers (Other and Unknown excluded)', 'Altmetric details page'], ['mdlTopStatusPct', 'Largest reader group, % of readers', '', 'Altmetric details page'],
  ['mdlStudentPct', 'Mendeley readers who are students (%)', 'All "Student" statuses', 'Altmetric details page'], ['mdlResearcherPct', 'Mendeley readers who are researchers (%)', '', 'Altmetric details page'], ['mdlProfessorPct', 'Mendeley readers who are professors or lecturers (%)', '', 'Altmetric details page'],
  ['mdlStatusKnownPct', 'Mendeley readers with a known status (%)', '', 'Altmetric details page'],
  ['mdlTopDiscipline', 'Largest Mendeley reader discipline', 'Other, Unknown and Unspecified excluded', 'Altmetric details page'], ['mdlTopDisciplinePct', 'Largest discipline, % of readers', '', 'Altmetric details page'],
  ['mdlCountries', 'Countries of Mendeley readers (n)', 'Countries in Altmetric\'s full geographical list', 'Altmetric details page'], ['mdlTopCountry', 'Leading country of Mendeley readers', '', 'Altmetric details page'], ['mdlGeoKnownPct', 'Mendeley readers with a known country (%)', '', 'Altmetric details page'],
  ['mdlCatalogue', 'Mendeley catalogue record', 'Link given by Altmetric', 'Altmetric details page'],
  ['xUsers', 'X users profiled (Altmetric demographics)', 'X users whose profiles Altmetric classified', 'Altmetric details page'],
  ['xPublicPct', 'X users: members of the public (%)', '', 'Altmetric details page'], ['xScientistPct', 'X users: scientists (%)', '', 'Altmetric details page'], ['xPractitionerPct', 'X users: practitioners (%)', 'Doctors and other health-care professionals', 'Altmetric details page'], ['xCommunicatorPct', 'X users: science communicators (%)', 'Journalists, bloggers, editors', 'Altmetric details page'],
  ['xTopCountry', 'Leading country of X users', '', 'Altmetric details page'],
  ['sourcesOk', 'Sources responding (n)', 'Sources that returned a record', 'Computed'],
  ['fetchedAt', 'Retrieved (UTC)', 'ISO time of retrieval', 'Computed']
];
const DEMO_COLS = ['mdlReaders','mdlTopStatus','mdlTopStatusPct','mdlStudentPct','mdlResearcherPct','mdlProfessorPct','mdlStatusKnownPct','mdlTopDiscipline','mdlTopDisciplinePct','mdlCountries','mdlTopCountry','mdlGeoKnownPct','mdlCatalogue','xUsers','xPublicPct','xScientistPct','xPractitionerPct','xCommunicatorPct','xTopCountry'];
const DEMO_TEXT = ['mdlTopStatus', 'mdlTopDiscipline', 'mdlTopCountry', 'mdlCatalogue', 'xTopCountry'];
const COL_LABEL = Object.fromEntries(COLS.map(c => [c[0], c[1]]));
const NUMERIC = [...DEMO_COLS.filter(k => !DEMO_TEXT.includes(k)), 'nAuthors', 'dimensions', 'recent', 'fcr', 'rcr', 'views', 'downloads', 'altExact', 'altmetric', ...ALT_SOURCES.map(x => x[1]), ...ALT_TOTALS.map(x => x[1]), 'altSourcesN', 'ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAgeJournalRank', 'ctxAgeJournalOf', 'ctxAgeJournalPct', 'ctxAllPct', 'ctxAgePct'];

function flatRow(r) {
  const m = r.m || derive(r);
  const o = {
    doi: r.doi, title: m.title, year: m.year ? String(m.year) : '', date: m.date, journal: m.journal, issn: m.issn, publisher: m.publisher, volume: m.volume, issue: m.issue, page: m.page, type: m.type, language: m.language,
    nAuthors: m.nAuthors, firstAuthor: m.authors[0]?.name || '', authorList: m.authors.map(a => a.name).join('; '), orcids: m.orcids,
    institutions: m.institutions.join('; '), funders: m.funders.map(f => f.name).join('; '), subjects: m.subjects.join('; '), license: m.license, pmid: m.pmid, arxiv: m.arxiv, refs: m.refs,
    dimensions: m.dimensions, recent: m.recent, fcr: m.fcr, rcr: m.rcr, views: m.views, downloads: m.downloads,
    altmetric: m.altmetric, altStatus: r.status?.altmetric === 'ok' || r.status?.altbadge === 'ok' ? 'Returned' : (r.status?.altbadge || r.status?.altmetric || ''), altRaw: m.altRaw, altExact: isNum(m.altRaw) ? m.altRaw : (isNum(m.altmetric) ? m.altmetric : null),
    altSourcesN: m.altSourcesN, altId: m.altId, altUrl: m.altUrl,
    sourcesOk: Object.values(r.status || {}).filter(anReturned).length, fetchedAt: r.fetchedAt
  };
  for (const [, f] of ALT_SOURCES) o[f] = m[f]; for (const [, f] of ALT_TOTALS) o[f] = m[f];
  for (const k of ['ctxJournal', 'ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAgeJournalRank', 'ctxAgeJournalOf', 'ctxAgeJournalPct', 'ctxAllPct', 'ctxAgePct', 'ctxDate']) o[k] = m[k] ?? (k === 'ctxJournal' || k === 'ctxDate' ? '' : null);
  for (const k of DEMO_COLS) o[k] = m[k] ?? (DEMO_TEXT.includes(k) ? '' : null);
  return o;
}
const bestCites = r => r.dimensions ?? null;

const fmtPct = v => (isNum(v) ? fmt(+v.toFixed(1)) + '%' : '–');

/* ---------------- statistics ---------------- */
const nums = a => a.filter(isNum);
const sum = a => nums(a).reduce((x, y) => x + y, 0);
const mean = a => { const n = nums(a); return n.length ? sum(n) / n.length : null; };
const sd = a => { const n = nums(a); if (n.length < 2) return null; const m = mean(n); return Math.sqrt(n.reduce((s, v) => s + (v - m) ** 2, 0) / (n.length - 1)); };
const quant = (a, q) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) return null; const p = (n.length - 1) * q, b = Math.floor(p); return n[b + 1] !== undefined ? n[b] + (p - b) * (n[b + 1] - n[b]) : n[b]; };
const median = a => quant(a, 0.5);
const hIndex = a => { const n = nums(a).sort((x, y) => y - x); let h = 0; n.forEach((v, i) => { if (v >= i + 1) h = i + 1; }); return h; };
const gIndex = a => { const n = nums(a).sort((x, y) => y - x); let g = 0, c = 0; n.forEach((v, i) => { c += v; if (c >= (i + 1) ** 2) g = i + 1; }); return g; };
function gini(a) { const n = nums(a).sort((x, y) => x - y); const N = n.length, S = sum(n); if (!N || !S) return null; let c = 0; n.forEach((v, i) => c += (i + 1) * v); return (2 * c) / (N * S) - (N + 1) / N; }
function lorenz(a) { const n = nums(a).sort((x, y) => x - y); const S = sum(n); if (!S) return []; let c = 0; const pts = [{ x: 0, y: 0 }]; n.forEach((v, i) => { c += v; pts.push({ x: (i + 1) / n.length * 100, y: c / S * 100 }); }); return pts; }
function ranks(v) { const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]); const r = Array(v.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg; i = j + 1; } return r; }
function pearson(x, y) { const n = x.length; if (n < 3) return null; const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; } return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null; }
function spearman(xa, ya) { const x = [], y = []; xa.forEach((v, i) => { if (isNum(v) && isNum(ya[i])) { x.push(v); y.push(ya[i]); } }); const rho = pearson(ranks(x), ranks(y)); return { rho, n: x.length, p: rho === null ? null : pFromRho(rho, x.length) }; }
function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
function pFromRho(r, n) { if (n < 4 || Math.abs(r) >= 1) return n >= 4 ? 0 : null; const t = r * Math.sqrt((n - 2) / (1 - r * r)); const z = Math.abs(t) * (1 - 1 / (4 * (n - 2))) / Math.sqrt(1 + t * t / (2 * (n - 2))); return 2 * (1 - 0.5 * (1 + erf(z / Math.SQRT2))); }

const STAT_VARS = ['dimensions', 'recent', 'fcr', 'rcr', 'altmetric', 'mdlReaders', 'mdlStudentPct', 'mdlResearcherPct', 'xUsers', 'xPublicPct', 'xScientistPct', ...ALT_SOURCES.map(x => x[1]), 'altPosts', 'altAccounts', 'altMendeley', 'altReaders', 'ctxJournalPct', 'ctxAgeJournalPct', 'nAuthors'];
const CORR_VARS = ['dimensions', 'recent', 'fcr', 'rcr', 'altmetric', 'altX', 'altNews', 'altBlogs', 'altPolicy', 'altPatents', 'altWiki', 'altBluesky', 'altFb', 'altReddit', 'altMendeley', 'altPosts'];
function descriptives(R) {
  return STAT_VARS.map(k => { const v = R.map(r => r[k]); const n = nums(v); return { Indicator: COL_LABEL[k], Source: COLS.find(c => c[0] === k)[3], 'N with data': n.length, 'Coverage %': R.length ? +(n.length / R.length * 100).toFixed(1) : null, 'Non-zero %': R.length ? +(n.filter(x => x > 0).length / R.length * 100).toFixed(1) : null, Sum: n.length ? +sum(n).toFixed(2) : null, Mean: n.length ? +mean(n).toFixed(3) : null, SD: n.length > 1 ? +sd(n).toFixed(3) : null, Median: n.length ? +median(n).toFixed(3) : null, Q1: n.length ? +quant(n, .25).toFixed(3) : null, Q3: n.length ? +quant(n, .75).toFixed(3) : null, Min: n.length ? Math.min(...n) : null, Max: n.length ? Math.max(...n) : null, Gini: n.length ? (gini(n) === null ? null : +gini(n).toFixed(3)) : null }; }).filter(d => d['N with data'] > 0);
}
function corrMatrix(R) {
  const vars = CORR_VARS.filter(k => nums(R.map(r => r[k])).filter(v => v > 0).length >= 3);
  const M = vars.map(a => vars.map(b => spearman(R.map(r => r[a]), R.map(r => r[b]))));
  return { vars, M };
}
function setSummary(R) {
  const c = R.map(bestCites); const tracked = R.filter(r => isNum(r.altmetric));
  return { outputs: R.length, totalCites: sum(c), h: hIndex(c), g: gIndex(c), median: median(c), mean: mean(c), meanFcr: mean(R.map(r => r.fcr)), medianFcr: median(R.map(r => r.fcr)), mendeley: sum(R.map(r => r.altMendeley)),
    altTracked: tracked.length, attShare: R.length ? tracked.length / R.length * 100 : null, altTotal: sum(R.map(r => r.altmetric)), altMedian: median(R.map(r => r.altmetric)), altMean: mean(R.map(r => r.altmetric)),
    policyN: R.filter(r => r.altPolicy > 0).length, newsN: R.filter(r => r.altNews > 0).length, uncited: R.filter(r => bestCites(r) === 0).length, giniCites: gini(c), giniAtt: gini(R.map(r => r.altmetric)) };
}
/* the provider answered that it holds nothing for the DOI (not an error) */
const anNone = v => v === 'Not indexed' || v === 'No Altmetric attention recorded' || v === 'Altmetric shows no Attention Score in Context for this output';
function coverage(results) {
  return SOURCES.filter(s => s.id !== 'altmetric' || cfg.alt).map(s => {
    const st = results.map(r => r.status?.[s.id]).filter(v => v && !/^Skipped|Not needed/.test(v));
    return { id: s.id, Source: s.name, Queried: st.length, Returned: st.filter(anReturned).length, 'Not indexed': st.filter(anNone).length, Errors: st.filter(v => !anReturned(v) && !anNone(v)).length, 'Coverage %': st.length ? +(st.filter(anReturned).length / st.length * 100).toFixed(1) : null };
  }).filter(c => c.Queried);
}

/* ---------------- figure engine ---------------- */
const FIG_FONT = "'Roboto', 'Helvetica Neue', Arial, sans-serif";
const whiteBg = { id: 'whiteBg', beforeDraw(c) { const x = c.ctx; x.save(); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.restore(); } };
const charts = {};
const figDefs = {}; // id -> {build:()=>config, data:()=>rows, title, w, h, custom}
function baseOpts(extra = {}) {
  return Object.assign({ responsive: true, maintainAspectRatio: false, animation: { duration: 350 }, plugins: { legend: { labels: { font: { family: FIG_FONT, size: 11 }, boxWidth: 12, color: '#1f2937' } }, tooltip: { titleFont: { family: FIG_FONT }, bodyFont: { family: FIG_FONT } } } }, extra);
}
function axis(title, extra = {}) { return Object.assign({ title: { display: !!title, text: title, font: { family: FIG_FONT, size: 12, weight: '600' }, color: '#111827' }, ticks: { font: { family: FIG_FONT, size: 11 }, color: '#374151' }, grid: { color: '#e5e7eb' }, border: { color: '#9ca3af' } }, extra); }
function registerFigure(id, def) {
  figDefs[id] = def;
  const el = document.getElementById(id); if (!el) return;
  if (def.custom) { def.custom(el, 1); return; }
  if (!window.Chart) return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(el, def.build());
}
/* PNG with true DPI metadata (pHYs chunk) */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function pngWithDpi(canvas, dpi) {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png')); const buf = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254); const chunk = new Uint8Array(21); const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1; dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(buf.length + 21); out.set(buf.subarray(0, 33)); out.set(chunk, 33); out.set(buf.subarray(33), 54);
  return new Blob([out], { type: 'image/png' });
}
/* Baseline TIFF (RGB, PackBits, one row per strip) with X/YResolution in dots per inch */
function packBits(src) {
  const n = src.length, out = new Uint8Array(n + Math.ceil(n / 128) + 2); let o = 0, i = 0;
  while (i < n) {
    let j = i + 1; while (j < n && j - i < 128 && src[j] === src[i]) j++;
    if (j - i >= 3) { out[o++] = 257 - (j - i); out[o++] = src[i]; i = j; continue; }
    let k = i; while (k < n && k - i < 128) { if (k + 2 < n && src[k] === src[k + 1] && src[k] === src[k + 2]) break; k++; }
    out[o++] = k - i - 1; out.set(src.subarray(i, k), o); o += k - i; i = k;
  }
  return out.subarray(0, o);
}
function tiffFromCanvas(cv, dpi) {
  const w = cv.width, h = cv.height; const px = cv.getContext('2d').getImageData(0, 0, w, h).data; const strips = []; let total = 0; const row = new Uint8Array(w * 3);
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const s = (y * w + x) * 4, a = px[s + 3] / 255; row[x * 3] = Math.round(px[s] * a + 255 * (1 - a)); row[x * 3 + 1] = Math.round(px[s + 1] * a + 255 * (1 - a)); row[x * 3 + 2] = Math.round(px[s + 2] * a + 255 * (1 - a)); } const c = packBits(row).slice(); strips.push(c); total += c.length; }
  const NT = 14, ifd = 8, extra = ifd + 2 + NT * 12 + 4; const oBps = extra, oXr = oBps + 6, oYr = oXr + 8, oSw = oYr + 8, sw = 'SoMeMetric\0', oSo = oSw + sw.length + (sw.length % 2), oSc = oSo + 4 * h, oData = oSc + 4 * h;
  const buf = new ArrayBuffer(oData + total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8[0] = 0x49; u8[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, ifd, true); dv.setUint16(ifd, NT, true);
  let e = ifd + 2; const tag = (t, type, count, val) => { dv.setUint16(e, t, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true); if (type === 3 && count === 1) dv.setUint16(e + 8, val, true); else dv.setUint32(e + 8, val, true); e += 12; };
  tag(256, 4, 1, w); tag(257, 4, 1, h); tag(258, 3, 3, oBps); tag(259, 3, 1, 32773); tag(262, 3, 1, 2); tag(273, 4, h, h === 1 ? oData : oSo); tag(277, 3, 1, 3); tag(278, 4, 1, 1); tag(279, 4, h, h === 1 ? total : oSc); tag(282, 5, 1, oXr); tag(283, 5, 1, oYr); tag(284, 3, 1, 1); tag(296, 3, 1, 2); tag(305, 2, sw.length, oSw);
  dv.setUint32(e, 0, true);
  [8, 8, 8].forEach((b, i) => dv.setUint16(oBps + 2 * i, b, true)); dv.setUint32(oXr, Math.round(dpi), true); dv.setUint32(oXr + 4, 1, true); dv.setUint32(oYr, Math.round(dpi), true); dv.setUint32(oYr + 4, 1, true);
  for (let i = 0; i < sw.length; i++) u8[oSw + i] = sw.charCodeAt(i);
  let off = oData; strips.forEach((c, i) => { dv.setUint32(oSo + 4 * i, off, true); dv.setUint32(oSc + 4 * i, c.length, true); u8.set(c, off); off += c.length; });
  return new Blob([buf], { type: 'image/tiff' });
}
async function exportFigure(id, dpi = cfg.dpi, fmt = 'png') {
  const f = await renderFigureBlob(id, dpi, fmt); if (!f) return; download(f.name, f.blob);
  toast(`Figure saved (${fmt.toUpperCase()}): ${f.px} at ${dpi} dpi`);
}
async function renderFigureBlob(id, dpi = cfg.dpi, fmt = 'png') {
  const def = figDefs[id]; if (!def) return null;
  const wIn = def.wIn || 7, hIn = def.hIn || 4.4; const W = Math.round(wIn * 760 / 7), H = Math.round(W * hIn / wIn); const scale = (wIn * dpi) / W;
  const holder = document.createElement('div'); holder.style.cssText = `position:fixed;left:-99999px;top:0;width:${W}px;height:${H}px`;
  const cv = document.createElement('canvas'); holder.appendChild(cv); document.body.appendChild(holder);
  try {
    if (def.custom) { def.custom(cv, scale, W, H); }
    else {
      const conf = def.build(); conf.options = conf.options || {}; conf.options.animation = false; conf.options.responsive = false; conf.options.devicePixelRatio = scale;
      if (def.title) conf.options.plugins = Object.assign({}, conf.options.plugins, { title: { display: true, text: def.title, font: { family: FIG_FONT, size: 14, weight: '700' }, color: '#111827', padding: { bottom: 10 } } });
      conf.plugins = [...(conf.plugins || []), whiteBg]; cv.width = W; cv.height = H; const ch = new Chart(cv, conf); ch.draw();
    }
    const blob = fmt === 'tiff' ? tiffFromCanvas(cv, dpi) : await pngWithDpi(cv, dpi);
    return { blob, name: `${def.file || id}_${dpi}dpi.${fmt === 'tiff' ? 'tif' : 'png'}`, px: `${cv.width} × ${cv.height} px` };
  } finally { if (!def.custom) Chart.getChart(cv)?.destroy(); holder.remove(); }
}
function exportFigureData(id) { const def = figDefs[id]; if (!def?.data) return; download(`${def.file || id}_data.csv`, toCSVrows(def.data()), 'text/csv'); }
function figCard(id, title, caption, { h = 300, cls = '' } = {}) {
  return `<figure class="fig ${cls}"><figcaption class="fig-h"><span>${esc(title)}</span><span class="fig-tools"><button class="tool" data-fig-png="${id}" title="Download PNG at the dpi set in Settings">PNG</button><button class="tool" data-fig-png600="${id}" title="Download PNG at 600 dpi">600 dpi</button><button class="tool" data-fig-tiff="${id}" title="Download TIFF (RGB, PackBits) at the dpi set in Settings">TIFF</button><button class="tool" data-fig-data="${id}" title="Data behind this figure (CSV)">Data</button></span></figcaption><div class="chartbox" style="height:${h}px;max-height:${h}px"><canvas id="${id}" role="img" aria-label="${esc(title)}"></canvas></div>${caption ? `<p class="fig-cap">${caption}</p>` : ''}</figure>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-fig-png],[data-fig-png600],[data-fig-tiff],[data-fig-data]'); if (!b) return;
  if (b.dataset.figPng) exportFigure(b.dataset.figPng); else if (b.dataset.figPng600) exportFigure(b.dataset.figPng600, 600); else if (b.dataset.figTiff) exportFigure(b.dataset.figTiff, cfg.dpi, 'tiff'); else exportFigureData(b.dataset.figData);
});
/* correlation heatmap drawn on canvas (screen and export share the same code) */
function drawHeatmap(canvas, vars, M, scale = 1, Wf, Hf) {
  const labels = vars.map(v => COL_LABEL[v].replace('Citations: ', '')); const n = vars.length;
  const box = canvas.parentElement; const W = Wf || box.clientWidth || 700; const cell = Math.max(18, Math.min(46, (W - 220) / n)); const left = 160, top = 34; const H = Hf || (top + cell * n + 150);
  canvas.width = W * scale; canvas.height = H * scale; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  const x = canvas.getContext('2d'); x.setTransform(scale, 0, 0, scale, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const col = v => { if (v === null) return '#f3f4f6'; const t = Math.max(-1, Math.min(1, v)); const a = [255, 255, 255], pos = cfg.palette === 'grey' ? [40, 40, 40] : [0, 114, 178], neg = cfg.palette === 'grey' ? [170, 170, 170] : [213, 94, 0]; const c = t >= 0 ? pos : neg; const k = Math.abs(t); return `rgb(${a.map((v0, i) => Math.round(v0 + (c[i] - v0) * k)).join(',')})`; };
  x.font = `600 13px ${FIG_FONT}`; x.fillStyle = '#111827'; x.fillText("Spearman's ρ between indicators", left, 20);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = M[i][j].rho; x.fillStyle = col(v); x.fillRect(left + j * cell, top + i * cell, cell - 1, cell - 1);
    if (v !== null && cell >= 20) { x.fillStyle = Math.abs(v) > .55 ? '#fff' : '#111827'; x.font = `${Math.max(8, Math.round(cell / 3.4))}px ${FIG_FONT}`; x.textAlign = 'center'; x.fillText(v.toFixed(2), left + j * cell + cell / 2, top + i * cell + cell / 2 + 4); }
  }
  x.textAlign = 'right'; x.fillStyle = '#374151'; x.font = `11px ${FIG_FONT}`;
  labels.forEach((l, i) => x.fillText(l, left - 6, top + i * cell + cell / 2 + 4));
  labels.forEach((l, j) => { x.save(); x.translate(left + j * cell + cell / 2, top + n * cell + 6); x.rotate(-Math.PI / 3); x.textAlign = 'right'; x.fillText(l, 0, 4); x.restore(); });
  const lx = left + n * cell + 14; if (lx + 40 < W) { for (let k = 0; k <= 40; k++) { x.fillStyle = col(1 - k / 20); x.fillRect(lx, top + k * (cell * n / 41), 12, cell * n / 41 + 1); } x.fillStyle = '#374151'; x.textAlign = 'left'; x.fillText('+1', lx + 16, top + 8); x.fillText('0', lx + 16, top + cell * n / 2 + 4); x.fillText('−1', lx + 16, top + cell * n); }
}

/* ---------------- exports ---------------- */
function download(name, content, type) { const b = content instanceof Blob ? content : new Blob([content], { type: type || 'application/octet-stream' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }
const csvCell = v => { v = v ?? ''; v = String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
function toCSVrows(rows) { if (!rows.length) return ''; const h = Object.keys(rows[0]); return '\ufeff' + [h.map(csvCell).join(','), ...rows.map(r => h.map(k => csvCell(r[k])).join(','))].join('\n'); }
const labelled = R => R.map(r => Object.fromEntries(COLS.map(c => [c[1], r[c[0]] ?? ''])));

/* ---------- per-DOI profiles (the single-DOI parameters for every DOI) and totals across all DOIs ---------- */
const PROFILE = [
  ['Bibliographic record', ['title', 'journal', 'date', 'year', 'nAuthors', 'firstAuthor', 'authorList', 'pmid', 'arxiv']],
  ['Dimensions citation indicators', ['dimensions', 'recent', 'fcr', 'rcr']],
  ['Altmetric attention', ['altExact', 'altmetric', 'altStatus', 'altSourcesN', 'altPosts', 'altAccounts', 'altMendeley', 'altReaders', 'altId', 'altUrl']],
  ['Altmetric indicators: all 23 sources', [...ALT_SOURCES.map(x => x[1]), 'altCiteulike', 'altConnotea']],
  ['Journal attention (Altmetric context)', ['ctxJournal', 'ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAgeJournalRank', 'ctxAgeJournalOf', 'ctxAgeJournalPct', 'ctxAllPct', 'ctxAgePct', 'ctxDate']],
  ['Readers and audiences (Mendeley and X)', DEMO_COLS],
  ['Repository (DataCite DOIs only)', ['views', 'downloads']],
  ['Retrieval', ['sourcesOk', 'fetchedAt']]
].map(([s, ks]) => [s, ks.filter(k => COLS.some(c => c[0] === k))]);
/* counts that can be added across DOIs; ratios, ranks, percentiles and shares are summarised, never summed */
const SUM_KEYS = ['nAuthors', 'dimensions', 'recent', 'altExact', 'altmetric', 'altPosts', 'altAccounts', 'altMendeley', 'altReaders', ...ALT_SOURCES.map(x => x[1]), 'altCiteulike', 'altConnotea', 'mdlReaders', 'xUsers', 'views', 'downloads'];
const COL_SRC = Object.fromEntries(COLS.map(c => [c[0], c[3]]));
const cleanSum = (k, v) => k === 'altExact' ? +v.toFixed(10) : +v.toFixed(6);
/* 4.9.12: long layouts (one row per DOI and parameter) grow to about 90 rows per DOI; above 1,000 DOIs they are
   written as CSV only, because an Excel sheet of that size exceeds the memory a browser tab may use */
const XL_LONG_MAX = 1000;
const longNote = (n, what) => [{ Note: `${what} is not written to Excel for sets larger than ${XL_LONG_MAX.toLocaleString('en-GB')} DOIs (this set has ${n.toLocaleString('en-GB')}), because a sheet of about ${(n * 90).toLocaleString('en-GB')} rows exceeds the memory a browser tab may use. The same values, one row per DOI, are on the sheet Per_DOI_with_total, and the long layout can be downloaded as CSV.` }];
const longOk = R => R.length <= XL_LONG_MAX;
function profileRows(R) {
  const out = [];
  R.forEach((r, i) => PROFILE.forEach(([sec, ks]) => ks.forEach(k => out.push({ 'No.': i + 1, DOI: r.doi, Title: r.title || '', Section: sec, Parameter: COL_LABEL[k], Value: r[k] ?? '', Source: COL_SRC[k] }))));
  return out;
}
function profileWide(R) {
  const keys = ['doi', ...PROFILE.flatMap(p => p[1])];
  const rows = R.map((r, i) => Object.assign({ 'No.': i + 1 }, Object.fromEntries(keys.map(k => [COL_LABEL[k], r[k] ?? '']))));
  const tot = { 'No.': '', [COL_LABEL.doi]: `Total, all ${R.length} DOIs` };
  for (const k of keys.slice(1)) { const n = nums(R.map(r => r[k])); tot[COL_LABEL[k]] = SUM_KEYS.includes(k) && n.length ? cleanSum(k, sum(n)) : (k === 'title' ? `${R.length} outputs` : ''); }
  rows.push(tot); return rows;
}
function totalsRows(R) {
  const out = [{ Section: 'Set', Parameter: 'DOIs in the set', Source: 'Input', 'DOIs with data': R.length, 'DOIs with value > 0': '', 'Total, all DOIs': R.length, Mean: '', Median: '', Min: '', Max: '', 'Most frequent value': '', Note: '' }];
  for (const [sec, ks] of PROFILE) for (const k of ks) {
    if (['title', 'authorList', 'altUrl', 'altId', 'fetchedAt', 'arxiv', 'pmid', 'mdlCatalogue', 'date'].includes(k)) continue;
    const v = R.map(r => r[k]); const n = nums(v); const txt = v.filter(x => x !== null && x !== undefined && x !== '' && !isNum(x));
    const o = { Section: sec, Parameter: COL_LABEL[k], Source: COL_SRC[k], 'DOIs with data': n.length || txt.length, 'DOIs with value > 0': n.length ? n.filter(x => x > 0).length : '' };
    const add = SUM_KEYS.includes(k);
    o['Total, all DOIs'] = add && n.length ? cleanSum(k, sum(n)) : '';
    o.Mean = n.length ? +mean(n).toFixed(4) : ''; o.Median = n.length ? +median(n).toFixed(4) : ''; o.Min = n.length ? Math.min(...n) : ''; o.Max = n.length ? Math.max(...n) : '';
    if (txt.length) { const c = {}; txt.forEach(x => c[x] = (c[x] || 0) + 1); const [tv, tc] = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; o['Most frequent value'] = `${tv} (${tc} of ${txt.length})`; } else o['Most frequent value'] = '';
    o.Note = add ? 'Sum over the DOIs with data' : (n.length ? 'Not additive; mean, median and range only' : '');
    out.push(o);
  }
  return out;
}
function tidy(R) { const out = []; R.forEach(r => NUMERIC.forEach(k => { if (isNum(r[k])) out.push({ doi: r.doi, year: r.year, indicator: k, label: COL_LABEL[k], source: COLS.find(c => c[0] === k)[3], value: r[k], retrieved_utc: r.fetchedAt }); })); return out; }
function authorRows(results) { const o = []; results.forEach(r => (r.m?.authors || []).forEach((a, i) => o.push({ DOI: r.doi, Title: r.m.title, 'Source title': r.m.journal, Year: r.m.year || '', Position: a.pos || i + 1, Author: a.name }))); return o; }
function funderRows(results) { const o = []; results.forEach(r => (r.m?.funders || []).forEach(f => o.push({ DOI: r.doi, Funder: f.name, 'Funder DOI': f.doi, 'Award number(s)': f.award }))); return o; }
function demoRows(results) { return results.filter(r => r.src?.altctx?.demo).flatMap(r => altDemoRows(r.doi, r.src.altctx.demo)); }
function mendeleyRows(results) { return results.filter(r => r.m).map(r => { const m = r.m, dm = r.src?.altctx?.demo; return { DOI: r.doi, Title: m.title || '', Year: m.year ? String(m.year) : '', Journal: m.journal || '', 'Mendeley readers (Altmetric, live)': isNum(m.altMendeley) ? m.altMendeley : null, 'Mendeley readers in demographics': dm?.mendeley ? dm.mendeley.total : null, 'Students %': isNum(m.mdlStudentPct) ? m.mdlStudentPct : null, 'Researchers %': isNum(m.mdlResearcherPct) ? m.mdlResearcherPct : null, 'Top discipline': m.mdlTopDiscipline || '', 'Top reader country': m.mdlTopCountry || '', 'Breakdown available': dm?.mendeley ? 'Yes' : 'No (needs the relay)', 'Mendeley catalogue': m.mdlCatalogue || '', 'Retrieved (UTC)': r.fetchedAt ? new Date(r.fetchedAt).toISOString() : '' }; }); }
function demoSummaryRows(results) { return demoAggregate(results.map(r => r.src?.altctx?.demo).filter(Boolean)); }
function contextRows(results) { return results.filter(r => r.src?.altctx).flatMap(r => altContextRows(r.doi, r.src.altctx)); }
function statusRows(results) { return results.map(r => Object.assign({ DOI: r.doi }, Object.fromEntries(SOURCES.map(s => [s.name, r.status?.[s.id] || ''])))); }
function abstractRows(results) { return results.filter(r => r.m?.abstract).map(r => ({ DOI: r.doi, Title: r.m.title, Abstract: (r.m.abstract || '').slice(0, 32000) })); }
function methodsText(results, R) {
  const cov = coverage(results); const t = new Date(); const date = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const list = cov.map(c => `${c.Source} (${c.Returned} of ${c.Queried} records, ${c['Coverage %']}%)`).join('; ');
  return `Indicator data for ${R.length} DOIs were retrieved on ${date} with the SoMeMetric portal (version ${SP_VERSION}). Indicators were taken from two providers only. Citation indicators (times cited, recent citations, Field Citation Ratio and Relative Citation Ratio) were taken from the Dimensions Metrics API. Attention indicators were taken from Altmetric: the Altmetric Attention Score as published by Altmetric and the counts for all 23 Altmetric source types were read from Altmetric's public badge data (or the Altmetric API where a key was supplied) for ${fmt(R.filter(r => isNum(r.altmetric)).length)} of the ${fmt(R.length)} outputs; outputs not tracked by Altmetric have no score. Mendeley readership is the reader count reported by Altmetric.${R.some(r => isNum(r.ctxJournalPct)) ? ` Journal-level attention was taken from Altmetric's "Attention Score in Context" on the public details page of each output (rank and percentile among outputs from the same journal, the journal's number of tracked outputs and mean Attention Score); Altmetric calculates these when an output is last mentioned.` : ''} Bibliographic fields (title, journal, publication date and author names) were read from the public Dimensions record of each DOI (DataCite for DataCite DOIs). The unrounded Altmetric Attention Score is reported alongside the rounded value shown on altmetric.com. Coverage by provider was as follows: ${list}. Associations between indicators were assessed with Spearman's rank correlation coefficient. All values are reported with their source and retrieval date.`;
}
/* 4.9.10: one row per DOI with its own scores, the retrieval check and its rank in the set; the total row comes last */
/* 4.9.19: every Altmetric indicator of the single-DOI page (all 23 sources, posts, accounts and the reader counts) */
const SCORE_KEYS = ['title', 'year', 'journal', 'dimensions', 'recent', 'fcr', 'rcr', 'altExact', 'altmetric', 'altSourcesN', 'altPosts', 'altAccounts', ...ALT_SOURCES.map(x => x[1]), 'altMendeley', 'altCiteulike', 'altConnotea', 'ctxJournalPct'];
const srcFail = st => !!st && !anReturned(st) && !anNone(st) && !/^Skipped|Not needed/.test(st);
function doiCheck(res) {
  const st = (res && res.status) || {}; const failed = Object.keys(st).filter(id => srcFail(st[id])).map(id => (SRC[id] || { name: id }).name);
  const found = Object.values(st).some(v => v === 'ok' || v === 'Tracked; no Attention Score yet (demographics only)'); const noAlt = /Not indexed|No Altmetric attention/.test((st.altbadge || '') + (st.altmetric || ''));
  return { ok: found && !failed.length, found, failed, noAlt, label: !found ? 'Not found: no provider returned a record' : failed.length ? `Check: ${failed.join(', ')} did not respond` : noAlt ? 'Complete (no Altmetric attention recorded)' : 'Complete' };
}
function setRank(R, k, i) { const v = R[i][k]; if (!isNum(v)) return null; return 1 + R.filter(r => isNum(r[k]) && r[k] > v).length; }
function scoreRows(results) {
  const R = results.map(flatRow); const N = R.length;
  const rows = R.map((r, i) => { const o = { 'No.': i + 1, DOI: r.doi }; SCORE_KEYS.forEach(k => { o[COL_LABEL[k]] = r[k] ?? ''; });
    const a = setRank(R, 'dimensions', i), b = setRank(R, 'altExact', i); o['Rank in set: citations'] = a ? `${a} of ${N}` : ''; o['Rank in set: Attention Score'] = b ? `${b} of ${N}` : '';
    o['Retrieval check'] = doiCheck(results[i]).label; return o; });
  const tot = { 'No.': '', DOI: `Total, all ${N} DOIs` }; SCORE_KEYS.forEach(k => { const n = nums(R.map(r => r[k])); tot[COL_LABEL[k]] = SUM_KEYS.includes(k) && n.length ? cleanSum(k, sum(n)) : (k === 'title' ? `${N} outputs` : ''); });
  tot['Rank in set: citations'] = ''; tot['Rank in set: Attention Score'] = ''; tot['Retrieval check'] = `${results.filter(x => doiCheck(x).ok).length} of ${N} complete`;
  rows.push(tot); return rows;
}
function buildWorkbook(results, name, extra = []) {
  if (!window.XLSX) { toast('Excel library is still loading; try again in a moment'); return; }
  const R = results.map(flatRow); const S = setSummary(R);
  /* 4.9.12: above 1,000 DOIs the full workbook is written as three workbooks (indicators and summaries; per-DOI
     profiles and bibliographic records; Altmetric context, Mendeley and demographics), one after another, because a
     single workbook of about two million cells exceeds the memory a browser tab may use */
  const split = R.length > XL_LONG_MAX && name !== null; let wb = XLSX.utils.book_new(), G = 'A', part = null;
  const PARTS = { A: 'indicators_and_summaries', B: 'per_doi_and_bibliographic', C: 'altmetric_context_and_demographics' };
  const grp = g => { G = g; }, on = () => part === null || G === part;
  const add = (rows, n, widths) => { if (!on()) return; const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No records' }]); if (widths) ws['!cols'] = widths.map(w => ({ wch: w })); if (rows.length) ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31)); };
  const fill = () => {
  const multi = R.length > 1; const setSheet = () => add([{ Item: 'Portal', Value: `SoMeMetric ${SP_VERSION}` }, { Item: 'Retrieved', Value: new Date().toISOString() }, { Item: 'Outputs', Value: S.outputs }, { Item: 'Total citations (Dimensions)', Value: S.totalCites }, { Item: 'h-index of set', Value: S.h }, { Item: 'g-index of set', Value: S.g }, { Item: 'Median citations', Value: S.median }, { Item: 'Mean citations', Value: S.mean }, { Item: 'Mean FCR', Value: S.meanFcr }, { Item: 'Median FCR', Value: S.medianFcr }, { Item: 'Uncited outputs', Value: S.uncited }, { Item: 'Mendeley readers (Altmetric, total)', Value: S.mendeley }, { Item: 'Outputs tracked by Altmetric', Value: S.altTracked }, { Item: 'Outputs tracked by Altmetric %', Value: S.attShare }, { Item: 'Total Altmetric Attention Score', Value: S.altTotal }, { Item: 'Mean Altmetric Attention Score (tracked outputs)', Value: S.altMean }, { Item: 'Median Altmetric Attention Score (tracked outputs)', Value: S.altMedian }, { Item: 'Outputs cited in policy', Value: S.policyN }, { Item: 'Outputs in the news', Value: S.newsN }, { Item: 'Gini of citations', Value: S.giniCites }, { Item: 'Gini of Altmetric Attention Scores', Value: S.giniAtt }, { Item: 'Suggested methods text', Value: methodsText(results, R) }], multi ? 'Set_summary_all_DOIs' : 'Summary', [44, 120]);
  if (multi) add(scoreRows(results), 'Individual_scores', [6, 30, 50, 8, 30, 12, 12, 10, 10, 14, 14, 12, 12, 12, ...ALT_SOURCES.map(() => 11), 12, 11, 11, 14, 18, 22, 44]); else setSheet();
  (extra || []).forEach(x => add(x.rows, x.name, x.widths));
  add(labelled(R), 'Indicators');
  grp('B');
  add(longOk(R) ? profileRows(R) : longNote(R.length, 'The Per_DOI_profile sheet'), 'Per_DOI_profile', longOk(R) ? [6, 30, 50, 34, 46, 24, 30] : [160]);
  add(profileWide(R), 'Per_DOI_with_total');
  grp('A');
  add(totalsRows(R), 'All_DOIs_total', [34, 46, 30, 12, 14, 16, 10, 10, 10, 10, 30, 36]);
  if (multi) setSheet();
  add(longOk(R) ? tidy(R) : longNote(R.length, 'The Tidy_long sheet'), 'Tidy_long');
  add(descriptives(R), 'Descriptives');
  if (window.altRows) { try { add(window.altRows(R), 'Altmetrics_analysis'); } catch (e) { console.warn(e); } }
  if (window.verLog && window.verLog().length) add(window.verLog(), 'Dimensions_verification', [26, 40, 20, 20, 22, 10, 10, 6, 10, 10, 6, 8, 8, 6, 8, 8, 6, 44, 50]);
  if (window.labLog && window.labLog().length) add(window.labLog(), 'Analysis_log', [5, 22, 30, 34, 44, 24, 8, 120]);
  const { vars, M } = corrMatrix(R); add(vars.map((a, i) => Object.assign({ Indicator: COL_LABEL[a] }, Object.fromEntries(vars.map((b, j) => [COL_LABEL[b], M[i][j].rho === null ? '' : +M[i][j].rho.toFixed(3)])))), 'Spearman_rho');
  add(vars.flatMap((a, i) => vars.slice(i + 1).map((b, j) => { const c = M[i][i + 1 + j]; return { 'Indicator A': COL_LABEL[a], 'Indicator B': COL_LABEL[b], rho: c.rho === null ? '' : +c.rho.toFixed(4), n: c.n, 'p (approx.)': c.p === null ? '' : +c.p.toExponential(3) }; })), 'Correlation_pairs');
  add(coverage(results).map(({ id, ...c }) => c), 'Source_coverage');
  grp('B');
  add(authorRows(results), 'Authors');
  grp('C');
  { const cx = contextRows(results); if (cx.length) add(cx, 'Altmetric_journal_context'); }
  add(mendeleyRows(results), 'Mendeley_readers');
  { const dm = demoRows(results); if (dm.length) { add(demoSummaryRows(results), 'Readership_summary'); add(dm, 'Mendeley_X_demographics'); } }
  if (typeof explorerRows === 'function') { grp('B'); if (on()) explorerBook(results, wb); grp('C');
    const xc = xCountryRows(results); if (xc.length) { add(xc, 'X_countries'); add(xRegionRows(results), 'X_regions'); add(xTypeRows(results), 'X_types'); } }
    if (typeof sizeRows === 'function') { const sz = sizeRows(results); if (sz.length) { add(sz, 'Country_size_analysis'); add(sizeNotes(), 'Country_size_method', [26, 120]); } }
  grp('A');
  add(statusRows(results), 'Retrieval_log');
  add(COLS.map(c => ({ Column: c[1], Field: c[0], Description: c[2], Source: c[3] })), 'Data_dictionary', [30, 16, 70, 28]);
  add(SOURCES.map(s => ({ Source: s.name, Provides: s.gives, Endpoint: s.ep, 'Key needed': s.key, Limits: s.limit, Documentation: s.docs })), 'API_sources');
  add(results.filter(r => r.m).map(r => { const m = r.m, c = m.altCounts || {}, has = isNum(m.altmetric), o = { DOI: r.doi, Title: m.title, 'Altmetric Attention Score (unrounded)': isNum(m.altRaw) ? m.altRaw : m.altmetric, 'Altmetric Attention Score (rounded, as on altmetric.com)': m.altmetric };
    for (const [k, , l] of ALT_SOURCES) o[l] = has ? (c[k] ?? 0) : null; for (const [k, , l] of ALT_TOTALS) o[l] = has ? (c[k] ?? 0) : null;
    o['Sources with attention (of 23)'] = m.altSourcesN; o['Altmetric ID'] = m.altId; o['Altmetric details page'] = m.altUrl; return o; }), 'Altmetric_indicators');
  };
  if (!split) { fill(); if (name === null) return wb; XLSX.writeFile(wb, name); return; }
  const base = String(name).replace(/\.xlsx$/i, ''); const keys = Object.keys(PARTS);
  const note = k => [{ Item: 'Workbook', Value: `Part ${keys.indexOf(k) + 1} of ${keys.length}: ${PARTS[k].replace(/_/g, ' ')}` }, { Item: 'Why in parts', Value: `This set has ${R.length.toLocaleString('en-GB')} DOIs; above ${XL_LONG_MAX.toLocaleString('en-GB')} DOIs the full workbook is written as ${keys.length} workbooks so that it fits in the browser's memory. Every DOI is in every part, in the order entered.` }, { Item: 'Parts', Value: keys.map((x, n) => `${base}_part${n + 1}_${PARTS[x]}.xlsx`).join('; ') }];
  (async () => { for (const k of keys) { part = k; wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(note(k)), 'About_this_part'); G = 'A'; fill(); XLSX.writeFile(wb, `${base}_part${keys.indexOf(k) + 1}_${PARTS[k]}.xlsx`, { compression: true }); wb = null; if (typeof toast === 'function') toast(`Workbook part ${keys.indexOf(k) + 1} of ${keys.length} written`); await new Promise(r => setTimeout(r, 600)); } })();
}
