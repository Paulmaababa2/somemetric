/* SoMeMetric UI */
'use strict';
const SP = window.SP = { single: null, batch: { results: [], R: [], stop: false, running: false, page: 0, sort: { k: 'dimensions', dir: -1 }, view: 'core', filter: '' } };

/* ---------------- navigation ---------------- */
function go(p) { if (p === 'profile' && SP.singleInBulk && SP.single && typeof renderSingle === 'function') { const bv = document.getElementById('bsvOut'); if (bv) bv.innerHTML = ''; renderSingle(SP.single); } $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.go === p)); $$('.page').forEach(s => s.classList.toggle('hidden', s.id !== 'p-' + p)); window.scrollTo({ top: 0 }); try { document.querySelector('#nav button.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { } }
$$('[data-go]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); go(b.dataset.go); const h = b.getAttribute('href'); if (h && h.length > 1 && h !== '#main') setTimeout(() => document.querySelector(h)?.scrollIntoView({ behavior: 'smooth' }), 60); }));
document.addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (!b) return; e.preventDefault(); const el = document.getElementById(b.dataset.copy); copyText(el ? (el.innerText || el.textContent) : '', b.dataset.copy === 'citeBib' ? 'BibTeX entry copied' : 'Citation copied'); });
window.addEventListener('error', e => { if (!e.message || /ResizeObserver|Script error/.test(e.message)) return; console.error(e.error || e.message); toast('Something went wrong: ' + e.message + '. Your retrieved data are kept; please retry the last action.', 6000); });
window.addEventListener('unhandledrejection', e => { const m = e.reason?.message || String(e.reason || ''); if (/abort/i.test(m)) return; console.error(e.reason); toast('A request failed: ' + m.slice(0, 120), 5000); });
document.getElementById('homeResume')?.addEventListener('click', () => { go('batch'); document.getElementById('sessionFile')?.click(); });
setInterval(() => { $('#clock').textContent = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' }); }, 1000);
const tagFor = st => st === 'ok' ? 'ok' : (stNone(st) || st === DEMO_ONLY || /^Skipped|Not needed/.test(st || '')) ? '' : 'warn';
const stLabel = st => st === 'ok' ? 'Returned' : st || '—';

/* ---------------- helpers ---------------- */
function apa(m, doi) {
  const au = m.authors.map(a => { const fam = a.fam || (a.name || '').split(' ').slice(-1)[0]; const giv = a.giv || (a.name || '').split(' ').slice(0, -1).join(' '); const ini = giv.split(/[\s-]+/).filter(Boolean).map(x => x[0].toUpperCase() + '.').join(' '); return ini ? `${fam}, ${ini}` : fam; });
  let a = au.length <= 2 ? au.join(', & ') : au.length <= 20 ? au.slice(0, -1).join(', ') + ', & ' + au.slice(-1) : au.slice(0, 19).join(', ') + ', … ' + au.slice(-1);
  const vi = [m.volume ? `<i>${esc(m.volume)}</i>` : '', m.issue ? `(${esc(m.issue)})` : ''].join('');
  return `${esc(a)} (${m.year || 'n.d.'}). ${esc(m.title)}. <i>${esc(m.journal)}</i>${vi ? ', ' + vi : ''}${m.page ? ', ' + esc(m.page) : ''}. https://doi.org/${esc(doi)}`;
}
const plain = h => h.replace(/<[^>]+>/g, '');
const kpi = (k, v, s = '') => `<div class="kpi"><div class="k">${esc(k)}</div><div class="v">${v}</div><div class="s">${esc(s)}</div></div>`;
const row = (k, v, src, href) => `<tr><td>${esc(k)}<span class="src">${esc(src)}</span></td><td>${href && v !== '–' ? `<a href="${esc(href)}" target="_blank" rel="noopener">${v}</a>` : v}</td></tr>`;
function stamp() { return new Date().toISOString().slice(0, 10); }

/* ================= PROFILE ================= */
function progressBlock(el, ids) {
  el.innerHTML = `<div class="panel mb-6"><p class="h3 mb-3">Contacting ${ids.length} providers…</p><div class="prog-grid">${ids.map(id => `<div class="pchip" id="pg-${id}"><span>${esc(SRC[id].name)}</span><em><span class="spin"></span></em></div>`).join('')}</div></div>`;
  return (id, st, ms) => { const c = $('#pg-' + id); if (!c) { const g = el.querySelector('.prog-grid'); g && g.insertAdjacentHTML('beforeend', `<div class="pchip" id="pg-${id}"><span>${esc(SRC[id].name)}</span><em></em></div>`); } const e = $('#pg-' + id + ' em'); if (e) e.innerHTML = `<span class="tag ${tagFor(st)}">${st === 'ok' ? '✓ ' + (ms || 0) + ' ms' : esc(st)}</span>`; };
}
async function runSingle(raw) {
  const doi = cleanDoi(raw); if (!doi) { toast('That does not look like a DOI'); return; }
  $('#doiInput').value = doi; history.replaceState(null, '', '#doi=' + doi); go('profile');
  const ids = SOURCES.map(s => s.id).filter(id => id !== 'datacite' && !(id === 'altmetric' && !cfg.alt) && !(id === 'altctx' && !relayBase()));
  const upd = progressBlock($('#singleProgress'), ids); $('#singleOut').innerHTML = '';
  const r = await analyseDoi(doi, { onSource: upd });
  SP.single = r; renderSingle(r);
  setTimeout(() => { $('#singleProgress').innerHTML = ''; }, 900);
}
/* Mendeley and X demographics from the Altmetric details page (read with the journal context; no extra request) */
function scoreGapNote(badge, page) { return isNum(badge) && isNum(page) && badge !== page ? `<p class="muted text-xs mt-2" id="scoreGap">Altmetric currently gives two values for this output: ${fmt(badge)} in its badge data (shown above) and ${fmt(page)} on its details page. Altmetric refreshes the two separately; the difference usually disappears at its next update.</p>` : ''; }
function demoTable(id, file, head, rows, total) {
  if (!rows || !rows.length) return '';
  return `<div class="overflow-x-auto mt-3"><table class="tbl" id="${id}" data-file="${esc(file)}"><thead><tr><th>${esc(head)}</th><th class="num">Count</th><th class="num">% of ${fmt(total)}</th><th class="num">Altmetric shows</th></tr></thead><tbody>
    ${rows.map(r => `<tr${r.meta ? ' class="muted"' : ''}><td>${r.meta ? esc(r.label) : '<b>' + esc(r.label) + '</b>'}</td><td class="num">${fmt(r.count)}</td><td class="num">${isNum(r.pct) ? (r.count > 0 && r.pct < 0.1 ? '&lt;0.1' : fmt(r.pct)) : '–'}</td><td class="num muted">${esc(r.shown || '')}</td></tr>`).join('')}</tbody></table></div>`;
}
function relayDown(st) { return !!st && st !== 'ok' && !/Not found|404|No Altmetric|Not indexed|Skipped|Not needed/i.test(st); }
function relayDownMsg(st) { return `<p class="text-sm muted mt-1">The relay could not be reached for this output (${esc(st)}), so Altmetric's details page was not read. This says nothing about the output itself; check the relay URL under Methods &amp; settings and press Refresh.</p>`; }
function demoPanel(m, c, d, st) {
  if (!c && relayBase() && relayDown(st)) return relayDownMsg(st);
  const D = c?.demo || {}, M = D.mendeley, X = D.x, f = d.replace(/\W+/g, '_');
  if (!c || (!M && !X)) return `<p class="text-sm muted mt-1">${relayBase() ? (isNum(m.altMendeley) && m.altMendeley > 0 ? `Altmetric's badge records ${fmt(m.altMendeley)} Mendeley readers, but its details page gives no breakdown for this output.` : 'Altmetric gives no reader or X user breakdown for this output.') : `The badge gives the Mendeley reader total (${fmt(m.altMendeley)}). The breakdowns Altmetric publishes (readers by professional status, discipline and country; X users by type and country) are on its details page, which browsers can read only through the relay set under Methods &amp; settings.`}</p>`;
  const top = M ? (M.tables.status || []).filter(r => !r.meta).slice(0, 1)[0] : null;
  return `<p class="text-sm muted mt-1">Altmetric's audience breakdowns from <a href="${esc(m.altUrl || 'https://www.altmetric.com/details/doi/' + d)}" target="_blank" rel="noopener">altmetric.com</a>. Counts are Altmetric's; percentages are recalculated from the counts. Mendeley readers do not contribute to the Attention Score.${M?.catalogue ? ` <a href="${esc(M.catalogue)}" target="_blank" rel="noopener">Mendeley catalogue record</a>.` : ''}</p>
    <div class="kpis mt-3">${kpi('Mendeley readers', fmt(M?.total ?? m.altMendeley), 'Altmetric demographics')}${kpi('Students', isNum(m.mdlStudentPct) ? fmt(m.mdlStudentPct) + '%' : '–', 'of Mendeley readers')}${kpi('Researchers', isNum(m.mdlResearcherPct) ? fmt(m.mdlResearcherPct) + '%' : '–', 'of Mendeley readers')}${kpi('Top discipline', isNum(m.mdlTopDisciplinePct) ? fmt(m.mdlTopDisciplinePct) + '%' : '–', esc(m.mdlTopDiscipline || 'no discipline given'))}${kpi('X users profiled', fmt(X?.total), 'Altmetric demographics')}${kpi('Members of the public', isNum(m.xPublicPct) ? fmt(m.xPublicPct) + '%' : '–', 'of X users')}</div>
    <div class="grid2">
      <div>${M ? `<h4 class="lbl mt-2">Mendeley readers by professional status</h4>${demoTable('mdlStatusTbl', 'mendeley_status_' + f, 'Professional status', M.tables.status, M.total)}<h4 class="lbl mt-4">Mendeley readers by discipline</h4>${demoTable('mdlDiscTbl', 'mendeley_discipline_' + f, 'Discipline', M.tables.discipline, M.total)}` : '<p class="muted text-sm mt-2">No Mendeley breakdown.</p>'}</div>
      <div>${M && typeof mdlDemoBlock === 'function' ? '' : M && M.countries.length ? `<h4 class="lbl mt-2">Mendeley readers by country (full list, ${fmt(M.countries.length)} countries)</h4>${demoTable('mdlGeoTbl', 'mendeley_countries_' + f, 'Country', M.countries.concat((M.tables.country || []).filter(r => /^unknown$/i.test(r.label)).map(r => ({ ...r, meta: true }))), M.total)}` : M ? '<h4 class="lbl mt-2">Mendeley readers by country</h4><p class="muted text-sm mt-1">No reader has a known country.</p>' : ''}
        ${X && typeof xDemoBlock !== 'function' ? `<h4 class="lbl mt-4">X users by type</h4>${demoTable('xTypeTbl', 'x_types_' + f, 'Type', X.tables.type, X.total)}<h4 class="lbl mt-4">X users by country</h4>${demoTable('xGeoTbl', 'x_countries_' + f, 'Country', X.countries.length ? X.countries.concat((X.tables.country || []).filter(r => /^unknown$/i.test(r.label)).map(r => ({ ...r, meta: true }))) : X.tables.country, X.total)}` : ''}</div>
    </div>${M && typeof mdlDemoBlock === 'function' ? mdlDemoBlock(M, d) : ''}${X && typeof xDemoBlock === 'function' ? xDemoBlock(X, d) : ''}`;
}
function ctxPanel(m, c, d, st) {
  if (!c && relayBase() && relayDown(st)) return relayDownMsg(st);
  if (!c) return `<p class="text-sm muted mt-1">${relayBase() ? 'Altmetric has no public details page with context for this output (it has no recorded attention).' : 'Altmetric publishes, for every tracked output, its rank among outputs from the same journal and the journal\'s mean Attention Score. altmetric.com does not allow browsers to read that page directly, so set the relay URL under Methods &amp; settings (the same relay used for Dimensions searches) to show it here.'} <a href="https://www.altmetric.com/details/doi/${esc(d)}" target="_blank" rel="noopener">Open the Altmetric details page</a>.</p>`;
  if (c.statusNote === DEMO_ONLY && !Object.keys(c.ctx || {}).length) return `<p class="text-sm muted mt-1">Altmetric tracks this output and lists its Mendeley readers, but its details page states that the Attention Score is 0 or not yet available, so it publishes no Attention Score in Context (no journal rank, percentile or mean). These cells are left blank rather than estimated. <a href="https://www.altmetric.com/details/doi/${esc(d)}" target="_blank" rel="noopener">Open the Altmetric details page</a>.</p>`;
  const rows = altContextRows(d, c);
  return `<p class="text-sm muted mt-1">Altmetric's own figures from <a href="${esc(m.altUrl || 'https://www.altmetric.com/details/doi/' + d)}" target="_blank" rel="noopener">altmetric.com</a>, calculated when the output was last mentioned (${esc(c.lastMentioned || 'date not given')}).</p>
    <div class="kpis mt-3">${kpi('Journal', esc(c.journal || '–'), 'as named by Altmetric')}${kpi('Rank in journal', isNum(m.ctxJournalRank) ? '#' + fmt(m.ctxJournalRank) : '–', isNum(m.ctxJournalOf) ? 'of ' + fmt(m.ctxJournalOf) + ' tracked outputs' : '')}${kpi('Percentile in journal', isNum(m.ctxJournalPct) ? fmt(m.ctxJournalPct) : '–', 'Altmetric')}${kpi('Journal mean score', fmt(m.ctxJournalMean), 'mean Attention Score of the journal')}${kpi('Similar age, same journal', isNum(m.ctxAgeJournalRank) ? '#' + fmt(m.ctxAgeJournalRank) : '–', isNum(m.ctxAgeJournalOf) ? 'of ' + fmt(m.ctxAgeJournalOf) + (isNum(m.ctxAgeJournalPct) ? ' · percentile ' + fmt(m.ctxAgeJournalPct) : '') : '')}${kpi('All outputs', isNum(m.ctxAllPct) ? fmt(m.ctxAllPct) : '–', 'percentile among all outputs')}</div>
    <div class="overflow-x-auto mt-3"><table class="tbl" id="ctxTbl" data-file="altmetric_context_${esc(d.replace(/\W+/g, '_'))}"><thead><tr><th>Comparison</th><th class="num">Rank</th><th class="num">Of outputs</th><th class="num">Percentile</th><th>Altmetric's wording</th></tr></thead><tbody>
    ${ALT_CTX.map(([k, l]) => { const x = c.ctx[k] || {}; return `<tr><td><b>${esc(x.label || l)}</b></td><td class="num">${isNum(x.rank) ? '#' + fmt(x.rank) : '–'}</td><td class="num">${fmt(x.of)}</td><td class="num">${fmt(x.percentile)}</td><td class="muted">${esc(x.text || '')}</td></tr>`; }).join('')}
    </tbody></table></div>`;
}
function renderSingle(r, opt = {}) {
  const host = opt.host || $('#singleOut'); if (opt.host) $('#singleOut').innerHTML = ''; SP.singleInBulk = !!opt.host;
  const m = r.m, s = r.src, d = r.doi;
  if (!m.title && !Object.values(r.status).includes('ok')) {
    /* tell a failed request apart from a DOI that no provider indexes */
    const st = Object.values(r.status).map(String), miss = st.some(v => /^Not indexed$|not found/i.test(v));
    const failed = st.filter(v => !/^(Skipped|Not needed|Not indexed)/i.test(v) && !/not found/i.test(v));
    host.innerHTML = !miss && failed.length
      ? `<div class="empty">The providers could not be reached for <b>${esc(d)}</b>, so no values are shown (${esc([...new Set(failed)].join('; '))}). This is a retrieval failure, not a missing record: check the connection or any content blocker and try again.</div>`
      : `<div class="empty">No provider returned a record for <b>${esc(d)}</b>. Please check the DOI.</div>`;
    return;
  }
  const byline = m.authors.slice(0, 15).map(a => esc(a.name) + (a.orcid ? `<a class="orcid" href="https://orcid.org/${esc(a.orcid)}" target="_blank" rel="noopener" title="ORCID ${esc(a.orcid)}">iD</a>` : '')).join(', ') + (m.authors.length > 15 ? `, et al. (${m.authors.length} authors)` : '');
  const tags = [m.type && `<span class="tag">${esc(m.type)}</span>`, isNum(m.fcr) && m.fcr >= 2 ? '<span class="tag acc">FCR ≥ 2 (Dimensions)</span>' : '', isNum(m.ctxJournalPct) && m.ctxJournalPct >= 90 ? '<span class="tag acc">Top 10% of its journal (Altmetric)</span>' : ''].filter(Boolean).join(' ');
  const cite = apa(m, d);
  const altRows = altIndicatorRows(m);
  const ak = ALT_SOURCES.filter(x => (m[x[1]] || 0) > 0);
  host.innerHTML = `
  <article class="panel">
    <div class="rec">
      <div>
        <div class="flex flex-wrap gap-2">${tags}</div>
        <h2>${esc(m.title || d)}</h2>
        <p class="byline">${byline}</p>
        <p class="venue"><i>${esc(m.journal)}</i>${m.volume ? ', ' + esc(m.volume) : ''}${m.issue ? '(' + esc(m.issue) + ')' : ''}${m.page ? ', ' + esc(m.page) : ''}${m.year ? ' · ' + m.year : ''}${m.publisher ? ' · ' + esc(m.publisher) : ''}</p>
        <p class="venue mono" style="font-size:12.5px"><a href="https://doi.org/${esc(d)}" target="_blank" rel="noopener">doi.org/${esc(d)}</a>${m.pmid ? ` · PMID <a href="https://pubmed.ncbi.nlm.nih.gov/${esc(m.pmid)}" target="_blank" rel="noopener">${esc(m.pmid)}</a>` : ''}${m.arxiv ? ` · arXiv <a href="https://arxiv.org/abs/${esc(m.arxiv)}" target="_blank" rel="noopener">${esc(m.arxiv)}</a>` : ''}</p>
        <div class="flex flex-wrap gap-2 mt-5">
          <button class="btn" id="sXlsx">Excel workbook</button>
          <button class="btn-o" id="sCsv">CSV</button><button class="btn-o" id="sTsv">TSV</button><button class="btn-o" id="sJsonFlat">JSON</button><button class="btn-o" id="sJson">Raw JSON</button>
          <button class="btn-o" id="sCite">Copy APA reference</button><button class="btn-o" id="sShare">Copy link</button>
          <button class="btn-o" id="sWatch">Track</button>${opt.host ? '' : '<button class="btn-o" id="sRefresh">Refresh</button>'}
        </div>
      </div>
      <div class="text-center">
        <div class="scorepair">
          <div class="sp-alt" id="pfAltWrap"><div class="sp-badge">${isNum(m.altmetric) ? `<div class="altmetric-embed" data-badge-type="medium-donut" data-doi="${esc(d)}" data-link-target="_blank"></div>` : '<div class="sp-noalt" aria-hidden="true">?</div>'}</div>
            <b>${isNum(m.altmetric) ? fmt(m.altmetric) : (/No Altmetric attention|Not indexed/.test((r.status.altbadge || '') + (r.status.altmetric || '')) ? 'None' : '–')}</b><span>Altmetric Attention Score</span>
            <small>${isNum(m.altmetric) ? `altmetric.com · <a href="${esc(m.altUrl || 'https://www.altmetric.com/details/doi/' + d)}" target="_blank" rel="noopener">altmetric.com</a>` : `<a href="https://www.altmetric.com/details/doi/${esc(d)}" target="_blank" rel="noopener">check altmetric.com</a>`}</small>${isNum(m.altMendeley) ? `<small class="sp-mdl" title="Mendeley reader count read live from Altmetric at retrieval"><b>${fmt(m.altMendeley)}</b> Mendeley readers · live</small>` : ''}</div>
          <div class="sp-dim"><div class="sp-dimbox"><span class="sp-dimnum${String(fmt(m.dimensions)).length > 6 ? ' sp-long' : ''}">${fmt(m.dimensions)}</span><small>citations</small></div>
            <b class="${String(fmt(m.fcr)).length > 7 ? 'sp-long' : ''}">${fmt(m.fcr)}</b><span>FCR</span><small><a href="${esc(dimLinks(d).page)}" target="_blank" rel="noopener">dimensions.ai</a></small></div>
        </div>
        <p class="muted text-xs mt-2">Retrieved ${new Date(r.fetchedAt).toLocaleString('en-GB')}</p>
      </div>
    </div>
  </article>
  <div class="kpis">
    ${kpi('Citations', fmt(m.dimensions), 'Dimensions')}
    ${kpi('Field Citation Ratio', fmt(m.fcr), 'Dimensions; 1 = field average')}
    ${kpi('Recent citations', fmt(m.recent), 'Dimensions, last 2 years')}
    ${kpi('Altmetric Attention Score', fmt(m.altmetric), 'Altmetric')}
    ${kpi('Mendeley readers', fmt(m.altMendeley), 'Altmetric')}
    ${kpi('Altmetric sources', isNum(m.altSourcesN) ? fmt(m.altSourcesN) + ' of 23' : '–', 'source types with attention')}
  </div>
  <div class="cols3">
    <section class="panel"><h3 class="h3 mb-2">Dimensions citation indicators</h3><table class="dl">
      ${row('Times cited', fmt(m.dimensions), 'Dimensions Metrics API', s.dimensions?.link)}${row('Recent citations', fmt(m.recent), 'last two years')}${row('Field Citation Ratio', fmt(m.fcr), '1 = field average')}${row('Relative Citation Ratio', fmt(m.rcr), 'PubMed records only')}
    </table><div class="vbox mt-3"><p class="text-sm"><b>Verify in Dimensions:</b> <a href="${esc(dimLinks(d).page)}" target="_blank" rel="noopener">details page</a> · <a href="${esc(dimLinks(d).api)}" target="_blank" rel="noopener">raw API JSON</a> · <a href="${esc(dimLinks(d).app)}" target="_blank" rel="noopener">search</a></p><button class="btn-o btn-xs mt-2" data-vsingle="1">Check Dimensions now</button><div id="svOut" class="text-sm mt-2" aria-live="polite"></div></div></section>
    <section class="panel"><h3 class="h3 mb-2">Altmetric attention</h3><table class="dl">${row('Altmetric Attention Score', fmt(m.altmetric), (m.altVia || 'Altmetric badge') + ', rounded as on altmetric.com', m.altUrl)}${row('Unrounded score', isNum(m.altRaw) ? String(m.altRaw) : '–', 'Altmetric, before rounding; exported to Excel')}${row('X (Twitter) users', fmt(m.altX), 'Altmetric')}${row('News outlets', fmt(m.altNews), 'Altmetric')}${row('Blogs', fmt(m.altBlogs), 'Altmetric')}${row('Policy sources', fmt(m.altPolicy), 'Altmetric')}${row('Patents', fmt(m.altPatents), 'Altmetric')}${row('Total mentions', fmt(m.altPosts), 'Altmetric')}${row('Mendeley readers', fmt(m.altMendeley), 'Altmetric')}
    </table></section>
    <section class="panel"><h3 class="h3 mb-2">Record</h3><table class="dl">
      ${row('Authors', fmt(m.nAuthors), 'Dimensions record')}${row('Altmetric ID', m.altId ? esc(String(m.altId)) : '–', 'Altmetric')}${s.datacite ? row('Repository views', fmt(m.views), 'DataCite') + row('Repository downloads', fmt(m.downloads), 'DataCite') : ''}
    </table></section>
  </div>
  <section class="panel mt-6" id="altAll"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Altmetric indicators: all 23 sources</h3><button class="btn-o sm" id="altAllCsv">Indicators (CSV)</button></div>
    <p class="text-sm muted mt-1">${isNum(m.altmetric) ? `Every count Altmetric returns for this output, read from its public badge data. ${fmt(m.altSourcesN)} of the 23 source types have recorded attention.` : 'Altmetric has no record of attention for this output, so all 23 source counts are blank.'}</p>
    <div class="overflow-x-auto mt-3"><table class="tbl" id="altAllTbl" data-file="altmetric_indicators_${esc(d.replace(/\W+/g, '_'))}"><thead><tr><th>Indicator</th><th class="num">Value</th><th>Note</th></tr></thead><tbody>
    ${altRows.map(x => `<tr${isNum(x.Value) && x.Value > 0 ? '' : ' class="muted"'}><td><b>${esc(x.Indicator)}</b></td><td class="num">${x.Indicator === 'Altmetric ID' ? (x.Value ? esc(String(x.Value)) : '–') : fmt(x.Value)}</td><td class="muted">${esc(x.Note)}</td></tr>`).join('')}
    </tbody></table></div></section>
  <section class="panel mt-6" id="ctxBox"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Journal attention: Altmetric Attention Score in Context</h3>${s.altctx ? '<button class="btn-o sm" id="ctxCsv">Context (CSV)</button>' : ''}</div>${scoreGapNote(m.altmetric, s.altctx?.score)}
    ${ctxPanel(m, s.altctx, d, r.status.altctx)}</section>
  <section class="panel mt-6" id="demoBox"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Readers and audiences: Mendeley and X demographics (Altmetric)</h3>${s.altctx?.demo && Object.keys(s.altctx.demo).length ? '<button class="btn-o sm" id="demoCsv">Demographics (CSV)</button>' : ''}</div>
    ${demoPanel(m, s.altctx, d, r.status.altctx)}</section>
  ${s.altctx?.demo?.mendeley ? `<div class="grid2 mt-6">${figCard('pf-mdl', 'Mendeley readers by professional status', 'Counts from Altmetric\'s Mendeley demographics; Other and Unknown shown separately.', { h: 260 })}${figCard('pf-mdld', 'Mendeley readers by discipline', 'Counts from Altmetric\'s Mendeley demographics.', { h: 260 })}</div>` : ''}
  <div class="grid2 mt-6">
    ${figCard('pf-att', 'Altmetric mentions by source', 'Raw counts for the source types with attention (not weighted). Source: Altmetric.', { h: 260 })}
    ${figCard('pf-ctx', 'Percentile in Altmetric comparison groups', s.altctx ? `Source: Altmetric "Attention Score in Context", calculated ${esc(s.altctx.lastMentioned || '')}.` : 'Available when the relay is set (see Journal attention above).', { h: 260 })}
  </div>
  <div class="grid2 mt-6">
    <section class="panel text-sm"><h3 class="h3 mb-2">Bibliographic record</h3>
      <p><b>Authors:</b> ${esc(m.authors.map(a => a.name).join('; ') || '–')}</p>
      <p class="mt-1"><b>Source title:</b> ${esc(m.journal || '–')}</p>
      <p class="mt-1"><b>Publication date:</b> ${esc(m.date || (m.year ? String(m.year) : '') || '–')}</p>
      <p class="mt-1"><b>PubMed ID:</b> ${esc(m.pmid || '–')}${s.dimbadge?.id ? ` · <b>Dimensions ID:</b> <span class="mono">${esc(s.dimbadge.id)}</span>` : ''}</p>
      <p class="muted text-xs mt-2">${s.dimbadge ? 'From the public Dimensions record of this DOI.' : s.datacite ? 'From DataCite (this DOI is registered with DataCite).' : 'Dimensions has no record for this DOI, so no bibliographic fields are available.'}</p>
    </section>
    <section class="panel"><h3 class="h3 mb-2">Data provenance</h3><div class="overflow-x-auto"><table class="prov"><thead><tr><th>Provider</th><th>Status</th><th>Time</th><th>Request</th></tr></thead><tbody>
      ${SOURCES.map(x => `<tr><td>${esc(x.name)}</td><td><span class="tag ${tagFor(r.status[x.id])}">${esc(stLabel(r.status[x.id]))}</span></td><td class="muted">${r.ms[x.id] ? r.ms[x.id] + ' ms' : ''}</td><td>${sourceUrl(x.id, d) && !['altbadge', 'altctx'].includes(x.id) && !/^Skipped/.test(r.status[x.id] || '') && r.status[x.id] !== 'Not needed' ? `<button class="lnk text-xs" data-console="${x.id}">view raw</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div><p class="muted text-xs mt-2">Every indicator comes from Dimensions or Altmetric. The Dimensions record supplies the bibliographic fields (DataCite only for DataCite DOIs).</p></section>
  </div>`;
  const P = pal();
  registerFigure('pf-att', { title: 'Altmetric mentions by source', file: 'altmetric_by_source_' + d.replace(/\W+/g, '_'), build: () => ({ type: 'bar', data: { labels: ak.length ? ak.map(x => x[2]) : ['No Altmetric attention'], datasets: [{ data: ak.length ? ak.map(x => m[x[1]]) : [0], backgroundColor: ak.map(x => attColor(x[0])), borderRadius: 3 }] }, options: baseOpts({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: axis('Count', { beginAtZero: true }), y: axis('') } }) }), data: () => ALT_SOURCES.map(x => ({ source: x[2], count: m[x[1]] })) });
  const cx = s.altctx ? ALT_CTX.map(([k, l]) => [s.altctx.ctx[k]?.label || l, s.altctx.ctx[k]?.percentile]).filter(x => isNum(x[1])) : [];
  registerFigure('pf-ctx', { title: 'Percentile in Altmetric comparison groups', file: 'altmetric_context_' + d.replace(/\W+/g, '_'), build: () => ({ type: 'bar', data: { labels: cx.length ? cx.map(x => x[0]) : ['No context'], datasets: [{ data: cx.map(x => x[1]), backgroundColor: cx.map((_, i) => P[i % P.length]), borderRadius: 3 }] }, options: baseOpts({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: axis('Percentile (Altmetric)', { beginAtZero: true, max: 100 }), y: axis('') } }) }), data: () => cx.map(x => ({ comparison: x[0], percentile: x[1] })) });
  if (s.altctx?.demo?.mendeley) { const MT = s.altctx.demo.mendeley.tables; const mk = (id, t, rows, fn) => registerFigure(id, { title: t, file: fn + d.replace(/\W+/g, '_'), build: () => ({ type: 'bar', data: { labels: rows.map(x => x.label), datasets: [{ data: rows.map(x => x.count), backgroundColor: rows.map((x, i) => x.meta ? '#bdbdbd' : P[i % P.length]), borderRadius: 3 }] }, options: baseOpts({ indexAxis: 'y', plugins: { legend: { display: false } } }) }) });
    mk('pf-mdl', 'Mendeley readers by professional status', MT.status || [], 'mendeley_status_'); mk('pf-mdld', 'Mendeley readers by discipline', MT.discipline || [], 'mendeley_discipline_'); }
  const fname = `somemetric_${d.replace(/\W+/g, '_')}`;
  $('#sXlsx').onclick = () => buildWorkbook([r], `${fname}_${stamp()}.xlsx`);
  $('#sCsv').onclick = () => download(`${fname}.csv`, toCSVrows(labelled([flatRow(r)])), 'text/csv');
  $('#sTsv').onclick = () => download(`${fname}.tsv`, toDelim(labelled([flatRow(r)]), '\t'), 'text/tab-separated-values');
  $('#sJsonFlat').onclick = () => download(`${fname}_indicators.json`, JSON.stringify(labelled([flatRow(r)])[0], null, 2), 'application/json');
  $('#sJson').onclick = () => download(`${fname}_raw.json`, JSON.stringify(r, null, 2), 'application/json');
  $('#sCite').onclick = () => { copyText(plain(cite), 'APA 7 reference copied'); };
  $('#sShare').onclick = () => { copyText(location.href.split('#')[0] + '#doi=' + d, 'Link copied'); };
  $('#sWatch').onclick = () => { watchAdd(d, r); toast('Added to the watchlist'); };
  if ($('#sRefresh')) $('#sRefresh').onclick = () => runSingle(d);
  /* 4.9.19: the 23-source downloads are one horizontal row (DOI, title, then one column per indicator), without the notes */
  const altWide = () => { const o = { DOI: d, Title: m.title || '' }; altRows.forEach(x => { o[x.Indicator] = x.Value; }); return [o]; };
  if ($('#altAllTbl')) $('#altAllTbl')._xfRows = altWide;
  if ($('#altAllCsv')) $('#altAllCsv').onclick = () => download(`altmetric_indicators_${d.replace(/\W+/g, '_')}.csv`, toCSVrows(altWide()), 'text/csv');
  if (typeof xDemoMount === 'function') xDemoMount(d, s.altctx?.demo);
  if ($('#demoCsv')) $('#demoCsv').onclick = () => download(`altmetric_demographics_${d.replace(/\W+/g, '_')}.csv`, toCSVrows(altDemoRows(d, s.altctx.demo)), 'text/csv');
  if ($('#ctxCsv')) $('#ctxCsv').onclick = () => download(`altmetric_context_${d.replace(/\W+/g, '_')}.csv`, toCSVrows(altContextRows(d, s.altctx)), 'text/csv');
  if (isNum(m.altmetric)) altEmbedLoad().then(() => { try { window._altmetric_embed_init($('#pfAltWrap')); } catch { } }).catch(() => { });
  $$('[data-console]').forEach(b => b.onclick = () => { $('#conSrc').value = b.dataset.console; $('#conDoi').value = d; go('console'); runConsole(); });
  if (window.tblTools) window.tblTools(host);
}
$('#singleForm').addEventListener('submit', e => { e.preventDefault(); runSingle($('#doiInput').value); });
$$('.sample').forEach(b => b.addEventListener('click', () => runSingle(b.dataset.doi)));

/* ================= BATCH ================= */
// the analysis pipeline can be hosted by the bulk, author or journal page; each has its own controls
const HOSTS = { batch: { eta: '#batchEta', prog: '#batchProg', run: '#batchRun', stop: '#batchStop', retry: '#batchRetry', out: '#batchOut' } };
['author', 'journal'].forEach(k => { const p = k === 'author' ? 'au' : 'jn'; HOSTS[k] = { eta: `#${p}Eta`, prog: `#${p}Prog`, run: `#${p}Run`, stop: `#${p}Stop`, retry: `#${p}Retry`, out: `#${p}Out` }; });
HOSTS.jset = { eta: '#jsEta', prog: '#jsProg', run: '#jsRun', stop: '#jsStop', retry: '#jsRetry', out: '#jsOut' };
const UI = () => HOSTS[SP.batch.owner || 'batch'] || HOSTS.batch;
const DEFAULT_OFF = []; /* v4.9.8: bulk DOI reads the same sources as a single DOI (journal attention and demographics included) */
$('#srcPick').innerHTML = SOURCES.filter(s => s.id !== 'datacite').map(s => `<label><input type="checkbox" data-src="${s.id}" ${DEFAULT_OFF.includes(s.id) ? '' : 'checked'} ${(s.id === 'altmetric' && !cfg.alt) || (s.id === 'altctx' && !relayBase()) ? 'disabled' : ''}> ${esc(s.name.replace(' (own key only)', ''))}</label>`).join('');
const countDois = () => { const n = extractDois($('#batchInput').value).length; $('#batchCount').textContent = n ? `${fmt(n)} unique DOIs detected${n > MAX_RUN ? ` (the first ${fmt(MAX_RUN)} will be analysed)` : ''}` : ''; return n; };
$('#batchInput').addEventListener('input', countDois);
/* v4.7: an Altmetric Explorer export (CSV or Excel) is recognised; its subscription-only columns are carried into the Explorer-style file */
async function readBatchFile(f) {
  const xl = /\.(xlsx|xls)$/i.test(f.name), csv = /\.(csv|tsv)$/i.test(f.name);
  if ((xl || csv) && window.XLSX && typeof explorerImport === 'function') {
    const wb = xl ? XLSX.read(await f.arrayBuffer(), { type: 'array' }) : XLSX.read(await f.text(), { type: 'string', raw: true });
    for (const sn of wb.SheetNames) { const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: true }); const I = explorerImport(aoa, f.name);
      if (I) { SP.explorerImport = I; $('#batchInput').value = Object.keys(I.map).join('\n'); countDois(); explorerImpNote(); return toast(`Altmetric Explorer export recognised: ${fmt(I.n)} outputs. Run the analysis to refresh scores and mentions; subscription-only columns are kept from your file`); } }
    if (xl) { $('#batchInput').value = wb.SheetNames.map(sn => XLSX.utils.sheet_to_csv(wb.Sheets[sn])).join('\n'); countDois(); return toast(`Read ${f.name}`); }
  } else if (xl) return toast('Excel library is still loading; try again in a moment');
  $('#batchInput').value = await f.text(); countDois(); toast(`Read ${f.name}`);
}
function explorerImpNote() { const el = $('#batchImpNote'); if (!el) return; const I = SP.explorerImport; el.classList.toggle('hidden', !I); if (I) el.innerHTML = `Explorer export in use: <b>${esc(I.name)}</b> (${fmt(I.n)} outputs). Its Departments, OA, FoR, SDG, GRID, NCT and PMC columns are carried into the Explorer-style file for matching DOIs. <button type="button" class="btn-o sm" id="batchImpClear">Stop using it</button>`; const b = $('#batchImpClear'); if (b) b.onclick = () => { SP.explorerImport = null; explorerImpNote(); toast('Explorer export no longer used'); }; }
$('#batchFile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { await readBatchFile(f); } catch (err) { toast('Could not read the file: ' + err.message); } e.target.value = ''; });
$('#sessionFile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { const j = JSON.parse(await f.text()); if (!Array.isArray(j.results)) throw new Error('Not a SoMeMetric session'); j.results.forEach(r => r.m = derive(r)); SP.batch.results = j.results; $('#batchInput').value = j.results.map(r => r.doi).join('\n'); countDois(); renderBatch(); toast(`Session restored: ${j.results.length} records retrieved ${j.savedAt?.slice(0, 10) || ''}`); } catch (err) { toast('Could not read session: ' + err.message); } e.target.value = ''; });
$('#batchStop').onclick = () => { SP.batch.stop = true; toast('Stopping after current requests…'); };
$('#batchRun').onclick = () => { const d = extractDois($('#batchInput').value); if (!d.length) return toast('No DOIs detected'); if (d.length > MAX_RUN) toast(`Only the first ${fmt(MAX_RUN)} DOIs will be analysed`); runBatch(d.slice(0, MAX_RUN)); };
$('#batchRetry').onclick = () => retryFailed();

function tallyInit(ids) { return Object.fromEntries(ids.map(id => [id, { ok: 0, na: 0, err: 0 }])); }
function renderProgress(B) {
  const pct = B.total ? B.done / B.total * 100 : 0; const el = (Date.now() - B.t0) / 1000; const eta = B.done ? el / B.done * (B.total - B.done) : null;
  $(UI().eta).textContent = `${B.phase}${B.done ? ` · ${fmt(B.done)} of ${fmt(B.total)} · elapsed ${Math.round(el)} s${eta !== null && B.done < B.total ? ` · about ${Math.ceil(eta / 60)} min remaining` : ''}` : ''}`;
  $(UI().prog).innerHTML = `<div class="bar"><i style="width:${pct}%"></i></div><div class="prog-grid mt-3">${Object.entries(B.tally).map(([id, t]) => `<div class="pchip"><span>${esc(SRC[id].name)}</span><em><span class="tag ok">${t.ok}</span> <span class="tag">${t.na}</span>${t.err ? ` <span class="tag warn">${t.err}</span>` : ''}</em></div>`).join('')}</div><p class="muted text-xs mt-2">Green: record returned · grey: not indexed or no attention recorded · amber: request failed (can be retried).</p>`;
}
async function runBatch(dois, owner = 'batch', opts = {}) { window.verReset && window.verReset();
  Object.keys(figDefs).filter(id => /^(bf|au|jn|js|alt|lab)-/.test(id)).forEach(id => delete figDefs[id]);
  const B = SP.batch; if (B.running) { toast('An analysis is already running'); return; }
  Object.values(HOSTS).forEach(h => { const o = $(h.out); if (o) o.innerHTML = ''; const r = $(h.retry); if (r) r.classList.add('hidden'); });
  B.last = { dois: [...dois], owner, opts }; B.owner = owner; B.overview = opts.overview || null; B.overviewLabel = opts.label || 'Overview'; B.ctx = opts.ctx || null; B.extraSheets = opts.sheets || null; B.retryLog = [];
  batchTab = B.overview ? 'overview' : owner === 'batch' ? 'single' : (batchTab === 'overview' ? 'summary' : batchTab); B.sv = 0; B.svBad = false;
  B.running = true; B.stop = false; B.results = []; B.page = 0;
  const sel = $$('[data-src]').filter(c => c.checked && !c.disabled).map(c => c.dataset.src);
  const skip = SOURCES.map(s => s.id).filter(id => id !== 'datacite' && !sel.includes(id));
  if (owner !== 'batch' && !skip.includes('altctx')) skip.push('altctx'); /* author and journal runs read the context on request */
  if (!sel.includes('dimbadge')) skip.push('datacite');
  Object.assign(B, { total: dois.length, done: 0, t0: Date.now(), phase: 'Preparing', tally: tallyInit(sel) });
  $(UI().run).disabled = true; $(UI().stop).classList.remove('hidden'); $(UI().retry).classList.add('hidden'); $(UI().out).innerHTML = '';
  const pre = {};
  const tick = setInterval(() => renderProgress(B), 700);
  try {
    B.phase = 'Per-DOI indicators'; let idx = 0; const out = new Array(dois.length);
    const worker = async () => {
      while (idx < dois.length && !B.stop) {
        const i = idx++; const d = dois[i];
        const r = await analyseDoi(d, { skip, pre: pre[d] || {} });
        out[i] = r; B.done++;
        sel.forEach(id => { const st = r.status[id]; const t = B.tally[id]; if (!t) return; if (stReturned(st)) t.ok++; else if (stNone(st)) t.na++; else if (st && !/^Skipped|Not needed/.test(st)) t.err++; });
        if (B.done % 100 === 0) { B.results = out.filter(Boolean); renderBatch(true); }
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    B.results = out.filter(Boolean);
    if (!B.stop && B.results.some(r => Object.values(r.status).some(isFailure))) { clearInterval(tick); B.firstPassIn = Math.round((Date.now() - B.t0) / 1000); await retryFailed(true); }
  } finally {
    clearInterval(tick); B.phase = B.stop ? 'Stopped' : 'Complete'; renderProgress(B);
    B.running = false; $(UI().run).disabled = false; $(UI().stop).classList.add('hidden');
    const failed = B.results.filter(r => Object.values(r.status).some(isFailure)).length;
    if (failed) { $(UI().retry).classList.remove('hidden'); $(UI().retry).textContent = `Retry failed requests (${failed} records)`; }
    B.finishedIn = Math.round((Date.now() - B.t0) / 1000);
    renderBatch(); toast(`${B.stop ? 'Stopped' : 'Finished'}: ${fmt(B.results.length)} records in ${B.finishedIn} s`);
  }
}
/* a provider's own answer (not indexed, no attention recorded, demographics only) is a result, not a failed request; time-outs and HTTP errors stay failures and are retried */
const isFailure = st => !!st && !stReturned(st) && !stNone(st) && !/^Skipped|Not needed/.test(st);
async function retryFailed(auto = false) {
  const B = SP.batch; const todo = B.results.filter(r => Object.values(r.status).some(isFailure)); if (!todo.length) return 0;
  const btn = $(UI().retry); btn.disabled = true; let n = 0; const t0 = B.t0, total = B.total, done = B.done;
  // probe each failing provider once; providers that are still unreachable are left for a later manual retry
  const ids = [...new Set(todo.flatMap(r => Object.keys(r.status).filter(id => isFailure(r.status[id]) && fetchers[id])))];
  const live = [];
  SP.probe = true;
  try {
    await Promise.all(ids.map(async id => {
      const sample = todo.find(r => isFailure(r.status[id]));
      try { await Promise.race([fetchers[id](sample.doi), sleep(9000).then(() => { throw httpErr('Timeout', 'timeout'); })]); live.push(id); }
      catch (e) { if (e.code === 404) live.push(id); }
    }));
  } finally { SP.probe = false; }
  const tasks = todo.flatMap(r => Object.keys(r.status).filter(id => live.includes(id) && isFailure(r.status[id])).map(id => [r, id]));
  B.phase = auto ? 'Second pass for failed requests' : 'Retrying failed requests'; B.total = tasks.length; B.done = 0; B.t0 = Date.now();
  const tick = setInterval(() => renderProgress(B), 700);
  let k = 0; const worker = async () => { while (k < tasks.length && !B.stop) { const [r, id] = tasks[k++]; try { r.src[id] = await fetchers[id](r.doi); r.status[id] = 'ok'; n++; } catch (e) { r.status[id] = statusOf(e); } r.m = derive(r); B.done++; } };
  await Promise.all(Array.from({ length: 8 }, worker)); clearInterval(tick);
  B.phase = `${auto ? 'Second pass' : 'Retry'} complete: ${n} of ${tasks.length} requests recovered${ids.length > live.length ? ` (${ids.filter(i => !live.includes(i)).map(i => SRC[i].name).join(', ')} still unreachable)` : ''}`;
  B.retryLog = (B.retryLog || []).concat([{ when: new Date().toISOString(), auto, attempted: tasks.length, recovered: n, unreachable: ids.filter(i => !live.includes(i)) }]);
  if (auto) { B.t0 = t0; B.total = total; B.done = done; }
  renderProgress(B); btn.disabled = false;
  const still = B.results.filter(r => Object.values(r.status).some(isFailure)).length;
  if (!still) btn.classList.add('hidden'); else { btn.classList.remove('hidden'); btn.textContent = `Retry failed requests (${still} records)`; }
  if (!auto) { renderBatch(); toast(`${n} requests recovered on retry`); }
  return n;
}
const VIEWS = {
  core: ['doi', 'title', 'year', 'journal', 'dimensions', 'recent', 'fcr', 'rcr', 'altmetric', 'altSourcesN', 'altX', 'altNews', 'altBlogs', 'altPolicy', 'altMendeley'],
  biblio: ['doi', 'title', 'year', 'journal', 'nAuthors', 'firstAuthor', 'pmid'],
  cites: ['doi', 'title', 'year', 'dimensions', 'recent', 'fcr', 'rcr'],
  attention: ['doi', 'title', 'altmetric', 'altSourcesN', ...ALT_SOURCES.map(x => x[1]), 'altPosts', 'altAccounts', 'altMendeley', 'altReaders'],
  readers: ['doi', 'title', 'altMendeley', 'mdlReaders', 'mdlTopStatus', 'mdlTopStatusPct', 'mdlStudentPct', 'mdlResearcherPct', 'mdlProfessorPct', 'mdlTopDiscipline', 'mdlTopDisciplinePct', 'mdlCountries', 'mdlTopCountry', 'xUsers', 'xPublicPct', 'xScientistPct', 'xPractitionerPct', 'xCommunicatorPct'],
  journal: ['doi', 'title', 'journal', 'altmetric', 'ctxJournal', 'ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAgeJournalRank', 'ctxAgeJournalOf', 'ctxAgeJournalPct', 'ctxAllPct', 'ctxDate']
};
let batchTab = 'summary';
function renderBatch(partial = false) {
  const B = SP.batch; const results = B.results; if (!results.length) return;
  const R = B.R = results.map(flatRow); const S = setSummary(R);
  const indiv = B.owner === 'batch'; /* bulk DOIs: each DOI first, totals last */
  const rest = [['figures', 'Figures'], ['altmetrics', 'Altmetrics'], ['stats', 'Statistics'], ['lab', 'Analysis lab'], ['table', 'Data table'], ['coverage', 'Coverage & log'], ['verify', 'Verify with Dimensions'], ['export', 'Export'], ['totals', 'All DOIs: totals']];
  const tabs = indiv ? [['single', 'Each DOI (single form)'], ['scores', 'Individual scores'], ['perdoi', 'Per DOI profiles'], ['summary', 'Summary'], ...rest]
    : [...(B.overview ? [['overview', B.overviewLabel]] : []), ['summary', 'Summary'], ['single', 'Single-DOI view'], ['scores', 'Individual scores'], ['perdoi', 'Per DOI profiles'], ...rest];
  if (!tabs.some(t => t[0] === batchTab)) batchTab = tabs[0][0];
  const chk = results.map(doiCheck); const nOk = chk.filter(c => c.ok).length, nNF = chk.filter(c => !c.found).length;
  $(UI().out).innerHTML = indiv ? `
  <div class="kpis">
    ${kpi('DOIs', fmt(S.outputs), partial ? 'run in progress' : (B.finishedIn ? `retrieved in ${B.finishedIn} s` : 'from session'))}
    ${kpi('Complete', fmt(nOk), 'every queried source answered')}
    ${kpi('To check', fmt(results.length - nOk - nNF), 'a source did not respond; retry or open the DOI')}
    ${kpi('Not found', fmt(nNF), 'no provider returned a record')}
  </div>
  <p class="muted text-sm mb-3">Each DOI is shown on its own, with the same indicators as a single-DOI search. Totals for all DOIs together are on the last tab, <i>All DOIs: totals</i>.</p>
  <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-btab="${k}" class="${batchTab === k ? 'active' : ''}">${l}</button>`).join('')}</div>
  <div id="btab"></div>` : `
  <div class="kpis">
    ${kpi('Outputs', fmt(S.outputs), partial ? 'run in progress' : (B.finishedIn ? `retrieved in ${B.finishedIn} s` : 'from session'))}
    ${kpi('Citations', fmt(S.totalCites), 'Dimensions')}
    ${kpi('h-index', fmt(S.h), 'g-index ' + S.g)}
    ${kpi('Median citations', fmt(S.median), 'mean ' + fmt(S.mean))}
    ${kpi('Mean FCR', fmt(S.meanFcr), 'median ' + fmt(S.medianFcr))}
    ${kpi('Altmetric tracked', fmt(S.altTracked), isNum(S.attShare) ? fmt(Math.round(S.attShare)) + '% of outputs' : '')}
    ${kpi('Median Altmetric score', fmt(S.altMedian), 'tracked outputs; mean ' + fmt(isNum(S.altMean) ? +S.altMean.toFixed(1) : null))}
    ${kpi('Mendeley readers', fmt(S.mendeley), 'Altmetric')}
  </div>
  <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-btab="${k}" class="${batchTab === k ? 'active' : ''}">${l}</button>`).join('')}</div>
  <div id="btab"></div>`;
  $$('[data-btab]').forEach(b => b.onclick = () => { batchTab = b.dataset.btab; renderBatch(); });
  ({ overview: (...a) => B.overview(...a), altmetrics: (...a) => window.tabAlt(...a), lab: (...a) => window.tabLab(...a), summary: tabSummary, single: tabSingleView, scores: tabScores, totals: tabTotals, perdoi: tabPerDoi, figures: tabFigures, stats: tabStats, table: tabTable, coverage: tabCoverage, verify: (...a) => window.tabVerify(...a), export: tabExport })[batchTab](R, results, S);
}
/* v4.9.8: every DOI of a bulk run shown exactly as the Single DOI page shows it, one at a time */
function tabSingleView(R, results) {
  const B = SP.batch, n = results.length; B.sv = Math.min(Math.max(0, B.sv || 0), Math.max(0, n - 1)); const i = B.sv;
  const CK = results.map(doiCheck); const list = results.map((_, k) => k).filter(k => !B.svBad || !CK[k].ok); if (B.svBad && list.length && !list.includes(i)) { B.sv = list[0]; return tabSingleView(R, results); }
  const lab = (r, k) => `${k + 1}. ${CK[k].ok ? '' : '[check] '}${String((r.m && r.m.title) || r.doi).slice(0, 90)}${(r.m && r.m.title) ? ' (' + r.doi + ')' : ''}`;
  const pos = list.indexOf(i), prevK = list[pos - 1], nextK = list[pos + 1];
  $('#btab').innerHTML = `<section class="panel"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Each DOI (single form)</h3><div class="flex gap-2 flex-wrap"><button class="btn" id="svZip">Every DOI as a single-DOI Excel workbook (ZIP)</button></div></div>
    <p class="text-sm muted mt-1">Each DOI of this run is shown with the same panels, indicators, figures and downloads as the Single DOI page, from the same retrieval. Use the list or Previous/Next to check the DOIs one by one; totals for all DOIs together are on the <i>All DOIs: totals</i> tab.</p>
    <div class="flex flex-wrap items-center gap-3 mt-3"><label for="svPick" class="sr-only">Choose a DOI</label><select id="svPick" class="field" style="max-width:640px">${list.map(k => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(lab(results[k], k))}</option>`).join('')}</select>
    <button class="btn-o sm" id="svPrev" ${prevK === undefined ? 'disabled' : ''}>Previous</button><button class="btn-o sm" id="svNext" ${nextK === undefined ? 'disabled' : ''}>Next</button><span class="muted text-sm" id="svPos">DOI ${fmt(i + 1)} of ${fmt(n)}</span>
    <label class="lab-inline text-sm"><input type="checkbox" id="svBad" ${B.svBad ? 'checked' : ''}> Only DOIs to check (${fmt(n - CK.filter(c => c.ok).length)})</label></div></section>
  ${n ? svCheck(R, results, i, CK[i]) : ''}
  <div id="bsvOut" class="mt-6"></div>`;
  const show = k => { B.sv = k; tabSingleView(R, results); $('#btab').scrollIntoView({ block: 'start' }); };
  $('#svPick').onchange = e => show(+e.target.value);
  $('#svPrev').onclick = () => show(prevK); $('#svNext').onclick = () => show(nextK);
  $('#svBad').onchange = e => { B.svBad = e.target.checked; tabSingleView(R, results); };
  $('#svZip').onclick = async () => {
    if (!window.JSZip || !window.XLSX) return toast('Excel or ZIP library is still loading; try again in a moment');
    /* 4.9.12: 250 workbooks per ZIP, so that 5,000 DOIs do not exhaust the browser's memory */
    const PER_ZIP = 250, parts = Math.ceil(n / PER_ZIP), w = String(n).length, btn = $('#svZip'); btn.disabled = true;
    try {
      for (let p = 0; p < parts; p++) {
        const z = new JSZip(); toast(parts > 1 ? `Building single-DOI workbooks ${fmt(p * PER_ZIP + 1)}–${fmt(Math.min(n, (p + 1) * PER_ZIP))} of ${fmt(n)} (ZIP ${p + 1} of ${parts})…` : `Building ${fmt(n)} single-DOI workbooks…`);
        await new Promise(r => setTimeout(r, 30));
        const chunk = results.slice(p * PER_ZIP, (p + 1) * PER_ZIP);
        for (let j = 0; j < chunk.length; j++) { const r = chunk[j], k = p * PER_ZIP + j; const wb = buildWorkbook([r], null); if (wb) z.file(`${String(k + 1).padStart(w, '0')}_somemetric_${r.doi.replace(/\W+/g, '_')}.xlsx`, XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true })); if (j % 25 === 24) await new Promise(res => setTimeout(res, 0)); }
        let blob = await z.generateAsync({ type: 'blob' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `somemetric_single_doi_workbooks${parts > 1 ? '_part' + String(p + 1).padStart(2, '0') + '_of_' + parts : ''}_${stamp()}.zip`; document.body.appendChild(a); a.click(); a.remove(); blob = null;
        /* release each part before the next is built */
        await new Promise(r => setTimeout(r, 1500)); URL.revokeObjectURL(a.href);
      }
      if (parts > 1) toast(`${parts} ZIP files downloaded (up to ${fmt(PER_ZIP)} workbooks each)`);
    } finally { btn.disabled = false; }
  };
  if (n) renderSingle(results[i], { host: $('#bsvOut') });
  else $('#bsvOut').innerHTML = '<div class="empty">No DOI has been retrieved yet.</div>';
}
/* 4.9.10: retrieval check and the position of this DOI in the set, shown above its single-DOI form */
function svCheck(R, results, i, c) {
  const r = R[i], res = results[i], n = R.length; const st = res.status || {};
  const chips = SOURCES.filter(x => st[x.id] !== undefined).map(x => `<span class="tag ${tagFor(st[x.id])}" title="${esc(x.name)}">${esc(x.name.replace(/ \(.*\)$/, ''))}: ${esc(stLabel(st[x.id]))}</span>`).join(' ');
  const med = k => { const v = nums(R.map(x => x[k])); return v.length ? median(v) : null; };
  const line = (k, l) => { const rk = setRank(R, k, i); const m = med(k); return `<tr><td>${l}</td><td class="r"><b>${isNum(r[k]) ? fmt(r[k]) : '–'}</b></td><td class="r">${rk ? `${rk} of ${n}` : '–'}</td><td class="r">${isNum(m) ? fmt(+m.toFixed(2)) : '–'}</td><td class="muted text-xs">${isNum(r[k]) && isNum(m) ? (r[k] > m ? 'above the set median' : r[k] < m ? 'below the set median' : 'at the set median') : ''}</td></tr>`; };
  return `<section class="panel mt-6 sv-check ${c.ok ? 'is-ok' : 'is-warn'}"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Retrieval check for this DOI</h3><span class="tag ${c.ok ? 'ok' : 'warn'}">${esc(c.label)}</span></div>
    <p class="mt-2 text-sm">${chips || '<span class="muted">No source was queried.</span>'}</p>
    <p class="text-sm mt-2">Verify at the source: <a class="lnk" href="https://www.altmetric.com/details/doi/${esc(r.doi)}" target="_blank" rel="noopener">altmetric.com</a> · <a class="lnk" href="https://badge.dimensions.ai/details/doi/${esc(r.doi)}" target="_blank" rel="noopener">Dimensions record</a> · <a class="lnk" href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">doi.org</a>${c.failed.length ? ' · use <i>Retry failed</i> above the tabs to request the missing sources again' : ''}</p>
    <div class="overflow-auto mt-3"><table class="tbl"><thead><tr><th>Indicator</th><th class="r">This DOI</th><th class="r">Rank in this set</th><th class="r">Set median</th><th></th></tr></thead><tbody>
    ${line('dimensions', 'Citations (Dimensions)')}${line('fcr', 'Field Citation Ratio (Dimensions)')}${line('recent', 'Recent citations (Dimensions)')}${line('altExact', 'Altmetric Attention Score, unrounded')}${line('altMendeley', 'Mendeley readers (Altmetric)')}${line('altSourcesN', 'Altmetric sources with attention (of 23)')}</tbody></table></div></section>`;
}
/* 4.9.10: every DOI on one row with its own scores; the total row is last */
function tabScores(R, results) {
  const B = SP.batch; B.sc = B.sc || { sort: 'input' }; const rows = scoreRows(results); const tot = rows.pop(); const CK = results.map(doiCheck);
  const key = { input: null, cites: COL_LABEL.dimensions, fcr: COL_LABEL.fcr, alt: COL_LABEL.altExact, mdl: COL_LABEL.altMendeley }[B.sc.sort];
  const ord = rows.map((_, k) => k); if (B.sc.sort === 'check') ord.sort((a, b) => (CK[a].ok - CK[b].ok) || a - b); else if (key) ord.sort((a, b) => (isNum(rows[b][key]) ? rows[b][key] : -1) - (isNum(rows[a][key]) ? rows[a][key] : -1) || a - b);
  const cols = [['No.', 'No.'], ['DOI', 'DOI'], [COL_LABEL.title, 'Title'], [COL_LABEL.year, 'Year'], [COL_LABEL.dimensions, 'Citations'], [COL_LABEL.recent, 'Recent'], [COL_LABEL.fcr, 'FCR'], [COL_LABEL.rcr, 'RCR'], [COL_LABEL.altExact, 'Attention Score (unrounded)'], [COL_LABEL.altmetric, 'Score (rounded)'], [COL_LABEL.altSourcesN, 'Sources (of 23)'], [COL_LABEL.altPosts, 'Mentions'], [COL_LABEL.altAccounts, 'Accounts'], ...ALT_SOURCES.map(x => [COL_LABEL[x[1]], x[2]]), [COL_LABEL.altMendeley, 'Mendeley'], [COL_LABEL.altCiteulike, 'CiteULike'], [COL_LABEL.altConnotea, 'Connotea'], [COL_LABEL.ctxJournalPct, 'Percentile in journal'], ['Rank in set: citations', 'Rank: citations'], ['Rank in set: Attention Score', 'Rank: score'], ['Retrieval check', 'Retrieval check']];
  /* 4.9.12: large sets are shown 200 rows per page (the downloads always hold every row) */
  const SC_PER = 200, scPages = Math.max(1, Math.ceil(ord.length / SC_PER)); B.sc.page = Math.min(Math.max(0, B.sc.page || 0), scPages - 1); const pageOrd = ord.slice(B.sc.page * SC_PER, (B.sc.page + 1) * SC_PER);
  const cell = (o, k, isTot) => { const v = o[k]; if (k === COL_LABEL.title) { const tt = String(v || ''); return `<td class="lab-wide" title="${esc(tt)}">${esc(tt.length > 80 ? tt.slice(0, 78).trimEnd() + '…' : tt)}</td>`; } if (k === 'DOI') return `<td class="mono text-xs">${isTot ? `<b>${esc(v)}</b>` : esc(v)}</td>`; if (k === 'Retrieval check') return `<td class="text-xs"><span class="tag ${isTot ? '' : (/^Complete/.test(v) ? 'ok' : 'warn')}">${esc(v)}</span></td>`; return `<td class="${isNum(v) ? 'r' : ''}">${v === '' || v === null || v === undefined ? '–' : isNum(v) ? (k === 'No.' || k === COL_LABEL.year ? String(v) : (k === COL_LABEL.altExact ? `<span title="Exact value in the Excel file: ${esc(String(v))}">${esc(String(+v.toPrecision(12)))}</span>` : fmt(v))) : esc(String(v))}</td>`; };
  $('#btab').innerHTML = `<section class="panel"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Individual scores, one row per DOI</h3><div class="flex gap-2 flex-wrap"><button class="btn" id="scX">Individual scores (Excel)</button><button class="btn-o" id="scC">CSV</button></div></div>
    <p class="text-sm muted mt-1">Each row holds that DOI's own Dimensions and Altmetric values, its rank within this set and whether every source answered. The Attention Score is shown unrounded, as Altmetric computes it. The last row adds the counts over all DOIs; ratios and percentiles are not added.</p>
    <div class="flex flex-wrap items-center gap-3 mt-3"><label class="text-sm" for="scSort">Order</label><select id="scSort" class="field" style="max-width:300px">${[['input', 'As entered'], ['cites', 'Citations, highest first'], ['fcr', 'Field Citation Ratio, highest first'], ['alt', 'Attention Score, highest first'], ['mdl', 'Mendeley readers, highest first'], ['check', 'DOIs to check first']].map(([v, l]) => `<option value="${v}" ${B.sc.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${scPages > 1 ? `<span class="muted text-sm">rows ${fmt(B.sc.page * SC_PER + 1)}–${fmt(Math.min(ord.length, (B.sc.page + 1) * SC_PER))} of ${fmt(ord.length)} · page ${B.sc.page + 1} of ${scPages}</span><span class="ml-auto flex gap-2"><button class="btn-o" id="scPrev" ${B.sc.page ? '' : 'disabled'}>Previous</button><button class="btn-o" id="scNext" ${B.sc.page < scPages - 1 ? '' : 'disabled'}>Next</button></span>` : ''}</div>
    <div class="overflow-auto mt-3"><table class="tbl sc-tbl"><thead><tr><th></th>${cols.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>
    ${pageOrd.map(k => `<tr><td><button class="tool" data-sv="${k}">View</button></td>${cols.map(([c]) => cell(rows[k], c, false)).join('')}</tr>`).join('')}
    <tr class="sc-total"><td></td>${cols.map(([c]) => cell(tot, c, true)).join('')}</tr></tbody></table></div></section>`;
  $('#scSort').onchange = e => { B.sc.sort = e.target.value; B.sc.page = 0; tabScores(R, results); };
  if ($('#scPrev')) { $('#scPrev').onclick = () => { B.sc.page--; tabScores(R, results); }; $('#scNext').onclick = () => { B.sc.page++; tabScores(R, results); }; }
  const all = () => [...ord.map(k => rows[k]), tot];
  $('#scX').onclick = () => { if (!window.XLSX) return toast('Excel library is still loading; try again in a moment'); const wb = XLSX.utils.book_new(); const ws = XLSX.utils.json_to_sheet(all()); ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, 'Individual_scores'); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(totalsRows(R)), 'All_DOIs_total'); XLSX.writeFile(wb, `somemetric_individual_scores_${stamp()}.xlsx`); };
  $('#scC').onclick = () => download(`somemetric_individual_scores_${stamp()}.csv`, toCSVrows(all()), 'text/csv');
  $$('[data-sv]').forEach(b => b.onclick = () => { SP.batch.sv = +b.dataset.sv; SP.batch.svBad = false; batchTab = 'single'; renderBatch(); $('#btab').scrollIntoView({ block: 'start' }); });
}
/* 4.9.10: totals for all DOIs together, kept on the last tab */
function tabTotals(R, results, S) {
  const T = totalsRows(R); const tot = k => { const x = T.find(t => t.Parameter === COL_LABEL[k]); return x ? x['Total, all DOIs'] : ''; }; const withAlt = R.filter(r => isNum(r.altmetric)).length;
  $('#btab').innerHTML = `<section class="panel"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">All DOIs together</h3><div class="flex gap-2 flex-wrap"><button class="btn" id="pdAllX">Per-DOI profiles and totals (Excel)</button><button class="btn-o" id="pdTotC">Totals (CSV)</button></div></div>
    <p class="text-sm muted mt-1">Counts are added across all ${fmt(R.length)} DOIs; ratios, ranks, percentiles and shares are not added but summarised by mean, median and range. Check the DOIs one by one on the first tab before relying on these totals.</p>
    <div class="kpis mt-3">${kpi('DOIs', fmt(R.length), 'in this set')}${kpi('Citations, total', fmt(tot('dimensions')), 'Dimensions')}${kpi('Recent citations, total', fmt(tot('recent')), 'Dimensions, last 2 years')}${kpi('Attention Score, total', fmt(tot('altmetric')), isNum(tot('altExact')) ? 'unrounded ' + tot('altExact') : 'Altmetric')}${kpi('Mentions, total', fmt(tot('altPosts')), 'Altmetric, all sources')}${kpi('Mendeley readers, total', fmt(tot('altMendeley')), 'Altmetric')}${kpi('X users profiled, total', fmt(tot('xUsers')), 'Altmetric demographics')}${kpi('DOIs with Altmetric attention', fmt(withAlt), R.length ? fmt(Math.round(withAlt / R.length * 100)) + '% of DOIs' : '')}</div>
    <div class="kpis mt-3">${kpi('h-index of set', fmt(S.h), 'g-index ' + S.g)}${kpi('Median citations', fmt(S.median), 'mean ' + fmt(S.mean))}${kpi('Mean FCR', fmt(S.meanFcr), 'median ' + fmt(S.medianFcr))}${kpi('Median Altmetric score', fmt(S.altMedian), 'tracked outputs')}</div>
    <h4 class="lab-h4 mt-4">Totals for every parameter (${fmt(T.length)} rows)</h4><div class="tbl-wrap mt-2">${tableHTML(T, [['Section', 'Section'], ['Parameter', 'Parameter'], ['DOIs with data', 'DOIs with data'], ['DOIs with value > 0', 'DOIs > 0'], ['Total, all DOIs', 'Total, all DOIs'], ['Mean', 'Mean'], ['Median', 'Median'], ['Min', 'Min'], ['Max', 'Max'], ['Most frequent value', 'Most frequent value']], { num: ['DOIs with data', 'DOIs with value > 0', 'Total, all DOIs', 'Mean', 'Median', 'Min', 'Max'] })}</div></section>`;
  const pdBook = (rows, name) => { if (!window.XLSX) return toast('Excel library is still loading; try again in a moment'); const wb = XLSX.utils.book_new(); const ad = (x, n) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(x.length ? x : [{ Note: 'No records' }]), n); ad(scoreRows(results), 'Individual_scores'); ad(longOk(rows) ? profileRows(rows) : longNote(rows.length, 'The Per_DOI_profile sheet'), 'Per_DOI_profile'); ad(profileWide(rows), 'Per_DOI_with_total'); ad(totalsRows(rows), 'All_DOIs_total'); XLSX.writeFile(wb, name); };
  $('#pdAllX').onclick = () => pdBook(R, `somemetric_per_doi_profiles_${stamp()}.xlsx`);
  $('#pdTotC').onclick = () => download(`somemetric_all_dois_total_${stamp()}.csv`, toCSVrows(T), 'text/csv');
}
function tabPerDoi(R, results) {
  const B = SP.batch; B.pd = B.pd || { page: 0, q: '' }; const P = B.pd, per = 10;
  const q = P.q.trim().toLowerCase();
  const idx = R.map((r, i) => i).filter(i => !q || (R[i].doi + ' ' + (R[i].title || '') + ' ' + (R[i].journal || '') + ' ' + (R[i].authorList || '')).toLowerCase().includes(q));
  const pages = Math.max(1, Math.ceil(idx.length / per)); P.page = Math.min(Math.max(0, P.page), pages - 1);
  const T = totalsRows(R); const tot = k => { const x = T.find(t => t.Parameter === COL_LABEL[k]); return x ? x['Total, all DOIs'] : ''; };
  const withAlt = R.filter(r => isNum(r.altmetric)).length;
  const v = (r, k) => { const x = r[k]; if (x === null || x === undefined || x === '') return '–'; if (k === 'altUrl') return 'altmetric.com'; return isNum(x) ? (['altExact', 'altId', 'pmid'].includes(k) ? esc(String(x)) : fmt(x)) : esc(String(x)); };
  const SHORT = { altExact: 'Attention Score, unrounded', altmetric: 'Attention Score, rounded (as on altmetric.com)', altStatus: 'Status', altSourcesN: 'Sources with attention (of 23)', altUrl: 'Details page', ctxJournal: 'Journal', dimensions: 'Times cited', recent: 'Recent citations' };
  const sec = (r, name, ks, opt = {}) => `<section class="panel"><h3 class="h3 mb-2">${esc(name)}</h3><table class="dl">${ks.filter(k => COL_LABEL[k] && (!opt.hideEmpty || (isNum(r[k]) && r[k] > 0))).map(k => row(SHORT[k] || COL_LABEL[k].replace(/ \((Altmetric|Altmetric demographics|Altmetric context)\)$/, ''), v(r, k), COL_SRC[k] || '', k === 'altUrl' ? r.altUrl : null)).join('') || '<tr><td class="muted">None recorded</td><td>–</td></tr>'}</table></section>`;
  const card = i => { const r = R[i]; const res = results[i];
    const au = String(r.authorList || '').split('; ').filter(Boolean); const by = au.slice(0, 15).join(', ') + (au.length > 15 ? `, et al. (${au.length} authors)` : '');
    const S23 = PROFILE.find(p => p[0].startsWith('Altmetric indicators'))[1];
    return `<article class="panel mt-6" id="pd-${i}"><div class="flex justify-between items-baseline gap-3 flex-wrap"><p class="crumb">DOI ${i + 1} of ${R.length}</p><div class="flex gap-2 flex-wrap"><button class="btn-o sm" data-sv="${i}">Single-DOI view</button><button class="btn-o sm" data-open="${esc(r.doi)}">Open full profile</button><button class="btn-o sm" data-pdx="${i}">This DOI (Excel)</button><button class="btn-o sm" data-pdc="${i}">This DOI (CSV)</button></div></div>
      <h2 class="h3 mt-2">${esc(r.title || r.doi)}</h2><p class="byline">${esc(by || '–')}</p>
      <p class="venue"><i>${esc(r.journal || '–')}</i>${r.date ? ' · ' + esc(r.date) : (r.year ? ' · ' + esc(r.year) : '')} · <a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener" class="mono">doi.org/${esc(r.doi)}</a>${r.pmid ? ' · PMID ' + esc(r.pmid) : ''}</p>
      <div class="kpis mt-3">${kpi('Citations', fmt(r.dimensions), 'Dimensions')}${kpi('Field Citation Ratio', fmt(r.fcr), 'Dimensions; 1 = field average')}${kpi('Recent citations', fmt(r.recent), 'Dimensions, last 2 years')}${kpi('Altmetric Attention Score', fmt(r.altmetric), isNum(r.altExact) ? 'unrounded ' + r.altExact : 'Altmetric')}${kpi('Mendeley readers', fmt(r.altMendeley), 'Altmetric')}${kpi('Altmetric sources', isNum(r.altSourcesN) ? fmt(r.altSourcesN) + ' of 23' : '–', 'source types with attention')}</div>
      <div class="cols3 mt-3">${sec(r, 'Dimensions citation indicators', ['dimensions', 'recent', 'fcr', 'rcr'])}${sec(r, 'Altmetric attention', ['altExact', 'altmetric', 'altStatus', 'altSourcesN', 'altPosts', 'altAccounts', 'altMendeley', 'altReaders', 'altUrl'])}${sec(r, 'Record', ['nAuthors', 'firstAuthor', 'date', 'pmid', 'altId', 'sourcesOk'])}</div>
      <div class="cols3 mt-3">${sec(r, 'Altmetric sources with attention', S23, { hideEmpty: true })}${sec(r, 'Journal attention (Altmetric context)', ['ctxJournal', 'ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAllPct', 'ctxAgePct', 'ctxDate'])}${sec(r, 'Readers and audiences', ['mdlReaders', 'mdlTopStatus', 'mdlStudentPct', 'mdlResearcherPct', 'mdlTopDiscipline', 'mdlCountries', 'mdlTopCountry', 'xUsers', 'xPublicPct', 'xScientistPct', 'xTopCountry'])}</div>
    </article>`; };
  $('#btab').innerHTML = `<section class="panel"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Per DOI profiles</h3><div class="flex gap-2 flex-wrap"><button class="btn" id="pdAllX">Per-DOI profiles (Excel)</button><button class="btn-o" id="pdAllC">Per-DOI profiles (CSV)</button></div></div>
    <p class="text-sm muted mt-1">Each DOI below carries the same parameters as a single-DOI profile, ten DOIs per page. Totals for all ${fmt(R.length)} DOIs are on the <i>All DOIs: totals</i> tab.</p></section>
  <div class="flex flex-wrap items-center gap-3 mt-6"><label for="pdFilter" class="sr-only">Filter DOIs</label><input id="pdFilter" class="field" placeholder="Filter by DOI, title, journal or author" value="${esc(P.q)}" style="max-width:360px"><span class="muted text-sm">${fmt(idx.length)} DOIs · page ${P.page + 1} of ${pages}</span><button class="btn-o sm" id="pdPrev" ${P.page ? '' : 'disabled'}>Previous</button><button class="btn-o sm" id="pdNext" ${P.page < pages - 1 ? '' : 'disabled'}>Next</button></div>
  ${idx.slice(P.page * per, P.page * per + per).map(card).join('') || '<div class="empty mt-6">No DOI matches the filter.</div>'}`;
  bindOpen();
  const pdBook = (rows, name) => { if (!window.XLSX) return toast('Excel library is still loading; try again in a moment'); const wb = XLSX.utils.book_new(); const ad = (x, n) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(x.length ? x : [{ Note: 'No records' }]), n); ad(scoreRows(results), 'Individual_scores'); ad(longOk(rows) ? profileRows(rows) : longNote(rows.length, 'The Per_DOI_profile sheet'), 'Per_DOI_profile'); ad(profileWide(rows), 'Per_DOI_with_total'); ad(totalsRows(rows), 'All_DOIs_total'); XLSX.writeFile(wb, name); };
  $('#pdAllX').onclick = () => pdBook(R, `somemetric_per_doi_profiles_${stamp()}.xlsx`);
  $('#pdAllC').onclick = () => download(`somemetric_per_doi_profiles_${stamp()}.csv`, toCSVrows(profileRows(R)), 'text/csv');
  $$('[data-pdx]').forEach(b => b.onclick = () => buildWorkbook([results[+b.dataset.pdx]], `somemetric_${R[+b.dataset.pdx].doi.replace(/\W+/g, '_')}_${stamp()}.xlsx`));
  $$('[data-pdc]').forEach(b => b.onclick = () => { const r = R[+b.dataset.pdc]; download(`somemetric_${r.doi.replace(/\W+/g, '_')}_profile.csv`, toCSVrows(profileRows([r])), 'text/csv'); });
  $$('[data-sv]').forEach(b => b.onclick = () => { SP.batch.sv = +b.dataset.sv; batchTab = 'single'; renderBatch(); $('#btab').scrollIntoView({ block: 'start' }); });
  $('#pdPrev').onclick = () => { P.page--; tabPerDoi(R, results); $('#btab').scrollIntoView({ block: 'start' }); };
  $('#pdNext').onclick = () => { P.page++; tabPerDoi(R, results); $('#btab').scrollIntoView({ block: 'start' }); };
  $('#pdFilter').oninput = e => { P.q = e.target.value; P.page = 0; clearTimeout(tabPerDoi._t); tabPerDoi._t = setTimeout(() => { tabPerDoi(R, results); const f = $('#pdFilter'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 300); };
}
function tabSummary(R, results, S) {
  const top = (k, n = 5) => [...R].filter(r => isNum(r[k])).sort((a, b) => b[k] - a[k]).slice(0, n);
  const list = (k, lab) => `<section class="panel"><h3 class="h3 mb-2">${lab}</h3><ol class="rank">${top(k).map((r, i) => `<li><span class="rk">${i + 1}</span><span class="rt"><button class="lnk text-left" data-open="${esc(r.doi)}">${esc((r.title || r.doi).slice(0, 110))}</button><small>${esc(r.firstAuthor ? r.firstAuthor.split(' ').slice(-1)[0] + ', ' : '')}${r.year || 'n.d.'}</small></span><b class="rv">${fmt(r[k])}</b></li>`).join('') || '<li class="muted">No data</li>'}</ol></section>`;
  $('#btab').innerHTML = `
  <section class="panel mb-6"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Suggested methods paragraph</h3><button class="btn-o" id="copyMethods">Copy text</button></div><p class="methods mt-3" id="methodsTxt">${esc(methodsText(results, R))}</p></section>
  <div class="cols3">${list('dimensions', 'Most cited (Dimensions)')}${list('fcr', 'Highest Field Citation Ratio')}${list('altmetric', 'Highest Altmetric Attention Score')}${list('altMendeley', 'Most read (Mendeley, via Altmetric)')}${list('altPolicy', 'Most cited in policy (Altmetric)')}${list('altNews', 'Most covered in the news (Altmetric)')}${list('altX', 'Most shared on X (Altmetric)')}${list('ctxJournalPct', 'Highest percentile in own journal (Altmetric)')}</div>
  <div class="grid2 mt-6">${figCard('bf-hist', 'Distribution of citations', 'Number of outputs in each citation band (Dimensions).', { h: 280 })}${figCard('bf-year', 'Outputs and mean citations by publication year', 'Bars: outputs; line: mean citations per output.', { h: 280 })}</div>`;
  $('#copyMethods').onclick = () => { copyText($('#methodsTxt').textContent, 'Methods paragraph copied'); };
  bindOpen(); figHist(R); figYear(R);
}
function bindOpen() { $$('[data-open]').forEach(b => b.onclick = () => { const r = SP.batch.results.find(x => x.doi === b.dataset.open); if (r) { SP.single = r; go('profile'); $('#doiInput').value = r.doi; $('#singleProgress').innerHTML = ''; renderSingle(r); } }); }
function tabFigures(R) {
  $('#btab').innerHTML = `<p class="muted text-sm mb-4">Every figure can be saved as a PNG with embedded resolution (${cfg.dpi} dpi by default, or 600 dpi) together with the data behind it. The palette is set under Method &amp; settings. <button class="lnk" id="allFigs">Download all figures as a ZIP</button></p>
  <div class="grid2">
    ${figCard('bf-hist', 'Distribution of citations', 'Outputs per citation band.', { h: 280 })}
    ${figCard('bf-year', 'Outputs and mean citations by year', 'Bars: outputs; line: mean citations.', { h: 280 })}
    ${figCard('bf-cov', 'Provider coverage', 'Share of outputs for which each provider returned a record.', { h: 300 })}
    ${figCard('bf-top', 'Fifteen outputs with the highest Altmetric Attention Score', 'Altmetric scores; bars split by the share of mentions from each source (Altmetric).', { h: 380, cls: '' })}
    ${figCard('bf-att', 'Outputs with at least one mention, by Altmetric source', 'Percentage of the set (Altmetric).', { h: 380 })}
    ${figCard('bf-scatter', 'Dimensions citations against Mendeley readers', 'Log–log axes (value + 1). Readers as reported by Altmetric. Spearman ρ in legend.', { h: 320 })}
    ${figCard('bf-lorenz', 'Concentration of citations and attention', 'Lorenz curves; Gini coefficients in legend.', { h: 320 })}
    ${figCard('bf-conc', 'Dimensions citations against Altmetric Attention Score', 'Log–log axes (value + 1). Spearman ρ in legend.', { h: 320 })}
    ${figCard('bf-fcr', 'Field Citation Ratio bands', 'FCR of 1 equals the field average.', { h: 320 })}
    ${figCard('bf-jour', 'Most frequent sources', 'Top 12 journals or repositories by number of outputs.', { h: 340 })}
    ${figCard('bf-heat', 'Correlation between indicators', 'Spearman rank correlation; indicators with fewer than three non-zero values are omitted.', { h: 520 })}
  </div>`;
  figHist(R); figYear(R); figCov(SP.batch.results); figTop(R); figAtt(R); figScatter(R); figLorenz(R); figConc(R); figFcr(R); figJour(R); figHeat(R);
  $('#allFigs').onclick = async () => {
    if (!window.JSZip) return toast('ZIP library still loading');
    toast('Rendering figures…'); const z = new JSZip(); if (window.tabAlt) { try { window.tabAlt(R); } catch (e) { } } const ids = Object.keys(figDefs).filter(id => /^(bf|au|jn|js|alt|lab)-/.test(id));
    for (const id of ids) { const f = await renderFigureBlob(id, cfg.dpi); if (f) z.file(f.name, f.blob); const def = figDefs[id]; if (def.data) z.file(`${def.file || id}_data.csv`, toCSVrows(def.data())); }
    download(`somemetric_figures_${cfg.dpi}dpi_${stamp()}.zip`, await z.generateAsync({ type: 'blob' })); toast(`${ids.length} figures and their data saved`);
  };
}
/* --- batch figures --- */
const BANDS = [[0, 0, '0'], [1, 1, '1'], [2, 4, '2–4'], [5, 9, '5–9'], [10, 19, '10–19'], [20, 49, '20–49'], [50, 99, '50–99'], [100, 199, '100–199'], [200, 499, '200–499'], [500, Infinity, '500+']];
function figHist(R) { const c = R.map(bestCites).filter(isNum); const n = BANDS.map(b => c.filter(v => v >= b[0] && v <= b[1]).length); registerFigure('bf-hist', { title: 'Distribution of citations', file: 'fig_citation_distribution', build: () => ({ type: 'bar', data: { labels: BANDS.map(b => b[2]), datasets: [{ data: n, backgroundColor: pal()[0], borderRadius: 2 }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis('Citations'), y: axis('Outputs', { beginAtZero: true }) } }) }), data: () => BANDS.map((b, i) => ({ band: b[2], outputs: n[i] })) }); }
function figYear(R) { const ys = [...new Set(R.map(r => r.year).filter(Boolean))].sort(); const cnt = ys.map(y => R.filter(r => r.year === y).length); const mc = ys.map(y => { const v = mean(R.filter(r => r.year === y).map(bestCites)); return v === null ? null : +v.toFixed(2); }); const P = pal(); registerFigure('bf-year', { title: 'Outputs and mean citations by publication year', file: 'fig_outputs_by_year', build: () => ({ type: 'bar', data: { labels: ys, datasets: [{ type: 'bar', label: 'Outputs', data: cnt, backgroundColor: P[5], yAxisID: 'y', order: 2 }, { type: 'line', label: 'Mean citations', data: mc, borderColor: P[1], backgroundColor: P[1], yAxisID: 'y1', tension: .25, order: 1 }] }, options: baseOpts({ scales: { x: axis('Publication year'), y: axis('Outputs', { beginAtZero: true, position: 'left' }), y1: axis('Mean citations', { beginAtZero: true, position: 'right', grid: { display: false } }) } }) }), data: () => ys.map((y, i) => ({ year: y, outputs: cnt[i], mean_citations: mc[i] })) }); }
function figCov(results) { const c = coverage(results); registerFigure('bf-cov', { title: 'Provider coverage', file: 'fig_provider_coverage', build: () => ({ type: 'bar', data: { labels: c.map(x => x.Source), datasets: [{ data: c.map(x => x['Coverage %']), backgroundColor: pal()[2], borderRadius: 2 }] }, options: baseOpts({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: axis('Outputs with a record (%)', { min: 0, max: 100 }), y: axis('') } }) }), data: () => c.map(({ id, ...x }) => x) }); }

