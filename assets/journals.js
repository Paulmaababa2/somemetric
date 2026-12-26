/* SoMeMetric: several journals at once (journal-level comparison and article-sample analysis),
   plus the Refresh and Clear data controls in the top bar. */
(function () {
  'use strict';
  const MAX_J = 60, MAX_DOIS = 5000;
  const LIS = window.SP_LIS_JOURNALS || [];
  const S = { list: [], quick: [], map: {}, from: 0, to: 0, per: 0 };
  const issnOf = s => { const m = String(s).match(ISSN_RE); return m ? `${m[1]}-${m[2].toUpperCase()}` : ''; };
  const pctTxt = v => isNum(v) ? fmtPct(v) : '–';

  /* ---------- mode switch on the Journal metrics page ---------- */
  function mode(m) {
    $$('[data-jm]').forEach(b => { const on = b.dataset.jm === m; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
    $('#jnSingle').classList.toggle('hidden', m !== 'one'); $('#jsWrap').classList.toggle('hidden', m !== 'set');
  }
  $$('[data-jm]').forEach(b => b.onclick = () => mode(b.dataset.jm));
  { const f = $('#jsFrom'), t = $('#jsTo'); if (f && !f.value) f.value = THIS_YEAR - 5; if (t && !t.value) t.value = THIS_YEAR - 1; }
  $('#jsPresetN').textContent = LIS.length;

  /* ---------- building the list ---------- */
  const lines = () => $('#jsList').value.split(/\n+/).map(s => s.trim()).filter(Boolean);
  function setLines(arr) { $('#jsList').value = [...new Set(arr)].slice(0, MAX_J).join('\n'); count(); }
  function count() { const n = lines().length; $('#jsCount').textContent = `${n} journal${n === 1 ? '' : 's'} in the list${n > MAX_J ? ` (only the first ${MAX_J} are used)` : ''}`; plan(); }
  function plan() {
    const n = Math.min(lines().length, MAX_J), per = +$('#jsPer').value, tot = n * per;
    $('#jsPlan').textContent = n ? `Article sample: ${fmt(n)} journals × up to ${per} articles = up to ${fmt(Math.min(tot, MAX_DOIS))} DOIs${tot > MAX_DOIS ? ` (capped at ${fmt(MAX_DOIS)}; ${Math.floor(MAX_DOIS / n)} per journal will be used)` : ''}.` : '';
  }
  $('#jsList').addEventListener('input', count); $('#jsPer').onchange = plan;
  $('#jsPreset').onclick = () => { setLines([...lines(), ...LIS.map(j => `${j.issn}  ${j.title}`)]); toast(`${LIS.length} LIS journals added`); };
  $('#jsEmpty').onclick = () => { $('#jsList').value = ''; count(); };
  $('#jsDoaj').onclick = async () => {
    const btn = $('#jsDoaj'); btn.disabled = true; $('#jsEta').textContent = 'Searching DOAJ for journals classified under Library science…';
    try {
      const out = []; for (let p = 1; p <= 3; p++) {
        const j = await getJSON(`https://doaj.org/api/search/journals/${enc('bibjson.subject.term:"Bibliography. Library science. Information resources"')}?page=${p}&pageSize=100`, {}, 20000, 2);
        (j.results || []).forEach(r => { const b = r.bibjson || {}; const is = b.eissn || b.pissn; if (is) out.push(`${is}  ${b.title || ''}`); }); if ((j.results || []).length < 100) break;
      }
      const before = lines().length; setLines([...lines(), ...out]);
      $('#jsEta').textContent = `DOAJ returned ${out.length} open-access LIS journals; ${lines().length - before} added (list limit ${MAX_J}).`;
    } catch (e) { $('#jsEta').textContent = 'DOAJ search failed: ' + e.message; }
    btn.disabled = false;
  };

  /* ---------- resolving entries to Dimensions journal records (Dimensions Analytics API through the relay) ---------- */
  const dimOk = () => typeof window.dimDslReady === 'function' && window.dimDslReady();
  function issnFor(entry) {
    const is = issnOf(entry.split(/\s+/)[0]) || issnOf(entry); if (is) return is;
    const t = entry.toLowerCase().trim(); const hit = LIS.find(j => j.title.toLowerCase() === t) || LIS.find(j => j.title.toLowerCase().includes(t));
    return hit ? hit.issn : '';
  }
  /* one DSL call per journal: journal title, publisher and ISSNs, the number of articles in the window and, when quota > 0, a DOI sample */
  async function dimJournal(issn, quota) {
    if ((!dimOk() || S.dslDown) && window.SP_jlist) return regJournal(issn, quota);
    try { return await dslJournal(issn, quota); }
    catch (e) { if (!window.SP_jlist) throw e; S.dslDown = true; toast('Dimensions Analytics API unavailable (' + e.message + '); listing the articles by ISSN instead'); return regJournal(issn, quota); }
  }
  async function dslJournal(issn, quota) {
    const j = await window.dimDsl(`search publications where issn = ${JSON.stringify(issn)} and type = "article" and year in [${S.from}:${S.to}] return publications[doi+year+journal+publisher+issn] limit ${Math.max(1, Math.min(1000, quota || 1))}`);
    const p = j.publications || []; const p0 = p[0] || {};
    return { total: j._stats?.total_count ?? 0, title: deEnt(p0.journal?.title || ''), jid: p0.journal?.id || '', publisher: p0.publisher || '', issns: [].concat(p0.issn || []), dois: quota ? p.map(x => x.doi).filter(Boolean).map(d => cleanDoi(d).toLowerCase()) : [] };
  }
  /* without a Dimensions key: journal record, articles in the window and a year-stratified DOI list from the DOI registration agency (DOIs only) */
  async function regJournal(issn, quota) {
    const L = window.SP_jlist; const rec = await L.journal(issn); if (!rec) return { total: 0, title: '', jid: '', publisher: '', issns: [], dois: [] };
    const Y = quota ? null : await L.years(issn, S.from, S.to);
    const W = quota ? await L.works(issn, S.from, S.to, quota, null, () => SP.batch.stop) : null;
    const total = W ? Object.values(W.perYear).reduce((a, b) => a + b, 0) : Y.total;
    return { total, title: rec.title, jid: '', publisher: rec.publisher, issns: rec.issns, dois: W ? W.dois : [], skipped: W ? W.skipped.length : 0 };
  }
  const useReg = () => !dimOk() || !!S.dslDown;
  const srcName = () => useReg() ? 'the DOI registration agency' : 'Dimensions';
  async function quickOne(entry, light, quota = 0) {
    const row = { entry, ok: false };
    try {
      const issn = issnFor(entry); if (!issn) throw httpErr('No ISSN: enter the ISSN with the title', 404);
      const d = await dimJournal(issn, quota);
      if (!d.title && !d.total) throw httpErr(`No articles in ${srcName()} for this ISSN in the window`, 404);
      Object.assign(row, { issn, title: d.title || entry.replace(/^\S+\s+/, ''), jid: d.jid, publisher: d.publisher, issns: d.issns, inWindow: d.total, dois: d.dois, skipped: d.skipped || 0 });
      if (!light) try { const dj = await getJSON(`https://doaj.org/api/search/journals/issn:${row.issn}`, {}, 12000, 2); const b = dj.results?.[0]?.bibjson; row.doaj = b ? 'Yes' : 'No'; row.apc = b ? (b.apc?.has_apc ? ((b.apc.max || []).map(x => `${x.price} ${x.currency}`).join(', ') || 'Yes') : 'No APC') : ''; } catch { row.doaj = '?'; }
      row.ok = true;
    } catch (e) { row.err = e.code === 404 ? e.message : e.message; }
    return row;
  }
  async function pool(items, n, fn, onEach) { let i = 0; const out = new Array(items.length); await Promise.all(Array.from({ length: n }, async () => { while (i < items.length && !SP.batch.stop) { const k = i++; out[k] = await fn(items[k], k); onEach && onEach(); } })); return out; }

  function readForm() {
    S.from = +$('#jsFrom').value || THIS_YEAR - 5; S.to = +$('#jsTo').value || THIS_YEAR - 1; S.per = +$('#jsPer').value;
    if (S.from > S.to) { toast('The start year must not be later than the end year'); return false; }
    S.list = lines().slice(0, MAX_J); if (S.list.length < 2) { toast('Add at least two journals'); return false; }
    if (!dimOk() && !window.SP_jlist) { $('#jsEta').textContent = 'Journal records and article lists come from the Dimensions Analytics API. Enter a Dimensions API key and the relay address under Methods & settings, or export the articles of the journals from the Dimensions web app as CSV and use "import the Dimensions export" below the form.'; return false; }
    return true;
  }
  const QCOLS = [['title', 'Journal'], ['issn', 'ISSN'], ['publisher', 'Publisher'], ['jid', 'Dimensions journal ID'], ['inWindow', 'Articles in window'], ['doaj', 'In DOAJ'], ['apc', 'APC (DOAJ)']];
  const qCols = () => (useReg() ? QCOLS.filter(c => c[0] !== 'jid').map(c => c[0] === 'inWindow' ? ['inWindow', 'Journal articles registered in window'] : c) : QCOLS);
  const quickRows = () => S.quick.filter(r => r.ok).map(r => ({ title: r.title, issn: r.issn, publisher: r.publisher, ...(useReg() ? {} : { jid: r.jid }), inWindow: r.inWindow, doaj: r.doaj, apc: r.apc }));

  $('#jsQuick').onclick = async () => {
    if (SP.batch.running) return toast('An analysis is already running'); if (!readForm()) return;
    const btn = $('#jsQuick'); btn.disabled = true; SP.batch.stop = false; S.dslDown = false; let done = 0;
    $('#jsOut').innerHTML = ''; const t0 = Date.now();
    const tick = () => { $('#jsEta').textContent = `Reading journal records from ${srcName()} and DOAJ: ${done} of ${S.list.length} · ${Math.round((Date.now() - t0) / 1000)} s`; };
    tick(); S.quick = await pool(S.list, 1, e => quickOne(e), () => { done++; tick(); });
    btn.disabled = false; const bad = S.quick.filter(r => r && !r.ok);
    $('#jsEta').textContent = `Journal records read for ${S.quick.length - bad.length} of ${S.list.length} journals in ${Math.round((Date.now() - t0) / 1000)} s.`;
    renderQuick(bad);
  };
  function renderQuick(bad = []) {
    const rows = quickRows().sort((a, b) => (b.inWindow || 0) - (a.inWindow || 0));
    $('#jsOut').innerHTML = `<section class="panel mt-6"><div class="flex flex-wrap items-baseline justify-between gap-3 mb-3"><h3 class="h3">Journal records, ${S.from}–${S.to}</h3><div class="flex gap-2"><button class="btn-o" id="jsQcsv">Download (CSV)</button><button class="btn" id="jsGo2">Analyse article samples</button></div></div>
      <div class="tbl-wrap">${tableHTML(rows, qCols(), { num: ['inWindow'] })}</div>
      <p class="fig-cap">Titles, publishers and article counts (${useReg() ? 'type = journal article' : 'type = article'}, publication years in the window) are from ${!useReg() ? 'the Dimensions Analytics API' : esc(window.SP_jlist.NAME) + ' (journal articles registered, front matter included)'}; DOAJ status from the DOAJ API. ${bad.length ? `<br>Not resolved: ${bad.map(b => `${esc(b.entry)} (${esc(b.err || 'request failed')})`).join('; ')}. <button class="lnk" id="jsQretry">Retry these ${bad.length}</button>` : ''}</p></section>`;
    const rb = $('#jsQretry'); if (rb) rb.onclick = async () => { rb.disabled = true; $('#jsEta').textContent = `Retrying ${bad.length} journal records…`; for (const b of bad) { const k = S.quick.indexOf(b); S.quick[k] = await quickOne(b.entry); } const nb = S.quick.filter(r => r && !r.ok); $('#jsEta').textContent = `Journal records read for ${S.quick.length - nb.length} of ${S.quick.length} journals.`; renderQuick(nb); };
    $('#jsQcsv').onclick = () => download(`somemetric_journal_records_${S.from}-${S.to}_${stamp()}.csv`, toCSVrows(rows), 'text/csv');
    $('#jsGo2').onclick = () => $('#jsRun').click();
  }

  /* ---------- article samples for every journal, analysed as one batch ---------- */
  $('#jsForm').addEventListener('submit', async e => {
    e.preventDefault(); if (SP.batch.running) return toast('An analysis is already running'); if (!readForm()) return;
    const run = $('#jsRun'); run.disabled = true; SP.batch.stop = false; const t0 = Date.now(); let done = 0; S.dslDown = false;
    const known = Object.fromEntries((S.quick || []).filter(r => r && r.ok).map(r => [r.entry, r]));
    const quota = Math.min(S.per, Math.floor(MAX_DOIS / S.list.length));
    const tick = () => { $('#jsEta').textContent = `Listing articles from ${srcName()}: ${done} of ${S.list.length} journals · ${Math.round((Date.now() - t0) / 1000)} s`; };
    tick();
    const recs = await pool(S.list, 1, async entry => {
      const r = await quickOne(entry, true, quota); const k = known[entry]; if (r.ok && k) { r.doaj = k.doaj; r.apc = k.apc; }
      r.from = S.from; r.to = S.to; return r;
    }, () => { done++; tick(); });
    run.disabled = false; S.listSrc = useReg() ? 'registered' : 'Dimensions'; S.listFrom = useReg() ? window.SP_jlist.NAME : 'Dimensions Analytics API';
    if (SP.batch.stop) { $('#jsEta').textContent = 'Stopped.'; return; }
    S.quick = recs; S.map = {}; const all = [];
    recs.filter(r => r.ok).forEach(r => r.dois.forEach(d => { if (!S.map[d]) { S.map[d] = r.issn; all.push(d); } }));
    if (!all.length) { $('#jsEta').textContent = 'No articles were found for these journals in the chosen window.'; return; }
    S.journals = recs.filter(r => r.ok && r.dois.length);
    await runBatch(all, 'jset', { overview: setOverview, label: 'Journal comparison', ctx: { ...S, kind: 'jset', name: `${S.list.length} journals, ${S.from}–${S.to}` }, sheets: setSheets });
  });
  /* several journals from one Dimensions CSV export, grouped by source title (no API key needed) */
  $('#jsImport').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; e.target.value = ''; if (SP.batch.running) return toast('An analysis is already running');
    S.from = +$('#jsFrom').value || THIS_YEAR - 5; S.to = +$('#jsTo').value || THIS_YEAR - 1; S.per = +$('#jsPer').value;
    if (S.from > S.to) return toast('The start year must not be later than the end year');
    const { P, inWin } = window.SP_importJournalRows(await f.text(), S.from, S.to);
    if (!P.rows.length) { $('#jsEta').textContent = P.note; return; }
    const groups = {}; inWin.forEach(r => { const t = String(r.journal || '').trim(); if (t) (groups[t] = groups[t] || []).push(r); });
    const names = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length).slice(0, MAX_J);
    if (names.length < 2) { $('#jsEta').textContent = `${f.name}: ${names.length} source title with a DOI in ${S.from}–${S.to}. A comparison needs at least two; use One journal for a single title.`; return; }
    const quota = Math.min(S.per, Math.floor(MAX_DOIS / names.length)); S.map = {}; const all = [];
    S.journals = names.map(t => { const L = groups[t]; const smp = window.SP_yearSample(L, quota); const is = (window.SP_topOf(L, 'issn')[0] || [''])[0].split(/[;,]\s*/)[0];
      const j = { key: 'title:' + t, title: t, issn: ISSN_RE.test(is) ? is : '', publisher: (window.SP_topOf(L, 'publisher')[0] || [''])[0], jid: '', inWindow: L.length, dois: [...new Set(smp.map(r => r.doi.toLowerCase()))], ok: true, from: S.from, to: S.to };
      j.dois.forEach(d => { if (!S.map[d]) { S.map[d] = j.key; all.push(d); } }); return j; });
    S.quick = S.journals; S.list = names;
    $('#jsEta').textContent = `${f.name}: ${fmt(P.rows.length)} records read; ${names.length} source titles with DOIs in ${S.from}–${S.to}; up to ${quota} articles each, ${fmt(all.length)} DOIs analysed.`;
    await runBatch(all, 'jset', { overview: setOverview, label: 'Journal comparison', ctx: { ...S, kind: 'jset', name: `${names.length} journals (Dimensions export), ${S.from}–${S.to}` }, sheets: setSheets });
  });
  $('#jsStop').onclick = () => { SP.batch.stop = true; toast('Stopping after current requests…'); };
  $('#jsRetry').onclick = () => retryFailed();

  /* ---------- comparison ---------- */
  function perJournal(R) {
    const C = SP.batch.ctx || S; const by = {}; R.forEach(r => { const k = C.map[(r.doi || '').toLowerCase()]; if (k) (by[k] = by[k] || []).push(r); });
    return (C.journals || []).map(j => {
      const rows = by[j.key || j.issn] || []; const I = journalIndicators(rows, { inWindow: j.inWindow });
      return { title: j.title, issn: j.issn, publisher: j.publisher, inWindow: j.inWindow, n: I.n, cpp: I.cpp, median: I.median, h: I.h, meanFcr: I.meanFcr, medianFcr: I.medianFcr, fcr1: I.fcr1, uncited: I.uncited, mendeley: I.mendeley, att: I.att, policy: I.policy, orcid: I.orcidShare, doaj: j.doaj, apc: j.apc, ...altAgg(rows) };
    }).filter(x => x.n);
  }
  /* Altmetric attention per journal, from the official badge data of each sampled article */
  function altAgg(rows) {
    const T = rows.filter(r => isNum(r.altmetric)); const s = T.map(r => r.altmetric); const sh = f => rows.length ? rows.filter(r => r[f] > 0).length / rows.length * 100 : null;
    const pc = rows.map(r => r.ctxJournalPct).filter(isNum); const cm = rows.map(r => r.ctxJournalMean).filter(isNum);
    return { altN: T.length, altMean: mean(s), altMedian: median(s), altMax: s.length ? Math.max(...s) : null, altSum: sum(s), altPosts: rows.length ? sum(T.map(r => r.altPosts)) / rows.length : null, xSh: sh('altX'), newsSh: sh('altNews'), blogSh: sh('altBlogs'), policySh: sh('altPolicy'), wikiSh: sh('altWiki'), blueSh: sh('altBluesky'),
      jMean: cm.length ? cm[cm.length - 1] : null, jPct: pc.length ? median(pc) : null };
  }
  const SORTS = [['meanFcr', 'Mean FCR'], ['medianFcr', 'Median FCR'], ['cpp', 'Citations per article'], ['median', 'Median citations'], ['h', 'h-index of sample'], ['fcr1', 'Share with FCR ≥ 1'], ['att', 'Share tracked by Altmetric'], ['altMean', 'Mean Altmetric score'], ['altMedian', 'Median Altmetric score'], ['xSh', 'Share shared on X'], ['newsSh', 'Share in the news'], ['policySh', 'Share cited in policy'], ['mendeley', 'Mendeley readers per article'], ['uncited', 'Share uncited'], ['inWindow', 'Articles in window'], ['title', 'Title (A–Z)']];
  let sortK = 'meanFcr';
  function setOverview(R) {
    const C = SP.batch.ctx; const J = perJournal(R); const P = pal();
    const srt = [...J].sort((a, b) => sortK === 'title' ? a.title.localeCompare(b.title) : ((b[sortK] ?? -1) - (a[sortK] ?? -1)));
    const allF = R.map(r => r.fcr).filter(isNum);
    const cols = [['rank', '#'], ['title', 'Journal', (v, r) => `${esc(v)}<small class="block muted">${esc(r.issn)} · ${esc(r.publisher || '')}</small>`], ['inWindow', 'Articles in window'], ['n', 'Analysed'], ['cpp', 'Citations / article'], ['median', 'Median citations'], ['h', 'h (sample)'], ['meanFcr', 'Mean FCR'], ['medianFcr', 'Median FCR'], ['fcr1', 'FCR ≥ 1', pctTxt], ['uncited', 'Uncited', pctTxt], ['att', 'Tracked by Altmetric', pctTxt], ['altMean', 'Mean Altmetric'], ['altMedian', 'Median Altmetric'], ['xSh', 'On X', pctTxt], ['newsSh', 'News', pctTxt], ['policySh', 'Policy', pctTxt], ['mendeley', 'Mendeley / article'], ['doaj', 'DOAJ']];
    const miss = (C.quick || []).filter(r => r && (!r.ok || !(r.dois || []).length));
    const missTxt = miss.length ? `<p class="caveat mt-3">Not included (${miss.length}): ${miss.map(r => `${esc(r.title || r.entry)} (${esc(r.err || 'no articles in the window')})`).join('; ')}. Run <i>Analyse article samples</i> again to try these journals once more.</p>` : '';
    $('#btab').innerHTML = `${missTxt}
    <div class="kpis">${kpi('Journals compared', fmt(J.length), `${C.from}–${C.to}`)}${kpi('Articles analysed', fmt(R.length), `up to ${Math.min(C.per, Math.floor(MAX_DOIS / C.list.length))} per journal, stratified by year`)}${kpi('Median FCR, all articles', fmt(median(allF)), `mean ${fmt(mean(allF))}`)}${kpi('Highest mean FCR', esc(([...J].sort((a, b) => (b.meanFcr ?? -1) - (a.meanFcr ?? -1))[0] || {}).title || '–'), '')}</div>
    <section class="panel mt-6"><div class="flex flex-wrap items-end justify-between gap-3 mb-3"><h3 class="h3">Journal comparison</h3>
      <div class="flex flex-wrap items-end gap-2"><label><span class="lbl">Rank by</span><select id="jsSort" class="field" style="width:auto">${SORTS.map(([k, l]) => `<option value="${k}" ${k === sortK ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn-o" id="jsCsv">Comparison (CSV)</button><button class="btn-o" id="jsXlsx">Workbook (Excel)</button></div></div>
      <div class="tbl-wrap">${tableHTML(srt.map((r, i) => ({ ...r, rank: i + 1 })), cols, { num: ['rank', 'inWindow', 'n', 'cpp', 'median', 'h', 'meanFcr', 'medianFcr', 'fcr1', 'uncited', 'att', 'altMean', 'altMedian', 'xSh', 'newsSh', 'policySh', 'mendeley'] })}</div>
      <p class="fig-cap">Values are calculated from the same-sized, year-stratified article sample of each journal, retrieved live. Mean and median FCR (Dimensions) are field-normalised and are the fairest basis for comparing journals; citation counts and h-index depend on sample size and article age. Altmetric columns summarise the official Altmetric data of the same articles (share with any Altmetric attention, mean and median Attention Score of tracked articles, share mentioned in each source). These are not Journal Impact Factors or CiteScores. To test differences, open the Analysis lab tab and choose <i>Compare several groups</i> with <i>Journal</i> as the grouping variable.</p></section>
    <div class="grid2 mt-6">${figCard('js-fcr', 'Mean Field Citation Ratio by journal', 'Mean FCR of the analysed articles; the dashed reference is FCR = 1 (field average).', { h: Math.max(320, J.length * 22 + 80) })}${figCard('js-alt', 'Mean Altmetric Attention Score by journal', 'Mean official Altmetric score of the analysed articles that Altmetric tracks.', { h: Math.max(320, J.length * 22 + 80) })}</div>
    <div class="grid2 mt-6">${figCard('js-altsh', 'Share of articles mentioned, by Altmetric source and journal', 'Share of analysed articles with at least one mention on X, in the news, in policy and on Wikipedia (Altmetric).', { h: Math.max(340, J.length * 26 + 100) })}${figCard('js-cpp', 'Citations per article by journal', 'Mean Dimensions citations per analysed article.', { h: Math.max(320, J.length * 22 + 80) })}${figCard('js-men', 'Mendeley readers per article by journal', 'Mean Mendeley readers per analysed article (Altmetric).', { h: Math.max(320, J.length * 22 + 80) })}</div>`;
    const bar = (id, k, color, ttl, file, xt, scale = 1) => { const o = [...J].filter(r => isNum(r[k])).sort((a, b) => b[k] - a[k]); registerFigure(id, { title: ttl, file, build: () => ptBar(o.map(r => r.title.length > 42 ? r.title.slice(0, 40) + '…' : r.title), o.map(r => +(r[k] * scale).toFixed(2)), color, xt, '', true), data: () => o.map(r => ({ journal: r.title, issn: r.issn, [k]: r[k] })) }); };
    bar('js-fcr', 'meanFcr', P[0], 'Mean Field Citation Ratio by journal', 'fig_journals_mean_fcr', 'Mean FCR');
    bar('js-alt', 'altMean', P[2], 'Mean Altmetric Attention Score by journal', 'fig_journals_altmetric', 'Mean Altmetric Attention Score');
    bar('js-cpp', 'cpp', P[1], 'Citations per article by journal', 'fig_journals_citations', 'Citations per article');
    { const ks = [['xSh', 'X'], ['newsSh', 'News'], ['policySh', 'Policy'], ['wikiSh', 'Wikipedia'], ['blogSh', 'Blogs']]; const o = [...J].sort((a, b) => (b.att ?? 0) - (a.att ?? 0)); const cl = { xSh: attColor('x'), newsSh: attColor('news'), policySh: attColor('policy'), wikiSh: attColor('wikipedia'), blogSh: attColor('blogs') };
      registerFigure('js-altsh', { title: 'Share of articles mentioned, by Altmetric source and journal', file: 'fig_journals_altmetric_sources', build: () => ({ type: 'bar', data: { labels: o.map(r => r.title.length > 42 ? r.title.slice(0, 40) + '…' : r.title), datasets: ks.map(([k, l]) => ({ label: l, data: o.map(r => isNum(r[k]) ? +r[k].toFixed(1) : 0), backgroundColor: cl[k] })) }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Articles with ≥1 mention (%)', { beginAtZero: true, max: 100 }), y: axis('') } }) }), data: () => o.map(r => Object.assign({ journal: r.title, issn: r.issn }, Object.fromEntries(ks.map(([k, l]) => [l + ' (%)', r[k]])))) }); }
    bar('js-men', 'mendeley', P[4] || P[3], 'Mendeley readers per article by journal', 'fig_journals_mendeley', 'Readers per article');
    $('#jsSort').onchange = e => { sortK = e.target.value; setOverview(R); };
    $('#jsCsv').onclick = () => download(`somemetric_journal_comparison_${C.from}-${C.to}_${stamp()}.csv`, toCSVrows(setSheets()[0].rows), 'text/csv');
    $('#jsXlsx').onclick = () => buildWorkbook(SP.batch.results, `somemetric_journal_comparison_${C.from}-${C.to}_${stamp()}.xlsx`, setSheets());
  }
  function setSheets() {
    const C = SP.batch.ctx; const R = SP.batch.results.map(flatRow); const J = perJournal(R);
    const comp = J.map(r => ({ Journal: r.title, ISSN: r.issn, Publisher: r.publisher, [C.listSrc === 'registered' ? 'Journal articles registered in window' : 'Articles in window (Dimensions)']: r.inWindow, 'Articles analysed': r.n, 'Citations per article': r.cpp, 'Median citations': r.median, 'h-index (sample)': r.h, 'Mean FCR': r.meanFcr, 'Median FCR': r.medianFcr, 'Share FCR >= 1 (%)': r.fcr1, 'Share uncited (%)': r.uncited, 'Tracked by Altmetric (%)': r.att, 'Articles tracked by Altmetric': r.altN, 'Mean Altmetric Attention Score (tracked)': r.altMean, 'Median Altmetric Attention Score (tracked)': r.altMedian, 'Highest Altmetric Attention Score': r.altMax, 'Sum of Altmetric Attention Scores': r.altSum, 'Altmetric mentions per article': r.altPosts, 'Mentioned on X (%)': r.xSh, 'In the news (%)': r.newsSh, 'In blogs (%)': r.blogSh, 'Cited in policy (%)': r.policySh, 'On Wikipedia (%)': r.wikiSh, 'On Bluesky (%)': r.blueSh, 'Journal mean Attention Score (Altmetric context)': r.jMean ?? '', 'Median percentile in own journal (Altmetric context)': r.jPct ?? '', 'Mendeley readers per article (Altmetric)': r.mendeley, 'With ORCID iD (%)': r.orcid, 'In DOAJ': r.doaj, 'APC (DOAJ)': r.apc }));
    const map = R.map(r => ({ DOI: r.doi, ISSN: C.map[(r.doi || '').toLowerCase()] || '', Journal: r.journal }));
    const meta = [['Window', `${C.from}–${C.to}`], ['Journals compared', J.length], ['Articles per journal (maximum)', Math.min(C.per, Math.floor(MAX_DOIS / C.list.length))], ['Sampling', C.listSrc === 'registered' ? 'Up to the quota per journal, an equal share per publication year, earliest registered first; front matter left out' : 'Up to the quota per journal, articles in the window in Dimensions order'], ...(C.listFrom ? [['Article lists from', C.listFrom], ['Indicators from', 'Dimensions Metrics API and Altmetric, for every article DOI']] : []), ['Retrieved', new Date().toISOString()]];
    return [{ name: 'Journal_comparison', rows: comp }, { name: 'Journal_sample_map', rows: map }, { name: 'Comparison_notes', rows: meta, widths: [36, 60] }];
  }
  window.jsetState = S;

  /* ---------- Refresh and Clear data ---------- */
  const visiblePage = () => (($$('.page').find(p => !p.classList.contains('hidden')) || {}).id || '').replace('p-', '');
  const OWNER = { batch: ['batch'], author: ['author'], journal: ['journal', 'jset'] };
  $('#spRefresh').onclick = async () => {
    const B = SP.batch, p = visiblePage();
    if (B.running) return toast('A retrieval is already running');
    const fresh = fn => { SP.fresh = true; $('#spRefresh').classList.add('spin'); return Promise.resolve(fn()).finally(() => { SP.fresh = false; $('#spRefresh').classList.remove('spin'); }); };
    if (p === 'profile' && SP.single?.doi) { toast('Refreshing from all providers…'); return fresh(() => runSingle(SP.single.doi)); }
    if (p === 'watch' && typeof watchRefresh === 'function') return fresh(watchRefresh);
    if (p === 'dsearch' && window.dsRerun) return fresh(window.dsRerun);
    if (OWNER[p] && B.last && OWNER[p].includes(B.last.owner)) { if (B.last.owner === 'jset') mode('set'); toast(`Refreshing ${fmt(B.last.dois.length)} records live…`); return fresh(() => runBatch(B.last.dois, B.last.owner, B.last.opts)); }
    if (B.last && B.results.length) { go(B.last.owner === 'jset' ? 'journal' : B.last.owner); if (B.last.owner === 'jset') mode('set'); toast(`Refreshing ${fmt(B.last.dois.length)} records live…`); return fresh(() => runBatch(B.last.dois, B.last.owner, B.last.opts)); }
    toast('Nothing to refresh yet: run an analysis first');
  };
  const labInit = $('#labHost') ? $('#labHost').innerHTML : '';
  $('#spClear').onclick = () => { if (SP.batch.running) return toast('Stop the running retrieval first'); $('#clrDlg').showModal(); };
  $('#clrCancel').onclick = () => $('#clrDlg').close();
  $('#clrDlg').addEventListener('click', e => { if (e.target.id === 'clrDlg') $('#clrDlg').close(); });
  $('#clrGo').onclick = () => {
    const done = [];
    if ($('#clrRes').checked) {
      Object.assign(SP.batch, { results: [], R: [], stop: false, running: false, page: 0, overview: null, ctx: null, extraSheets: null, last: null, owner: null, retryLog: [], done: 0, total: 0 });
      SP.single = null; window.verReset && window.verReset(); window.dsReset && window.dsReset(); window.labReset && window.labReset();
      Object.keys(charts).forEach(k => { try { charts[k].destroy(); } catch { } delete charts[k]; }); Object.keys(figDefs).forEach(k => delete figDefs[k]);
      ['#singleOut', '#batchOut', '#auOut', '#jnOut', '#jsOut', '#cmpOut', '#batchProg', '#auProg', '#jnProg', '#jsProg'].forEach(s => { const el = $(s); if (el) el.innerHTML = ''; });
      ['#batchEta', '#auEta', '#jnEta', '#jsEta'].forEach(s => { const el = $(s); if (el) el.textContent = ''; });
      ['#batchRetry', '#auRetry', '#jnRetry', '#jsRetry'].forEach(s => { const el = $(s); if (el) el.classList.add('hidden'); });
      if ($('#labHost') && labInit) $('#labHost').innerHTML = labInit;
      S.quick = []; S.map = {}; S.journals = [];
      try { history.replaceState(null, '', location.pathname + location.search); } catch { }
      done.push('results and figures');
    }
    if ($('#clrInp').checked) { ['#doiInput', '#batchInput', '#auQ', '#jnQ', '#jsList', '#cmpInput', '#omniQ', '#dsList', '#dsQ'].forEach(s => { const el = $(s); if (el) el.value = ''; }); count(); done.push('entered queries'); }
    if ($('#clrWatch').checked) { try { Object.keys(localStorage).filter(k => /^sp_watch/.test(k) || k === WKEY).forEach(k => LS.del(k)); } catch { } typeof renderWatch === 'function' && renderWatch(); done.push('watchlist'); }
    if ($('#clrSet').checked) { try { Object.keys(localStorage).filter(k => /^sp_/.test(k) && k !== WKEY).forEach(k => LS.del(k)); } catch { } ['#setEmail', '#setAlt', '#setDimKey', '#setDimProxy', '#setElsKey', '#setElsInst', '#setInst'].forEach(s => { const el = $(s); if (el) el.value = ''; }); window.dsResetToken && window.dsResetToken(); window.dsAccess && window.dsAccess(); done.push('saved settings and keys'); }
    $('#clrDlg').close(); go('home'); toast(done.length ? 'Cleared: ' + done.join(', ') : 'Nothing selected');
  };
  if (typeof module !== 'undefined') module.exports = { issnOf };
})();
