/* SoMeMetric live verification: re-query the Dimensions Metrics API on demand and compare with the retrieved values. */
(function () {
  'use strict';
  const V = { rows: {}, running: false, stop: false, filter: 'all', n: 'all' };
  const FIELDS = [['times_cited', 'dimensions', 'Times cited'], ['recent_citations', 'recent', 'Recent citations'], ['field_citation_ratio', 'fcr', 'FCR'], ['relative_citation_ratio', 'rcr', 'RCR']];
  const e = d => encodeURIComponent(d);
  const links = d => ({
    page: `https://badge.dimensions.ai/details/doi/${d}`,
    api: `https://metrics-api.dimensions.ai/doi/${e(d)}`,
    app: `https://app.dimensions.ai/discover/publication?search_mode=content&search_text=${e(d)}&search_type=kws&search_field=doi`,
    doi: `https://doi.org/${d}`
  });
  window.dimLinks = links;
  const same = (a, b) => (a === null || a === undefined) && (b === null || b === undefined) ? true : isNum(a) && isNum(b) && Math.abs(a - b) < 1e-9;

  /* classify one comparison */
  function classify(stored, live) {
    if (live.err) return live.err === 'Not indexed' ? 'Not in Dimensions' : 'Check failed';
    const diffs = FIELDS.filter(([k, s]) => !same(stored[s], live[k]));
    if (!diffs.length) return 'Identical';
    const tc = live.times_cited, st = stored.dimensions;
    if (isNum(tc) && isNum(st) && tc > st) return 'Updated since retrieval';
    if (isNum(tc) && isNum(st) && tc < st) return 'Lower than retrieved';
    return 'Differs';
  }
  async function checkOne(r) {
    const t0 = new Date();
    let live;
    try {
      const j = await getJSON(links(r.doi).api, { cache: 'no-store' }, 25000, 3);
      live = { times_cited: j.times_cited ?? null, recent_citations: j.recent_citations ?? null, field_citation_ratio: j.field_citation_ratio ?? null, relative_citation_ratio: j.relative_citation_ratio ?? null };
    } catch (err) { live = { err: err.code === 404 ? 'Not indexed' : (err.message || 'error') }; }
    live.at = t0.toISOString();
    const status = classify(r, live);
    V.rows[r.doi] = { live, status };
    return V.rows[r.doi];
  }
  function verRows(R) {
    return R.filter(r => V.rows[r.doi]).map(r => {
      const v = V.rows[r.doi]; const o = { DOI: r.doi, Title: r.title || '', 'Retrieved at (UTC)': r._fetchedAt || '', 'Checked at (UTC)': v.live.at, Status: v.status };
      FIELDS.forEach(([k, s, l]) => { o[l + ' (retrieved)'] = r[s] ?? ''; o[l + ' (live)'] = v.live.err ? '' : (v.live[k] ?? ''); o[l + ' match'] = v.live.err ? '' : (same(r[s], v.live[k]) ? 'yes' : 'no'); });
      const L = links(r.doi); o['Dimensions details page'] = L.page; o['Metrics API request'] = L.api; return o;
    });
  }
  window.verLog = () => { const R = (SP.batch && SP.batch.R) || []; return verRows(R); };

  function summary(R) {
    const done = R.filter(r => V.rows[r.doi]); const c = k => done.filter(r => V.rows[r.doi].status === k).length;
    const fieldChecks = done.filter(r => !V.rows[r.doi].live.err).length * FIELDS.length;
    const fieldMatch = done.filter(r => !V.rows[r.doi].live.err).reduce((a, r) => a + FIELDS.filter(([k, s]) => same(r[s], V.rows[r.doi].live[k])).length, 0);
    return { checked: done.length, ident: c('Identical'), upd: c('Updated since retrieval'), lower: c('Lower than retrieved'), diff: c('Differs'), notin: c('Not in Dimensions'), fail: c('Check failed'), fieldChecks, fieldMatch };
  }
  const tag = s => `<span class="tag ${s === 'Identical' ? 'ok' : s === 'Updated since retrieval' ? 'acc' : s === 'Not in Dimensions' ? '' : 'warn'}">${esc(s)}</span>`;
  const cell = (r, k, s) => { const v = V.rows[r.doi]; const a = r[s]; if (!v || v.live.err) return `<td class="num">${fmt(a, s === 'fcr' || s === 'rcr' ? 2 : 0)}</td><td class="num muted">–</td>`; const b = v.live[k]; const ok = same(a, b); return `<td class="num">${fmt(a, s === 'fcr' || s === 'rcr' ? 2 : 0)}</td><td class="num ${ok ? '' : 'vdiff'}">${fmt(b, s === 'fcr' || s === 'rcr' ? 2 : 0)}${ok ? '' : `<span class="sr-only"> (differs)</span>`}</td>`; };

  window.tabVerify = function (R, results) {
    const fa = {}; (results || []).forEach(x => { fa[x.doi] = x.fetchedAt; }); R.forEach(r => { r._fetchedAt = fa[r.doi] || r._fetchedAt || ''; });
    const S = summary(R); const pct = S.fieldChecks ? (S.fieldMatch / S.fieldChecks * 100).toFixed(1) : null;
    let rows = R; if (V.filter === 'checked') rows = R.filter(r => V.rows[r.doi]); if (V.filter === 'diff') rows = R.filter(r => V.rows[r.doi] && V.rows[r.doi].status !== 'Identical');
    const show = rows.slice(0, 500);
    $('#btab').innerHTML = `
    <section class="panel"><div class="flex justify-between items-baseline flex-wrap gap-3"><h3 class="h3">Verify against Dimensions, live</h3><span class="muted text-sm">Values retrieved ${R[0] && R[0]._fetchedAt ? esc(R[0]._fetchedAt.slice(0, 16).replace('T', ' ')) + ' UTC' : 'in this session'}</span></div>
      <p class="text-sm mt-2">Each check re-queries the public Dimensions Metrics API at this moment and compares the answer with the value stored in the dataset. Every row also links to the Dimensions details page and to the raw API response, so any figure can be inspected independently. Citation counts grow over time, so a higher live value usually means new citations since retrieval rather than an error.</p>
      <div class="flex flex-wrap gap-2 items-center mt-4">
        <label class="lbl" for="vN" style="margin:0">Outputs to check</label>
        <select id="vN" class="field" style="width:auto">${[['25', 'First 25'], ['100', 'First 100'], ['500', 'First 500'], ['all', 'All ' + fmt(R.length)]].map(([k, l]) => `<option value="${k}" ${V.n === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn" id="vRun" ${V.running ? 'disabled' : ''}>${V.running ? '<span class="spin"></span> Checking…' : 'Check now'}</button>
        ${V.running ? '<button class="btn-o" id="vStop">Stop</button>' : ''}
        <select id="vF" class="field" style="width:auto" aria-label="Show rows">${[['all', 'Show all rows'], ['checked', 'Checked rows only'], ['diff', 'Rows that differ']].map(([k, l]) => `<option value="${k}" ${V.filter === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn-o" id="vCsv" ${S.checked ? '' : 'disabled'}>Download verification CSV</button>
        <span class="muted text-sm" id="vProg" aria-live="polite"></span>
      </div></section>
    <div class="kpis mt-6">
      ${kpiV('Checked', fmt(S.checked), 'of ' + fmt(R.length) + ' outputs')}
      ${kpiV('Field agreement', pct === null ? '–' : pct + '%', fmt(S.fieldMatch) + ' of ' + fmt(S.fieldChecks) + ' values')}
      ${kpiV('Identical', fmt(S.ident), 'all four indicators equal')}
      ${kpiV('Updated since retrieval', fmt(S.upd), 'live count higher')}
      ${kpiV('Lower / differs', fmt(S.lower + S.diff), 'review these rows')}
      ${kpiV('Not in Dimensions', fmt(S.notin), S.fail ? fmt(S.fail) + ' checks failed' : 'no failed checks')}
    </div>
    <section class="panel mt-6" style="padding:0"><div class="overflow-auto" style="max-height:640px"><table class="tbl vtbl"><thead><tr><th>DOI</th><th>Times cited<br><small>retrieved</small></th><th><small>live</small></th><th>Recent<br><small>retrieved</small></th><th><small>live</small></th><th>FCR<br><small>retrieved</small></th><th><small>live</small></th><th>RCR<br><small>retrieved</small></th><th><small>live</small></th><th>Status</th><th>Open in Dimensions</th><th><span class="sr-only">Check</span></th></tr></thead><tbody>
    ${show.map(r => { const L = links(r.doi); const v = V.rows[r.doi]; return `<tr><td class="mono" style="font-size:11.5px"><a href="${esc(L.doi)}" target="_blank" rel="noopener">${esc(r.doi)}</a></td>${FIELDS.map(([k, s]) => cell(r, k, s)).join('')}<td>${v ? tag(v.status) + `<br><small class="muted">${esc(v.live.at.slice(11, 19))} UTC</small>` : '<span class="muted">not checked</span>'}</td><td class="nowrap"><a href="${esc(L.page)}" target="_blank" rel="noopener">details page</a> · <a href="${esc(L.api)}" target="_blank" rel="noopener">API JSON</a> · <a href="${esc(L.app)}" target="_blank" rel="noopener">search</a></td><td><button class="btn-o btn-xs" data-vone="${esc(r.doi)}">Check</button></td></tr>`; }).join('') || '<tr><td colspan="12" class="muted">No rows to show</td></tr>'}
    </tbody></table></div>${rows.length > 500 ? `<p class="muted text-xs p-3">Showing the first 500 of ${fmt(rows.length)} rows; the CSV contains every checked row.</p>` : ''}</section>
    <p class="muted text-xs mt-3">Source: Dimensions Metrics API (metrics-api.dimensions.ai). Its responses state that use is subject to the Dimensions terms for the Metrics API (dimensions.ai/policies/terms/metrics) and that use by an unregistered organisation is not authorised; institutional users should register with Dimensions. Results of the checks are added to the Excel workbook as the sheet Dimensions_verification.</p>`;
    $('#vN').onchange = ev => { V.n = ev.target.value; };
    $('#vF').onchange = ev => { V.filter = ev.target.value; window.tabVerify(R, results); };
    $('#vCsv').onclick = () => download(`dimensions_verification_${stamp()}.csv`, toCSVrows(verRows(R)), 'text/csv');
    $('#vStop') && ($('#vStop').onclick = () => { V.stop = true; });
    $$('[data-vone]').forEach(b => b.onclick = async () => { const r = R.find(x => x.doi === b.dataset.vone); b.disabled = true; b.innerHTML = '<span class="spin"></span>'; await checkOne(r); if ($('#vRun')) window.tabVerify(R, results); });
    $('#vRun').onclick = async () => {
      if (V.running) return; V.running = true; V.stop = false;
      const lim = V.n === 'all' ? R.length : Math.min(R.length, +V.n); const todo = R.slice(0, lim); let k = 0;
      window.tabVerify(R, results);
      const worker = async () => { while (todo.length && !V.stop) { const r = todo.shift(); await checkOne(r); k++; const p = $('#vProg'); if (p) p.textContent = `${fmt(k)} of ${fmt(lim)} checked`; } };
      try { await Promise.all([worker(), worker(), worker(), worker()]); }
      finally { V.running = false; if ($('#vRun')) window.tabVerify(R, results); toast(V.stop ? `Stopped after ${k} checks` : `${k} outputs checked against Dimensions`); }
    };
  };
  function kpiV(l, v, s) { return `<div class="kpi"><div class="k">${esc(l)}</div><div class="v">${v}</div><div class="s">${esc(s)}</div></div>`; }

  /* single-output check (profile page) */
  window.verifySingle = async function (r, host) {
    host.innerHTML = '<span class="spin"></span> Querying Dimensions…';
    const row = { doi: r.doi, dimensions: r.m?.dimensions ?? r.dimensions ?? null, recent: r.m?.recent ?? r.recent ?? null, fcr: r.m?.fcr ?? r.fcr ?? null, rcr: r.m?.rcr ?? r.rcr ?? null };
    const v = await checkOne(row);
    if (v.live.err) { host.innerHTML = `${tag(v.status)} <span class="muted">${esc(v.live.err)}</span>`; return; }
    host.innerHTML = `${tag(v.status)} <span class="muted text-xs">checked ${esc(v.live.at.slice(0, 19).replace('T', ' '))} UTC</span><table class="tbl mt-2"><thead><tr><th>Indicator</th><th>Retrieved</th><th>Live now</th></tr></thead><tbody>${FIELDS.map(([k, s, l]) => `<tr><td>${l}</td><td class="num">${fmt(row[s], 2)}</td><td class="num ${same(row[s], v.live[k]) ? '' : 'vdiff'}">${fmt(v.live[k], 2)}</td></tr>`).join('')}</tbody></table>`;
  };
  document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-vsingle]'); if (!b) return; const r = SP.single; const h = document.getElementById('svOut'); if (r && h) window.verifySingle(r, h); });
  window.verReset = () => { V.rows = {}; };
  if (typeof module !== 'undefined') module.exports = { classify, same, links };
})();