function figTop(R) { const t = [...R].filter(r => isNum(r.altmetric)).sort((a, b) => b.altmetric - a.altmetric).slice(0, 15); const ks = ALT_SOURCES.filter(x => t.some(r => (r[x[1]] || 0) > 0)); const lab = r => { const s = (r.firstAuthor ? r.firstAuthor.split(' ').slice(-1)[0] + ' ' : '') + '(' + (r.year || 'n.d.') + ')'; return s + ' ' + (r.title || r.doi).slice(0, 22) + ((r.title || '').length > 22 ? '…' : ''); }; const share = (r, f) => { const tot = ks.reduce((a, x) => a + (r[x[1]] || 0), 0); return tot ? +((r[f] || 0) / tot * r.altmetric).toFixed(2) : 0; }; registerFigure('bf-top', { title: 'Outputs with the highest Altmetric Attention Score', file: 'fig_top_altmetric', hIn: 5.2, build: () => ({ type: 'bar', data: { labels: t.map(lab), datasets: ks.map(x => ({ label: x[2], data: t.map(r => share(r, x[1])), backgroundColor: attColor(x[0]) })) }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Altmetric Attention Score (split by share of mentions)', { stacked: true }), y: axis('', { stacked: true, ticks: { font: { family: FIG_FONT, size: 10 } } }) }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { family: FIG_FONT, size: 10 } } } } }) }), data: () => t.map(r => Object.assign({ doi: r.doi, title: r.title, altmetric: r.altmetric }, Object.fromEntries(ks.map(x => [x[2], r[x[1]]])))) }); }
function figAtt(R) { const T = R.filter(r => isNum(r.altmetric)); const ks = ALT_SOURCES.filter(x => R.some(r => (r[x[1]] || 0) > 0)); const labels = ks.map(x => x[2]).concat(T.length ? ['Mendeley readers'] : []); const vals = ks.map(x => +(R.filter(r => r[x[1]] > 0).length / (R.length || 1) * 100).toFixed(1)).concat(T.length ? [+(R.filter(r => r.altMendeley > 0).length / (R.length || 1) * 100).toFixed(1)] : []); const cols = ks.map(x => attColor(x[0])).concat([pal()[4]]); registerFigure('bf-att', { title: 'Outputs with at least one mention, by Altmetric source', file: 'fig_altmetric_presence', build: () => ({ type: 'bar', data: { labels, datasets: [{ data: vals, backgroundColor: cols, borderRadius: 2 }] }, options: baseOpts({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: axis('Outputs with ≥1 mention (%)', { min: 0, max: 100 }), y: axis('') } }) }), data: () => labels.map((l, i) => ({ source: l, outputs_pct: vals[i] })) }); }
function figScatter(R) { const pts = R.filter(r => isNum(r.altMendeley) && isNum(bestCites(r))).map(r => ({ x: r.altMendeley + 1, y: bestCites(r) + 1, t: r.title, doi: r.doi })); const sp = spearman(R.map(r => r.altMendeley), R.map(bestCites)); registerFigure('bf-scatter', { title: 'Dimensions citations against Mendeley readers', file: 'fig_citations_vs_readers', build: () => ({ type: 'scatter', data: { datasets: [{ label: `Outputs (n = ${pts.length}; ρ = ${sp.rho === null ? 'n/a' : sp.rho.toFixed(2)})`, data: pts, backgroundColor: pal()[0] + 'aa', pointRadius: 3.2 }] }, options: baseOpts({ plugins: { tooltip: { callbacks: { label: c => `${(c.raw.t || c.raw.doi).slice(0, 60)}: ${c.raw.x - 1} readers, ${c.raw.y - 1} citations` } } }, scales: { x: axis('Mendeley readers (Altmetric) + 1', { type: 'logarithmic' }), y: axis('Dimensions citations + 1', { type: 'logarithmic' }) } }) }), data: () => pts.map(p => ({ doi: p.doi, mendeley_readers: p.x - 1, dimensions_citations: p.y - 1 })) }); }
function figLorenz(R) { const P = pal(); const sets = [['Citations', R.map(bestCites), P[0]], ['Mendeley readers (Altmetric)', R.map(r => r.altMendeley), P[2]], ['Altmetric Attention Score', R.map(r => r.altmetric), P[3]]].filter(s => sum(s[1]) > 0); registerFigure('bf-lorenz', { title: 'Concentration of citations and attention', file: 'fig_lorenz', build: () => ({ type: 'scatter', data: { datasets: [{ label: 'Perfect equality', data: [{ x: 0, y: 0 }, { x: 100, y: 100 }], showLine: true, borderColor: '#9ca3af', borderDash: [5, 4], pointRadius: 0 }, ...sets.map(s => ({ label: `${s[0]} (Gini ${gini(s[1]).toFixed(2)})`, data: lorenz(s[1]), showLine: true, borderColor: s[2], backgroundColor: s[2], pointRadius: 0, borderWidth: 2 }))] }, options: baseOpts({ scales: { x: axis('Cumulative share of outputs (%)', { min: 0, max: 100 }), y: axis('Cumulative share of total (%)', { min: 0, max: 100 }) } }) }), data: () => sets.map(s => ({ indicator: s[0], gini: +gini(s[1]).toFixed(4), n: nums(s[1]).length })) }); }
function figConc(R) { const pts = R.filter(r => isNum(r.altmetric) && isNum(r.dimensions)).map(r => ({ x: r.altmetric + 1, y: r.dimensions + 1, t: r.title, doi: r.doi })); const sp = spearman(R.map(r => r.altmetric), R.map(r => r.dimensions)); registerFigure('bf-conc', { title: 'Dimensions citations against Altmetric Attention Score', file: 'fig_citations_vs_altmetric', build: () => ({ type: 'scatter', data: { datasets: [{ label: `Outputs (n = ${pts.length}; ρ = ${sp.rho === null ? 'n/a' : sp.rho.toFixed(2)})`, data: pts, backgroundColor: pal()[1] + 'aa', pointRadius: 3.2 }] }, options: baseOpts({ plugins: { tooltip: { callbacks: { label: c => `${(c.raw.t || c.raw.doi).slice(0, 60)}: score ${c.raw.x - 1}, ${c.raw.y - 1} citations` } } }, scales: { x: axis('Altmetric Attention Score + 1', { type: 'logarithmic' }), y: axis('Dimensions citations + 1', { type: 'logarithmic' }) } }) }), data: () => pts.map(p => ({ doi: p.doi, altmetric: p.x - 1, dimensions_citations: p.y - 1 })) }); }
function figFcr(R) { const b = [[0, 0, '0'], [1e-9, 0.999, '<1'], [1, 1.999, '1–2'], [2, 4.999, '2–5'], [5, 9.999, '5–10'], [10, Infinity, '≥10']]; const v = R.map(r => r.fcr).filter(isNum); const n = b.map(x => v.filter(y => y >= x[0] && y <= x[1]).length); registerFigure('bf-fcr', { title: 'Field Citation Ratio bands', file: 'fig_fcr_bands', build: () => ({ type: 'bar', data: { labels: b.map(x => x[2]), datasets: [{ data: n, backgroundColor: pal()[2], borderRadius: 2 }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis('Field Citation Ratio (Dimensions)'), y: axis('Outputs', { beginAtZero: true }) } }) }), data: () => b.map((x, i) => ({ band: x[2], outputs: n[i] })) }); }
function figJour(R) { const c = {}; R.forEach(r => { if (r.journal) c[r.journal] = (c[r.journal] || 0) + 1; }); const t = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 12); const mc = t.map(([j]) => +(mean(R.filter(r => r.journal === j).map(bestCites)) ?? 0).toFixed(2)); registerFigure('bf-jour', { title: 'Most frequent sources', file: 'fig_top_sources', build: () => ({ type: 'bar', data: { labels: t.map(x => x[0].length > 40 ? x[0].slice(0, 39) + '…' : x[0]), datasets: [{ label: 'Outputs', data: t.map(x => x[1]), backgroundColor: pal()[0], borderRadius: 2 }] }, options: baseOpts({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: axis('Outputs', { beginAtZero: true }), y: axis('', { ticks: { font: { size: 10, family: FIG_FONT } } }) } }) }), data: () => t.map((x, i) => ({ source: x[0], outputs: x[1], mean_citations: mc[i] })) }); }
function figHeat(R) { const { vars, M } = corrMatrix(R); registerFigure('bf-heat', { file: 'fig_correlation_heatmap', wIn: 7, hIn: 6.4, custom: (cv, scale, W, H) => drawHeatmap(cv, vars, M, scale, W, H), data: () => vars.map((a, i) => Object.assign({ indicator: COL_LABEL[a] }, Object.fromEntries(vars.map((b, j) => [COL_LABEL[b], M[i][j].rho === null ? '' : +M[i][j].rho.toFixed(3)])))) }); }

function tabStats(R) {
  const D = descriptives(R); const { vars, M } = corrMatrix(R);
  const pairs = vars.flatMap((a, i) => vars.slice(i + 1).map((b, j) => ({ a, b, ...M[i][i + 1 + j] }))).filter(p => p.rho !== null).sort((x, y) => Math.abs(y.rho) - Math.abs(x.rho));
  $('#btab').innerHTML = `
  <section class="panel"><div class="flex justify-between items-baseline flex-wrap gap-2"><h3 class="h3">Descriptive statistics</h3><button class="btn-o" id="dCsv">Download CSV</button></div>
  <div class="overflow-x-auto mt-3"><table class="tbl"><thead><tr>${Object.keys(D[0] || {}).map(k => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${D.map(d => `<tr>${Object.values(d).map(v => `<td>${isNum(v) ? fmt(v, 3) : esc(v ?? '–')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="muted text-xs mt-2">Coverage % is the share of outputs for which the provider returned a value; Gini measures concentration (0 = equal, 1 = all in one output).</p></section>
  <div class="grid2 mt-6">${figCard('bf-heat', 'Spearman correlation between indicators', 'Spearman ρ, pairwise complete observations.', { h: 520 })}
  <section class="panel"><div class="flex justify-between items-baseline flex-wrap gap-2"><h3 class="h3">Strongest associations</h3><button class="btn-o" id="pCsv">Download all pairs</button></div><div class="overflow-auto mt-3" style="max-height:470px"><table class="tbl"><thead><tr><th>Indicator A</th><th>Indicator B</th><th>ρ</th><th>n</th><th>p (approx.)</th></tr></thead><tbody>${pairs.slice(0, 40).map(p => `<tr><td>${esc(COL_LABEL[p.a])}</td><td>${esc(COL_LABEL[p.b])}</td><td><b>${p.rho.toFixed(3)}</b></td><td>${p.n}</td><td>${p.p === null ? '–' : p.p < 0.001 ? '< 0.001' : p.p.toFixed(3)}</td></tr>`).join('')}</tbody></table></div><p class="muted text-xs mt-2">p-values use a t approximation and are indicative; correct for multiple comparisons before reporting.</p></section></div>`;
  figHeat(R);
  $('#dCsv').onclick = () => download(`descriptives_${stamp()}.csv`, toCSVrows(D), 'text/csv');
  $('#pCsv').onclick = () => download(`spearman_pairs_${stamp()}.csv`, toCSVrows(pairs.map(p => ({ indicator_a: COL_LABEL[p.a], indicator_b: COL_LABEL[p.b], rho: +p.rho.toFixed(4), n: p.n, p_approx: p.p }))), 'text/csv');
}
function tabTable(R) {
  const B = SP.batch; const cols = VIEWS[B.view]; const q = B.filter.toLowerCase();
  let rows = q ? R.filter(r => Object.values(r).join(' ').toLowerCase().includes(q)) : R;
  rows = [...rows].sort((a, b) => { const x = a[B.sort.k], y = b[B.sort.k]; if (x === null || x === undefined || x === '') return 1; if (y === null || y === undefined || y === '') return -1; return (x > y ? 1 : x < y ? -1 : 0) * B.sort.dir; });
  const per = 100, pages = Math.max(1, Math.ceil(rows.length / per)); B.page = Math.min(B.page, pages - 1); const slice = rows.slice(B.page * per, (B.page + 1) * per);
  $('#btab').innerHTML = `<div class="flex flex-wrap gap-3 items-center mb-3">
    <select id="tView" class="field" style="width:auto">${[['core', 'Key indicators'], ['biblio', 'Bibliographic'], ['cites', 'Dimensions citations'], ['attention', 'Altmetric: all 23 sources'], ['journal', 'Altmetric journal context'], ['readers', 'Mendeley and X demographics']].map(([k, l]) => `<option value="${k}" ${B.view === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <input id="tFilter" class="field" style="width:260px" placeholder="Filter rows" value="${esc(B.filter)}" aria-label="Filter rows">
    <span class="muted text-sm">${fmt(rows.length)} rows · page ${B.page + 1} of ${pages}</span>
    <span class="ml-auto flex gap-2"><button class="btn-o" id="tPrev" ${B.page ? '' : 'disabled'}>Previous</button><button class="btn-o" id="tNext" ${B.page < pages - 1 ? '' : 'disabled'}>Next</button></span></div>
  <div class="panel" style="padding:0"><div class="overflow-auto" style="max-height:640px"><table class="tbl"><thead><tr>${cols.map(c => `<th data-sort="${c}">${esc(COL_LABEL[c])}${B.sort.k === c ? (B.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</th>`).join('')}</tr></thead><tbody>
  ${slice.map(r => `<tr>${cols.map(c => { const v = r[c]; if (c === 'doi') return `<td class="mono" style="font-size:11.5px"><button class="lnk" data-open="${esc(v)}">${esc(v)}</button></td>`; if (c === 'title') return `<td style="min-width:280px">${esc(v)}</td>`; if (c === 'altmetric') return `<td><b>${fmt(v)}</b></td>`; return `<td>${isNum(v) ? fmt(v) : esc(v === '' || v === null || v === undefined ? '–' : String(v).slice(0, 120))}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table></div></div>`;
  $('#tView').onchange = e => { B.view = e.target.value; tabTable(R); };
  $('#tFilter').oninput = e => { B.filter = e.target.value; B.page = 0; clearTimeout(tabTable._t); tabTable._t = setTimeout(() => { tabTable(R); const f = $('#tFilter'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }, 300); };
  $('#tPrev').onclick = () => { B.page--; tabTable(R); }; $('#tNext').onclick = () => { B.page++; tabTable(R); };
  $$('[data-sort]').forEach(th => th.onclick = () => { const k = th.dataset.sort; B.sort = { k, dir: B.sort.k === k ? -B.sort.dir : -1 }; tabTable(R); });
  bindOpen();
}
function tabCoverage(R, results) {
  const c = coverage(results); const fails = results.flatMap(r => Object.entries(r.status).filter(([, v]) => isFailure(v)).map(([k, v]) => ({ DOI: r.doi, Source: SRC[k]?.name || k, Status: v })));
  $('#btab').innerHTML = `<div class="grid2">${figCard('bf-cov', 'Provider coverage', 'Share of outputs for which each provider returned a record.', { h: 330 })}
  <section class="panel"><h3 class="h3 mb-2">Coverage by provider</h3><div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Provider</th><th>Queried</th><th>Returned</th><th>Not indexed</th><th>Failed</th><th>Coverage</th></tr></thead><tbody>${c.map(x => `<tr><td>${esc(x.Source)}</td><td>${fmt(x.Queried)}</td><td>${fmt(x.Returned)}</td><td>${fmt(x['Not indexed'])}</td><td>${x.Errors ? `<span class="tag warn">${fmt(x.Errors)}</span>` : '0'}</td><td><b>${x['Coverage %']}%</b></td></tr>`).join('')}</tbody></table></div></section></div>
  <section class="panel mt-6"><div class="flex justify-between items-baseline flex-wrap gap-2"><h3 class="h3">Failed requests <span class="muted">(${fmt(fails.length)})</span></h3>${fails.length ? '<button class="btn-o" id="fCsv">Download log</button>' : ''}</div>${fails.length ? `<div class="overflow-auto mt-3" style="max-height:340px"><table class="tbl"><thead><tr><th>DOI</th><th>Provider</th><th>Status</th></tr></thead><tbody>${fails.slice(0, 300).map(f => `<tr><td class="mono" style="font-size:11.5px">${esc(f.DOI)}</td><td>${esc(f.Source)}</td><td>${esc(f.Status)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted text-sm mt-2">Every request either returned a record or was answered "not indexed" by the provider.</p>'}</section>`;
  figCov(results); $('#fCsv') && ($('#fCsv').onclick = () => download(`retrieval_failures_${stamp()}.csv`, toCSVrows(fails), 'text/csv'));
}
function tabExport(R, results) {
  const fmts = XF_FORMATS.map(([f, l]) => `<button class="btn-o" data-xfall="${f}">${esc(l)}</button>`).join('');
  $('#btab').innerHTML = `<section class="panel mb-6"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Everything at once</h3><button class="btn" id="xZip">All formats (ZIP)</button></div><p class="text-sm muted mt-1">One ZIP with the indicator table in Excel, CSV, TSV, OpenDocument, JSON, JSON Lines, HTML and Markdown, the tidy long table, all 23 Altmetric source counts, Altmetric journal context, references as RIS and BibTeX, and the raw provider responses.</p></section>
  <div class="cols3">
    <section class="panel"><h3 class="h3">Excel workbook</h3><p class="text-sm muted mt-1">For several DOIs the first sheet is Individual_scores (one row per DOI with all 23 Altmetric sources, total row last) and the set summary comes after the totals. Summary with methods text, indicators (with the unrounded and the rounded Altmetric Attention Score), per-DOI profiles with every single-DOI parameter, the same table with a total row, totals across all DOIs, tidy long format, descriptives, Spearman matrix and pairs, provider coverage, authors, Altmetric journal context, retrieval log, data dictionary, API sources and all 23 Altmetric source counts per output.</p><button class="btn mt-3" id="xFull">Download .xlsx</button></section>
    <section class="panel"><h3 class="h3">Indicator table in any format</h3><p class="text-sm muted mt-1">One row per output, every column (Dimensions and Altmetric indicators with metadata).</p><div class="flex flex-wrap gap-2 mt-3">${fmts}</div></section>
    <section class="panel"><h3 class="h3">Analysis-ready and reference files</h3><p class="text-sm muted mt-1">Tidy long format (output × indicator × source) for R or Python; authors; references for Zotero, Mendeley or EndNote.</p><div class="flex flex-wrap gap-2 mt-3"><button class="btn-o" id="xWide">Wide CSV</button><button class="btn-o" id="xLong">Tidy CSV</button><button class="btn-o" id="xLongX">Tidy Excel</button><button class="btn-o" id="xAuth">Authors CSV</button><button class="btn-o" id="xRis">RIS</button><button class="btn-o" id="xBib">BibTeX</button></div></section>
  </div>
  <section class="panel mt-6"><h3 class="h3">Altmetric Explorer-style extraction and X demographics</h3><p class="text-sm muted mt-1">One row per DOI with exactly the 52 columns of an Altmetric Explorer export, with Explorer's headings and order (Attention Score, title, journal, ISSNs, output type, funders, grants, publication date, identifiers, mentions by source, Mendeley readers, Dimensions citations, details-page and badge URLs, publisher), and a total row for all DOIs at the end of the Excel sheet; counts are numbers and the date is a real date. The Attention Score is unrounded; the rounded score and the SoMeMetric additions are on a separate sheet. Subscription-only columns (Departments, OA, FoR, SDG, GRID, NCT, PubMedCentral ID, ADS, RePEc, SSRN, URN) are left blank unless you upload your own Explorer export on this page, in which case they are carried over from it. A notes sheet explains every column. The X file gives X users by country (with ISO code), UN world region, subregion and type, per output and for the whole set, with the country size analysis.</p><div class="flex flex-wrap gap-2 mt-3"><button class="btn-o" id="xExpX">Explorer-style Excel</button><button class="btn-o" id="xExpC">Explorer-style CSV</button><button class="btn-o" id="xDemX">X demographics Excel</button><button class="btn-o" id="xDemC">X users by country CSV</button><button class="btn-o" id="xRegC">X users by region CSV</button><button class="btn-o" id="xSizeAllX">Country size analysis Excel</button><button class="btn-o" id="xSizeAllC">Country size analysis CSV</button></div><p class="text-sm muted mt-2">The country size files set X users and Mendeley readers with a known country against each country's population and internet users (World Bank WDI): per million people, per million internet users and a relative attention index, per output and for the whole set.</p></section>
  <section class="panel mt-6"><h3 class="h3">Reproducibility</h3><p class="text-sm muted mt-1">Raw provider responses as JSON, and a session file that can be reloaded into the workbench later without re-querying.</p><div class="flex flex-wrap gap-2 mt-3"><button class="btn-o" id="xJson">Raw JSON</button><button class="btn-o" id="xSess">Save session</button></div></section>
  <section class="panel mt-6"><h3 class="h3">Load into R or Python</h3><pre class="json mt-3">## R
library(readr)
d &lt;- read_csv("somemetric_batch_${stamp()}.csv")
cor.test(d$\`Citations: Dimensions\`, d$\`Altmetric Attention Score (altmetric.com)\`, method = "spearman")

## Python
import pandas as pd
d = pd.read_excel("somemetric_batch_${stamp()}.xlsx", sheet_name="Indicators")
d[["Citations: Dimensions", "Altmetric Attention Score (altmetric.com)"]].corr(method="spearman")</pre></section>`;
  const n = `somemetric_batch_${stamp()}`;
  const dimDates = async () => { const n = (results || []).filter(r => r && r.m && r.dimBadge === undefined).length; if (n) { toast(`Reading Dimensions publication dates for ${fmt(n)} outputs…`); await dimBadgeFetch(results); } };
  $('#xFull').onclick = async () => { await dimDates(); toast('Building workbook…'); setTimeout(() => buildWorkbook(results, (SP.batch.owner && SP.batch.owner !== 'batch' ? SP.batch.owner + '_' : '') + n + '.xlsx', SP.batch.extraSheets ? SP.batch.extraSheets() : []), 50); };
  $('#xWide').onclick = () => download(n + '.csv', toCSVrows(labelled(R)), 'text/csv');
  $('#xLong').onclick = () => download(`somemetric_tidy_${stamp()}.csv`, toCSVrows(tidy(R)), 'text/csv');
  $('#xLongX').onclick = () => longOk(R) ? xfDownload(tidy(R), `somemetric_tidy_${stamp()}`, 'xlsx', 'Tidy_long') : toast(`The tidy long table for ${fmt(R.length)} DOIs is too large for an Excel file in the browser; use Tidy long (CSV)`);
  $('#xRis').onclick = () => download(`somemetric_references_${stamp()}.ris`, toRIS(results), 'application/x-research-info-systems');
  $('#xBib').onclick = () => download(`somemetric_references_${stamp()}.bib`, toBibTeX(results), 'application/x-bibtex');
  $('#xZip').onclick = async () => { await dimDates(); xfBulkZip(results, n); };
  $('#xExpX').onclick = async () => { if (!window.XLSX) return toast('Excel library is still loading; try again in a moment'); await dimDates(); const wb = explorerBook(results, XLSX.utils.book_new()); XLSX.writeFile(wb, `somemetric_explorer_format_${stamp()}.xlsx`); };
  $('#xExpC').onclick = async () => { await dimDates(); download(`somemetric_explorer_format_${stamp()}.csv`, toCSVrows(explorerRows(results)), 'text/csv'); };
  $('#xDemX').onclick = () => { if (!xCountryRows(results).length) return toast('No X demographics in this set. Tick the Altmetric context and demographics source (needs the relay) and run the list again.'); xDemoWorkbook(results, `somemetric_x_demographics_${stamp()}.xlsx`); };
  $('#xDemC').onclick = () => { const r = xCountryRows(results); if (!r.length) return toast('No X demographics in this set'); download(`somemetric_x_countries_${stamp()}.csv`, toCSVrows(r), 'text/csv'); };
  $('#xSizeAllX').onclick = () => { const rr = sizeRows(results); if (!rr.length) return toast('No country-level X or Mendeley demographics in this set. Tick the Altmetric context and demographics source (needs the relay) and run the list again.'); const parts = []; for (const [k, u] of [['x', 'X users'], ['mendeley', 'Mendeley readers']]) { const A = xAggregate(results, k); const S = countrySize(A.countries); if (S.known) parts.push({ label: u, g: A, S }); } if (!parts.length) return toast('No country is known'); const n = `somemetric_country_size_${stamp()}.xlsx`; sizeWorkbookWith(parts, n, rr); };
  $('#xSizeAllC').onclick = () => { const rr = sizeRows(results); if (!rr.length) return toast('No country-level X or Mendeley demographics in this set'); download(`somemetric_country_size_${stamp()}.csv`, toCSVrows(rr), 'text/csv'); };
  $('#xRegC').onclick = () => { const r = xRegionRows(results); if (!r.length) return toast('No X demographics in this set'); download(`somemetric_x_regions_${stamp()}.csv`, toCSVrows(r), 'text/csv'); };
  $$('[data-xfall]').forEach(b => b.onclick = () => xfDownload(labelled(R), n, b.dataset.xfall, 'Indicators'));
  $('#xAuth').onclick = () => download(`somemetric_authors_${stamp()}.csv`, toCSVrows(authorRows(results)), 'text/csv');
  $('#xJson').onclick = () => download(n + '_raw.json', JSON.stringify(results, null, 1), 'application/json');
  $('#xSess').onclick = () => download(`somemetric_session_${stamp()}.json`, JSON.stringify({ app: 'SoMeMetric', version: SP_VERSION, savedAt: new Date().toISOString(), results: results.map(r => ({ ...r, m: undefined })) }), 'application/json');
}

/* ================= DISCOVER ================= */
let discItems = [];
const PH = { orcid: 'e.g. 0000-0002-1825-0097' };
$('#discMode').addEventListener('change', e => { $('#discQ').placeholder = PH[e.target.value] || PH.orcid; });
$('#discForm').addEventListener('submit', async e => {
  e.preventDefault(); const q = $('#discQ').value.trim(); if (!q) return;
  $('#discOut').innerHTML = '<div class="empty"><span class="spin"></span> Searching…</div>'; $('#discSend').classList.add('hidden'); $('#discCsv').classList.add('hidden');
  try { discItems = await orcidWorks(q); renderDisc(); }
  catch (err) { $('#discOut').innerHTML = `<div class="empty">Search failed: ${esc(err.message)}. Check the ORCID iD and try again.</div>`; }
});
async function orcidWorks(id) {
  id = (id.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i) || [])[0]; if (!id) throw new Error('Invalid ORCID iD');
  const from = +($('#discFrom')?.value) || 0, to = +($('#discTo')?.value) || 9999;
  const j = await getJSON(`https://pub.orcid.org/v3.0/${id}/works`, { headers: { Accept: 'application/json' } });
  let nm = id; try { const p = await getJSON(`https://pub.orcid.org/v3.0/${id}/person`, { headers: { Accept: 'application/json' } }); nm = [p.name?.['given-names']?.value, p.name?.['family-name']?.value].filter(Boolean).join(' ') || id; } catch { }
  const out = []; let undated = 0; (j.group || []).forEach(g => { const ws = g['work-summary']?.[0]; const ids = (g['external-ids']?.['external-id'] || []).concat(ws?.['external-ids']?.['external-id'] || []); const d = ids.find(x => x['external-id-type'] === 'doi'); const y = +ws?.['publication-date']?.year?.value || ''; if (y ? (y < from || y > to) : (from > 0 || to < 9999)) { if (!y) undated++; return; } out.push({ doi: d ? cleanDoi(d['external-id-value']) : '', title: ws?.title?.title?.value || '', journal: ws?.['journal-title']?.value || '', year: y, authors: nm, cites: null, type: ws?.type || '' }); });
  const nd = new Set(out.filter(x => x.doi).map(x => x.doi.toLowerCase())).size; const nw = out.filter(x => x.doi).length;
  $('#discInfo').textContent = `${out.length} works on the ORCID record of ${nm}; ${nd} distinct DOIs${nw > nd ? ` (${nw - nd} DOIs listed twice on the record)` : ''}${undated ? `; ${undated} works without a publication year left out of the window` : ''}`; return out;
}
function renderDisc() {
  if (!discItems.length) { $('#discOut').innerHTML = '<div class="empty">No records found.</div>'; return; }
  $('#discSend').classList.remove('hidden'); $('#discCsv').classList.remove('hidden');
  $('#discOut').innerHTML = `<div class="panel" style="padding:0"><div class="overflow-auto" style="max-height:640px"><table class="tbl"><thead><tr><th><input type="checkbox" id="discAll" checked aria-label="Select all"></th><th>Year</th><th>Title</th><th>Authors</th><th>Source</th><th>Work type</th><th>DOI</th></tr></thead><tbody>${discItems.map((x, i) => `<tr><td><input type="checkbox" class="discChk" data-i="${i}" ${x.doi ? 'checked' : 'disabled'} aria-label="Select record"></td><td>${esc(x.year)}</td><td style="min-width:300px">${esc(x.title)}</td><td>${esc(x.authors)}</td><td><i>${esc(x.journal)}</i></td><td>${esc(x.type)}</td><td class="mono" style="font-size:11.5px">${x.doi ? `<button class="lnk" data-prof="${esc(x.doi)}">${esc(x.doi)}</button>` : '<span class="tag">no DOI</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
  $('#discAll').onchange = e => $$('.discChk:not(:disabled)').forEach(c => c.checked = e.target.checked);
  $$('[data-prof]').forEach(b => b.onclick = () => runSingle(b.dataset.prof));
}
$('#discSend').onclick = () => { const d = [...new Set($$('.discChk:checked').map(c => discItems[+c.dataset.i].doi).filter(Boolean).map(x => x.toLowerCase()))]; $('#batchInput').value = d.join('\n'); countDois(); go('batch'); runBatch(d.slice(0, MAX_RUN)); };
$('#discCsv').onclick = () => download(`orcid_works_${stamp()}.csv`, toCSVrows(discItems.map(({ cites, ...r }) => r)), 'text/csv');

/* ================= COMPARE ================= */
$('#cmpRun').onclick = async () => {
  const dois = extractDois($('#cmpInput').value).slice(0, 6); if (dois.length < 2) return toast('Enter at least two DOIs');
  $('#cmpOut').innerHTML = '<div class="empty mt-6"><span class="spin"></span> Retrieving profiles…</div>';
  const rs = await Promise.all(dois.map(d => analyseDoi(d))); const fr = rs.map(flatRow); const P = pal();
  const axes = [['Citations', r => bestCites(r)], ['FCR', r => r.fcr], ['Recent citations', r => r.recent], ['Altmetric', r => r.altmetric], ['X', r => r.altX], ['News', r => r.altNews], ['Blogs', r => r.altBlogs], ['Policy', r => r.altPolicy], ['Wikipedia', r => r.altWiki], ['Mendeley', r => r.altMendeley]];
  const rowsT = COLS.filter(c => !['doi', 'fetchedAt', 'abstract'].includes(c[0]));
  $('#cmpOut').innerHTML = `<div class="grid2 mt-6">${figCard('cf-radar', 'Impact profiles (log scale)', 'Each axis shows log10(value + 1).', { h: 420 })}
  <section class="panel" style="padding:0"><div class="overflow-auto" style="max-height:500px"><table class="tbl"><thead><tr><th>Indicator</th>${fr.map((r, i) => `<th style="color:${P[i]}">${esc(r.firstAuthor.split(' ').slice(-1)[0] || r.doi)} ${esc(r.year)}</th>`).join('')}</tr></thead><tbody>${rowsT.map(c => `<tr><td><b>${esc(c[1])}</b></td>${fr.map(f => `<td>${isNum(f[c[0]]) ? fmt(f[c[0]]) : esc(String(f[c[0]] ?? '–').slice(0, 90) || '–')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section></div>
  <button class="btn mt-4" id="cmpX">Export comparison (Excel)</button>`;
  registerFigure('cf-radar', { title: 'Impact profiles (log scale)', file: 'fig_compare_radar', hIn: 5.6, build: () => ({ type: 'radar', data: { labels: axes.map(a => a[0]), datasets: fr.map((r, i) => ({ label: `${r.firstAuthor.split(' ').slice(-1)[0] || ''} (${r.year || 'n.d.'}) ${(r.title || r.doi).slice(0, 38)}`, data: axes.map(a => +Math.log10((a[1](r) || 0) + 1).toFixed(3)), borderColor: P[i], backgroundColor: P[i] + '22', pointBackgroundColor: P[i], borderWidth: 2 })) }, options: baseOpts({ plugins: { legend: { position: 'bottom', labels: { font: { size: 10, family: FIG_FONT } } } }, scales: { r: { beginAtZero: true, ticks: { display: false }, pointLabels: { font: { family: FIG_FONT, size: 12 } } } } }) }), data: () => fr.map(r => Object.assign({ doi: r.doi }, Object.fromEntries(axes.map(a => [a[0], a[1](r)])))) });
  $('#cmpX').onclick = () => buildWorkbook(rs, `somemetric_compare_${stamp()}.xlsx`);
};

/* ================= WATCHLIST ================= */
const WKEY = 'sp_watch_v2';
const wGet = () => { try { return JSON.parse(LS.get(WKEY) || '{}'); } catch { return {}; } };
const wSet = o => LS.set(WKEY, JSON.stringify(o));
function snap(r) { const f = flatRow(r); return { t: r.fetchedAt, title: f.title, year: f.year, dimensions: f.dimensions, recent: f.recent, fcr: f.fcr, altmetric: f.altmetric, x: f.altX, news: f.altNews, blogs: f.altBlogs, policy: f.altPolicy, mendeley: f.altMendeley }; }
function watchAdd(doi, r) { const w = wGet(); w[doi] = w[doi] || []; if (r) w[doi].push(snap(r)); wSet(w); renderWatch(); }
$('#watchAddBtn').onclick = async () => { const d = cleanDoi($('#watchAdd').value); if (!d) return toast('That does not look like a DOI'); toast('Retrieving ' + d); const r = await analyseDoi(d, { skip: ['altctx'] }); watchAdd(d, r); $('#watchAdd').value = ''; };
async function watchRefresh() {
  const ds = Object.keys(wGet()); if (!ds.length) return toast('The watchlist is empty');
  $('#watchRefresh').disabled = true; toast(`Refreshing ${ds.length} outputs…`);
  let i = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (i < ds.length) { const d = ds[i++]; const r = await analyseDoi(d, { skip: ['altctx'] }); const cur = wGet(); (cur[d] = cur[d] || []).push(snap(r)); if (cur[d].length > 500) cur[d] = cur[d].slice(-500); wSet(cur); } }));
  $('#watchRefresh').disabled = false; renderWatch(); toast('Watchlist refreshed');
}
$('#watchRefresh').onclick = watchRefresh;
let autoT = null; $('#watchAuto').onchange = e => { clearInterval(autoT); if (e.target.checked) { autoT = setInterval(watchRefresh, 15 * 60 * 1000); toast('Automatic refresh on while this tab stays open'); } };
$('#watchExport').onclick = () => { const w = wGet(); const rows = []; Object.entries(w).forEach(([d, s]) => s.forEach(x => rows.push({ DOI: d, 'Retrieved (UTC)': x.t, Title: x.title, Year: x.year, 'Citations: Dimensions': x.dimensions, 'Recent citations: Dimensions': x.recent ?? '', FCR: x.fcr, 'Altmetric Attention Score': x.altmetric, 'X users (Altmetric)': x.x ?? '', 'News outlets (Altmetric)': x.news, 'Blogs (Altmetric)': x.blogs, 'Policy sources (Altmetric)': x.policy, 'Mendeley readers (Altmetric)': x.mendeley }))); if (!rows.length) return toast('Nothing to export yet'); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Snapshots'); XLSX.writeFile(wb, `somemetric_watchlist_${stamp()}.xlsx`); };
function renderWatch() {
  const w = wGet(); const ds = Object.keys(w);
  if (!ds.length) { $('#watchOut').innerHTML = '<div class="empty mt-6">Nothing tracked yet. Add a DOI above, or use "Track" on any output profile.</div>'; return; }
  const delta = (a, b) => { if (!isNum(a) || !isNum(b)) return ''; const d = a - b; return d ? ` <span style="color:${d > 0 ? 'var(--ok)' : 'var(--bad)'};font-size:11px;font-weight:700">${d > 0 ? '+' : ''}${fmt(Math.round(d * 100) / 100)}</span>` : ''; };
  const sid = d => 'sp' + Array.from(d).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  $('#watchOut').innerHTML = `<div class="panel mt-6" style="padding:0"><div class="overflow-x-auto"><table class="tbl"><thead><tr><th>Output</th><th>Snapshots</th><th>Last refresh</th><th>Citations</th><th>FCR</th><th>Altmetric</th><th>X</th><th>News</th><th>Policy</th><th>Mendeley</th><th>Citation trend</th><th></th></tr></thead><tbody>${ds.map(d => { const s = w[d]; const l = s[s.length - 1] || {}, p = s.length > 1 ? s[s.length - 2] : {}; return `<tr><td style="min-width:260px"><button class="lnk text-left" data-wopen="${esc(d)}">${esc(l.title || d)}</button><div class="mono muted" style="font-size:11px">${esc(d)}</div></td><td>${s.length}</td><td>${l.t ? new Date(l.t).toLocaleString('en-GB') : '–'}</td><td>${fmt(l.dimensions)}${delta(l.dimensions, p.dimensions)}</td><td>${fmt(l.fcr)}${delta(l.fcr, p.fcr)}</td><td><b>${fmt(l.altmetric)}</b>${delta(l.altmetric, p.altmetric)}</td><td>${fmt(l.x)}${delta(l.x, p.x)}</td><td>${fmt(l.news)}${delta(l.news, p.news)}</td><td>${fmt(l.policy)}${delta(l.policy, p.policy)}</td><td>${fmt(l.mendeley)}${delta(l.mendeley, p.mendeley)}</td><td style="width:130px"><div style="height:34px;max-height:34px;position:relative"><canvas id="${sid(d)}"></canvas></div></td><td><button class="lnk text-xs" data-wdel="${esc(d)}">remove</button></td></tr>`; }).join('')}</tbody></table></div></div>`;
  ds.forEach(d => { const s = w[d]; registerFigure(sid(d), { build: () => ({ type: 'line', data: { labels: s.map(x => x.t), datasets: [{ data: s.map(x => x.dimensions ?? 0), borderColor: pal()[0], pointRadius: s.length < 3 ? 2 : 0, tension: .3, borderWidth: 1.6 }] }, options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } } } }) }); });
  $$('[data-wdel]').forEach(b => b.onclick = () => { const o = wGet(); delete o[b.dataset.wdel]; wSet(o); renderWatch(); });
  $$('[data-wopen]').forEach(b => b.onclick = () => runSingle(b.dataset.wopen));
}

/* ================= API CONSOLE ================= */
$('#conSrc').innerHTML = SOURCES.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
let conLang = 'curl';
async function runConsole() {
  const id = $('#conSrc').value, d = cleanDoi($('#conDoi').value); if (!d) return toast('Enter a DOI');
  if (id === 'altbadge') return runConsoleBadge(d);
  if (id === 'altctx') return runConsoleCtx(d);
  const url = sourceUrl(id, d); const hdr = id === 'orcid' ? { Accept: 'application/json' } : {};
  const snippets = {
    curl: `curl -s "${url}"`,
    python: `import requests\nr = requests.get("${url}", timeout=30)\nr.raise_for_status()\ndata = r.json()\nprint(data)`,
    r: `library(httr2)\nresp <- request("${url}") |> req_perform()\ndata <- resp_body_json(resp)\nstr(data, max.level = 1)`
  };
  $('#conOut').innerHTML = `<p class="lbl">Request</p><p class="mono text-xs break-all"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></p>
  <div class="codetabs flex gap-2 mt-3">${['curl', 'python', 'r'].map(l => `<button data-lang="${l}" class="${conLang === l ? 'active' : ''}">${l === 'r' ? 'R' : l === 'python' ? 'Python' : 'curl'}</button>`).join('')}<button id="conCopy" class="ml-auto">Copy code</button></div>
  <pre class="json mt-2" id="conCode">${esc(snippets[conLang])}</pre>
  <p class="lbl mt-4">Response <span id="conMeta" class="muted"></span></p><pre class="json" id="conJson"><span class="spin"></span></pre>`;
  $$('[data-lang]').forEach(b => b.onclick = () => { conLang = b.dataset.lang; $$('[data-lang]').forEach(x => x.classList.toggle('active', x === b)); $('#conCode').textContent = snippets[conLang]; });
  $('#conCopy').onclick = () => { copyText(snippets[conLang], 'Code copied'); };
  const t0 = performance.now();
  try { const j = await getJSON(url, { headers: hdr }, 30000, 2); let txt = JSON.stringify(j, null, 2); const big = txt.length > 200000; if (big) txt = txt.slice(0, 200000) + '\n… (truncated for display)'; $('#conJson').textContent = txt; $('#conMeta').textContent = `· ${Math.round(performance.now() - t0)} ms · ${fmt(JSON.stringify(j).length)} characters`; }
  catch (e) { $('#conJson').textContent = `Request failed: ${e.message}`; }
}
async function runConsoleBadge(d) {
  const code = `<script type="text/javascript" src="https://embed.altmetric.com/assets/embed.js"></script>\n<div class="altmetric-embed" data-badge-type="donut" data-doi="${d}"></div>`;
  $('#conOut').innerHTML = `<p class="lbl">Altmetric badge</p><p class="text-sm">The free badge is embedded for the DOI and the data Altmetric attaches to it are shown below. Compare with the <a href="https://www.altmetric.com/details/doi/${esc(d)}" target="_blank" rel="noopener">altmetric.com details page</a>.</p>
  <div class="codetabs flex gap-2 mt-3"><button class="active">HTML</button><button id="conCopy" class="ml-auto">Copy code</button></div><pre class="json mt-2">${esc(code)}</pre>
  <div class="mt-3" id="conBadge"></div><p class="lbl mt-4">Response <span id="conMeta" class="muted"></span></p><pre class="json" id="conJson"><span class="spin"></span></pre>`;
  $('#conCopy').onclick = () => copyText(code, 'Code copied');
  const t0 = performance.now();
  try { const j = await altBadge(d, { el: $('#conBadge').appendChild(document.createElement('div')) }); $('#conJson').textContent = JSON.stringify(j, null, 2); $('#conMeta').textContent = `· ${Math.round(performance.now() - t0)} ms`; }
  catch (e) { $('#conJson').textContent = `Request failed: ${e.message}`; }
}
async function runConsoleCtx(d) {
  const base = relayBase(); const url = base ? `${base}/altmetric/details?doi=${enc(d)}` : '';
  $('#conOut').innerHTML = `<p class="lbl">Altmetric Attention Score in Context</p><p class="text-sm">Read from the public <a href="https://www.altmetric.com/details/doi/${esc(d)}" target="_blank" rel="noopener">altmetric.com details page</a> through your relay${url ? ` (<span class="mono text-xs">${esc(url)}</span>)` : ''} and parsed in the browser.</p><p class="lbl mt-4">Parsed result <span id="conMeta" class="muted"></span></p><pre class="json" id="conJson"><span class="spin"></span></pre>`;
  const t0 = performance.now();
  try { const j = await altContext(d); $('#conJson').textContent = JSON.stringify(j, null, 2); $('#conMeta').textContent = `· ${Math.round(performance.now() - t0)} ms`; }
  catch (e) { $('#conJson').textContent = `Request failed: ${e.message}`; }
}
$('#conRun').onclick = runConsole;
function renderApis(status = {}) {
  $('#apiTable').innerHTML = `<table class="tbl"><thead><tr><th>Provider</th><th>Group</th><th>Contributes</th><th>Key</th><th>Limits</th><th>Status</th></tr></thead><tbody>${SOURCES.map(s => { const st = status[s.id]; return `<tr><td style="white-space:nowrap"><a href="${esc(s.docs)}" target="_blank" rel="noopener"><b>${esc(s.name)}</b></a><div class="mono muted" style="font-size:10.5px;max-width:280px;white-space:normal;word-break:break-all">${esc(s.ep)}</div></td><td>${esc(s.group)}</td><td style="min-width:260px">${esc(s.gives)}</td><td>${esc(s.key)}</td><td>${esc(s.limit)}</td><td style="white-space:nowrap">${st ? `<span class="tag ${st.ok ? 'ok' : st.na ? '' : 'warn'}">${st.ok ? 'Online' : esc(st.msg)}</span> <span class="muted text-xs">${Math.round(st.ms)} ms</span>` : '<span class="muted text-xs">not tested</span>'}</td></tr>`; }).join('')}</tbody></table>`;
}
$('#apiTest').onclick = async () => { const st = {}; renderApis(st); await Promise.all(SOURCES.map(async s => { const t0 = performance.now(); try { if (s.id === 'altctx' && !relayBase()) throw httpErr('No relay configured', 'nokey'); await fetchers[s.id](s.id === 'datacite' ? '10.5281/zenodo.3509134' : '10.1038/s41586-020-2649-2'); st[s.id] = { ok: true, ms: performance.now() - t0 }; } catch (e) { st[s.id] = { ok: false, na: e.code === 'nokey', msg: statusOf(e), ms: performance.now() - t0 }; } renderApis(st); })); toast('Provider test complete'); };

/* ================= METHOD & SETTINGS ================= */
$('#setPal').innerHTML = Object.entries(PALETTES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
$('#setEmail').value = cfg.email; $('#setAlt').value = cfg.alt; if ($('#setDimKey')) { $('#setDimKey').value = LS.get('sp_dimkey') || ''; $('#setDimProxy').value = LS.get('sp_dimproxy') || ''; } $('#setPal').value = cfg.palette; $('#setDpi').value = String(cfg.dpi);
$('#setSave').onclick = () => { LS.set('sp_email', $('#setEmail').value.trim()); LS.set('sp_alt', $('#setAlt').value.trim()); if ($('#setDimKey')) { LS.set('sp_dimkey', $('#setDimKey').value.trim()); LS.set('sp_dimproxy', $('#setDimProxy').value.trim().replace(/\/+$/, '')); window.dsResetToken && window.dsResetToken(); window.dsAccess && window.dsAccess(); } LS.set('sp_pal', $('#setPal').value); LS.set('sp_dpi', $('#setDpi').value); const ab = $('[data-src=altmetric]'); if (ab) ab.disabled = !cfg.alt; const cb = $('[data-src=altctx]'); if (cb) cb.disabled = !relayBase(); toast('Settings saved in this browser'); };
$('#dictTable').innerHTML = `<table class="tbl"><thead><tr><th>Column</th><th>Field</th><th>Description</th><th>Provider</th></tr></thead><tbody>${COLS.map(c => `<tr><td><b>${esc(c[1])}</b></td><td class="mono" style="font-size:11.5px">${esc(c[0])}</td><td>${esc(c[2])}</td><td>${esc(c[3])}</td></tr>`).join('')}</tbody></table>`;

/* ================= init ================= */
renderApis(); renderWatch(); ['sp_w', 'sp_s2', 'sp_gh'].forEach(k => LS.del(k));
window.addEventListener('load', () => { const m = location.hash.match(/doi=(.+)$/); if (m) runSingle(decodeURIComponent(m[1])); });
/* a shared #doi= link pasted into a tab that already has SoMeMetric open changes only the hash */
window.addEventListener('hashchange', () => { const m = location.hash.match(/doi=(.+)$/); if (!m) return; let d; try { d = decodeURIComponent(m[1]); } catch { d = m[1]; } d = cleanDoi(d); if (d && d !== ($('#doiInput')?.value || '').toLowerCase()) runSingle(d); });

/* Dimensions Analytics API connection test */
if ($('#setDimTest')) $('#setDimTest').onclick = async () => {
  const m = $('#setDimMsg'); LS.set('sp_dimkey', $('#setDimKey').value.trim()); LS.set('sp_dimproxy', $('#setDimProxy').value.trim().replace(/\/+$/, '')); { const cb = $('[data-src=altctx]'); if (cb) cb.disabled = !relayBase(); } window.dsResetToken && window.dsResetToken();
  if (!LS.get('sp_dimproxy') && !LS.get('sp_dimkey')) { m.textContent = 'Enter a relay URL, a key, or both'; return; }
  m.textContent = 'Connecting to Dimensions…';
  try { const n = await window.dsTest(); m.innerHTML = `<span class="tag ok">Connected</span> Dimensions answered; ${fmt(n)} publications match a test query.`; }
  catch (e) { m.innerHTML = `<span class="tag bad">Not connected</span> ${esc(e.message)}`; }
  window.dsAccess && window.dsAccess();
};
