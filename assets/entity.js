/* SoMeMetric: author metrics, journal metrics, altmetrics analysis and the global search box */
'use strict';

const THIS_YEAR = new Date().getFullYear();
const ORCID_RE = /\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/i;
const ISSN_RE = /^\s*(\d{4})-?(\d{3}[\dXx])\s*$/;
const pct = (a, b) => (b ? a / b * 100 : null);
/* fmtPct is defined in analytics.js */
const i10 = c => nums(c).filter(v => v >= 10).length;
const tableHTML = (rows, cols, { max = 9999, num = [] } = {}) => {
  if (!rows.length) return '<p class="muted text-sm">No data.</p>';
  return `<div class="overflow-auto"><table class="tbl"><thead><tr>${cols.map(c => `<th class="${num.includes(c[0]) ? 'r' : ''}">${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, max).map(r => `<tr>${cols.map(c => { const v = r[c[0]]; return `<td class="${num.includes(c[0]) ? 'r' : ''}">${c[2] ? c[2](v, r) : esc(isNum(v) ? fmt(v) : (v ?? '–'))}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
};
const doiLink = d => `<a class="mono" href="https://doi.org/${esc(d)}" target="_blank" rel="noopener">${esc(d)}</a>`;
const kv = (k, v) => `<div class="kv"><dt>${esc(k)}</dt><dd>${v || '–'}</dd></div>`;
const ptBar = (labels, values, color, xTitle, yTitle, horizontal = false) => ({ type: 'bar', data: { labels, datasets: [{ data: values, backgroundColor: color, borderRadius: 2 }] }, options: baseOpts({ indexAxis: horizontal ? 'y' : 'x', plugins: { legend: { display: false } }, scales: { x: axis(xTitle, horizontal ? { beginAtZero: true } : {}), y: axis(yTitle, horizontal ? { grid: { display: false } } : { beginAtZero: true }) } }) });

/* ---------- shared per-year breakdown ---------- */
function byYear(R) {
  const ys = [...new Set(R.map(r => +r.year).filter(Boolean))].sort((a, b) => a - b);
  return ys.map(y => { const g = R.filter(r => +r.year === y); const c = g.map(bestCites); return { year: y, outputs: g.length, citations: sum(c), meanCites: mean(c), medianCites: median(c), meanRecent: mean(g.map(r => r.recent)), meanFcr: mean(g.map(r => r.fcr)), altPct: pct(g.filter(r => isNum(r.altmetric)).length, g.length), meanAlt: mean(g.map(r => r.altmetric)), medianAlt: median(g.map(r => r.altmetric)), meanMendeley: mean(g.map(r => r.altMendeley)) }; });
}
const yearCols = [['year', 'Year', v => esc(String(v ?? '–'))], ['outputs', 'Outputs'], ['citations', 'Citations'], ['meanCites', 'Mean citations'], ['medianCites', 'Median'], ['meanRecent', 'Mean recent citations'], ['meanFcr', 'Mean FCR'], ['altPct', 'Tracked by Altmetric', v => fmtPct(v)], ['meanAlt', 'Mean Altmetric score'], ['medianAlt', 'Median Altmetric score'], ['meanMendeley', 'Mean Mendeley (Altmetric)']];
const yearNum = ['outputs', 'citations', 'meanCites', 'medianCites', 'meanRecent', 'meanFcr', 'altPct', 'meanAlt', 'medianAlt', 'meanMendeley'];
function figYearDual(id, rows, title, file) {
  const P = pal();
  registerFigure(id, { title, file, build: () => ({ type: 'bar', data: { labels: rows.map(r => r.year), datasets: [{ type: 'bar', label: 'Outputs', data: rows.map(r => r.outputs), backgroundColor: P[0], yAxisID: 'y', order: 2 }, { type: 'line', label: 'Mean citations', data: rows.map(r => isNum(r.meanCites) ? +r.meanCites.toFixed(2) : null), borderColor: P[1], backgroundColor: P[1], yAxisID: 'y1', tension: 0, pointRadius: 3, order: 1 }, { type: 'line', label: 'Mean FCR', data: rows.map(r => isNum(r.meanFcr) ? +r.meanFcr.toFixed(2) : null), borderColor: P[2], backgroundColor: P[2], borderDash: [5, 3], yAxisID: 'y1', tension: 0, pointRadius: 3, order: 0 }] }, options: baseOpts({ scales: { x: axis('Publication year'), y: axis('Outputs', { beginAtZero: true }), y1: axis('Mean citations / FCR', { position: 'right', beginAtZero: true, grid: { display: false } }) } }) }), data: () => rows });
}
function figRankCurve(id, R, title) {
  const c = nums(R.map(bestCites)).sort((a, b) => b - a); const h = hIndex(c); const P = pal();
  registerFigure(id, { title, file: 'fig_citation_rank_curve', build: () => ({ type: 'line', data: { labels: c.map((_, i) => i + 1), datasets: [{ label: 'Citations of output at rank', data: c, borderColor: P[0], backgroundColor: P[0], pointRadius: 0, borderWidth: 2, fill: false }, { label: `h-index = ${h}`, data: c.map((_, i) => i + 1 <= h ? h : null), borderColor: P[1], borderDash: [4, 3], pointRadius: 0, borderWidth: 1.5 }] }, options: baseOpts({ scales: { x: axis('Rank of output (most cited first)', { type: 'linear', min: 1, max: Math.max(2, c.length) }), y: axis('Citations (log scale)', { type: 'logarithmic', min: 1 }) } }) }), data: () => c.map((v, i) => ({ rank: i + 1, citations: v })) });
}

/* ================= AUTHOR ================= */
const AU = { mode: 'orcid' };
const AU_PH = 'ORCID iD, e.g. 0000-0001-6065-205X';
$('#auStop').onclick = () => { SP.batch.stop = true; toast('Stopping after current requests…'); };
$('#auRetry').onclick = () => retryFailed();
$('#auForm').addEventListener('submit', e => { e.preventDefault(); runAuthor($('#auQ').value.trim()); });

async function orcidRecord(id) {
  const j = await getJSON(`https://pub.orcid.org/v3.0/${id}/record`, { headers: { Accept: 'application/json' } });
  const p = j.person || {}; const a = j['activities-summary'] || {};
  const name = [p.name?.['given-names']?.value, p.name?.['family-name']?.value].filter(Boolean).join(' ') || p.name?.['credit-name']?.value || id;
  const aff = k => (a[k + 's']?.['affiliation-group'] || []).flatMap(g => (g.summaries || []).map(s => s[k + '-summary'])).filter(Boolean).map(s => ({ org: s.organization?.name || '', city: s.organization?.address?.city || '', country: s.organization?.address?.country || '', dept: s['department-name'] || '', role: s['role-title'] || '', start: s['start-date']?.year?.value || '', end: s['end-date']?.year?.value || '' }));
  const works = (a.works?.group || []).map(g => { const ws = g['work-summary']?.[0] || {}; const ids = (g['external-ids']?.['external-id'] || []).concat(ws['external-ids']?.['external-id'] || []); const d = ids.find(x => String(x['external-id-type']).toLowerCase() === 'doi' && x['external-id-relationship'] !== 'part-of'); const parentOnly = !d && ids.some(x => String(x['external-id-type']).toLowerCase() === 'doi'); return { doi: d ? cleanDoi(d['external-id-value']) : '', parentOnly, title: ws.title?.title?.value || '', year: +ws['publication-date']?.year?.value || null, type: ws.type || '', venue: ws['journal-title']?.value || '' }; });
  return { id, name, family: p.name?.['family-name']?.value || '', given: p.name?.['given-names']?.value || '', other: (p['other-names']?.['other-name'] || []).map(o => o.content), bio: p.biography?.content || '', keywords: (p.keywords?.keyword || []).map(k => k.content), urls: (p['researcher-urls']?.['researcher-url'] || []).map(u => ({ name: u['url-name'], url: u.url?.value })), employments: aff('employment'), educations: aff('education'), works, fundings: (a.fundings?.group || []).length, reviews: (a['peer-reviews']?.group || []).length };
}
async function runAuthor(q) {
  if (!q) return toast('Enter an ORCID iD');
  const from = +$('#auFrom').value || 0, to = +$('#auTo').value || 9999, cap = +$('#auCap').value || 1000;
  $('#auOut').innerHTML = ''; $('#auEta').textContent = 'Reading the ORCID record…';
  let person = null, dois = [], works = [];
  try {
    const id = (q.match(ORCID_RE) || [])[1]; if (!id) { $('#auEta').textContent = ''; return toast('That is not a valid ORCID iD (format 0000-0000-0000-0000)'); } if (!orcidValid(id)) { $('#auEta').textContent = 'The ORCID iD fails the ISO 7064 check-digit test; please check the last digit.'; return; }
    person = await orcidRecord(id.toUpperCase()); works = person.works;
    /* 4.9.13: with a year window, works that carry no publication year on ORCID are left out (and counted), not analysed as if they fell in the window */
    const windowed = from > 0 || to < 9999; const undated = windowed ? new Set(works.filter(w => w.doi && !w.year).map(w => w.doi.toLowerCase())) : new Set();
    dois = [...new Set(works.filter(w => w.doi && (w.year ? (w.year >= from && w.year <= to) : !windowed)).map(w => w.doi.toLowerCase()))];
    person.parentOnly = works.filter(w => w.parentOnly).length; /* chapters and entries listing only the book's DOI (part-of) are not analysed as the book */
    AU.undated = [...undated].filter(d => !dois.includes(d)).length; person.undatedLeftOut = AU.undated; if (AU.undated) toast(`${AU.undated} DOI${AU.undated === 1 ? '' : 's'} without a publication year on ORCID left out of the ${from || ''}–${to < 9999 ? to : ''} window`);
  } catch (e) { $('#auEta').textContent = 'Could not read the record: ' + e.message; return; }
  if (!dois.length) { $('#auEta').textContent = `No works with a DOI were found for ${person?.name || q}.`; return; }
  if (dois.length > cap) { toast(`Analysing the first ${cap} of ${dois.length} DOIs`); dois = dois.slice(0, cap); }
  AU.person = person;
  await runBatch(dois, 'author', { overview: authorOverview, label: 'Author profile', ctx: person, sheets: authorSheets });
}
function normAu(a) {
  if (a.fam) return a; const n = (a.name || '').trim(); if (!n) return a;
  let fam, giv; if (n.includes(',')) { [fam, giv] = n.split(',').map(x => x.trim()); } else { const p = n.split(/\s+/); fam = p.pop(); giv = p.join(' '); }
  return Object.assign({}, a, { fam, giv, name: giv ? giv + ' ' + fam : fam });
}
function authorMatch(person) {
  const fam = (person.family || '').toLowerCase(); const ini = (person.given || '')[0]?.toLowerCase() || '';
  return a => (person.id && a.orcid && a.orcid.toUpperCase() === person.id) || ((a.fam || '').toLowerCase() === fam && (!ini || (a.giv || '').toLowerCase().startsWith(ini)));
}
function authorStats(results, person) {
  const isMe = authorMatch(person); const pos = { Sole: 0, First: 0, Middle: 0, Last: 0, 'Not matched': 0 }; const co = {}; const nAu = [];
  results.forEach(r => {
    const au = (r.m?.authors || []).map(normAu); nAu.push(au.length || null); const i = au.findIndex(isMe);
    if (i < 0) pos['Not matched']++; else if (au.length === 1) pos.Sole++; else if (i === 0) pos.First++; else if (i === au.length - 1) pos.Last++; else pos.Middle++;
    au.forEach((a, k) => { if (k === i || isMe(a)) return; const key = (((a.giv || '')[0] || '') + ' ' + (a.fam || a.name || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); co[key] = co[key] || { name: a.name, orcid: '', n: 0, cites: 0 }; if (a.orcid && !co[key].orcid) { co[key].orcid = a.orcid; co[key].name = a.name; } co[key].n++; co[key].cites += bestCites(flatRow(r)) || 0; });
  });
  const coauthors = Object.values(co).sort((a, b) => b.n - a.n || b.cites - a.cites);
  return { pos, coauthors, meanAuthors: mean(nAu) };
}
function venueRows(R) {
  const v = {}; R.forEach(r => { const k = r.journal || '(no venue in metadata)'; (v[k] = v[k] || []).push(r); });
  return Object.entries(v).map(([k, g]) => ({ venue: k, outputs: g.length, citations: sum(g.map(bestCites)), meanCites: mean(g.map(bestCites)), meanFcr: mean(g.map(r => r.fcr)), altmetric: sum(g.map(r => r.altmetric)), mendeley: sum(g.map(r => r.altMendeley)) })).sort((a, b) => b.outputs - a.outputs || b.citations - a.citations);
}
function authorIndicators(R, results, person) {
  const c = R.map(bestCites); const years = R.map(r => +r.year).filter(Boolean); const first = years.length ? Math.min(...years) : null; const h = hIndex(c); const A = authorStats(results, person);
  return { outputs: R.length, orcidWorks: person.works?.length || null, citations: sum(c), mean: mean(c), median: median(c), h, g: gIndex(c), i10: i10(c), m: first ? h / (THIS_YEAR - first + 1) : null, first, last: years.length ? Math.max(...years) : null, meanFcr: mean(R.map(r => r.fcr)), medianFcr: median(R.map(r => r.fcr)), fcr1: pct(R.filter(r => r.fcr >= 1).length, R.filter(r => isNum(r.fcr)).length), fcr2: pct(R.filter(r => r.fcr >= 2).length, R.filter(r => isNum(r.fcr)).length), uncited: pct(c.filter(v => v === 0).length, nums(c).length), altN: R.filter(r => isNum(r.altmetric)).length, altSum: sum(R.map(r => r.altmetric)), altMedian: median(R.map(r => r.altmetric)), altMax: R.some(r => isNum(r.altmetric)) ? Math.max(...nums(R.map(r => r.altmetric))) : null, mendeley: sum(R.map(r => r.altMendeley)), newsN: R.filter(r => r.altNews > 0).length, policyN: R.filter(r => r.altPolicy > 0).length, wikiN: R.filter(r => r.altWiki > 0).length, xN: R.filter(r => r.altX > 0).length, recent: sum(R.map(r => r.recent)), ...A };
}
function authorOverview(R, results) {
  const p = SP.batch.ctx; const I = authorIndicators(R, results, p); const P = pal(); const emp = p.employments || [];
  const cur = emp.find(e => !e.end) || emp[0];

  $('#btab').innerHTML = `
  <section class="panel ent-head">
    <div class="ent-id"><div class="avatar" aria-hidden="true">${esc((p.given[0] || '') + (p.family[0] || '')).toUpperCase()}</div>
      <div><h2 class="ent-title">${esc(p.name)}</h2>
      <p class="ent-sub">${cur ? esc([cur.role, cur.dept, cur.org].filter(Boolean).join(', ')) + (cur.country ? ' · ' + esc(cur.country) : '') : 'No employment on the public ORCID record'}</p>
      <p class="ent-sub">${p.id ? `<a href="https://orcid.org/${p.id}" target="_blank" rel="noopener" class="mono">orcid.org/${p.id}</a> · ` : ''}${fmt(I.outputs)} outputs with DOI analysed${I.orcidWorks ? ` of ${fmt(I.orcidWorks)} works on the record` : ''}${p.parentOnly ? ` · ${fmt(p.parentOnly)} chapter or entry record${p.parentOnly === 1 ? '' : 's'} carrying only the book's DOI left out` : ''} · publication years ${I.first || '–'}–${I.last || '–'}</p>
      ${p.keywords.length ? `<p class="chips">${p.keywords.slice(0, 12).map(k => `<span class="chip">${esc(k)}</span>`).join('')}</p>` : ''}</div></div>
    <div class="ent-actions"><button class="btn-o" id="auX">Author workbook (Excel)</button><button class="btn-o" id="auCsv">Indicators (CSV)</button></div>
  </section>
  <div class="kpis">
    ${kpi('Citations', fmt(I.citations), 'Dimensions')}${kpi('h-index', fmt(I.h), `g-index ${I.g} · i10 ${I.i10}`)}${kpi('m-quotient', fmt(I.m), `h ÷ years since ${I.first || '–'}`)}${kpi('Mean FCR', fmt(I.meanFcr), 'median ' + fmt(I.medianFcr))}
    ${kpi('At or above field average', fmtPct(I.fcr1), 'outputs with FCR ≥ 1')}${kpi('Altmetric tracked', fmt(I.altN), `of ${fmt(I.outputs)} · median score ${fmt(I.altMedian)}`)}${kpi('Mendeley readers', fmt(I.mendeley), 'Altmetric')}${kpi('Policy-cited outputs', fmt(I.policyN), `Altmetric · news ${I.newsN} · Wikipedia ${I.wikiN}`)}
  </div>
  <div class="grid2">
    <section class="panel"><h3 class="h3 mb-3">Indicator sheet</h3><dl class="kvlist">
      ${kv('Outputs analysed (DOI)', fmt(I.outputs))}${kv('Total citations', fmt(I.citations))}${kv('Citations in the last two years (Dimensions)', fmt(I.recent))}${kv('Mean / median citations per output', fmt(I.mean) + ' / ' + fmt(I.median))}
      ${kv('h-index / g-index / i10-index', `${I.h} / ${I.g} / ${I.i10}`)}${kv('m-quotient', fmt(I.m))}${kv('Mean / median Field Citation Ratio', fmt(I.meanFcr) + ' / ' + fmt(I.medianFcr))}${kv('Outputs with FCR ≥ 2', fmtPct(I.fcr2))}${kv('Uncited outputs', fmtPct(I.uncited))}
      ${kv('Mean authors per output', fmt(I.meanAuthors))}${kv('Funding records / peer reviews on ORCID', I.fundings === null ? '–' : `${fmt(I.fundings)} / ${fmt(I.reviews)}`)}${kv('Altmetric: outputs tracked / total / highest score', `${fmt(I.altN)} / ${fmt(I.altSum)} / ${fmt(I.altMax)}`)}${kv('Outputs shared on X (Altmetric)', fmt(I.xN))}
    </dl><p class="fig-cap">Indices are calculated from the outputs analysed here, so they can differ from Scopus or other citation databases, which cover other document sets.</p></section>
    ${figCard('au-pos', 'Author position', 'Position of the author in the by-line, matched by ORCID iD or by family name and initial.', { h: 300 })}
  </div>
  <div class="grid2 mt-6">${figCard('au-year', 'Outputs, mean citations and mean FCR by year', 'Bars: outputs; lines: mean citations and mean Field Citation Ratio.', { h: 300 })}${figCard('au-rank', 'Citation rank curve', 'Citations of each output in descending order (log scale); the dashed line marks the h-index.', { h: 300 })}</div>
  <div class="grid2 mt-6">
    <section class="panel"><h3 class="h3 mb-3">Most frequent co-authors</h3>${tableHTML(I.coauthors.slice(0, 15), [['name', 'Co-author', (v, r) => esc(v) + (r.orcid ? ` <a class="orcid" href="https://orcid.org/${esc(r.orcid)}" target="_blank" rel="noopener" title="ORCID iD">iD</a>` : '')], ['n', 'Joint outputs'], ['cites', 'Citations of joint outputs']], { num: ['n', 'cites'] })}</section>
    <section class="panel"><h3 class="h3 mb-3">Publication venues</h3>${tableHTML(venueRows(R).slice(0, 15), [['venue', 'Venue'], ['outputs', 'Outputs'], ['citations', 'Citations'], ['meanFcr', 'Mean FCR']], { num: ['outputs', 'citations', 'meanFcr'] })}</section>
  </div>
  <section class="panel mt-6"><h3 class="h3 mb-3">Year-by-year profile</h3>${tableHTML(byYear(R), yearCols, { num: yearNum })}</section>
  ${emp.length || p.educations.length ? `<section class="panel mt-6"><h3 class="h3 mb-3">Affiliation history (ORCID)</h3>${tableHTML(emp.map(e => ({ ...e, kind: 'Employment' })).concat(p.educations.map(e => ({ ...e, kind: 'Education' }))), [['kind', 'Type'], ['org', 'Organisation'], ['dept', 'Department'], ['role', 'Role'], ['country', 'Country'], ['start', 'From'], ['end', 'To']])}</section>` : ''}`;
  const pk = Object.keys(I.pos);
  registerFigure('au-pos', { title: 'Author position', file: 'fig_author_position', build: () => ptBar(pk, pk.map(k => I.pos[k]), pk.map((_, i) => i === 4 ? '#bdbdbd' : P[i]), 'Outputs', '', true), data: () => pk.map(k => ({ position: k, outputs: I.pos[k] })) });
  figYearDual('au-year', byYear(R), 'Outputs, mean citations and mean FCR by year', 'fig_author_by_year'); figRankCurve('au-rank', R, 'Citation rank curve');
  $('#auX').onclick = () => buildWorkbook(results, `somemetric_author_${(p.id || p.family || 'author').replace(/\W+/g, '_')}_${stamp()}.xlsx`, authorSheets());
  $('#auCsv').onclick = () => download(`author_indicators_${stamp()}.csv`, toCSVrows(authorSheets()[0].rows), 'text/csv');
}
function authorSheets() {
  const B = SP.batch; const p = B.ctx; const R = B.results.map(flatRow); const I = authorIndicators(R, B.results, p);
  const ind = [['Name', p.name], ['ORCID iD', p.id], ['Retrieval', 'ORCID public record'], ['Works on ORCID record', I.orcidWorks], ['Outputs analysed (DOI)', I.outputs], ...(p.undatedLeftOut ? [['DOIs without a publication year on ORCID, left out of the window', p.undatedLeftOut]] : []), ['First / last publication year', `${I.first}–${I.last}`], ['Total citations', I.citations], ['Citations in last two years (Dimensions)', I.recent], ['Mean citations', I.mean], ['Median citations', I.median], ['h-index', I.h], ['g-index', I.g], ['i10-index', I.i10], ['m-quotient', I.m], ['Mean FCR', I.meanFcr], ['Median FCR', I.medianFcr], ['Share FCR >= 1 (%)', I.fcr1], ['Share FCR >= 2 (%)', I.fcr2], ['Uncited (%)', I.uncited], ['Outputs tracked by Altmetric', I.altN], ['Sum of Altmetric Attention Scores', I.altSum], ['Median Altmetric Attention Score (tracked)', I.altMedian], ['Highest Altmetric Attention Score', I.altMax], ['Mendeley readers (Altmetric)', I.mendeley], ['Outputs with news (Altmetric)', I.newsN], ['Outputs with policy citations (Altmetric)', I.policyN], ['Outputs with Wikipedia citations (Altmetric)', I.wikiN], ['Outputs shared on X (Altmetric)', I.xN], ['Mean authors per output', I.meanAuthors], ...Object.entries(I.pos).map(([k, v]) => ['Author position: ' + k, v])].map(([a, b]) => ({ Indicator: a, Value: isNum(b) ? +(+b).toFixed(3) : b ?? '' }));
  return [{ name: 'Author_indicators', rows: ind, widths: [44, 40] }, { name: 'Author_by_year', rows: byYear(R) }, { name: 'Coauthors', rows: I.coauthors.map(c => ({ 'Co-author': c.name, ORCID: c.orcid || '', 'Joint outputs': c.n, 'Citations of joint outputs': c.cites })) }, { name: 'Venues', rows: venueRows(R) }, { name: 'Affiliations_ORCID', rows: (p.employments || []).map(e => ({ Type: 'Employment', ...e })).concat((p.educations || []).map(e => ({ Type: 'Education', ...e }))) }, { name: 'ORCID_works', rows: (p.works || []).map(w => ({ DOI: w.doi, Title: w.title, Year: w.year, Type: w.type, Venue: w.venue })) }];
}

/* ================= JOURNAL ================= */
$('#jnStop').onclick = () => { SP.batch.stop = true; toast('Stopping after current requests…'); };
$('#jnRetry').onclick = () => retryFailed();
$('#jnForm').addEventListener('submit', e => { e.preventDefault(); const q = $('#jnQ').value.trim(); const m = q.match(ISSN_RE); if (!q) return toast('Enter an ISSN or a journal title'); if (m) { const is = `${m[1]}-${m[2].toUpperCase()}`; if (!issnValid(is)) { $('#jnEta').textContent = `${is} fails the ISSN check-digit test; please check it.`; return; } runJournal(is); } else findJournal(q); });
{ const f = $('#jnFrom'), t = $('#jnTo'); if (f && !f.value) f.value = THIS_YEAR - 5; if (t && !t.value) t.value = THIS_YEAR - 1; }
const dimOk = () => typeof window.dimDslReady === 'function' && window.dimDslReady();
const jFilter = J => J.issn ? `issn = ${JSON.stringify(J.issn)}` : `journal.id = ${JSON.stringify(J.jid)}`;
const NO_DIM = 'Listing a journal\'s articles directly needs the Dimensions Analytics API: Enter a Dimensions API key and the relay address under Methods & settings. Without them, export the journal\'s records from the Dimensions web app as CSV and use "import the Dimensions export" below the form.';
async function findJournal(q) {
  if (!q) return toast('Enter an ISSN or a journal title');
  const ql = q.toLowerCase(); const rows = (window.SP_LIS_JOURNALS || []).filter(j => j.title.toLowerCase().includes(ql)).map(j => ({ title: j.title, publisher: j.publisher, issn: j.issn, src: 'LIS core list', pick: j.issn }));
  let note = '';
  if (dimOk()) {
    $('#jnEta').textContent = 'Searching journal titles in Dimensions…';
    try { const j = await window.dimDsl(`search publications where journal.title ~ ${JSON.stringify(q.replace(/"/g, ''))} and type = "article" return journal limit 20`); (j.journal || []).filter(x => x.id && !rows.some(r => r.title.toLowerCase() === String(x.title || '').toLowerCase())).forEach(x => rows.push({ title: x.title, publisher: '', issn: '', n: x.count, src: 'Dimensions', pick: 'jid:' + x.id })); }
    catch (e) { note = ' Dimensions search failed: ' + e.message; }
  } else if (window.SP_jlist) {
    $('#jnEta').textContent = 'Searching journal titles…';
    try { (await window.SP_jlist.search(q)).filter(x => !rows.some(r => r.issn === x.issn || r.title.toLowerCase() === x.title.toLowerCase())).forEach(x => rows.push({ ...x, src: 'DOI registration (ISSN)', pick: x.issn })); }
    catch (e) { note = ' Journal title search failed: ' + e.message + '. Enter the ISSN instead.'; }
  } else if (!rows.length) note = ' ' + NO_DIM;
  $('#jnEta').textContent = (rows.length ? `${rows.length} journals found. Select one.` : 'No journal found. Enter the ISSN instead.') + note;
  $('#jnOut').innerHTML = rows.length ? `<section class="panel"><h3 class="h3 mb-3">Select the journal</h3>${tableHTML(rows, [['title', 'Title'], ['publisher', 'Publisher'], ['issn', 'ISSN'], ...(rows.some(r => r.n) ? [['n', 'Matching articles (Dimensions)']] : []), ['src', 'Found in'], ['pick', '', v => v ? `<button class="btn-o sm" data-jpick="${esc(v)}">Analyse</button>` : '']], { num: ['n'] })}</section>` : '';
  $$('[data-jpick]').forEach(b => b.onclick = () => { const v = b.dataset.jpick; if (/^jid:/.test(v)) runJournal('', v.slice(4)); else { $('#jnQ').value = v; runJournal(v); } });
}
/* ---- journal from a Dimensions CSV export (no API key needed) ---- */
function yearSample(rows, cap) { // equal share per publication year, as in the API route
  const by = {}; rows.forEach(r => { const y = isNum(r.year) ? r.year : 'n/a'; (by[y] = by[y] || []).push(r); });
  const ys = Object.keys(by); if (rows.length <= cap) return rows; const q = Math.ceil(cap / ys.length); const out = [];
  ys.forEach(y => { const L = by[y]; const step = L.length / Math.min(q, L.length); for (let i = 0; i < Math.min(q, L.length); i++) out.push(L[Math.floor(i * step)]); });
  return out.slice(0, cap);
}
function exportJournalRows(text, from, to) {
  const P = window.DIMS && window.DIMS.parseDimExport ? window.DIMS.parseDimExport(text) : { rows: [], note: 'The Dimensions search module has not loaded' };
  const inWin = P.rows.filter(r => r.doi && (!isNum(r.year) || (r.year >= from && r.year <= to)));
  return { P, inWin };
}
const topOf = (rows, k) => { const c = {}; rows.forEach(r => { const v = String(r[k] || '').trim(); if (v) c[v] = (c[v] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
async function importJournal(text, name) {
  const from = +$('#jnFrom').value || THIS_YEAR - 5, to = +$('#jnTo').value || THIS_YEAR - 1, cap = +$('#jnCap').value || 500;
  if (from > to) return toast('The start year must not be later than the end year');
  if (SP.batch.running) return toast('An analysis is already running');
  const { P, inWin } = exportJournalRows(text, from, to); $('#jnOut').innerHTML = '';
  if (!P.rows.length) { $('#jnEta').textContent = P.note; return; }
  const titles = topOf(inWin, 'journal'); if (!inWin.length) { $('#jnEta').textContent = `The export holds ${fmt(P.rows.length)} records, but none with a DOI published in ${from}–${to}.`; return; }
  const title = titles.length ? titles[0][0] : ''; const rows = title ? inWin.filter(r => String(r.journal || '').trim() === title) : inWin;
  const q = $('#jnQ').value.trim(); const m = q.match(ISSN_RE); const issnTyped = m ? `${m[1]}-${m[2].toUpperCase()}` : '';
  const issnFile = (topOf(rows, 'issn')[0] || [''])[0].split(/[;,]\s*/)[0]; const issn = issnTyped || (ISSN_RE.test(issnFile) ? issnFile : '');
  const perYear = {}; for (let y = from; y <= to; y++) perYear[y] = 0; rows.forEach(r => { if (isNum(r.year) && perYear[r.year] !== undefined) perYear[r.year]++; });
  const all = {}; P.rows.filter(r => String(r.journal || '').trim() === title && isNum(r.year)).forEach(r => { all[r.year] = (all[r.year] || 0) + 1; });
  const J = { issn, jid: '', from, to, cap, title: deEnt(title || name), publisher: (topOf(rows, 'publisher')[0] || [''])[0], issns: issn, total: null, imported: name, perYear, inWindow: rows.length, byYearAll: Object.entries(all).map(([y, n]) => [+y, n]).sort((a, b) => a[0] - b[0]) };
  if (issn) { try { const d = await getJSON(`https://doaj.org/api/search/journals/issn:${issn}`, {}, 12000, 2); const b = d.results?.[0]?.bibjson; J.doaj = b ? { inDoaj: true, apc: b.apc?.has_apc ? (b.apc.max || []).map(x => `${x.price} ${x.currency}`).join(', ') || 'Yes' : 'No APC', licence: (b.license || []).map(l => l.type).join(', '), review: (b.editorial?.review_process || []).join(', '), weeks: b.publication_time_weeks, since: b.oa_start, seal: d.results[0].admin?.seal ? 'Yes' : 'No', url: `https://doaj.org/toc/${issn}` } : { inDoaj: false }; } catch { J.doaj = null; } }
  const dois = [...new Set(yearSample(rows, cap).map(r => r.doi.toLowerCase()))];
  $('#jnEta').textContent = `${name}: ${fmt(P.rows.length)} records read; ${fmt(rows.length)} articles of ${title || 'the source'} with a DOI in ${from}–${to}${titles.length > 1 ? `; ${titles.length - 1} other source title${titles.length > 2 ? 's' : ''} in the file left out (use Several journals to compare them)` : ''}; ${fmt(dois.length)} analysed.`;
  await runBatch(dois, 'journal', { overview: journalOverview, label: 'Journal profile', ctx: J, sheets: journalSheets });
}
window.SP_importJournalRows = exportJournalRows; window.SP_yearSample = yearSample; window.SP_topOf = topOf;
$('#jnImport').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; e.target.value = ''; importJournal(await f.text(), f.name); });
$('#jnQ').addEventListener('input', () => { const q = $('#jnQ').value.trim(); const a = $('#jnDimLink'); if (a) a.href = q ? `https://app.dimensions.ai/discover/publication?search_mode=content&search_text=${encodeURIComponent(q)}&search_type=kws&search_field=full_search` : 'https://app.dimensions.ai/discover/publication'; });
async function journalWorks(J, from, to, cap) {
  const F = jFilter(J); const base = `search publications where ${F} and type = "article"`;
  $('#jnEta').textContent = 'Counting articles per year in Dimensions…';
  const fy = await window.dimDsl(`${base} and year in [${from}:${to}] return year limit 200`); const perYear = {};
  for (let y = from; y <= to; y++) perYear[y] = 0; (fy.year || []).forEach(x => { if (+x.id >= from && +x.id <= to) perYear[+x.id] = +x.count || 0; });
  const years = Object.keys(perYear).map(Number); const quota = Math.ceil(cap / years.length); const out = [];
  for (const y of years) {
    if (SP.batch.stop) break; let skip = 0; const got = []; const want = Math.min(quota, perYear[y]);
    while (got.length < want) {
      const n = Math.min(1000, want - got.length);
      const j = await window.dimDsl(`${base} and year = ${y} return publications[doi] limit ${n}${skip ? ` skip ${skip}` : ''}`);
      const it = (j.publications || []); it.forEach(x => { if (x.doi) got.push(cleanDoi(x.doi)); });
      $('#jnEta').textContent = `Listing articles from Dimensions: ${y}, ${got.length} of ${perYear[y]}`;
      if (it.length < n || skip + n >= 50000) break; skip += n;
    }
    out.push(...got);
  }
  return { dois: [...new Set(out.map(d => d.toLowerCase()))], perYear };
}
/* without a Dimensions key: the journal record and article DOIs by ISSN from the DOI registration agency; every metric still from Dimensions and Altmetric */
const jReg = J => J && J.src === 'DOI registration';
async function runJournalKeyless(J) {
  const L = window.SP_jlist; const { from, to, cap } = J; SP.batch.stop = false;
  $('#jnEta').textContent = 'Reading the journal record…';
  let W;
  try {
    const rec = await L.journal(J.issn);
    if (!rec) { $('#jnEta').textContent = `No journal is registered under ISSN ${J.issn}. Check the ISSN (print or online).`; return; }
    Object.assign(J, { title: rec.title || J.issn, publisher: rec.publisher, issns: rec.issns.join(', ') || J.issn });
    const extras = [getJSON(`https://doaj.org/api/search/journals/issn:${J.issn}`, {}, 12000, 2).then(d => { const b = d.results?.[0]?.bibjson; J.doaj = b ? { inDoaj: true, apc: b.apc?.has_apc ? (b.apc.max || []).map(x => `${x.price} ${x.currency}`).join(', ') || 'Yes' : 'No APC', licence: (b.license || []).map(l => l.type).join(', '), review: (b.editorial?.review_process || []).join(', '), weeks: b.publication_time_weeks, since: b.oa_start, seal: d.results[0].admin?.seal ? 'Yes' : 'No', url: `https://doaj.org/toc/${J.issn}` } : { inDoaj: false }; }).catch(() => { J.doaj = null; })];
    $('#jnEta').textContent = 'Counting articles per year…';
    const H = await L.years(J.issn); J.byYearAll = H.byYear; J.total = H.total;
    W = await L.works(J.issn, from, to, cap, (y, n, of) => { $('#jnEta').textContent = `Listing articles: ${y}, ${fmt(n)} of ${fmt(of)}`; }, () => SP.batch.stop);
    await Promise.all(extras);
  } catch (e) { $('#jnEta').textContent = 'Could not list the articles of the journal: ' + e.message + '. Try again in a minute, or import a Dimensions export below.'; return; }
  if (SP.batch.stop) { $('#jnEta').textContent = 'Stopped.'; return; }
  J.perYear = W.perYear; J.inWindow = Object.values(W.perYear).reduce((a, b) => a + b, 0); J.frontMatter = W.skipped;
  if (!W.dois.length) { $('#jnEta').textContent = `No journal articles with a DOI are registered for ${J.title} in ${from}–${to}.`; return; }
  await runBatch(W.dois, 'journal', { overview: journalOverview, label: 'Journal profile', ctx: J, sheets: journalSheets });
}
async function runJournal(issn, jid) {
  const from = +$('#jnFrom').value || THIS_YEAR - 5, to = +$('#jnTo').value || THIS_YEAR - 1, cap = +$('#jnCap').value || 500;
  if (from > to) return toast('The start year must not be later than the end year');
  $('#jnOut').innerHTML = '';
  const keyless = !dimOk();
  if (keyless && (!window.SP_jlist || !issn)) { $('#jnEta').textContent = NO_DIM; return; }
  const J = { issn: issn || '', jid: jid || '', from, to, cap, src: keyless ? 'DOI registration' : 'Dimensions', listFrom: keyless ? window.SP_jlist.NAME : 'Dimensions Analytics API' };
  if (keyless) return runJournalKeyless(J);
  $('#jnEta').textContent = 'Reading the journal record from Dimensions…';
  try {
    const one = await window.dimDsl(`search publications where ${jFilter(J)} return publications[journal+publisher+issn] limit 1`); const p0 = (one.publications || [])[0];
    if (!p0) { $('#jnEta').textContent = `Dimensions has no publications for ${issn ? 'ISSN ' + issn : 'this journal'}.`; return; }
    const is = [].concat(p0.issn || []); Object.assign(J, { title: deEnt(p0.journal?.title || issn), jid: J.jid || p0.journal?.id || '', publisher: p0.publisher || '', issns: is.join(', ') || issn, total: one._stats?.total_count ?? null });
    if (!J.issn && is.length) J.issn = is[0];
    const hist = await window.dimDsl(`search publications where ${jFilter(J)} and type = "article" return year limit 300`); J.byYearAll = (hist.year || []).map(x => [+x.id, +x.count]).sort((a, b) => a[0] - b[0]);
  } catch (e) {
    /* a relay without a working key (or an unavailable Analytics API): continue with the keyless article list */
    if (window.SP_jlist && (J.issn || issn)) { Object.assign(J, { issn: J.issn || issn, src: 'DOI registration', listFrom: window.SP_jlist.NAME, dslNote: e.message }); toast('Dimensions Analytics API unavailable (' + e.message + '); listing the articles by ISSN instead'); return runJournalKeyless(J); }
    $('#jnEta').textContent = 'Dimensions did not answer: ' + e.message; return;
  }
  const extras = J.issn ? [
    getJSON(`https://doaj.org/api/search/journals/issn:${J.issn}`, {}, 12000, 2).then(d => { const b = d.results?.[0]?.bibjson; J.doaj = b ? { inDoaj: true, apc: b.apc?.has_apc ? (b.apc.max || []).map(x => `${x.price} ${x.currency}`).join(', ') || 'Yes' : 'No APC', licence: (b.license || []).map(l => l.type).join(', '), review: (b.editorial?.review_process || []).join(', '), weeks: b.publication_time_weeks, since: b.oa_start, seal: d.results[0].admin?.seal ? 'Yes' : 'No', url: `https://doaj.org/toc/${J.issn}` } : { inDoaj: false }; }).catch(() => { J.doaj = null; })
  ] : [];
  let W; try { W = await journalWorks(J, from, to, cap); } catch (e) { $('#jnEta').textContent = 'Could not list articles: ' + e.message; return; }
  await Promise.all(extras);
  J.perYear = W.perYear; J.inWindow = Object.values(W.perYear).reduce((a, b) => a + b, 0);
  if (!W.dois.length) { $('#jnEta').textContent = `Dimensions lists no journal articles with a DOI for ${J.title} in ${from}–${to}.`; return; }
  await runBatch(W.dois, 'journal', { overview: journalOverview, label: 'Journal profile', ctx: J, sheets: journalSheets });
}
function journalIndicators(R, J) {
  const c = R.map(bestCites); const withF = R.filter(r => isNum(r.fcr)).length; const auth = {};
  SP.batch.results.forEach(r => (r.m?.authors || []).forEach(a => { const k = (a.orcid || a.name || '').toLowerCase(); if (!k) return; auth[k] = auth[k] || { name: a.name, orcid: a.orcid, n: 0 }; auth[k].n++; }));
  return { n: R.length, inWindow: J.inWindow, citations: sum(c), cpp: mean(c), median: median(c), h: hIndex(c), g: gIndex(c), meanRecent: mean(R.map(r => r.recent)), meanFcr: mean(R.map(r => r.fcr)), medianFcr: median(R.map(r => r.fcr)), fcr1: pct(R.filter(r => r.fcr >= 1).length, withF), fcr2: pct(R.filter(r => r.fcr >= 2).length, withF), uncited: pct(c.filter(v => v === 0).length, nums(c).length), mendeley: mean(R.map(r => r.altMendeley)), att: pct(R.filter(r => isNum(r.altmetric)).length, R.length), policy: pct(R.filter(r => r.altPolicy > 0).length, R.length), meanAuthors: mean(R.map(r => r.nAuthors)), gini: gini(c), authors: Object.values(auth).sort((a, b) => b.n - a.n) };
}
function journalOverview(R, results) {
  const J = SP.batch.ctx; const I = journalIndicators(R, J); const P = pal(); const d = J.doaj;
  const nFront = jReg(J) ? (J.frontMatter || []).length : 0; const eligible = I.inWindow - nFront; const fmNote = nFront ? ` (${fmt(nFront)} front-matter items left out)` : '';
  const sample = eligible > I.n ? `${fmt(I.n)} of ${fmt(eligible)} articles (stratified by year)${fmNote}` : `all ${fmt(I.n)} articles${fmNote}`;
  $('#btab').innerHTML = `
  <section class="panel ent-head">
    <div class="ent-id"><div class="avatar sq" aria-hidden="true">${esc((J.title || 'J').split(/\s+/).filter(w => /^[A-Z]/.test(w)).slice(0, 2).map(w => w[0]).join(''))}</div>
      <div><h2 class="ent-title">${esc(J.title)}</h2><p class="ent-sub">${esc(J.publisher || '')} · ${esc(J.issns || J.issn)}</p>
      <p class="ent-sub">${sample}, ${J.from}–${J.to} · ${J.imported ? `records from the Dimensions export ${esc(J.imported)}` : `${fmt(J.total)} ${J.src === 'DOI registration' ? 'journal articles registered in total' : 'publications in Dimensions in total'}`}</p>
      <p class="chips">${d ? (d.inDoaj ? `<span class="chip ok">In DOAJ${d.seal === 'Yes' ? ' · Seal' : ''}</span><span class="chip">APC: ${esc(d.apc)}</span>${d.licence ? `<span class="chip">${esc(d.licence)}</span>` : ''}${d.review ? `<span class="chip">${esc(d.review)}</span>` : ''}` : '<span class="chip">Not in DOAJ</span>') : '<span class="chip">DOAJ not reachable</span>'}</p></div></div>
    <div class="ent-actions"><button class="btn-o" id="jnX">Journal workbook (Excel)</button><button class="btn-o" id="jnCsv">Indicators (CSV)</button></div>
  </section>
  <div class="kpis">
    ${kpi('Citations per article', fmt(I.cpp), 'mean to date · median ' + fmt(I.median))}${kpi('Recent citations per article', fmt(I.meanRecent), 'received in last two years')}${kpi('Mean FCR', fmt(I.meanFcr), 'median ' + fmt(I.medianFcr))}${kpi('At or above field average', fmtPct(I.fcr1), 'articles with FCR ≥ 1')}
    ${kpi('h-index of window', fmt(I.h), `${J.from}–${J.to} · g ${I.g}`)}${kpi('Uncited', fmtPct(I.uncited), 'articles with no citation')}${kpi('Tracked by Altmetric', fmtPct(I.att), 'articles with any Altmetric attention')}${kpi('Mean Mendeley readers', fmt(I.mendeley), 'Altmetric')}
  </div>
  <div class="grid2">
    <section class="panel"><h3 class="h3 mb-3">Indicator sheet</h3><dl class="kvlist">
      ${kv('Articles analysed', sample)}${kv('Total citations (Dimensions)', fmt(I.citations))}${kv('Mean / median citations per article', fmt(I.cpp) + ' / ' + fmt(I.median))}${kv('Articles with FCR ≥ 2', fmtPct(I.fcr2))}${kv('Gini coefficient of citations', fmt(I.gini))}
      ${kv('Mean Mendeley readers per article (Altmetric)', fmt(I.mendeley))}${kv('Policy-cited articles (Altmetric)', fmtPct(I.policy))}${kv('Mean authors per article', fmt(I.meanAuthors))}
      ${d && d.inDoaj ? kv('DOAJ', `OA since ${esc(d.since || '–')}; ${esc(d.weeks ? d.weeks + ' weeks to publication' : '')} <a href="${d.url}" target="_blank" rel="noopener">record</a>`) : ''}
    </dl><p class="fig-cap">Citation counts are cumulative to the retrieval date, so recent volumes have had less time to be cited. The values are not Journal Impact Factors or CiteScores, which use fixed citation windows and proprietary databases.</p></section>
    <section class="panel"><h3 class="h3 mb-3">Journal record</h3><dl class="kvlist">${kv(J.src === 'DOI registration' ? 'Journal' : 'Journal (Dimensions)', esc(J.title))}${kv('Publisher', esc(J.publisher || '–'))}${kv('ISSN', esc(J.issns || J.issn || '–'))}${J.jid ? kv('Dimensions journal ID', `<span class="mono">${esc(J.jid)}</span>`) : ''}${kv(J.src === 'DOI registration' ? 'Journal articles registered in window' : 'Articles in window (Dimensions)', fmt(I.inWindow))}${kv('Articles with a DOI analysed', fmt(I.n))}</dl><p class="fig-cap">${J.imported ? 'The article list comes from the imported Dimensions export' : jReg(J) ? `The journal record and the article list come from ${esc(J.listFrom || 'the DOI registration agency')}; every metric is retrieved from Dimensions and Altmetric` : 'The journal record and the article list come from the Dimensions Analytics API (type = article)'}. Articles without a DOI cannot be analysed.</p></section>
  </div>
  <section class="panel mt-6" id="jnAlt">${journalAltHTML(R, J)}</section>
  <div class="grid2 mt-6">${figCard('jn-year', 'Articles, mean citations and mean FCR by year', 'Analysed articles per publication year with mean citations and mean FCR.', { h: 300 })}${figCard('jn-hist', jReg(J) ? 'Journal articles registered per year' : 'Articles per year in Dimensions', jReg(J) ? 'Full history of the journal: items registered as journal articles per year (DOI registration agency; front matter included).' : 'Full publication history of the journal in Dimensions (articles).', { h: 300 })}</div>
  <div class="grid2 mt-6">${figCard('jn-altsrc', 'Altmetric mentions by source', 'Total mentions of the analysed articles in each Altmetric source type.', { h: 300 })}${figCard('jn-rank', 'Citation rank curve', 'Citations of each article in descending order; dashed line marks the h-index.', { h: 300 })}</div>
  <section class="panel mt-6"><h3 class="h3 mb-3">Year-by-year profile</h3>${tableHTML(byYear(R).map(r => ({ ...r, registered: J.perYear?.[r.year] })), [yearCols[0], ['registered', jReg(J) ? 'Journal articles registered' : 'Articles (Dimensions)'], ...yearCols.slice(1)], { num: ['registered', ...yearNum] })}</section>
  <div class="grid2 mt-6">
    <section class="panel"><h3 class="h3 mb-3">Most cited articles</h3>${tableHTML([...R].sort((a, b) => (bestCites(b) || 0) - (bestCites(a) || 0)).slice(0, 10), [['title', 'Article', (v, r) => `<button class="lnk text-left" data-open="${esc(r.doi)}">${esc((v || r.doi).slice(0, 90))}</button> <span class="muted">(${r.year || 'n.d.'})</span>`], ['dimensions', 'Cites']], { num: ['dimensions'] })}</section>
    <section class="panel"><h3 class="h3 mb-3">Most frequent authors</h3>${tableHTML(I.authors.slice(0, 10), [['name', 'Author', (v, r) => esc(v) + (r.orcid ? ` <a class="orcid" href="https://orcid.org/${esc(r.orcid)}" target="_blank" rel="noopener">iD</a>` : '')], ['n', 'Articles']], { num: ['n'] })}</section>
  </div>`;
  figYearDual('jn-year', byYear(R), 'Articles, mean citations and mean FCR by year', 'fig_journal_by_year');
  const hy = (J.byYearAll || []).filter(x => x[0] <= THIS_YEAR);
  registerFigure('jn-hist', { title: jReg(J) ? 'Journal articles registered per year' : 'Articles per year in Dimensions', file: 'fig_journal_history', build: () => ptBar(hy.map(x => x[0]), hy.map(x => x[1]), P[0], 'Publication year', 'Articles'), data: () => hy.map(x => ({ year: x[0], articles: x[1] })) });
  journalAltFigs(R, J);
  figRankCurve('jn-rank', R, 'Citation rank curve'); bindOpen();
  $('#jnX').onclick = () => buildWorkbook(results, `somemetric_journal_${J.issn || J.jid}_${J.from}-${J.to}_${stamp()}.xlsx`, journalSheets());
  $('#jnCsv').onclick = () => download(`journal_indicators_${J.issn || J.jid}_${stamp()}.csv`, toCSVrows(journalSheets()[0].rows), 'text/csv');
}
function journalSheets() {
  const B = SP.batch; const J = B.ctx; const R = B.results.map(flatRow); const I = journalIndicators(R, J); const d = J.doaj || {};
  const ind = [['Journal', J.title], ['Publisher', J.publisher], ['ISSN', J.issns], ['Window', `${J.from}–${J.to}`], [jReg(J) ? 'Journal articles registered in window (front matter included)' : 'Journal articles in window (Dimensions)', I.inWindow], ['Dimensions journal ID', J.jid || ''], ['Article list from', J.imported ? 'Dimensions export (CSV): ' + J.imported : (J.listFrom || 'Dimensions Analytics API')], ...(jReg(J) ? [['Front matter left out of the list', (J.frontMatter || []).length], ['Indicators from', 'Dimensions Metrics API and Altmetric, for every article DOI']] : []), ['Articles analysed', I.n], ['Sampling', I.inWindow - (jReg(J) ? (J.frontMatter || []).length : 0) > I.n ? (jReg(J) ? 'Stratified by publication year (equal quota per year, earliest registered first)' : 'Stratified by publication year (equal quota per year, Dimensions order)') : 'Complete'], ['Total citations', I.citations], ['Mean citations per article', I.cpp], ['Median citations', I.median], ['Mean recent citations (last two years)', I.meanRecent], ['h-index of window', I.h], ['g-index of window', I.g], ['Mean FCR', I.meanFcr], ['Median FCR', I.medianFcr], ['Share FCR >= 1 (%)', I.fcr1], ['Share FCR >= 2 (%)', I.fcr2], ['Uncited (%)', I.uncited], ['Gini of citations', I.gini], ['Tracked by Altmetric (%)', I.att], ['Policy-cited, Altmetric (%)', I.policy], ['Mean Mendeley readers (Altmetric)', I.mendeley], ...journalAltIndicators(R, J), ['Mean authors per article', I.meanAuthors], ['In DOAJ', d.inDoaj === undefined ? 'not reachable' : d.inDoaj ? 'Yes' : 'No'], ['APC (DOAJ)', d.apc || ''], ['Licence (DOAJ)', d.licence || ''], ['Peer review (DOAJ)', d.review || '']].map(([a, b]) => ({ Indicator: a, Value: isNum(b) ? +(+b).toFixed(3) : b ?? '' }));
  return [{ name: 'Journal_indicators', rows: ind, widths: [44, 50] }, { name: 'Journal_by_year', rows: byYear(R).map(r => (jReg(J) ? { ...r, articlesRegistered: J.perYear?.[r.year] ?? '' } : { ...r, articlesInDimensions: J.perYear?.[r.year] ?? '' })) }, { name: 'Journal_history', rows: (J.byYearAll || []).map(x => ({ year: x[0], articles: x[1] })) }, { name: 'Journal_authors', rows: I.authors.map(a => ({ Author: a.name, Articles: a.n })) }, { name: 'Journal_Altmetric_sources', rows: journalAltSources(R) }, ...(J.altctx ? [{ name: 'Journal_Altmetric_context', rows: altContextRows(J.altctxDoi, J.altctx) }] : []), ...(jReg(J) && (J.frontMatter || []).length ? [{ name: 'Front_matter_left_out', rows: J.frontMatter.map(x => ({ DOI: x.doi, Title: x.title })) }] : [])];
}

/* ================= ALTMETRICS (critical analysis) ================= */
/* journal attention from Altmetric: (1) aggregates of the Altmetric badge data of the analysed articles and
   (2) Altmetric's own journal figures ("Attention Score in Context": tracked outputs and mean score) */
function journalAltSources(R) {
  const T = R.filter(r => isNum(r.altmetric));
  return ALT_SOURCES.map(([k, f, l, , w, n]) => { const v = T.map(r => r[f] || 0); return { 'Altmetric source': l, 'Articles with ≥1 mention': v.filter(x => x > 0).length, 'Share of analysed articles (%)': R.length ? +(v.filter(x => x > 0).length / R.length * 100).toFixed(1) : null, 'Total mentions': sum(v), 'Weight (Altmetric)': w === null ? 'not published' : w, Note: n === 'historical' ? 'historical source' : '' }; });
}
function journalAltIndicators(R, J) {
  const T = R.filter(r => isNum(r.altmetric)); const s = T.map(r => r.altmetric); const c = J.altctx?.ctx?.journal;
  const pc = nums(R.map(r => r.ctxJournalPct));
  return [['Articles tracked by Altmetric', T.length], ['Sum of Altmetric Attention Scores (analysed articles)', sum(s)], ['Mean Altmetric Attention Score (tracked articles)', mean(s)], ['Median Altmetric Attention Score (tracked articles)', median(s)], ['Highest Altmetric Attention Score', s.length ? Math.max(...s) : null], ['Articles with score ≥ 20', T.filter(r => r.altmetric >= 20).length], ['Total Altmetric mentions (posts)', sum(T.map(r => r.altPosts))], ['Mendeley readers (Altmetric, total)', sum(T.map(r => r.altMendeley))],
    ['Outputs from the journal tracked by Altmetric (Altmetric context)', c?.tracked ?? c?.of ?? null], ['Mean Attention Score of the journal (Altmetric context)', c?.mean ?? null], ['Altmetric context calculated on', J.altctx?.lastMentioned || ''], ['Altmetric context read from', J.altctxDoi || ''], ['Median percentile of articles within the journal (Altmetric context)', pc.length ? median(pc) : null], ['Articles with context retrieved', pc.length]];
}
function journalAltHTML(R, J) {
  const I = journalAltIndicators(R, J); const v = k => I.find(x => x[0] === k)?.[1]; const c = J.altctx?.ctx?.journal;
  const top = [...R].filter(r => isNum(r.altmetric)).sort((a, b) => b.altmetric - a.altmetric).slice(0, 10);
  return `<div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Journal attention (Altmetric)</h3><span class="flex gap-2 flex-wrap">${relayBase() ? `<button class="btn-o sm" id="jnCtxBtn">${J.altctx ? 'Refresh' : 'Read'} Altmetric journal context</button>` : ''}<button class="btn-o sm" id="jnAltCsv">Sources (CSV)</button></span></div>
    <p class="text-sm muted mt-1">${c ? `Altmetric has tracked <b>${fmt(c.tracked ?? c.of)}</b> outputs from <b>${esc(J.altctx.journal || J.title)}</b>, with a mean Attention Score of <b>${fmt(c.mean)}</b> (Altmetric "Attention Score in Context", calculated ${esc(J.altctx.lastMentioned || '')}, read from the details page of ${esc(J.altctxDoi)}).` : relayBase() ? 'Altmetric\'s own figures for the journal (number of tracked outputs and mean Attention Score) are read from the public details page of one of its tracked articles. Press the button to read them.' : 'Altmetric\'s own figures for the journal (number of tracked outputs and mean Attention Score) are on its public details pages; set the relay under Methods &amp; settings to read them here. The figures below are computed from the Altmetric data of the analysed articles.'}</p>
    <div class="kpis mt-3">${kpi('Tracked by Altmetric', fmt(v('Articles tracked by Altmetric')), `of ${fmt(R.length)} analysed articles`)}${kpi('Mean Altmetric score', fmt(isNum(v('Mean Altmetric Attention Score (tracked articles)')) ? +v('Mean Altmetric Attention Score (tracked articles)').toFixed(2) : null), 'analysed, tracked articles; median ' + fmt(v('Median Altmetric Attention Score (tracked articles)')))}${kpi('Highest score', fmt(v('Highest Altmetric Attention Score')), 'articles ≥ 20: ' + fmt(v('Articles with score ≥ 20')))}${kpi('Journal mean (Altmetric)', fmt(c?.mean), c ? 'all ' + fmt(c.tracked ?? c.of) + ' tracked outputs' : relayBase() ? 'press “Read Altmetric journal context”' : 'needs the relay')}</div>
    <div class="grid2 mt-4"><div class="overflow-x-auto"><table class="tbl" data-file="journal_altmetric_sources"><thead><tr><th>Altmetric source</th><th class="num">Articles</th><th class="num">Share</th><th class="num">Mentions</th></tr></thead><tbody>${journalAltSources(R).filter(x => x['Total mentions'] > 0).map(x => `<tr><td>${esc(x['Altmetric source'])}</td><td class="num">${fmt(x['Articles with ≥1 mention'])}</td><td class="num">${fmtPct(x['Share of analysed articles (%)'])}</td><td class="num">${fmt(x['Total mentions'])}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No Altmetric attention recorded for the analysed articles</td></tr>'}</tbody></table></div>
    <div class="overflow-x-auto"><table class="tbl" data-file="journal_top_altmetric"><thead><tr><th>Highest Altmetric Attention Score</th><th class="num">Score</th><th class="num">Percentile in journal</th></tr></thead><tbody>${top.map(r => `<tr><td><button class="lnk text-left" data-open="${esc(r.doi)}">${esc((r.title || r.doi).slice(0, 90))}</button> <span class="muted">(${r.year || 'n.d.'})</span></td><td class="num"><b>${fmt(r.altmetric)}</b></td><td class="num">${fmt(r.ctxJournalPct)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">None tracked</td></tr>'}</tbody></table></div></div>`;
}
function journalAltFigs(R, J) {
  const S = journalAltSources(R).filter(x => x['Total mentions'] > 0); const P = pal();
  registerFigure('jn-altsrc', { title: 'Altmetric mentions by source', file: 'fig_journal_altmetric_sources', build: () => ptBar(S.map(x => x['Altmetric source']), S.map(x => x['Total mentions']), S.map(x => attColor(ALT_SOURCES.find(a => a[2] === x['Altmetric source'])[0])), 'Mentions', '', true), data: () => S });
  const bind = () => {
    if ($('#jnAltCsv')) $('#jnAltCsv').onclick = () => download(`journal_altmetric_sources_${J.issn}_${stamp()}.csv`, toCSVrows(journalAltSources(R)), 'text/csv');
    if ($('#jnCtxBtn')) $('#jnCtxBtn').onclick = async () => {
      const cand = [...R].filter(r => isNum(r.altmetric)).sort((a, b) => b.altmetric - a.altmetric).slice(0, 5);
      if (!cand.length) return toast('No analysed article has Altmetric attention');
      $('#jnCtxBtn').disabled = true; toast('Reading Altmetric journal context…'); let best = null, bestDoi = '';
      for (const r of cand) { try { const c = await altContext(r.doi); const res = SP.batch.results.find(x => x.doi === r.doi); if (res) { res.src.altctx = c; res.status.altctx = c && c.statusNote ? c.statusNote : 'ok'; res.m = derive(res); } if (c?.ctx?.journal && (!best || Date.parse(c.lastMentioned) > Date.parse(best.lastMentioned))) { best = c; bestDoi = r.doi; } } catch (e) { } }
      if (best) { J.altctx = best; J.altctxDoi = bestDoi; toast('Altmetric journal context read'); } else toast('Altmetric context could not be read for these articles');
      const R2 = SP.batch.results.map(flatRow); $('#jnAlt').innerHTML = journalAltHTML(R2, J); bindOpen(); journalAltFigs(R2, J);
    };
  };
  bind();
}
window.journalAltSources = journalAltSources; window.journalAltIndicators = journalAltIndicators;
/* ================= ALTMETRICS (critical analysis, Altmetric data only) ================= */
const ALT_SRC = [['altmetric', 'Altmetric Attention Score (altmetric.com)'], ...ALT_SOURCES.map(x => [x[1], x[2]]), ['altPosts', 'Total mentions (posts)'], ['altMendeley', 'Mendeley readers (Altmetric)']];
function altRows(R) {
  const cit = R.map(bestCites);
  return ALT_SRC.map(([k, l]) => { const v = R.map(r => r[k]); const cov = nums(v); if (!cov.length || !cov.some(x => x > 0)) return null; const nz = cov.filter(x => x > 0); const s = spearman(v, cit); const top = [...cov].sort((a, b) => b - a); const t10 = sum(top.slice(0, Math.max(1, Math.ceil(top.length / 10)))); const withC = R.filter(r => r[k] > 0).map(bestCites), without = R.filter(r => r[k] === 0).map(bestCites);
    return { key: k, Indicator: l, 'Outputs with data': cov.length, 'Outputs with ≥1 event': nz.length, 'Share with ≥1 event (%)': +(nz.length / R.length * 100).toFixed(1), Total: sum(cov), Mean: +(mean(cov) || 0).toFixed(3), 'Median of non-zero': nz.length ? median(nz) : null, Max: top[0] ?? null, 'Share held by top 10% (%)': sum(cov) ? +(t10 / sum(cov) * 100).toFixed(1) : null, Gini: isNum(gini(cov)) ? +gini(cov).toFixed(3) : null, 'Spearman ρ with citations': isNum(s.rho) ? (+s.rho.toFixed(3) || 0) : null, n: s.n, 'p (approx.)': isNum(s.p) ? +s.p.toExponential(2) : null, 'Median citations, with event': median(withC), 'Median citations, without event': median(without) };
  }).filter(Boolean);
}
window.altRows = altRows;
const altKeyOf = f => (ALT_SOURCES.find(x => x[1] === f) || [f])[0];
function altNarrative(R, A) {
  const g = k => A.find(a => a.key === k); const n = R.length; const m = g('altMendeley'); const al = g('altmetric');
  const s = [];
  s.push(`Altmetric had recorded attention for ${fmt(al ? al['Outputs with data'] : 0)} of the ${fmt(n)} outputs${al ? ` (median Altmetric Attention Score among these ${fmt(al['Median of non-zero'])}, maximum ${fmt(al.Max)})` : ''}${m ? `; ${fmtPct(m['Share with ≥1 event (%)'])} had at least one Mendeley reader recorded by Altmetric` : ''}.`);
  if (al && isNum(al['Share held by top 10% (%)'])) s.push(`Attention was concentrated: the top 10% of outputs held ${fmtPct(al['Share held by top 10% (%)'])} of the summed Attention Scores (Gini ${fmt(al.Gini)}).`);
  if (m && isNum(m['Spearman ρ with citations'])) s.push(`Mendeley readership correlated with Dimensions citations at ρ = ${m['Spearman ρ with citations'].toFixed(2)} (n = ${fmt(m.n)}), consistent with readership acting as an early signal of scholarly use rather than of public reach.`);
  const pubR = ['altNews', 'altPolicy', 'altWiki', 'altBlogs', 'altX'].map(g).filter(a => a && isNum(a['Spearman ρ with citations']) && a['Outputs with ≥1 event'] >= 5);
  if (pubR.length) s.push(`Correlations between Dimensions citations and Altmetric sources were ${pubR.every(a => Math.abs(a['Spearman ρ with citations']) < 0.3) ? 'weak' : 'mixed'} (${pubR.map(a => `${a.Indicator.charAt(0).toLowerCase() + a.Indicator.slice(1)} ρ = ${a['Spearman ρ with citations'].toFixed(2)}`).join('; ')}), so attention describes a different dimension of impact and should not be read as a proxy for citation impact.`);
  else s.push('Too few outputs had news, policy, Wikipedia, blog or X mentions (fewer than five each) for a meaningful correlation with citations.');
  return s.join(' ');
}
window.tabAlt = function (R) {
  const A = altRows(R); const P = pal(); const yrs = byYear(R);
  $('#btab').innerHTML = `
  <section class="panel mb-6"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Reading of the attention data</h3><span class="flex gap-2"><button class="btn-o sm" id="altCopy">Copy text</button><button class="btn-o sm" id="altCsv">Table (CSV)</button></span></div>
  <p class="methods mt-3" id="altTxt">${esc(altNarrative(R, A))}</p>
  <details class="mt-3 text-sm"><summary class="cursor-pointer font-semibold">Methodological cautions for altmetric analysis</summary><ul class="caveats">
    <li>All counts and scores are Altmetric's own, read from Altmetric's public badge data; citations are from Dimensions. Altmetric's coverage of sources (news outlets, policy sites, social platforms) defines what is counted.</li>
    <li>The Attention Score is weighted and applies modifiers (news-source tiers, audience of X accounts), so it is not a simple sum of the counts shown.</li>
    <li>Attention accrues quickly after publication and then plateaus, while citations accumulate for years; compare outputs of similar age and field.</li>
    <li>A count records that a mention happened, not its tone or quality. Zero does not mean no societal impact, and high counts can be driven by controversy or self-promotion.</li>
    <li>Distributions are highly skewed; report medians, shares with at least one event and rank correlations rather than means alone.</li>
    <li>Values change daily; record the retrieval date (stored in every export) and archive the session file for reproducibility.</li>
  </ul></details></section>
  <section class="panel mb-6"><h3 class="h3 mb-3">Coverage, concentration and relation to citations</h3>${tableHTML(A, [['Indicator', 'Source'], ['Outputs with ≥1 event', '≥1 event'], ['Share with ≥1 event (%)', 'Share', v => fmtPct(v)], ['Total', 'Total'], ['Mean', 'Mean'], ['Median of non-zero', 'Median (non-zero)'], ['Share held by top 10% (%)', 'Top 10% share', v => fmtPct(v)], ['Gini', 'Gini'], ['Spearman ρ with citations', 'ρ with citations'], ['Median citations, with event', 'Median cites (with)'], ['Median citations, without event', 'Median cites (without)']], { num: ['Outputs with ≥1 event', 'Share with ≥1 event (%)', 'Total', 'Mean', 'Median of non-zero', 'Share held by top 10% (%)', 'Gini', 'Spearman ρ with citations', 'Median citations, with event', 'Median citations, without event'] })}</section>
  <div class="grid2">${figCard('alt-cov', 'Share of outputs with at least one event', 'By attention source.', { h: 320 })}${figCard('alt-rho', 'Rank correlation with citations', 'Spearman ρ between each source and citations; sources with fewer than five non-zero outputs are omitted.', { h: 320 })}
  ${figCard('alt-cvs', 'Median citations with and without attention', 'Outputs with at least one event compared with outputs with none.', { h: 320 })}${figCard('alt-age', 'Altmetric attention by publication year', 'Bars: share tracked by Altmetric; line: mean Mendeley readers (Altmetric).', { h: 320 })}</div>`;
  const B1 = A.filter(a => a.key !== 'altmetric');
  registerFigure('alt-cov', { title: 'Share of outputs with at least one event', file: 'fig_alt_coverage', build: () => ptBar(B1.map(a => a.Indicator), B1.map(a => a['Share with ≥1 event (%)']), B1.map(a => attColor(altKeyOf(a.key))), 'Outputs (%)', '', true), data: () => B1.map(a => ({ source: a.Indicator, percent: a['Share with ≥1 event (%)'] })) });
  const B2 = B1.filter(a => isNum(a['Spearman ρ with citations']) && a['Outputs with ≥1 event'] >= 5);
  registerFigure('alt-rho', { title: 'Rank correlation with citations', file: 'fig_alt_rho', build: () => ptBar(B2.map(a => a.Indicator), B2.map(a => a['Spearman ρ with citations']), B2.map(a => attColor(altKeyOf(a.key))), 'Spearman ρ', '', true), data: () => B2.map(a => ({ source: a.Indicator, rho: a['Spearman ρ with citations'], n: a.n })) });
  const B3 = B1.filter(a => a['Outputs with ≥1 event'] >= 3 && isNum(a['Median citations, without event']));
  registerFigure('alt-cvs', { title: 'Median citations with and without attention', file: 'fig_alt_with_without', build: () => ({ type: 'bar', data: { labels: B3.map(a => a.Indicator), datasets: [{ label: 'With ≥1 event', data: B3.map(a => a['Median citations, with event']), backgroundColor: P[0] }, { label: 'Without', data: B3.map(a => a['Median citations, without event']), backgroundColor: '#bdbdbd' }] }, options: baseOpts({ scales: { x: axis(''), y: axis('Median citations', { beginAtZero: true }) } }) }), data: () => B3.map(a => ({ source: a.Indicator, with: a['Median citations, with event'], without: a['Median citations, without event'] })) });
  registerFigure('alt-age', { title: 'Attention by publication year', file: 'fig_alt_by_year', build: () => ({ type: 'bar', data: { labels: yrs.map(y => y.year), datasets: [{ type: 'bar', label: 'Tracked by Altmetric (%)', data: yrs.map(y => +(y.altPct || 0).toFixed(1)), backgroundColor: P[1], yAxisID: 'y' }, { type: 'line', label: 'Mean Mendeley readers', data: yrs.map(y => isNum(y.meanMendeley) ? +y.meanMendeley.toFixed(1) : null), borderColor: P[0], backgroundColor: P[0], yAxisID: 'y1', tension: 0 }] }, options: baseOpts({ scales: { x: axis('Publication year'), y: axis('Outputs tracked by Altmetric (%)', { beginAtZero: true }), y1: axis('Mean Mendeley readers', { position: 'right', beginAtZero: true, grid: { display: false } }) } }) }), data: () => yrs.map(y => ({ year: y.year, trackedPct: y.altPct, meanAltmetric: y.meanAlt, meanMendeley: y.meanMendeley })) });
  { const res = SP.batch?.results || []; const DS = demoSummaryRows(res); const nO = res.filter(r => r.src?.altctx?.demo?.mendeley).length;
    const host = document.createElement('section'); host.className = 'panel mb-6'; host.id = 'altDemo';
    const pick = (pl, br, n) => DS.filter(x => x.Platform === pl && x.Breakdown === br).slice(0, n);
    const tb = (rows, file, head) => rows.length ? `<div class="overflow-x-auto mt-2"><table class="tbl" data-file="${file}"><thead><tr><th>${head}</th><th class="num">Readers or users</th><th class="num">% of all</th><th class="num">Outputs</th></tr></thead><tbody>${rows.map(x => `<tr${/^(Other|Unknown)$/i.test(x.Category) ? ' class="muted"' : ''}><td>${esc(x.Category)}</td><td class="num">${fmt(x.Count)}</td><td class="num">${x.Count > 0 && x['Percent of all'] < 0.1 ? '&lt;0.1' : fmt(x['Percent of all'])}</td><td class="num">${fmt(x.Outputs)}</td></tr>`).join('')}</tbody></table></div>` : '';
    host.innerHTML = DS.length ? `<div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Readers and audiences across the set (Altmetric demographics)</h3><button class="btn-o sm" id="altDemoCsv">Readership summary (CSV)</button></div>
      <p class="text-sm muted mt-1">Summed over the ${fmt(nO)} outputs whose Altmetric details page has a Mendeley breakdown (${fmt(DS.find(x => x.Platform === 'Mendeley')?.['Total on platform (all outputs)'])} readers). Readers who saved several outputs are counted once per output. Altmetric names the five largest groups for each output and bundles the rest as Other, so Other and Unknown are listed last.</p>
      <div class="grid2">
        <div><h4 class="lbl mt-3">Mendeley readers by professional status</h4>${tb(pick('Mendeley', 'Professional status', 14), 'set_mendeley_status', 'Professional status')}</div>
        <div><h4 class="lbl mt-3">Mendeley readers by discipline</h4>${tb(pick('Mendeley', 'Discipline', 14), 'set_mendeley_discipline', 'Discipline')}</div>
        <div><h4 class="lbl mt-3">Mendeley readers by country</h4>${tb(pick('Mendeley', 'Country (full list)', 14), 'set_mendeley_countries', 'Country')}</div>
        <div><h4 class="lbl mt-3">X users by type</h4>${tb(pick('X', 'Type of user', 8), 'set_x_types', 'Type') || '<p class="muted text-sm mt-2">No X demographics for these outputs.</p>'}</div>
      </div>${typeof xSetBlock === 'function' ? xSetBlock(res) : ''}` : `<h3 class="h3">Readers and audiences (Altmetric demographics)</h3><p class="text-sm muted mt-1">${relayBase() ? 'Tick "Altmetric Attention Score in Context and demographics" among the sources before running the list to read Altmetric\'s Mendeley and X demographics (one extra request per DOI).' : 'Mendeley reader totals are in the table above. Altmetric\'s breakdowns by status, discipline and country need the relay set under Methods &amp; settings.'}</p>`;
    $('#btab').appendChild(host); if (typeof xSetMount === 'function') xSetMount(res); if ($('#altDemoCsv')) $('#altDemoCsv').onclick = () => download(`readership_summary_${stamp()}.csv`, toCSVrows(DS), 'text/csv'); if (window.tblTools) window.tblTools(host); }
  $('#altCopy').onclick = () => { copyText($('#altTxt').textContent, 'Text copied'); };
  $('#altCsv').onclick = () => download(`altmetrics_analysis_${stamp()}.csv`, toCSVrows(A.map(({ key, ...a }) => a)), 'text/csv');
};

/* ================= global search ================= */
$('#omni')?.addEventListener('submit', e => {
  e.preventDefault(); const q = $('#omniQ').value.trim(); if (!q) return;
  const dois = extractDois(q); const orc = q.match(ORCID_RE); const iss = q.match(ISSN_RE);
  const pm = /^\s*((pmid|pubmed)\s*[:#]?\s*\d{1,8}|https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d{1,8}\/?|\d{5,8})(\s*[,;\s]\s*((pmid|pubmed)\s*[:#]?\s*\d{1,8}|https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d{1,8}\/?|\d{1,8}))*\s*$/i.test(q);
  if (!dois.length && pm && !(iss && (/-/.test(q) || /^\s*0/.test(q))) && window.dsOpen) { window.dsOpen('pmid', q); return; }
  if (orc) { go('author'); $$('[data-aumode="orcid"]')[0]?.click(); $('#auQ').value = orc[1]; runAuthor(orc[1]); }
  else if (iss) { go('journal'); $('#jnQ').value = `${iss[1]}-${iss[2].toUpperCase()}`; $('#jnForm').requestSubmit(); }
  else if (dois.length === 1) { go('profile'); $('#doiInput').value = dois[0]; runSingle(dois[0]); }
  else if (dois.length > 1) { go('batch'); $('#batchInput').value = dois.join('\n'); $('#batchInput').dispatchEvent(new Event('input')); toast(`${dois.length} DOIs loaded; press Analyse`); }
  else if (window.dsOpen) window.dsOpen('keyword', q);
});
