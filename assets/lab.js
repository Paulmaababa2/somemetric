/* SoMeMetric Analysis lab: statistical analysis of retrieved or uploaded data, in the browser. */
(function () {
  'use strict';
  const LAB = { ds: null, log: [], last: null, runs: [] };
  window.labLog = () => LAB.log;
  window.labReset = () => { LAB.ds = null; LAB.log = []; LAB.last = null; LAB.runs = []; };
  const CY = new Date().getFullYear();
  const f2 = (v, d = 2) => isNum(v) ? (Math.abs(v) < 1e-12 ? 0 : v).toFixed(d) : '–';
  const f3n = v => isNum(v) ? f2(v, 3).replace(/^(-?)0\./, '$1.') : '–';
  const pS = p => ST.fmtP(p);
  const strength = r => { const a = Math.abs(r); return a < .1 ? 'negligible' : a < .3 ? 'weak' : a < .5 ? 'moderate' : 'strong'; };
  const log1p = v => isNum(v) && v > -1 ? Math.log1p(v) : NaN;
  const numOr = v => isNum(v) ? v : NaN;

  /* ---------------- datasets ---------------- */
  function topLevels(rows, k, max = 10) { const c = {}; rows.forEach(r => { const v = r[k]; if (v) c[v] = (c[v] || 0) + 1; }); const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, max).map(x => x[0]); return v => !v ? '' : top.includes(v) ? v : 'Other'; }
  function dsFromRetrieval(R, label) {
    const jMax = SP.batch && SP.batch.owner === 'jset' ? 60 : 10, jt = topLevels(R, 'journal', jMax), pt = topLevels(R, 'publisher'), ft = topLevels(R, 'field', 8);
    const yn = (v, ok) => isNum(v) ? (ok(v) ? 'Yes' : 'No') : '';
    const rows = R.map(r => Object.assign({}, r, {
      _best: bestCites(r), _age: r.year ? CY - +r.year : null,
      _news: yn(r.altNews, v => v > 0), _policy: yn(r.altPolicy, v => v > 0), _wiki: yn(r.altWiki, v => v > 0), _blogs: yn(r.altBlogs, v => v > 0), _x: yn(r.altX, v => v > 0),
      _att: r.altStatus ? (isNum(r.altmetric) ? 'Yes' : 'No') : '', _fcr1: yn(r.fcr, v => v >= 1), _cited: yn(bestCites(r), v => v > 0),
      _team: isNum(r.nAuthors) ? (r.nAuthors <= 1 ? '1 author' : r.nAuthors <= 3 ? '2–3 authors' : r.nAuthors <= 6 ? '4–6 authors' : '7+ authors') : '',
      _j: jt(r.journal), _p: pt(r.publisher), _f: ft(r.field)
    }));
    const num = [['_best', 'Citations (Dimensions)'], ['_age', 'Age (years since publication)'], ...NUMERIC.map(k => [k, COL_LABEL[k]])]
      .filter(([k]) => rows.filter(r => isNum(r[k])).length >= 3).map(([k, l]) => ({ k, l }));
    const cat = [['year', 'Publication year'], ['type', 'Output type'], ['_team', 'Team size band'],
      ['_cited', 'Cited at least once'], ['_fcr1', 'FCR at or above field average'], ['_att', 'Tracked by Altmetric'], ['_x', 'Shared on X (Altmetric)'], ['_news', 'In the news (Altmetric)'], ['_blogs', 'In blogs (Altmetric)'],
      ['_policy', 'Cited in policy (Altmetric)'], ['_wiki', 'Cited on Wikipedia (Altmetric)'], ['_j', jMax > 10 ? 'Journal (all compared journals)' : 'Source title (top 10 + other)'], ['_p', 'Publisher (top 10 + other)'], ['_f', 'Field (top 8 + other)']]
      .filter(([k]) => new Set(rows.map(r => r[k]).filter(Boolean)).size >= 2).map(([k, l]) => ({ k, l }));
    const bib = {}; Object.entries(BIB_RET).forEach(([f, k]) => { if (rows.some(r => r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '')) bib[f] = k; });
    return { name: label || 'Current retrieval', rows, num, cat, bib };
  }
  function parseNum(v) { if (isNum(v)) return v; if (typeof v !== 'string') return NaN; const s = v.trim().replace(/^\u2212/, '-'); if (!s) return NaN; if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return +s.replace(/,/g, ''); if (/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return +s; return NaN; }
  function dsFromTable(raw, label) {
    if (!raw.length) throw new Error('The sheet has no rows.');
    const keys = [...new Set(raw.slice(0, 500).flatMap(r => Object.keys(r)))].slice(0, 300);
    const num = [], cat = []; const rows = raw.map(() => ({}));
    keys.forEach((k, i) => {
      const id = 'c' + i; const vals = raw.map(r => r[k]); const ne = vals.filter(v => v !== null && v !== undefined && String(v).trim() !== '');
      const parsed = ne.map(parseNum); const okN = parsed.filter(isNum).length;
      const distinct = new Set(ne.map(v => String(v).trim()));
      if (ne.length >= 3 && okN / ne.length >= 0.7) { num.push({ k: id, l: String(k) }); raw.forEach((r, j) => rows[j][id] = parseNum(r[k])); }
      if (distinct.size >= 2 && distinct.size <= 50 && (okN / Math.max(1, ne.length) < 0.7 || distinct.size <= 15)) { const idc = id + 'c'; cat.push({ k: idc, l: String(k) + (okN / Math.max(1, ne.length) >= .7 ? ' (as groups)' : '') }); raw.forEach((r, j) => rows[j][idc] = r[k] === null || r[k] === undefined ? '' : String(r[k]).trim()); }
    });
    const bk = bibFromKeys(keys); const bib = {}; Object.entries(bk).forEach(([f, k]) => { const id = '_b_' + f; bib[f] = id; raw.forEach((r, j) => { rows[j][id] = r[k] === null || r[k] === undefined ? '' : String(r[k]).trim(); }); });
    if (!num.length) throw new Error('No numeric columns were detected.');
    return { name: label, rows, num, cat, bib, bibCols: bk };
  }

  /* ---------------- UI ---------------- */
  const opt = (list, sel, none) => (none ? `<option value="">${esc(none)}</option>` : '') + list.map(v => `<option value="${esc(v.k)}" ${v.k === sel ? 'selected' : ''}>${esc(v.l)}</option>`).join('');
  const KINDS = [['bib', 'Bibliographic records (authors, title, journal)'], ['jrnl', 'Journals: productivity, impact, Bradford zones'], ['auth', "Authors: productivity, impact, Lotka's law, collaboration"], ['desc', 'Descriptive statistics'], ['norm', "Normality and distribution (Shapiro–Wilk, D'Agostino–Pearson, Q–Q plot)"], ['ineq', 'Distribution and inequality (Gini, Lorenz, top shares)'], ['prev', 'Coverage of indicators (share with any activity, Wilson CI)'], ['corr', 'Correlation (Spearman / Pearson)'], ['cmat', 'Correlation matrix (Spearman / Pearson, Holm)'], ['pcor', 'Partial correlation (controlling for other variables)'], ['two', 'Compare two groups (Mann–Whitney U, Welch t)'], ['k', 'Compare several groups (Kruskal–Wallis, Dunn)'], ['chi', 'Association of categories (chi-square, Fisher)'], ['trend', 'Trend over publication years (Mann–Kendall, Sen slope)'], ['ols', 'Linear regression (OLS, HC3 robust SE)'], ['nb', 'Count regression (negative binomial / Poisson)'], ['logit', 'Logistic regression (binary outcome, odds ratios, ROC)'], ['pca', 'Principal component analysis (KMO, Bartlett, varimax)']];
  const SIZES = { auto: null, double: 7, mid: 5.5, single: 3.5 };
  const lab = (t, h) => `<label class="block"><span class="lbl">${t}</span>${h}</label>`;
  const sel = (id, inner, extra = '') => `<select id="${id}" class="field" ${extra}>${inner}</select>`;
  const TR = `<option value="none">None</option><option value="log1p">log(x + 1)</option>`;
  function defNum(ds, pref) { return (ds.num.find(v => pref.includes(v.k)) || ds.num[0]).k; }
  function fields(kind, ds) {
    const n = ds.num, c = ds.cat; const y0 = ds.num.some(v => v.k === '_best' || v.k === 'dimensions') ? defNum(ds, ['_best', 'dimensions']) : ((ds.num.find(v => /cited by|citations?|times cited|^tc$|^z9$/i.test(v.l)) || ds.num.find(v => !/^(year|publication year|py|volume|issue|page|pages|page start|page end|bp|ep|vl|is)$/i.test(v.l)) || ds.num[0]).k); const x0 = (n.find(v => v.k === 'altMendeley') || n.find(v => v.k === 'altmetric') || n[1] || n[0]).k;
    const checks = (id, pre) => `<div class="lab-checks" id="${id}">${n.map(v => `<label><input type="checkbox" value="${esc(v.k)}" ${pre.includes(v.k) ? 'checked' : ''}> ${esc(v.l)}</label>`).join('')}</div>`;
    const grp = (id, def) => sel(id, opt(c, def || (c.find(v => v.k === '_oa2') || c[0] || {}).k));
    if (kind === 'desc') return lab('Variables', checks('lbVars', [y0, x0])) + lab('Split by group (optional)', sel('lbGrp', opt(c, '', 'No grouping')));
    if (kind === 'corr') return lab('Variable X', sel('lbX', opt(n, x0))) + lab('Variable Y', sel('lbY', opt(n, y0))) + lab('Coefficient', sel('lbM', '<option value="spearman">Spearman ρ (recommended for counts)</option><option value="pearson">Pearson r</option><option value="both">Both</option>')) + `<label class="lab-inline"><input type="checkbox" id="lbLogAx" checked> Log axes in the scatter plot</label>`;
    if (kind === 'two') return lab('Outcome', sel('lbY', opt(n, y0))) + lab('Grouping variable', grp('lbGrp')) + `<div class="grid grid-cols-2 gap-2">${lab('Group A', sel('lbA', ''))}${lab('Group B', sel('lbB', ''))}</div>` + lab('Transformation for Welch t', sel('lbTr', TR.replace('value="log1p"', 'value="log1p" selected')));
    if (kind === 'k') return lab('Outcome', sel('lbY', opt(n, y0))) + lab('Grouping variable', grp('lbGrp', (c.find(v => v.k === 'year') || c[0] || {}).k)) + lab('Smallest group to include', sel('lbMin', '<option>3</option><option selected>5</option><option>10</option><option>20</option>'));
    if (kind === 'chi') return lab('Row variable', grp('lbR', (c.find(v => v.k === '_oa2') || c[0] || {}).k)) + lab('Column variable', grp('lbC', (c.find(v => v.k === '_att') || c[1] || c[0] || {}).k));
    if (kind === 'ols') return lab('Outcome (Y)', sel('lbY', opt(n, y0))) + lab('Transform Y', sel('lbTrY', TR.replace('value="log1p"', 'value="log1p" selected'))) + lab('Numeric predictors', checks('lbVars', [x0].filter(k => k !== y0))) + `<label class="lab-inline"><input type="checkbox" id="lbLogX" checked> Use log(x + 1) for count predictors</label>` + lab('Categorical predictor (optional)', sel('lbCat', opt(c, '', 'None'))) + `<label class="lab-inline"><input type="checkbox" id="lbHC3" checked> HC3 heteroscedasticity-robust standard errors</label>`;
    const has = ks => ks.filter(k => n.some(v => v.k === k));
    const noBib = f => !ds.bib || !ds.bib[f] ? `<p class="caveat text-xs">No ${f === 'au' ? 'author' : 'journal / source title'} column was found in this dataset.</p>` : '';
    if (kind === 'bib') return lab('Sort records by', sel('lbSort', opt(n, y0))) + lab('Records shown on screen', sel('lbTop', '<option>50</option><option selected>100</option><option>250</option><option>500</option>')) + '<p class="muted text-xs">CSV and Excel downloads contain every record.</p>';
    if (kind === 'jrnl') return noBib('jn') + lab('Citation indicator', sel('lbY', opt(n, y0))) + lab('Attention indicator (optional)', sel('lbY2', opt(n, n.some(v => v.k === 'altmetric') ? 'altmetric' : '', 'None')));
    if (kind === 'auth') return noBib('au') + lab('Citation indicator', sel('lbY', opt(n, y0))) + lab('Rank authors by', sel('lbCount', '<option value="full">Records (full counting)</option><option value="frac">Fractional count</option><option value="cites">Citations</option>')) + lab('Authors shown in the figure', sel('lbTop', '<option>10</option><option selected>15</option><option>25</option>'));
    if (kind === 'ineq') return lab('Indicator', sel('lbY', opt(n, y0))) + lab('Compare groups (optional)', sel('lbGrp', opt(c, '', 'No grouping')));
    if (kind === 'prev') return lab('Indicators', checks('lbVars', has(PREV_KEYS).length ? has(PREV_KEYS) : n.slice(0, 6).map(v => v.k))) + lab('Split by group (optional)', sel('lbGrp', opt(c, '', 'No grouping')));
    if (kind === 'cmat') return lab('Variables (3 to 14)', checks('lbVars', has(CMAT_KEYS).length >= 3 ? has(CMAT_KEYS).slice(0, 8) : n.slice(0, 6).map(v => v.k))) + lab('Coefficient', sel('lbM', '<option value="spearman">Spearman ρ (recommended for counts)</option><option value="pearson">Pearson r</option>'));
    if (kind === 'trend') { const yv = yearVars(ds); return lab('Indicator', sel('lbY', opt(n, y0))) + lab('Time variable', yv.length ? sel('lbT', opt(yv, (yv.find(v => v.k === 'year') || yv[0]).k)) : sel('lbT', '<option value="">No year variable found</option>')) + lab('Yearly statistic', sel('lbStat', '<option value="median">Median</option><option value="mean">Mean</option><option value="share">Share above zero (%)</option><option value="total">Total</option>')) + lab('Smallest year to include (records)', sel('lbMin', '<option>3</option><option selected>5</option><option>10</option>')); }
    if (kind === 'nb') { const yc = (n.find(v => v.k === '_best') || n.find(v => v.k === 'dimensions') || n[0]).k; return lab('Count outcome (Y)', sel('lbY', opt(n, yc))) + lab('Model', sel('lbModel', '<option value="nb">Negative binomial (NB2), recommended for overdispersed counts</option><option value="poisson">Poisson</option>')) + lab('Numeric predictors', checks('lbVars', [x0].filter(k => k !== yc))) + `<label class="lab-inline"><input type="checkbox" id="lbLogX" checked> Use log(x + 1) for count predictors</label>` + lab('Categorical predictor (optional)', sel('lbCat', opt(c, '', 'None'))); }
    if (kind === 'norm') return lab('Variables', checks('lbVars', [y0, x0])) + lab('Transformation', sel('lbTr', TR)) + '<p class="muted text-xs">Shapiro–Wilk (3 to 5,000 values) and D\'Agostino–Pearson K² (8 or more values), with a normal Q–Q plot for each variable.</p>';
    if (kind === 'pcor') { const ctl = has(['_age']); return lab('Variable X', sel('lbX', opt(n, x0))) + lab('Variable Y', sel('lbY', opt(n, y0))) + lab('Control for', checks('lbVars', ctl)) + lab('Coefficient', sel('lbM', '<option value="spearman">Spearman (rank-based, recommended for counts)</option><option value="pearson">Pearson</option>')); }
    if (kind === 'logit') {
      const bin = c.filter(v => levels(ds, v.k).length === 2); const minor = k => Math.min(...levels(ds, k).map(l => l[1])); const pre = (['_cited', '_x', '_att', '_news', '_policy', '_fcr1'].filter(k => bin.some(v => v.k === k)).concat(bin.map(v => v.k)).sort((p, q) => minor(q) - minor(p))[0]) || '';
      const o = bin.map(v => `<option value="c:${esc(v.k)}" ${v.k === pre ? 'selected' : ''}>${esc(v.l)}</option>`).join('') + n.map(v => `<option value="g:${esc(v.k)}" ${!pre && v.k === y0 ? 'selected' : ''}>${esc(v.l)} above zero</option>`).join('');
      const px = has(['_best', '_age']).length ? has(['_best', '_age']) : [x0];
      return lab('Binary outcome', sel('lbBin', o)) + lab('Event (coded 1)', sel('lbEv', '')) + lab('Predictors', checks('lbVars', px)) + `<label class="lab-inline"><input type="checkbox" id="lbLogX" checked> Use log(x + 1) for count predictors</label>`;
    }
    if (kind === 'pca') return lab('Variables (3 to 14)', checks('lbVars', has(CMAT_KEYS).length >= 3 ? has(CMAT_KEYS).slice(0, 8) : n.slice(0, 6).map(v => v.k))) + `<label class="lab-inline"><input type="checkbox" id="lbLogX" checked> Use log(x + 1) for count variables</label>` + lab('Components to retain', sel('lbNc', '<option value="0">Kaiser criterion (eigenvalue above 1)</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option>')) + `<label class="lab-inline"><input type="checkbox" id="lbRot" checked> Varimax rotation (Kaiser normalisation)</label>`;
    return '';
  }
  function levels(ds, k) { const c = {}; ds.rows.forEach(r => { const v = r[k]; if (v !== '' && v !== null && v !== undefined) c[v] = (c[v] || 0) + 1; }); return Object.entries(c).sort((a, b) => k === 'year' || /^c\d+c$/.test(k) && !isNaN(+a[0]) ? (+a[0] - +b[0]) : b[1] - a[1]); }
  function fillAB(ds) { const g = $('#lbGrp')?.value; if (!g || !$('#lbA')) return; const L = levels(ds, g); const o = L.map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (n = ${n})</option>`).join(''); $('#lbA').innerHTML = o; $('#lbB').innerHTML = o; if (L[1]) $('#lbB').value = L[1][0]; }
  function fillSub(ds) { const k = $('#lbSubVar').value; $('#lbSubVal').innerHTML = k ? levels(ds, k).map(([v, n]) => `<option value="${esc(v)}">${esc(v)} (n = ${n})</option>`).join('') : ''; $('#lbSubVal').disabled = !k; }

  function labUI(host, ds) {
    LAB.ds = ds; const kind = LAB.kind || 'desc';
    host.innerHTML = `<div class="lab-grid">
      <aside class="panel lab-side" aria-label="Analysis settings">
        <div class="lab-ds"><span class="lbl">Dataset</span><b>${esc(ds.name)}</b><span class="muted text-xs">${fmt(ds.rows.length)} records · ${ds.num.length} numeric · ${ds.cat.length} grouping variables</span>${ds.bib && Object.keys(ds.bib).length ? `<span class="muted text-xs">Bibliographic fields: ${Object.keys(ds.bib).map(f => BIB_LBL[f]).join(', ')}</span>` : ''}</div>
        ${lab('Analysis', sel('lbKind', KINDS.map(([k, l]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${l}</option>`).join('')))}
        <div id="lbFields" class="space-y-3">${fields(kind, ds)}</div>
        <details class="lab-sub"><summary>Subset (optional)</summary><div class="space-y-2 mt-2">${lab('Only records where', sel('lbSubVar', opt(ds.cat, '', 'No subset')))}${sel('lbSubVal', '', 'disabled')}</div></details>
        ${lab('Figure export size', sel('lbSize', '<option value="auto">Default for each figure</option><option value="double">Two-column (7 in wide)</option><option value="mid">One-and-a-half column (5.5 in wide)</option><option value="single">One-column (3.5 in wide)</option>'))}
        <button class="btn w-full" id="lbRun">Run analysis</button>
        <button class="btn-o w-full" id="lbStd" title="Runs descriptive statistics, normality, coverage, inequality, the correlation matrix, the trend and PCA in one step">Standard report (one click)</button>
        <p class="muted text-xs">Missing values are excluded pairwise. Tests are two-sided at α = .05.</p>
      </aside>
      <div id="lbRes" class="lab-res"><section class="panel lab-empty"><h3 class="h3">Choose an analysis and run it</h3><p class="muted text-sm mt-2">Results appear here with a statistics table, a report-ready sentence, a figure and a CSV of the result. Every run is recorded in the analysis log below and in the Excel workbook (sheet Analysis_log).</p></section></div>
    </div>
    <section class="panel mt-6"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Analysis log</h3><span class="flex gap-2 flex-wrap"><button class="btn-o" id="lbAllX">All results (Excel)</button><button class="btn-o" id="lbAllW">All results (Word)</button><button class="btn-o" id="lbAllF">All figures (ZIP, 600 dpi)</button><button class="btn-o" id="lbLogCsv">Export log (CSV)</button><button class="btn-o" id="lbLogClr">Clear</button></span></div><div id="lbLog" class="mt-3"></div></section>`;
    const bind = () => { $('#lbGrp')?.addEventListener('change', () => fillAB(ds)); fillAB(ds); $('#lbBin')?.addEventListener('change', () => fillEv(ds)); fillEv(ds); };
    $('#lbKind').onchange = () => { LAB.kind = $('#lbKind').value; $('#lbFields').innerHTML = fields(LAB.kind, ds); bind(); };
    $('#lbSubVar').onchange = () => fillSub(ds); bind();
    $('#lbRun').onclick = () => { try { run(ds); } catch (e) { console.error(e); $('#lbRes').innerHTML = `<section class="panel"><p class="caveat">The analysis could not be run: ${esc(e.message)}</p></section>`; } };
    $('#lbLogCsv').onclick = () => LAB.log.length ? download(`somemetric_analysis_log_${new Date().toISOString().slice(0, 10)}.csv`, toCSVrows(LAB.log), 'text/csv') : toast('The log is empty');
    $('#lbLogClr').onclick = () => { LAB.log = []; LAB.runs = []; drawLog(); };
    $('#lbAllX').onclick = allExcel;
    $('#lbAllW').onclick = () => wordOut(LAB.runs, 'analysis_tables', 'SoMeMetric analysis results');
    $('#lbAllF').onclick = () => allFigures().catch(e => toast('Figures could not be rendered: ' + e.message));
    $('#lbStd').onclick = () => standardReport(ds, bind);
    $('#lbSize').onchange = () => applySize();
    drawLog();
  }
  function drawLog() {
    const h = $('#lbLog'); if (!h) return;
    h.innerHTML = LAB.log.length ? `<div class="overflow-auto"><table class="tbl"><thead><tr><th>#</th><th>Time</th><th>Analysis</th><th>Variables</th><th>Subset</th><th class="r">n</th><th>Result</th></tr></thead><tbody>${LAB.log.map(l => `<tr><td>${l.No}</td><td class="mono text-xs">${esc(l.Time.slice(11, 19))}</td><td>${esc(l.Analysis)}</td><td>${esc(l.Variables)}</td><td>${esc(l.Subset || '–')}</td><td class="r">${fmt(l.n)}</td><td class="text-xs">${esc(l.Result)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted text-sm">No analyses run yet.</p>';
  }
  const lbl = (ds, k) => (ds.num.concat(ds.cat).find(v => v.k === k) || { l: k }).l;
  const checked = id => [...document.querySelectorAll(`#${id} input:checked`)].map(i => i.value);

  /* ---------------- run ---------------- */
  function run(ds, runOpt = {}) {
    const kind = $('#lbKind').value; const sv = $('#lbSubVar').value, sval = $('#lbSubVal').value;
    const rows = sv ? ds.rows.filter(r => String(r[sv]) === sval) : ds.rows; const subset = sv ? `${lbl(ds, sv)} = ${sval}` : '';
    if (rows.length < 3) throw new Error('Fewer than three records remain after subsetting.');
    const col = k => rows.map(r => numOr(r[k]));
    const out = { kind, subset, cautions: [], quiet: !!runOpt.quiet }; let res;
    if (kind === 'desc') res = runDesc(ds, rows, col, out);
    if (kind === 'corr') res = runCorr(ds, rows, col, out);
    if (kind === 'two') res = runTwo(ds, rows, col, out);
    if (kind === 'k') res = runK(ds, rows, col, out);
    if (kind === 'chi') res = runChi(ds, rows, out);
    if (kind === 'ols') res = runOls(ds, rows, col, out);
    if (kind === 'ineq') res = runIneq(ds, rows, col, out);
    if (kind === 'bib') res = runBib(ds, rows, col, out);
    if (kind === 'jrnl') res = runJrnl(ds, rows, col, out);
    if (kind === 'auth') res = runAuth(ds, rows, col, out);
    if (kind === 'prev') res = runPrev(ds, rows, col, out);
    if (kind === 'cmat') res = runCmat(ds, rows, col, out);
    if (kind === 'trend') res = runTrend(ds, rows, col, out);
    if (kind === 'nb') res = runNb(ds, rows, col, out);
    if (kind === 'norm') res = runNorm(ds, rows, col, out);
    if (kind === 'pcor') res = runPcor(ds, rows, col, out);
    if (kind === 'logit') res = runLogit(ds, rows, col, out);
    if (kind === 'pca') res = runPca(ds, rows, col, out);
    if (!res) return;
    LAB.last = res; LAB.runs.push({ no: LAB.log.length + 1, kind, subset, res, cautions: out.cautions.slice() });
    LAB.log.push({ No: LAB.log.length + 1, Time: new Date().toISOString(), Dataset: ds.name, Analysis: KINDS.find(k => k[0] === kind)[1], Variables: res.vars, Subset: subset, n: res.n, Result: res.sentence });
    drawLog(); if (!out.quiet) render(res, out);
    return res;
  }
  function render(res, out) {
    const cav = out.cautions.length ? `<ul class="lab-cav">${out.cautions.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : '';
    $('#lbRes').innerHTML = `<section class="panel"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">${esc(res.title)}</h3><span class="flex gap-2 flex-wrap"><button class="btn-o" id="lbCopy">Copy sentence</button><button class="btn-o" id="lbCsv">Result (CSV)</button><button class="btn-o" id="lbDocx">Tables (Word)</button></span></div>
      ${out.subset ? `<p class="muted text-xs mt-1">Subset: ${esc(out.subset)}</p>` : ''}
      <p class="lab-sentence mt-3" id="lbSentence">${esc(res.sentence)}</p>${cav}
      ${res.tables.map(t => `<h4 class="lab-h4">${esc(t.title)}</h4>${t.rows.length ? tbl(t.limit ? t.rows.slice(0, t.limit) : t.rows, t.num) : ''}${t.limit && t.rows.length > t.limit ? `<p class="muted text-xs mt-1">First ${fmt(t.limit)} of ${fmt(t.rows.length)} rows shown; the CSV and the Excel workbook contain all rows.</p>` : ''}`).join('')}</section>
      ${figList(res).map((f, i) => `<div class="mt-6">${figCard('lab-fig-' + i, f.title, f.caption, { h: f.h || 340 })}</div>`).join('')}`;
    $('#lbCopy').onclick = () => { copyText(res.sentence, 'Sentence copied'); };
    $('#lbDocx').onclick = () => { const r = LAB.runs.find(x => x.res === res); wordOut(r ? [r] : [{ no: 1, res, subset: out.subset, cautions: out.cautions }], res.file + '_tables', res.title); };
    $('#lbCsv').onclick = () => download(`somemetric_${res.file}_${new Date().toISOString().slice(0, 10)}.csv`, toCSVrows(res.tables.flatMap(t => t.rows.map(r => Object.assign({ Table: t.title }, r)))), 'text/csv');
    figList(res).forEach((f, i) => { f.def.base = f.def.base || { wIn: f.def.wIn || 7, hIn: f.def.hIn || 4.4 }; registerFigure('lab-fig-' + i, f.def); }); applySize();
  }
  const figList = res => res.figs || (res.fig ? [res.fig] : []);
  function applySize() {
    const res = LAB.last; if (!res) return; const w = SIZES[$('#lbSize')?.value || 'auto'];
    figList(res).forEach(f => { const b = f.def.base || { wIn: f.def.wIn || 7, hIn: f.def.hIn || 4.4 }; if (!w) { f.def.wIn = b.wIn; f.def.hIn = b.hIn; } else { f.def.wIn = w; f.def.hIn = +Math.max(b.hIn * w / b.wIn, w * (w < 4 ? .72 : .6)).toFixed(2); } });
  }
  function allExcel() {
    if (!LAB.runs.length) return toast('No analyses run yet'); if (!window.XLSX) return toast('Excel library is still loading; try again in a moment');
    const wb = XLSX.utils.book_new(); const used = new Set();
    const add = (rows, name) => { let n = name.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31); let i = 2; while (used.has(n.toLowerCase())) { const sfx = ` (${i++})`; n = name.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31 - sfx.length) + sfx; } used.add(n.toLowerCase()); const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No rows' }]); XLSX.utils.book_append_sheet(wb, ws, n); };
    add(LAB.log, 'Analysis_log');
    const D = LAB.ds; if (D && D.bib && Object.keys(D.bib).length) { const ex = ['_best', 'dimensions', 'recent', 'fcr', 'altmetric', 'altX', 'altNews', 'altPolicy', 'altMendeley'].filter(k => D.num.some(v => v.k === k)); add(D.rows.map((r, i) => { const o = { No: i + 1 }; ['au', 'yr', 'ti', 'jn', 'vol', 'iss', 'pg', 'pub', 'ty', 'doi'].filter(f => D.bib[f]).forEach(f => { o[BIB_LBL[f]] = bibTxt(r, D, f); }); if (D.bib.au) o['Number of authors'] = authorsOf(bibTxt(r, D, 'au')).length || null; ex.forEach(k => { o[lbl(D, k)] = isNum(numOr(r[k])) ? numOr(r[k]) : null; }); return o; }), 'Bibliographic_records'); }
    LAB.runs.forEach(r => { const rows = []; rows.push({ Table: 'Report sentence', Result: r.res.sentence }); if (r.subset) rows.push({ Table: 'Subset', Result: r.subset }); r.res.tables.forEach(t => t.rows.forEach(x => rows.push(Object.assign({ Table: t.title }, x)))); add(rows, `${r.no}_${r.res.file}`); figList(r.res).forEach((f, i) => { if (f.def.data) add(f.def.data(), `${r.no}_fig${i + 1}_data`); }); });
    XLSX.writeFile(wb, `somemetric_analysis_results_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }
  function tbl(rows, num = []) {
    if (!rows.length) return '<p class="muted text-sm">No data.</p>'; const ks = Object.keys(rows[0]);
    const cell = (v, k) => isNum(v) && /^(Year|Publication year|First year|Last year|Rank|No)$/i.test(k) ? String(v) : isNum(v) && / %|\(%\)$/.test(k) ? f2(v, 1) : isNum(v) ? (Number.isInteger(v) ? fmt(v) : (Math.abs(v) < .001 && v !== 0 ? v.toExponential(2) : f2(v, 3))) : esc(v ?? '–');
    return `<div class="overflow-auto"><table class="tbl"><thead><tr>${ks.map(k => `<th class="${num.includes(k) || isNum(rows[0][k]) ? 'r' : ''}">${esc(k)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${ks.map(k => `<td class="${isNum(r[k]) ? 'r' : typeof r[k] === 'string' && r[k].length > 28 ? 'lab-wide' : ''}">${cell(r[k], k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function skewCaution(out, d, name) { if (d && isNum(d.skewness) && Math.abs(d.skewness) > 2) out.cautions.push(`${name} is strongly right-skewed (skewness ${f2(d.skewness)}); medians and rank-based tests describe it better than means.`); if (d && d.zeros_pct > 30) out.cautions.push(`${f2(d.zeros_pct, 1)}% of values of ${name} are zero.`); }

  function runDesc(ds, rows, col, out) {
    const vars = checked('lbVars'); if (!vars.length) throw new Error('Select at least one variable.');
    const g = $('#lbGrp').value; const T = [];
    const line = (name, d, grp) => Object.assign(grp !== undefined ? { Group: grp } : {}, { Variable: name, n: d.n, Missing: d.missing, Mean: d.mean, SD: d.sd, '95% CI low': d.ci_low, '95% CI high': d.ci_high, Median: d.median, Q1: d.q1, Q3: d.q3, Min: d.min, Max: d.max, Skewness: d.skewness, 'Excess kurtosis': d.kurtosis, 'Zeros %': d.zeros_pct });
    vars.forEach(k => { const d = ST.describe(col(k)); T.push(line(lbl(ds, k), d)); skewCaution(out, d, lbl(ds, k)); });
    const G = g ? levels({ rows }, g).slice(0, 15).map(([v]) => v) : [];
    const T2 = g ? vars.flatMap(k => G.map(v => line(lbl(ds, k), ST.describe(rows.filter(r => String(r[g]) === v).map(r => numOr(r[k]))), v))) : [];
    const k0 = vars[0], d0 = ST.describe(col(k0));
    const sentence = `${lbl(ds, k0)} (n = ${fmt(d0.n)}) had a median of ${f2(d0.median)} (IQR ${f2(d0.q1)}–${f2(d0.q3)}) and a mean of ${f2(d0.mean)} (SD = ${f2(d0.sd)}), with values from ${f2(d0.min)} to ${f2(d0.max)}.`;
    let fig;
    if (g) { const st = G.map(v => ST.describe(rows.filter(r => String(r[g]) === v).map(r => numOr(r[k0])))); fig = boxFig(`${lbl(ds, k0)} by ${lbl(ds, g)}`, G, st, lbl(ds, k0)); }
    else fig = histFig(col(k0), lbl(ds, k0));
    return { title: 'Descriptive statistics', vars: vars.map(k => lbl(ds, k)).join('; ') + (g ? ` by ${lbl(ds, g)}` : ''), n: d0.n, sentence, file: 'descriptives', tables: [{ title: 'Whole set', rows: T }, ...(g ? [{ title: `By ${lbl(ds, g)}`, rows: T2 }] : [])], fig };
  }
  function runCorr(ds, rows, col, out) {
    const kx = $('#lbX').value, ky = $('#lbY').value, m = $('#lbM').value; if (kx === ky) throw new Error('Choose two different variables.');
    const x = col(kx), y = col(ky); const ms = m === 'both' ? ['spearman', 'pearson'] : [m]; const R = ms.map(mm => ST.corrTest(x, y, mm));
    if (R[0].r === null) throw new Error('Fewer than four complete pairs, or a variable has no variation.');
    if (ms.includes('pearson')) { const d = ST.describe(x), e = ST.describe(y); if (Math.abs(d.skewness) > 2 || Math.abs(e.skewness) > 2) out.cautions.push('At least one variable is strongly skewed, so Pearson r is sensitive to a few extreme values; Spearman ρ is preferable.'); }
    if (R[0].n < 30) out.cautions.push('Fewer than 30 complete pairs; the confidence interval is wide.');
    const s = R[0]; const sym = s.method === 'spearman' ? 'rs' : 'r';
    const sentence = `A ${s.method === 'spearman' ? 'Spearman rank' : 'Pearson'} correlation indicated a ${strength(s.r)} ${s.r >= 0 ? 'positive' : 'negative'} association between ${lbl(ds, kx)} and ${lbl(ds, ky)}, ${sym}(${s.df}) = ${f3n(s.r)}, 95% CI [${f3n(s.ci_low)}, ${f3n(s.ci_high)}], p ${pS(s.p)}, n = ${fmt(s.n)}.`;
    const T = R.map(r => ({ Coefficient: r.method === 'spearman' ? 'Spearman ρ' : 'Pearson r', n: r.n, Estimate: r.r, '95% CI low': r.ci_low, '95% CI high': r.ci_high, t: r.t, df: r.df, p: r.p, 'Shared variance (r²)': r.r2, Strength: strength(r.r) }));
    const logAx = $('#lbLogAx').checked; const pts = []; x.forEach((v, i) => { if (isNum(v) && isNum(y[i])) pts.push({ x: logAx ? v + 1 : v, y: logAx ? y[i] + 1 : y[i] }); });
    const P = pal(); const neg = pts.some(p => p.x <= 0 || p.y <= 0); const lg = logAx && !neg;
    if (logAx && neg) out.cautions.push('Log axes were switched off because the data contain values below zero.');
    const fig = { title: `${lbl(ds, ky)} against ${lbl(ds, kx)}`, caption: `${lg ? 'Log axes (value + 1). ' : ''}${T.map(t => `${t.Coefficient} = ${f3n(t.Estimate)}`).join('; ')}; n = ${fmt(s.n)}.`, def: { title: 'Scatter plot', file: 'fig_lab_scatter', build: () => ({ type: 'scatter', data: { datasets: [{ label: `${sym} = ${f3n(s.r)}`, data: pts, backgroundColor: P[0] + '99', borderColor: P[0], pointRadius: 3 }] }, options: baseOpts({ scales: { x: axis(lbl(ds, kx) + (lg ? ' + 1' : ''), lg ? { type: 'logarithmic' } : {}), y: axis(lbl(ds, ky) + (lg ? ' + 1' : ''), lg ? { type: 'logarithmic' } : {}) } }) }), data: () => pts } };
    return { title: 'Correlation', vars: `${lbl(ds, kx)} × ${lbl(ds, ky)}`, n: s.n, sentence, file: 'correlation', tables: [{ title: 'Correlation coefficients', rows: T }], fig };
  }
  function runTwo(ds, rows, col, out) {
    const ky = $('#lbY').value, g = $('#lbGrp').value, A = $('#lbA').value, Bv = $('#lbB').value, tr = $('#lbTr').value; if (!g) throw new Error('No grouping variable is available.'); if (A === Bv) throw new Error('Choose two different groups.');
    const ga = rows.filter(r => String(r[g]) === A).map(r => numOr(r[ky])), gb = rows.filter(r => String(r[g]) === Bv).map(r => numOr(r[ky]));
    const mw = ST.mannWhitney(ga, gb); if (mw.U === null) throw new Error('Each group needs at least two values.');
    const T = tr === 'log1p' ? v => log1p(v) : v => v; const w = ST.welch(ga.map(T), gb.map(T));
    const da = ST.describe(ga), db = ST.describe(gb);
    if (Math.min(mw.n1, mw.n2) < 20) out.cautions.push('At least one group has fewer than 20 values; the normal approximation used for the Mann–Whitney p-value is less accurate in small groups.');
    const eff = Math.abs(mw.r_rb) < .1 ? 'negligible' : Math.abs(mw.r_rb) < .3 ? 'small' : Math.abs(mw.r_rb) < .5 ? 'medium' : 'large';
    const sentence = `${lbl(ds, ky)} ${mw.p < .05 ? 'differed significantly' : 'did not differ significantly'} between ${A} (Mdn = ${f2(mw.median1)}, n = ${fmt(mw.n1)}) and ${Bv} (Mdn = ${f2(mw.median2)}, n = ${fmt(mw.n2)}), Mann–Whitney U = ${fmt(Math.round(mw.U * 10) / 10)}, z = ${f2(mw.z)}, p ${pS(mw.p)}, rank-biserial r = ${f3n(mw.r_rb)} (${eff} effect).`;
    const tab1 = [{ Group: A, n: da.n, Mean: da.mean, SD: da.sd, Median: da.median, Q1: da.q1, Q3: da.q3, 'Mean rank': mw.meanRank1 }, { Group: Bv, n: db.n, Mean: db.mean, SD: db.sd, Median: db.median, Q1: db.q1, Q3: db.q3, 'Mean rank': mw.meanRank2 }];
    const tab2 = [{ Test: 'Mann–Whitney U (normal approximation, tie and continuity corrected)', Statistic: mw.U, z: mw.z, p: mw.p, 'Effect size': mw.r_rb, 'Effect measure': 'rank-biserial r' }, { Test: `Welch t test${tr === 'log1p' ? ' on log(x + 1)' : ''}`, Statistic: w.t, z: null, p: w.p, 'Effect size': w.hedges_g, 'Effect measure': `Hedges g; df = ${f2(w.df)}; difference ${f2(w.diff, 3)} [${f2(w.ci_low, 3)}, ${f2(w.ci_high, 3)}]` }];
    const fig = boxFig(`${lbl(ds, ky)}: ${A} and ${Bv}`, [A, Bv], [da, db], lbl(ds, ky));
    return { title: 'Comparison of two groups', vars: `${lbl(ds, ky)} by ${lbl(ds, g)} (${A} vs ${Bv})`, n: mw.n1 + mw.n2, sentence, file: 'two_groups', tables: [{ title: 'Group summary', rows: tab1 }, { title: 'Tests', rows: tab2 }], fig };
  }
  function runK(ds, rows, col, out) {
    const ky = $('#lbY').value, g = $('#lbGrp').value, mn = +$('#lbMin').value; if (!g) throw new Error('No grouping variable is available.');
    let L = levels({ rows }, g).filter(([, n]) => n >= mn); const dropped = levels({ rows }, g).length - L.length; if (L.length > 15) { out.cautions.push(`Only the 15 largest groups are analysed.`); L = [...L].sort((a, b) => b[1] - a[1]).slice(0, 15); }
    if (dropped) out.cautions.push(`${dropped} group(s) with fewer than ${mn} records were excluded.`);
    if (L.length < 2) throw new Error('Fewer than two groups are large enough.');
    if (g === 'year' || /^c\d+c$/.test(g)) L.sort((a, b) => (+a[0] - +b[0]) || a[0].localeCompare(b[0]));
    const groups = L.map(([v]) => ({ name: v, x: rows.filter(r => String(r[g]) === v).map(r => numOr(r[ky])) }));
    const kw = ST.kruskal(groups); if (kw.H === null) throw new Error('Not enough values to compare.');
    if (g === 'year' && ['_best', 'dimensions', 'recent', 'altMendeley', 'altReaders'].includes(ky)) out.cautions.push('Older outputs have had longer to accumulate citations and readers; differences between publication years are expected and partly reflect age, not quality. Field-normalised indicators (FCR) are less affected.');
    const sig = kw.posthoc.filter(p => p.p_holm < .05);
    const sentence = `A Kruskal–Wallis test showed that ${lbl(ds, ky)} ${kw.p < .05 ? 'differed significantly' : 'did not differ significantly'} across ${kw.k} groups of ${lbl(ds, g)}, H(${kw.df}) = ${f2(kw.H)}, p ${pS(kw.p)}, ε² = ${f3n(kw.epsilon2)}, N = ${fmt(kw.N)}. Dunn's post-hoc tests with Holm correction identified ${sig.length} of ${kw.posthoc.length} pairwise differences as significant.`;
    const st = groups.map(gr => ST.describe(gr.x));
    const T1 = kw.groups.map((gr, i) => ({ Group: gr.name, n: gr.n, Median: gr.median, Q1: st[i].q1, Q3: st[i].q3, Mean: st[i].mean, 'Mean rank': gr.meanRank }));
    const T2 = kw.posthoc.map(p => ({ 'Group A': p.a, 'Group B': p.b, z: p.z, 'p (unadjusted)': p.p, 'p (Holm)': p.p_holm, Significant: p.p_holm < .05 ? 'Yes' : 'No' }));
    const fig = boxFig(`${lbl(ds, ky)} by ${lbl(ds, g)}`, groups.map(x => x.name), st, lbl(ds, ky));
    return { title: 'Comparison of several groups', vars: `${lbl(ds, ky)} by ${lbl(ds, g)}`, n: kw.N, sentence, file: 'kruskal_wallis', tables: [{ title: 'Group summary', rows: T1 }, { title: `Test: H(${kw.df}) = ${f2(kw.H)}, p ${pS(kw.p)}, ε² = ${f3n(kw.epsilon2)}`, rows: [] }, { title: "Dunn's pairwise comparisons (Holm-adjusted)", rows: T2 }].filter(t => t.rows.length || t.title.startsWith('Test')), fig };
  }
  function runChi(ds, rows, out) {
    const kr = $('#lbR').value, kc = $('#lbC').value; if (!kr || !kc || kr === kc) throw new Error('Choose two different grouping variables.');
    const use = rows.filter(r => r[kr] !== '' && r[kr] != null && r[kc] !== '' && r[kc] != null);
    const Rl = levels({ rows: use }, kr).slice(0, 12).map(x => x[0]), Cl = levels({ rows: use }, kc).slice(0, 12).map(x => x[0]);
    const tab = Rl.map(a => Cl.map(b => use.filter(r => String(r[kr]) === a && String(r[kc]) === b).length));
    const c = ST.chiSquare(Rl, Cl, tab); if (c.chi2 === null) throw new Error('Each variable needs at least two categories.');
    if (c.low_expected_pct > 20) out.cautions.push(`${f2(c.low_expected_pct, 0)}% of cells have an expected count below 5, so the chi-square approximation is unreliable${c.p_fisher !== undefined ? '; use the Fisher exact p-value' : '; consider merging categories'}.`);
    const pRep = c.p_fisher !== undefined && c.low_expected_pct > 20 ? `Fisher's exact p ${pS(c.p_fisher)}` : `p ${pS(c.p)}`;
    const sentence = `A chi-square test of independence ${c.p < .05 ? 'showed a significant association' : 'showed no significant association'} between ${lbl(ds, kr)} and ${lbl(ds, kc)}, χ²(${c.df}, N = ${fmt(c.N)}) = ${f2(c.chi2)}, ${pRep}, Cramér's V = ${f3n(c.cramer_v)}${isNum(c.odds_ratio) ? `, odds ratio = ${f2(c.odds_ratio)}` : ''}.`;
    const T1 = Rl.map((a, i) => Object.assign({ [lbl(ds, kr)]: a }, Object.fromEntries(Cl.map((b, j) => [b, tab[i][j]])), { Total: tab[i].reduce((s, v) => s + v, 0) }));
    const T2 = Rl.map((a, i) => { const t = tab[i].reduce((s, v) => s + v, 0); return Object.assign({ [lbl(ds, kr)]: a }, Object.fromEntries(Cl.map((b, j) => [b + ' %', t ? +(tab[i][j] / t * 100).toFixed(1) : null]))); });
    const T3 = [{ Test: 'Pearson chi-square', Statistic: c.chi2, df: c.df, p: c.p }, ...(c.chi2_yates !== undefined ? [{ Test: 'Chi-square with Yates correction', Statistic: c.chi2_yates, df: 1, p: c.p_yates }, { Test: 'Fisher exact (two-sided)', Statistic: null, df: null, p: c.p_fisher }] : []), { Test: "Cramér's V", Statistic: c.cramer_v, df: null, p: null }, { Test: 'Smallest expected count', Statistic: c.min_expected, df: null, p: null }];
    const P = pal();
    const fig = { title: `${lbl(ds, kc)} within ${lbl(ds, kr)}`, caption: 'Row percentages (each bar sums to 100%).', h: 300, def: { title: 'Row percentages', file: 'fig_lab_crosstab', build: () => ({ type: 'bar', data: { labels: Rl, datasets: Cl.map((b, j) => ({ label: b, data: T2.map(r => r[b + ' %']), backgroundColor: P[j % P.length] })) }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Share of row (%)', { stacked: true, max: 100 }), y: axis('', { stacked: true }) } }) }), data: () => T2 } };
    return { title: 'Association between categories', vars: `${lbl(ds, kr)} × ${lbl(ds, kc)}`, n: c.N, sentence, file: 'crosstab', tables: [{ title: 'Observed counts', rows: T1 }, { title: 'Row percentages', rows: T2 }, { title: 'Tests', rows: T3 }], fig };
  }
  function runOls(ds, rows, col, out) {
    const ky = $('#lbY').value, trY = $('#lbTrY').value, xs = checked('lbVars').filter(k => k !== ky), logX = $('#lbLogX').checked, kc = $('#lbCat').value, hc3 = $('#lbHC3').checked;
    if (!xs.length && !kc) throw new Error('Select at least one predictor.');
    const ty = trY === 'log1p' ? log1p : v => v; const y = col(ky).map(ty);
    const isCount = k => { const v = col(k).filter(isNum); return v.length && v.every(t => t >= 0 && Number.isInteger(t)); };
    const tx = xs.map(k => logX && isCount(k) ? log1p : v => v); const names = xs.map((k, i) => (logX && isCount(k) ? 'log(' + lbl(ds, k) + ' + 1)' : lbl(ds, k)));
    let lev = [], ref = '';
    if (kc) { const L = levels({ rows }, kc).filter(([, n]) => n >= 5); if (L.length < 2) throw new Error('The categorical predictor needs at least two categories with five or more records.'); ref = L[0][0]; lev = L.slice(1, 10).map(x => x[0]); lev.forEach(v => names.push(`${lbl(ds, kc)}: ${v} (vs ${ref})`)); }
    const keep = kc ? new Set([ref, ...lev]) : null;
    const X = rows.map(r => { if (keep && !keep.has(String(r[kc]))) return xs.map(() => NaN).concat(lev.map(() => NaN)); return xs.map((k, i) => tx[i](numOr(r[k]))).concat(lev.map(v => String(r[kc]) === v ? 1 : 0)); });
    const m = ST.ols(y, X, names, { robust: hc3 }); if (m.error) throw new Error(m.error);
    if (m.n < 10 * (m.k + 1)) out.cautions.push(`Only ${m.n} complete cases for ${m.k} predictors; at least ten cases per predictor are advisable.`);
    const hv = m.coef.filter(c => isNum(c.vif) && c.vif > 5); if (hv.length) out.cautions.push(`High collinearity (VIF > 5) for ${hv.map(c => c.term).join(', ')}.`);
    if (trY !== 'log1p') { const d = ST.describe(y); if (Math.abs(d.skewness) > 2) out.cautions.push('The outcome is strongly skewed; a log(x + 1) transformation is advisable for citation and attention counts.'); }
    out.cautions.push('Associations in observational bibliometric data are not causal effects. For count outcomes, negative binomial regression is a common alternative and can be run on the exported data.');
    const yName = (trY === 'log1p' ? 'log(' : '') + lbl(ds, ky) + (trY === 'log1p' ? ' + 1)' : '');
    const sigT = m.coef.slice(1).filter(c => c.p < .05).map(c => c.term);
    const sentence = `A linear regression of ${yName} on ${m.k} predictor${m.k > 1 ? 's' : ''} explained ${f2(m.R2 * 100, 1)}% of the variance (adjusted R² = ${f3n(m.adjR2)}), F(${m.k}, ${m.df_resid}) = ${f2(m.F)}, p ${pS(m.pF)}, n = ${fmt(m.n)}${hc3 ? ', with HC3 robust standard errors' : ''}. ${sigT.length ? `Significant predictors: ${sigT.join('; ')}.` : 'No predictor was significant at α = .05.'}`;
    const T = m.coef.map(c => Object.assign({ Term: c.term, B: c.b, SE: c.se, t: c.t, p: c.p, '95% CI low': c.ci_low, '95% CI high': c.ci_high }, trY === 'log1p' ? { 'Change in Y + 1 (%)': c.term === '(Intercept)' ? null : (Math.exp(c.b) - 1) * 100 } : {}, { VIF: c.vif ?? null }));
    const T2 = [{ Statistic: 'n (complete cases)', Value: m.n }, { Statistic: 'R²', Value: m.R2 }, { Statistic: 'Adjusted R²', Value: m.adjR2 }, { Statistic: 'F', Value: m.F }, { Statistic: 'p (F)', Value: m.pF }, { Statistic: 'Residual SE', Value: m.rmse }, { Statistic: 'Standard errors', Value: hc3 ? 'HC3 robust' : 'Classical (homoscedastic)' }];
    const C = m.coef.slice(1); const P = pal();
    const fig = { title: 'Coefficients with 95% confidence intervals', caption: `Outcome: ${yName}. Bars show the 95% CI; dots show the estimate; the zero line marks no association.`, h: Math.max(240, 60 + C.length * 34), def: { title: 'Coefficient plot', file: 'fig_lab_coefficients', build: () => ({ type: 'bar', data: { labels: C.map(c => wrapL(c.term)), datasets: [{ type: 'bar', label: '95% CI', data: C.map(c => [c.ci_low, c.ci_high]), backgroundColor: C.map(c => (c.p < .05 ? P[0] : '#9ca3af') + '88'), barThickness: 12 }, { type: 'line', label: 'Estimate', data: C.map(c => c.b), showLine: false, pointRadius: 5, pointBackgroundColor: '#111827', borderColor: '#111827' }] }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Coefficient (B)'), y: axis('', { ticks: { autoSkip: false, font: { family: FIG_FONT, size: 11 }, color: '#374151' } }) } }) }), data: () => C.map(c => ({ term: c.term, b: c.b, ci_low: c.ci_low, ci_high: c.ci_high, p: c.p })) } };
    return { title: 'Linear regression', vars: `${yName} ~ ${names.join(' + ')}`, n: m.n, sentence, file: 'regression', tables: [{ title: 'Coefficients', rows: T }, { title: 'Model fit', rows: T2 }], fig };
  }
  /* ---------------- v4.10 analyses ---------------- */
  const PREV_KEYS = ['_best', 'altmetric', 'altX', 'altNews', 'altBlogs', 'altPolicy', 'altWiki', 'altPatents', 'altReddit', 'altBluesky', 'altFb', 'altYoutube', 'altPeer', 'altMendeley'];
  const CMAT_KEYS = ['_best', 'recent', 'fcr', 'rcr', 'altmetric', 'altX', 'altNews', 'altBlogs', 'altPolicy', 'altWiki', 'altMendeley'];
  const pc = v => isNum(v) ? f2(v * 100, 1) : '–';
  const stars = p => !isNum(p) ? '' : p < .001 ? '***' : p < .01 ? '**' : p < .05 ? '*' : '';
  function yearVars(ds) {
    const ok = k => { const v = ds.rows.map(r => r[k]).filter(x => x !== '' && x !== null && x !== undefined); if (v.length < 3) return false; const y = v.map(x => +x).filter(x => Number.isInteger(x) && x >= 1900 && x <= 2100); return y.length / v.length >= .8 && new Set(y).size >= 3; };
    return [...ds.cat, ...ds.num].filter(v => ok(v.k)).filter((v, i, a) => a.findIndex(w => w.l === v.l) === i);
  }
  function concLabel(g) { return g < .3 ? 'low' : g < .5 ? 'moderate' : g < .7 ? 'high' : 'very high'; }
  function runIneq(ds, rows, col, out) {
    const k = $('#lbY').value, g = $('#lbGrp').value; const x = col(k);
    if (x.some(v => isNum(v) && v < 0)) throw new Error('Inequality measures need values of zero or more.');
    const I = ST.inequality(x); if (I.gini === null) throw new Error('Fewer than two values, or every value is zero.');
    const row = (name, r) => ({ Group: name, n: r.n, Total: r.total, Mean: r.mean, Median: r.median, Gini: r.gini, 'Gini 95% CI low': r.gini_ci_low, 'Gini 95% CI high': r.gini_ci_high, 'Gini (small-sample corrected)': r.gini_corrected, 'Top 1% share (%)': r.top1 * 100, 'Top 10% share (%)': r.top10 * 100, 'Top 20% share (%)': r.top20 * 100, 'Bottom 50% share (%)': r.bottom50 * 100, 'Zero values (%)': r.zeros_pct });
    const T = [row('All records', I)]; const curves = [{ name: 'All records', pts: I.lorenz }];
    if (g) { levels({ rows }, g).filter(([, n]) => n >= 5).slice(0, 6).forEach(([v]) => { const r = ST.inequality(rows.filter(q => String(q[g]) === v).map(q => numOr(q[k]))); if (r.gini !== null) { T.push(row(v, r)); curves.push({ name: v, pts: r.lorenz }); } }); }
    if (I.n < 30) out.cautions.push('Fewer than 30 values; the bootstrap interval for the Gini coefficient is imprecise.');
    out.cautions.push('The Gini coefficient is 0 when every record has the same value and approaches 1 when one record holds the whole total. Shares of the top 1% use at least one record, so they are coarse in small sets.');
    const sentence = `The distribution of ${lbl(ds, k)} across ${fmt(I.n)} records showed ${concLabel(I.gini)} concentration (Gini = ${f3n(I.gini)}, 95% bootstrap CI [${f3n(I.gini_ci_low)}, ${f3n(I.gini_ci_high)}], ${fmt(I.boot)} resamples); the top 10% of records accounted for ${pc(I.top10)}% of the total, the bottom half for ${pc(I.bottom50)}%, and ${f2(I.zeros_pct, 1)}% of records had a value of zero.`;
    const P = pal();
    const lor = { title: `Lorenz curve of ${lbl(ds, k)}`, caption: `The diagonal marks perfect equality; the further a curve bows below it, the more concentrated the indicator. ${T.map(t => `${t.Group}: Gini ${f3n(t.Gini)}`).join('; ')}.`, h: 360, square: true,
      def: { title: `Lorenz curve of ${lbl(ds, k)}`, file: 'fig_lab_lorenz', wIn: 6, hIn: 5, build: () => ({ type: 'scatter', data: { datasets: [{ label: 'Perfect equality', data: [{ x: 0, y: 0 }, { x: 100, y: 100 }], showLine: true, borderColor: '#6b7280', borderDash: [5, 4], borderWidth: 1.2, pointRadius: 0 }, ...curves.map((c, i) => ({ label: `${c.name} (G = ${f3n(T[i].Gini)})`, data: c.pts.map(p => ({ x: p.p * 100, y: p.L * 100 })), showLine: true, borderColor: P[i % P.length], backgroundColor: P[i % P.length], borderWidth: 2, pointRadius: 0 }))] }, options: baseOpts({ scales: { x: axis('Cumulative share of records (%)', { type: 'linear', min: 0, max: 100 }), y: axis(`Cumulative share of ${lbl(ds, k)} (%)`, { min: 0, max: 100 }) } }) }),
        data: () => curves.flatMap(c => c.pts.map(p => ({ group: c.name, records_pct: +(p.p * 100).toFixed(4), total_pct: +(p.L * 100).toFixed(4) }))) } };
    return { title: 'Distribution and inequality', vars: lbl(ds, k) + (g ? ` by ${lbl(ds, g)}` : ''), n: I.n, sentence, file: 'inequality', tables: [{ title: 'Concentration indicators', rows: T }], figs: [lor, histFig(x, lbl(ds, k))] };
  }
  function runPrev(ds, rows, col, out) {
    const ks = checked('lbVars'), g = $('#lbGrp').value; if (!ks.length) throw new Error('Select at least one indicator.');
    const one = (rs, k) => { const v = rs.map(r => numOr(r[k])).filter(isNum); const w = ST.wilson(v.filter(x => x > 0).length, v.length); return w; };
    const T = ks.map(k => { const w = one(rows, k); return { Indicator: lbl(ds, k), 'Records with a value': w.n, 'Records above zero': w.k, 'Share (%)': isNum(w.p) ? w.p * 100 : null, '95% CI low (%)': isNum(w.low) ? w.low * 100 : null, '95% CI high (%)': isNum(w.high) ? w.high * 100 : null }; }).filter(r => r['Records with a value'] > 0);
    if (!T.length) throw new Error('The selected indicators have no values.');
    T.sort((a, b) => b['Share (%)'] - a['Share (%)']);
    const L = g ? levels({ rows }, g).filter(([, n]) => n >= 5).slice(0, 6).map(x => x[0]) : [];
    const TG = L.length ? T.map(t => { const k = ks.find(q => lbl(ds, q) === t.Indicator); const o = { Indicator: t.Indicator }; L.forEach(v => { const w = one(rows.filter(r => String(r[g]) === v), k); o[`${v} (%)`] = isNum(w.p) ? w.p * 100 : null; o[`${v} 95% CI`] = isNum(w.p) ? `${f2(w.low * 100, 1)}–${f2(w.high * 100, 1)}` : '–'; o[`${v} n`] = w.n; }); return o; }) : [];
    const top = T.slice(0, 3).map(t => `${t.Indicator} ${f2(t['Share (%)'], 1)}% (95% CI [${f2(t['95% CI low (%)'], 1)}, ${f2(t['95% CI high (%)'], 1)}])`).join('; ');
    const sentence = `Across ${fmt(rows.length)} records, the share with at least one count was highest for ${top}${T.length > 3 ? `, and lowest for ${T[T.length - 1].Indicator} (${f2(T[T.length - 1]['Share (%)'], 1)}%)` : ''}. Intervals are Wilson score 95% confidence intervals.`;
    out.cautions.push('Coverage depends on the providers\' tracking: a record without an Altmetric record counts as missing, not as zero, and is excluded from the denominator.');
    const P = pal(); const labels = T.map(t => t.Indicator);
    const fig = { title: 'Share of records with any activity', caption: L.length ? `Bars show the share of records above zero in each group (${L.join(', ')}); confidence intervals are in the table.` : 'Bars show the share of records above zero; black lines show the Wilson 95% confidence interval.', h: Math.max(260, 70 + labels.length * (L.length ? 14 * L.length + 10 : 30)),
      def: { title: 'Share of records with any activity', file: 'fig_lab_coverage', build: () => ({ type: 'bar', data: { labels: labels.map(l => wrapL(l)), datasets: L.length ? L.map((v, i) => ({ label: v, data: TG.map(r => r[`${v} (%)`]), backgroundColor: P[i % P.length] })) : [{ label: '95% CI', data: T.map(t => [t['95% CI low (%)'], t['95% CI high (%)']]), backgroundColor: '#111827', barThickness: 3, grouped: false, order: 0 }, { label: 'Share (%)', data: T.map(t => t['Share (%)']), backgroundColor: P[0] + 'cc', borderColor: P[0], borderWidth: 1, grouped: false, order: 1, barPercentage: .7 }] }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Records above zero (%)', { min: 0, max: 100 }), y: axis('') } }) }), data: () => (L.length ? TG : T) } };
    return { title: 'Coverage of indicators', vars: labels.join(', ') + (L.length ? ` by ${lbl(ds, g)}` : ''), n: rows.length, sentence, file: 'coverage', tables: [{ title: 'Share of records above zero (Wilson 95% CI)', rows: T }, ...(TG.length ? [{ title: `By ${lbl(ds, g)}`, rows: TG }] : [])], fig };
  }
  function drawLabHeat(canvas, labels, M, scale = 1, Wf, Hf, title = '') {
    const n = labels.length; const box = canvas.parentElement; const W = Wf || box.clientWidth || 700; const left = Math.min(220, 40 + Math.max(...labels.map(l => l.length)) * 6.2), top = title ? 34 : 12;
    const lblH = Math.min(170, 30 + Math.max(...labels.map(l => l.length)) * 5.2); let cell = Math.max(20, Math.min(56, (W - left - 70) / n)); if (Hf) cell = Math.max(12, Math.min(cell, (Hf - top - lblH) / n)); const H = Hf || (top + cell * n + Math.min(170, 30 + Math.max(...labels.map(l => l.length)) * 5.2));
    canvas.width = W * scale; canvas.height = H * scale; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const x = canvas.getContext('2d'); x.setTransform(scale, 0, 0, scale, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const col = v => { if (v === null || !isNum(v)) return '#f3f4f6'; const t = Math.max(-1, Math.min(1, v)); const a = [255, 255, 255], pos = cfg.palette === 'grey' ? [40, 40, 40] : [0, 114, 178], neg = cfg.palette === 'grey' ? [170, 170, 170] : [213, 94, 0]; const c = t >= 0 ? pos : neg; const k = Math.abs(t); return `rgb(${a.map((v0, i) => Math.round(v0 + (c[i] - v0) * k)).join(',')})`; };
    if (title) { x.font = `600 13px ${FIG_FONT}`; x.fillStyle = '#111827'; x.textAlign = 'left'; x.fillText(title, left, 20); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const c = M[i][j]; const v = c ? c.r : null; x.fillStyle = col(v); x.fillRect(left + j * cell, top + i * cell, cell - 1, cell - 1);
      if (isNum(v) && cell >= 18) { x.fillStyle = Math.abs(v) > .55 ? '#fff' : '#111827'; x.font = `${Math.max(8, Math.round(cell / 4))}px ${FIG_FONT}`; x.textAlign = 'center'; x.fillText(i === j ? '1' : v.toFixed(2).replace(/^(-?)0\./, '$1.') + stars(c.p_holm), left + j * cell + cell / 2, top + i * cell + cell / 2 + 4); }
    }
    x.textAlign = 'right'; x.fillStyle = '#374151'; x.font = `11px ${FIG_FONT}`;
    labels.forEach((l, i) => x.fillText(l, left - 6, top + i * cell + cell / 2 + 4));
    labels.forEach((l, j) => { x.save(); x.translate(left + j * cell + cell / 2, top + n * cell + 6); x.rotate(-Math.PI / 3); x.textAlign = 'right'; x.fillText(l, 0, 4); x.restore(); });
    const lx = left + n * cell + 14; if (lx + 40 < W) { const hh = cell * n; for (let k = 0; k <= 40; k++) { x.fillStyle = col(1 - k / 20); x.fillRect(lx, top + k * (hh / 41), 12, hh / 41 + 1); } x.fillStyle = '#374151'; x.textAlign = 'left'; x.fillText('+1', lx + 16, top + 8); x.fillText('0', lx + 16, top + hh / 2 + 4); x.fillText('−1', lx + 16, top + hh); }
    return H;
  }
  function runCmat(ds, rows, col, out) {
    const ks = checked('lbVars'), m = $('#lbM').value; if (ks.length < 3) throw new Error('Select at least three variables.'); if (ks.length > 14) throw new Error('Select at most 14 variables.');
    const C = ST.corrMatrix(ks.map(col), m); const names = ks.map(k => lbl(ds, k)); const sym = m === 'spearman' ? 'ρ' : 'r';
    const ok = C.pairs.filter(p => isNum(p.r)); if (!ok.length) throw new Error('No pair has four or more complete values.');
    const sig = ok.filter(p => p.p_holm < .05); const best = [...ok].sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0];
    const T1 = names.map((nm, i) => Object.assign({ Variable: nm }, Object.fromEntries(names.map((nm2, j) => [nm2, i === j ? '1' : isNum(C.M[i][j]?.r) ? f3n(C.M[i][j].r) + stars(C.M[i][j].p_holm) : '–']))));
    const T2 = ok.map(p => ({ 'Variable A': names[p.i], 'Variable B': names[p.j], n: p.n, [sym]: p.r, '95% CI low': p.ci_low, '95% CI high': p.ci_high, p: p.p, 'p (Holm)': p.p_holm, Strength: strength(p.r) }));
    const rs = ok.map(p => p.r);
    const sentence = `${m === 'spearman' ? 'Spearman rank' : 'Pearson'} correlations among ${ks.length} indicators ranged from ${sym} = ${f3n(Math.min(...rs))} to ${f3n(Math.max(...rs))}; ${sig.length} of ${ok.length} pairs remained significant after Holm correction. The strongest association was between ${names[best.i]} and ${names[best.j]}, ${sym}(${best.df}) = ${f3n(best.r)}, 95% CI [${f3n(best.ci_low)}, ${f3n(best.ci_high)}], p ${pS(best.p)}, n = ${fmt(best.n)}.`;
    if (Math.min(...ok.map(p => p.n)) < 30) out.cautions.push('At least one pair has fewer than 30 complete values; its interval is wide.');
    out.cautions.push('Correlations are computed pairwise on complete pairs, so n can differ between cells. Stars: * p < .05, ** p < .01, *** p < .001 after Holm correction.');
    const ttl = `${m === 'spearman' ? 'Spearman' : 'Pearson'} correlation matrix`;
    const hEst = 12 + Math.max(20, Math.min(56, 620 / ks.length)) * ks.length + Math.min(170, 30 + Math.max(...names.map(l => l.length)) * 5.2);
    const fig = { title: ttl, caption: 'Cell values are correlation coefficients; stars mark Holm-adjusted significance. Blue shows positive and orange negative associations (Okabe–Ito colours).', h: Math.round(hEst + 10),
      def: { title: ttl, file: 'fig_lab_correlation_matrix', wIn: 7, hIn: 6, custom: (cv, scale, W, H) => drawLabHeat(cv, names, C.M, scale, W, H, W ? ttl : ''), data: () => T2 } };
    return { title: 'Correlation matrix', vars: names.join(', '), n: rows.length, sentence, file: 'correlation_matrix', tables: [{ title: `Matrix of ${sym} (Holm-adjusted significance)`, rows: T1 }, { title: 'All pairs', rows: T2 }], fig };
  }
  function runTrend(ds, rows, col, out) {
    const ky = $('#lbY').value, kt = $('#lbT').value, st = $('#lbStat').value, mn = +$('#lbMin').value; if (!kt) throw new Error('No time variable is available.');
    const by = {}; rows.forEach(r => { const t = +r[kt], v = numOr(r[ky]); if (Number.isInteger(t) && isNum(v)) (by[t] = by[t] || []).push(v); });
    const yrs = Object.keys(by).map(Number).sort((a, b) => a - b).filter(t => by[t].length >= mn); const dropped = Object.keys(by).length - yrs.length;
    if (yrs.length < 4) throw new Error(`Fewer than four years have ${mn} or more records.`);
    if (dropped) out.cautions.push(`${dropped} year(s) with fewer than ${mn} records were excluded.`);
    const SN = { median: 'median', mean: 'mean', share: 'share above zero (%)', total: 'total' };
    const T = yrs.map(t => { const d = ST.describe(by[t]); const v = st === 'median' ? d.median : st === 'mean' ? d.mean : st === 'share' ? by[t].filter(x => x > 0).length / by[t].length * 100 : d.sum; return { Year: t, n: d.n, [`Yearly ${SN[st]}`]: v, Median: d.median, Q1: d.q1, Q3: d.q3, Mean: d.mean, Total: d.sum }; });
    const yv = T.map(r => r[`Yearly ${SN[st]}`]); const mk = ST.mannKendall(yrs, yv);
    const dir = mk.p < .05 ? (mk.S > 0 ? 'a significant increasing' : 'a significant decreasing') : 'no significant monotonic';
    const sentence = `A Mann–Kendall test on the yearly ${SN[st]} of ${lbl(ds, ky)} over ${yrs.length} years (${yrs[0]}–${yrs[yrs.length - 1]}, ${fmt(T.reduce((s, r) => s + r.n, 0))} records) indicated ${dir} trend, τ = ${f3n(mk.tau)}, S = ${mk.S}, z = ${f2(mk.z)}, p ${pS(mk.p)}; Sen's slope = ${f2(mk.slope, 3)} per year, 95% CI [${f2(mk.slope_ci_low, 3)}, ${f2(mk.slope_ci_high, 3)}].`;
    if (['_best', 'dimensions', 'recent', 'altMendeley', 'altReaders', 'altmetric'].includes(ky) && st !== 'share') out.cautions.push('Older outputs have had longer to accumulate citations, readers and attention, so a decline towards recent years is expected and reflects age rather than quality. Field Citation Ratio is age-normalised.');
    if (yrs.length < 8) out.cautions.push('Fewer than eight time points; the Mann–Kendall test has little power.');
    const T2 = [{ Statistic: 'Years', Value: yrs.length }, { Statistic: 'Mann–Kendall S', Value: mk.S }, { Statistic: 'Variance of S', Value: mk.varS }, { Statistic: 'z (continuity corrected)', Value: mk.z }, { Statistic: 'p (two-sided)', Value: mk.p }, { Statistic: "Kendall's τ", Value: mk.tau }, { Statistic: "Sen's slope per year", Value: mk.slope }, { Statistic: "Sen's slope 95% CI low", Value: mk.slope_ci_low }, { Statistic: "Sen's slope 95% CI high", Value: mk.slope_ci_high }];
    const P = pal(); const yl = `${lbl(ds, ky)} (${SN[st]})`;
    const fig = { title: `Yearly ${SN[st]} of ${lbl(ds, ky)}`, caption: `${st === 'median' ? 'The shaded band spans the interquartile range. ' : ''}The dashed line is Sen's slope (${f2(mk.slope, 3)} per year; Mann–Kendall p ${pS(mk.p)}).`, h: 320,
      def: { title: `Yearly ${SN[st]} of ${lbl(ds, ky)}`, file: 'fig_lab_trend', build: () => ({ type: 'scatter', data: { datasets: [
        ...(st === 'median' ? [{ label: 'Q1', data: T.map(r => ({ x: r.Year, y: r.Q1 })), showLine: true, borderColor: P[0] + '55', backgroundColor: P[0] + '22', pointRadius: 0, borderWidth: 1 }, { label: 'Interquartile range', data: T.map(r => ({ x: r.Year, y: r.Q3 })), showLine: true, borderColor: P[0] + '55', backgroundColor: P[0] + '22', pointRadius: 0, borderWidth: 1, fill: '-1' }] : []),
        { label: `Yearly ${SN[st]}`, data: T.map((r, i) => ({ x: r.Year, y: yv[i] })), showLine: true, borderColor: P[0], backgroundColor: P[0], borderWidth: 2.2, pointRadius: 4 },
        { label: "Sen's slope", data: [yrs[0], yrs[yrs.length - 1]].map(t => ({ x: t, y: mk.intercept + mk.slope * t })), showLine: true, borderColor: P[1], borderDash: [6, 4], borderWidth: 1.8, pointRadius: 0 }] },
        options: baseOpts({ plugins: { legend: { labels: { filter: it => it.text !== 'Q1', font: { family: FIG_FONT, size: 11 }, boxWidth: 12, color: '#1f2937' } } }, scales: { x: axis('Publication year', { type: 'linear', ticks: { stepSize: 1, precision: 0, callback: v => String(v) } }), y: axis(yl, { beginAtZero: st !== 'mean' || yv.every(v => v >= 0) }) } }) }), data: () => T } };
    return { title: 'Trend over time', vars: `${lbl(ds, ky)} (${SN[st]}) by ${lbl(ds, kt)}`, n: T.reduce((s, r) => s + r.n, 0), sentence, file: 'trend', tables: [{ title: 'Yearly values', rows: T }, { title: "Mann–Kendall test and Sen's slope", rows: T2 }], fig };
  }
  function wrapL(t, w = 26) { if (t.length <= w) return t; const out = []; let cur = ''; t.split(' ').forEach(p => { if ((cur + ' ' + p).trim().length > w && cur) { out.push(cur); cur = p; } else cur = (cur + ' ' + p).trim(); }); if (cur) out.push(cur); return out; }
  const REF1 = { id: 'ref1', afterDatasetsDraw(c) { const s = c.scales.x, a = c.chartArea; if (!s) return; const x = s.getPixelForValue(1); if (!(x >= a.left && x <= a.right)) return; const g = c.ctx; g.save(); g.strokeStyle = '#6b7280'; g.lineWidth = 1.2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(x, a.top); g.lineTo(x, a.bottom); g.stroke(); g.restore(); } };
  function runNb(ds, rows, col, out) {
    const ky = $('#lbY').value, xs = checked('lbVars').filter(k => k !== ky), logX = $('#lbLogX').checked, kc = $('#lbCat').value, model = $('#lbModel').value;
    if (!xs.length && !kc) throw new Error('Select at least one predictor.');
    const isCount = k => { const v = col(k).filter(isNum); return v.length && v.every(t => t >= 0 && Number.isInteger(t)); };
    const tx = xs.map(k => logX && isCount(k) ? log1p : v => v); const names = xs.map(k => (logX && isCount(k) ? 'log(' + lbl(ds, k) + ' + 1)' : lbl(ds, k)));
    let lev = [], ref = '';
    if (kc) { const L = levels({ rows }, kc).filter(([, n]) => n >= 5); if (L.length < 2) throw new Error('The categorical predictor needs at least two categories with five or more records.'); ref = L[0][0]; lev = L.slice(1, 10).map(x => x[0]); lev.forEach(v => names.push(`${lbl(ds, kc)}: ${v} (vs ${ref})`)); }
    const keep = kc ? new Set([ref, ...lev]) : null;
    const X = rows.map(r => { if (keep && !keep.has(String(r[kc]))) return xs.map(() => NaN).concat(lev.map(() => NaN)); return xs.map((k, i) => tx[i](numOr(r[k]))).concat(lev.map(v => String(r[kc]) === v ? 1 : 0)); });
    const m = ST.countReg(col(ky), X, names, { model }); if (m.error) throw new Error(m.error);
    if (m.n < 10 * (m.k + 1)) out.cautions.push(`Only ${m.n} complete cases for ${m.k} predictors; at least ten cases per predictor are advisable.`);
    if (model === 'nb' && !m.converged) out.cautions.push('The optimiser stopped before full convergence; treat the estimates with care.');
    if (model === 'poisson' && m.dispersion > 1.5) out.cautions.push(`The Pearson dispersion statistic is ${f2(m.dispersion)} (above 1), so the data are overdispersed and Poisson standard errors are too small; the negative binomial model is preferable.`);
    const zeros = col(ky).filter(isNum); const zp = zeros.filter(v => v === 0).length / zeros.length * 100; if (zp > 50) out.cautions.push(`${f2(zp, 1)}% of outcome values are zero; check whether a zero-inflated or hurdle model is needed.`);
    out.cautions.push('Associations in observational bibliometric data are not causal effects. An incidence rate ratio (IRR) above 1 means a higher expected count.');
    const C = m.coef.slice(1); const sigT = C.filter(c => c.p < .05);
    const mName = model === 'nb' ? 'negative binomial (NB2)' : 'Poisson';
    const sentence = `A ${mName} regression of ${lbl(ds, ky)} on ${m.k} predictor${m.k > 1 ? 's' : ''} (n = ${fmt(m.n)})${model === 'nb' ? ` gave McFadden pseudo-R² = ${f3n(m.pseudo_r2)}, likelihood-ratio χ²(${m.k}) = ${f2(m.lr_model)}, p ${pS(m.p_lr_model)}, with overdispersion α = ${f3n(m.alpha)} (likelihood-ratio test against Poisson, p ${pS(m.p_lr_alpha)})` : ` gave McFadden pseudo-R² = ${f3n(m.pseudo_r2)} and Pearson dispersion ${f2(m.dispersion)}`}. ${sigT.length ? sigT.map(c => `${c.term}: IRR = ${f2(c.irr, 3)}, 95% CI [${f2(c.irr_low, 3)}, ${f2(c.irr_high, 3)}], p ${pS(c.p)}`).join('; ') + '.' : 'No predictor was significant at α = .05.'}`;
    const T = m.coef.map(c => ({ Term: c.term, B: c.b, SE: c.se, z: c.z, p: c.p, IRR: c.irr, 'IRR 95% CI low': c.irr_low, 'IRR 95% CI high': c.irr_high, 'Change in expected count (%)': c.term === '(Intercept)' ? null : (c.irr - 1) * 100 }));
    const T2 = [{ Statistic: 'Model', Value: mName }, { Statistic: 'n (complete cases)', Value: m.n }, { Statistic: 'Mean of outcome', Value: m.mean_y }, { Statistic: 'Variance of outcome', Value: m.var_y }, { Statistic: 'Log-likelihood', Value: m.ll }, { Statistic: 'Log-likelihood (intercept only)', Value: m.ll_null }, { Statistic: 'McFadden pseudo-R²', Value: m.pseudo_r2 }, { Statistic: 'AIC', Value: m.aic }, { Statistic: 'BIC', Value: m.bic },
      ...(model === 'nb' ? [{ Statistic: 'Likelihood-ratio χ² (model)', Value: m.lr_model }, { Statistic: 'p (model)', Value: m.p_lr_model }, { Statistic: 'Dispersion α', Value: m.alpha }, { Statistic: 'α 95% CI low', Value: m.alpha_ci_low }, { Statistic: 'α 95% CI high', Value: m.alpha_ci_high }, { Statistic: 'Likelihood-ratio χ² (α = 0, Poisson)', Value: m.lr_alpha }, { Statistic: 'p (α = 0, boundary-corrected)', Value: m.p_lr_alpha }, { Statistic: 'Poisson AIC (for comparison)', Value: m.poisson.aic }] : [{ Statistic: 'Pearson dispersion (χ² / df)', Value: m.dispersion }])];
    const P = pal();
    const fig = { title: 'Incidence rate ratios with 95% confidence intervals', caption: `Outcome: ${lbl(ds, ky)} (${mName}). Log scale; the dashed line at 1 marks no association.`, h: Math.max(240, 70 + C.length * 36),
      def: { title: 'Incidence rate ratios (95% CI)', file: 'fig_lab_irr', build: () => ({ type: 'bar', data: { labels: C.map(c => wrapL(c.term)), datasets: [{ type: 'bar', label: '95% CI', data: C.map(c => [c.irr_low, c.irr_high]), backgroundColor: C.map(c => (c.p < .05 ? P[0] : '#9ca3af') + '99'), barThickness: 12 }, { type: 'line', label: 'IRR', data: C.map(c => c.irr), showLine: false, pointRadius: 5, pointBackgroundColor: '#111827', borderColor: '#111827' }] }, plugins: [REF1], options: baseOpts({ indexAxis: 'y', scales: { x: axis('Incidence rate ratio (log scale)', { type: 'logarithmic', min: Math.min(1, ...C.map(c => c.irr_low)) * .8, max: Math.max(1, ...C.map(c => c.irr_high)) * 1.25 }), y: axis('', { ticks: { autoSkip: false, font: { family: FIG_FONT, size: 11 }, color: '#374151' } }) } }) }), data: () => C.map(c => ({ term: c.term, irr: c.irr, irr_low: c.irr_low, irr_high: c.irr_high, p: c.p })) } };
    return { title: model === 'nb' ? 'Negative binomial regression' : 'Poisson regression', vars: `${lbl(ds, ky)} ~ ${names.join(' + ')}`, n: m.n, sentence, file: model === 'nb' ? 'negative_binomial' : 'poisson', tables: [{ title: 'Coefficients and incidence rate ratios', rows: T }, { title: 'Model fit', rows: T2 }], fig };
  }

  /* ---------------- bibliographic records, journals and authors (4.9.4) ---------------- */
  const BIB_RET = { au: 'authorList', jn: 'journal', ti: 'title', doi: 'doi', yr: 'year', vol: 'volume', iss: 'issue', pg: 'page', pub: 'publisher', ty: 'type' };
  const BIB_LBL = { au: 'Authors', jn: 'Journal / source title', ti: 'Title', doi: 'DOI', yr: 'Year', vol: 'Volume', iss: 'Issue', pg: 'Pages', pub: 'Publisher', ty: 'Type' };
  const BIB_RE = { au: [/^authors?$/i, /^author full names$/i, /^author\(s\)$/i, /^creators?$/i, /^author names?$/i, /^all authors$/i],
    jn: [/^source title$/i, /^journal$/i, /^journal (title|name)$/i, /^publication (name|title)$/i, /^(source|venue|container[- ]title)$/i],
    ti: [/^(title|article title|document title)$/i], doi: [/^doi$/i], yr: [/^(year|publication year|pubyear|year published)$/i],
    vol: [/^volume$/i], iss: [/^(issue|number)$/i], pg: [/^(pages?|page range)$/i], pub: [/^publisher$/i], ty: [/^(document type|type|output type)$/i] };
  function bibFromKeys(keys) { const b = {}; Object.entries(BIB_RE).forEach(([f, res]) => { for (const re of res) { const k = keys.find(h => re.test(String(h).trim())); if (k) { b[f] = k; break; } } }); return b; }
  const bibTxt = (r, ds, f) => { const k = ds.bib && ds.bib[f]; const v = k ? r[k] : ''; return v === null || v === undefined ? '' : String(v).trim(); };
  function authorsOf(s) { if (!s) return []; return String(s).split(/\s*;\s*|\s*\|\s*|\n/).map(a => a.replace(/\s+/g, ' ').trim()).filter(a => a && !/^\[?(no author name available|anonymous|anon\.?)\]?$/i.test(a)); }
  const nameKey = a => a.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.,'’\-‐]+/g, ' ').replace(/\s+/g, ' ').trim();
  const jKey = j => j.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  const needBib = (ds, f, what) => { if (!ds.bib || !ds.bib[f]) throw new Error(`No ${what} column was found. For an uploaded table, name the column ${f === 'au' ? '"Authors"' : '"Source title" or "Journal"'} (Scopus and SoMeMetric exports already do).`); };
  function runBib(ds, rows, col, out) {
    const ks = $('#lbSort').value, lim = +$('#lbTop').value; const has = f => !!(ds.bib && ds.bib[f]);
    if (!has('au') && !has('jn') && !has('ti')) throw new Error('No bibliographic columns (authors, title or journal) were found in this dataset.');
    const extra = ['_best', 'fcr', 'altmetric', 'altMendeley'].filter(k => ds.num.some(v => v.k === k)); if (ks && !extra.includes(ks)) extra.unshift(ks);
    const R = [...rows].sort((a, b) => (isNum(numOr(b[ks])) ? numOr(b[ks]) : -Infinity) - (isNum(numOr(a[ks])) ? numOr(a[ks]) : -Infinity));
    const T = R.map((r, i) => { const o = { No: i + 1 }; ['au', 'yr', 'ti', 'jn', 'vol', 'iss', 'pg', 'pub', 'doi'].filter(has).forEach(f => { o[BIB_LBL[f]] = bibTxt(r, ds, f); }); if (has('au')) o['Number of authors'] = authorsOf(bibTxt(r, ds, 'au')).length || null; extra.forEach(k => { o[lbl(ds, k)] = isNum(numOr(r[k])) ? numOr(r[k]) : null; }); return o; });
    const J = new Set(rows.map(r => jKey(bibTxt(r, ds, 'jn'))).filter(Boolean)).size; const A = new Set(rows.flatMap(r => authorsOf(bibTxt(r, ds, 'au')).map(nameKey))).size;
    const yrs = rows.map(r => +bibTxt(r, ds, 'yr') || +r.year).filter(y => Number.isInteger(y) && y > 1800);
    const sentence = `The dataset contains ${fmt(rows.length)} bibliographic records${has('jn') ? ` from ${fmt(J)} journal${J === 1 ? '' : 's'} or other sources` : ''}${has('au') ? ` by ${fmt(A)} distinct author names` : ''}${yrs.length ? `, published ${Math.min(...yrs)}–${Math.max(...yrs)}` : ''}. Records are listed in descending order of ${lbl(ds, ks)}.`;
    if (has('au')) out.cautions.push('Author names are shown as supplied by the source (the Dimensions record for retrievals, where names may be abbreviated); the same person may appear under different name forms.');
    const by = {}; yrs.forEach(y => { by[y] = (by[y] || 0) + 1; }); const yl = Object.keys(by).map(Number).sort((a, b) => a - b); const P = pal();
    const figs = yl.length >= 2 ? [{ title: 'Records by publication year', caption: `n = ${fmt(yrs.length)} records with a publication year.`, h: 280, def: { title: 'Records by publication year', file: 'fig_lab_records_by_year', build: () => ({ type: 'bar', data: { labels: yl.map(String), datasets: [{ label: 'Records', data: yl.map(y => by[y]), backgroundColor: P[0] }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis('Publication year'), y: axis('Records', { beginAtZero: true, ticks: { precision: 0 } }) } }) }), data: () => yl.map(y => ({ year: y, records: by[y] })) } }] : [];
    return { title: 'Bibliographic records', vars: Object.keys(ds.bib || {}).map(f => BIB_LBL[f]).join(', '), n: rows.length, sentence, file: 'bibliographic_records', tables: [{ title: `Records (sorted by ${lbl(ds, ks)})`, rows: T, limit: lim }], figs };
  }
  function runJrnl(ds, rows, col, out) {
    needBib(ds, 'jn', 'journal or source title'); const ky = $('#lbY').value, ka = $('#lbY2').value;
    const G = {}; rows.forEach(r => { const j = bibTxt(r, ds, 'jn'); if (!j) return; const k = jKey(j); (G[k] = G[k] || { name: j, rs: [] }).rs.push(r); });
    const L = Object.values(G); if (!L.length) throw new Error('No record has a journal or source title.');
    const noJ = rows.length - L.reduce((s, g) => s + g.rs.length, 0); if (noJ) out.cautions.push(`${fmt(noJ)} record(s) without a journal or source title were excluded.`);
    const B = ST.bradford(L.map(g => ({ name: g.name, n: g.rs.length }))); const zoneOf = {}; B.sources.forEach(s => { zoneOf[s.name] = s; });
    const T = B.sources.map(s => { const g = L.find(q => q.name === s.name); const c = g.rs.map(r => numOr(r[ky])).filter(isNum); const yv = g.rs.map(r => +bibTxt(r, ds, 'yr') || +r.year).filter(y => Number.isInteger(y) && y > 1800); const d = ST.describe(c);
      const o = { Rank: s.rank, Journal: s.name, Records: s.n, 'Share of records (%)': s.n / B.N * 100, 'Cumulative records (%)': s.cumPct, 'Bradford zone': s.zone, 'First year': yv.length ? Math.min(...yv) : null, 'Last year': yv.length ? Math.max(...yv) : null,
        [`${lbl(ds, ky)}: total`]: c.length ? d.sum : null, [`${lbl(ds, ky)}: mean`]: c.length ? d.mean : null, [`${lbl(ds, ky)}: median`]: c.length ? d.median : null, 'h-index (within this set)': c.length ? ST.hIndex(c) : null, 'Records above zero (%)': c.length ? c.filter(v => v > 0).length / c.length * 100 : null };
      if (ka) { const a = g.rs.map(r => numOr(r[ka])).filter(isNum); o[`${lbl(ds, ka)}: median`] = a.length ? ST.quantile(a, .5) : null; o[`${lbl(ds, ka)}: records with a value`] = a.length; }
      return o; });
    const Z = B.zones.map(z => ({ Zone: z.zone === 1 ? 'Zone 1 (core)' : `Zone ${z.zone}`, Journals: z.sources, Records: z.records, 'Records (%)': z.records / B.N * 100 }));
    const core = B.sources.filter(s => s.zone === 1); const elig = T.filter(t => t.Records >= 3 && isNum(t[`${lbl(ds, ky)}: mean`])).sort((a, b) => b[`${lbl(ds, ky)}: mean`] - a[`${lbl(ds, ky)}: mean`]);
    const many = B.sources.length >= 3;
    const sentence = `The ${fmt(B.N)} records appeared in ${fmt(B.sources.length)} journal${B.sources.length === 1 ? '' : 's'} or other sources.` + (many ? ` Dividing the records into three Bradford zones of about one third each gave ${B.zones.map(z => z.sources).join(', ')} sources per zone (Bradford multipliers ${isNum(B.k1) ? f2(B.k1) : '–'} and ${isNum(B.k2) ? f2(B.k2) : '–'}); the core zone comprised ${core.slice(0, 5).map(s => `${s.name} (${s.n})`).join(', ')}${core.length > 5 ? ` and ${core.length - 5} more` : ''}.` : '') + (elig.length ? ` Among sources with at least three records, ${elig[0].Journal} had the highest mean ${lbl(ds, ky)} (${f2(elig[0][`${lbl(ds, ky)}: mean`])}, h-index ${elig[0]['h-index (within this set)']} within the set).` : '');
    out.cautions.push('Source titles are matched after removing case, accents, punctuation and a leading "The"; abbreviated and full titles of the same journal are still counted separately. Bradford zones describe this set only; Bradford\'s law strictly applies to a subject-complete bibliography.');
    if (many && B.sources.length < 10) out.cautions.push('Fewer than ten sources, so the Bradford multipliers are unstable.');
    if (!many) out.cautions.push('Fewer than three sources, so Bradford zones are not informative. Use Journal comparison, a DOI list or an uploaded Scopus export.');
    const P = pal(); const top = T.slice(0, 15); const zc = [P[0], P[1], P[2]];
    const figs = [{ title: `Journals with the most records (top ${top.length})`, caption: `Bar colours show the Bradford zone (Okabe–Ito palette). Total: ${fmt(B.N)} records in ${fmt(B.sources.length)} sources.`, h: Math.max(240, 70 + top.length * 26),
      def: { title: 'Journals with the most records', file: 'fig_lab_journals', build: () => ({ type: 'bar', data: { labels: top.map(t => wrapL(t.Journal, 34)), datasets: [1, 2, 3].filter(z => top.some(t => t['Bradford zone'] === z)).map(z => ({ label: z === 1 ? 'Zone 1 (core)' : `Zone ${z}`, data: top.map(t => t['Bradford zone'] === z ? t.Records : null), backgroundColor: zc[z - 1], skipNull: true, grouped: false })) }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Records', { beginAtZero: true, ticks: { precision: 0 } }), y: axis('', { ticks: { autoSkip: false, font: { family: FIG_FONT, size: 11 }, color: '#374151' } }) } }) }), data: () => T.map(t => ({ journal: t.Journal, records: t.Records, zone: t['Bradford zone'] })) } }];
    if (many) figs.push({ title: 'Bradford curve', caption: 'Cumulative records against the rank of the source (logarithmic axis). A straight middle section is the Bradford–Zipf pattern; dotted lines mark the zone boundaries at one and two thirds of the records.', h: 320, square: true,
      def: { title: 'Bradford curve', file: 'fig_lab_bradford', wIn: 6, hIn: 4.6, build: () => ({ type: 'scatter', data: { datasets: [{ label: 'Cumulative records', data: B.sources.map(s => ({ x: s.rank, y: s.cum })), showLine: true, borderColor: P[0], backgroundColor: P[0], pointRadius: 2.5, borderWidth: 2 }, ...[1, 2].map(q => ({ label: q === 1 ? 'Zone boundaries' : '', data: [{ x: 1, y: B.N * q / 3 }, { x: B.sources.length, y: B.N * q / 3 }], showLine: true, borderColor: '#6b7280', borderDash: [2, 3], borderWidth: 1, pointRadius: 0 }))] }, options: baseOpts({ plugins: { legend: { labels: { filter: it => !!it.text, font: { family: FIG_FONT, size: 11 }, boxWidth: 12, color: '#1f2937' } } }, scales: { x: axis('Rank of source (log scale)', { type: 'logarithmic', min: 1 }), y: axis('Cumulative records', { beginAtZero: true }) } }) }), data: () => B.sources.map(s => ({ rank: s.rank, journal: s.name, records: s.n, cumulative: s.cum, cumulative_pct: s.cumPct, zone: s.zone })) } });
    return { title: 'Journals: productivity, impact and Bradford zones', vars: `${BIB_LBL.jn}; ${lbl(ds, ky)}${ka ? '; ' + lbl(ds, ka) : ''}`, n: B.N, sentence, file: 'journals', tables: [{ title: 'Journals ranked by records', rows: T, limit: 100 }, ...(many ? [{ title: 'Bradford zones', rows: Z }] : [])], figs };
  }
  function runAuth(ds, rows, col, out) {
    needBib(ds, 'au', 'author'); const ky = $('#lbY').value, by = $('#lbCount').value, topN = +$('#lbTop').value;
    const M = {}; const teams = []; let inst = 0; const tsz = {};
    rows.forEach(r => { const L = authorsOf(bibTxt(r, ds, 'au')); if (!L.length) return; const seen = new Set(); const keys = L.map(nameKey).filter(k => k && !seen.has(k) && seen.add(k)); const n = keys.length; teams.push(n); tsz[n] = (tsz[n] || 0) + 1; inst += n;
      const c = numOr(r[ky]); const yr = +bibTxt(r, ds, 'yr') || +r.year; const j = bibTxt(r, ds, 'jn');
      keys.forEach((k, i) => { const a = M[k] = M[k] || { name: L[L.map(nameKey).indexOf(k)], rec: 0, first: 0, frac: 0, cit: 0, fcit: 0, cl: [], yrs: [], js: new Set(), co: new Set() };
        a.rec++; if (i === 0) a.first++; a.frac += 1 / n; if (isNum(c)) { a.cit += c; a.fcit += c / n; a.cl.push(c); } if (Number.isInteger(yr) && yr > 1800) a.yrs.push(yr); if (j) a.js.add(jKey(j)); keys.forEach(o => { if (o !== k) a.co.add(o); }); }); });
    const A = Object.values(M); if (!A.length) throw new Error('No record has author names.');
    const noA = rows.length - teams.length; if (noA) out.cautions.push(`${fmt(noA)} record(s) without author names were excluded.`);
    const sortF = by === 'frac' ? (a, b) => b.frac - a.frac || b.cit - a.cit : by === 'cites' ? (a, b) => b.cit - a.cit || b.rec - a.rec : (a, b) => b.rec - a.rec || b.cit - a.cit; A.sort(sortF);
    const T = A.map((a, i) => ({ Rank: i + 1, Author: a.name, Records: a.rec, 'First-author records': a.first, 'Fractional count': a.frac, [`${lbl(ds, ky)} (full)`]: a.cl.length ? a.cit : null, [`${lbl(ds, ky)} (fractional)`]: a.cl.length ? a.fcit : null, [`${lbl(ds, ky)} per record`]: a.cl.length ? a.cit / a.cl.length : null, 'h-index (within this set)': a.cl.length ? ST.hIndex(a.cl) : null, Journals: a.js.size, 'First year': a.yrs.length ? Math.min(...a.yrs) : null, 'Last year': a.yrs.length ? Math.max(...a.yrs) : null, 'Distinct co-authors': a.co.size }));
    const LK = ST.lotka(A.map(a => a.rec)); const CO = ST.collaboration(teams);
    const T2 = (LK.rows || []).map(r => ({ 'Records per author (x)': r.x, Authors: r.authors, 'Observed (%)': (r.observed ?? r.pct / 100) * 100, "Expected, Lotka fitted n (%)": isNum(r.expected) ? r.expected * 100 : null, 'Expected, classic n = 2 (%)': isNum(r.expected_classic) ? r.expected_classic * 100 : null }));
    const T3 = [{ Statistic: 'Distinct authors', Value: LK.authors }, { Statistic: 'Author-name instances (authorships)', Value: inst }, { Statistic: 'Authors with one record (%)', Value: (LK.rows?.find(r => r.x === 1)?.authors || 0) / LK.authors * 100 }, { Statistic: "Lotka exponent n (least squares, Pao 1985)", Value: LK.n }, { Statistic: 'Lotka constant C (Pao, P = 20)', Value: LK.C }, { Statistic: 'K–S D (fitted n)', Value: LK.D }, { Statistic: 'K–S D (classic n = 2)', Value: LK.D_classic }, { Statistic: 'K–S critical value, α = .01 (1.63/√authors)', Value: LK.crit01 }, { Statistic: 'Fits Lotka (fitted n)', Value: LK.fits === null || LK.fits === undefined ? '–' : LK.fits ? 'Yes' : 'No' }, { Statistic: 'Fits Lotka (n = 2)', Value: LK.fits_classic === undefined ? '–' : LK.fits_classic ? 'Yes' : 'No' }];
    const T4 = [{ Indicator: 'Records with author names', Value: CO.N }, { Indicator: 'Single-authored records', Value: CO.single }, { Indicator: 'Multi-authored records', Value: CO.multi }, { Indicator: 'Collaborative Index, CI (Lawani 1980)', Value: CO.CI }, { Indicator: 'Degree of Collaboration, DC (Subramanyam 1983)', Value: CO.DC }, { Indicator: 'Collaboration Coefficient, CC (Ajiferuke et al. 1988)', Value: CO.CC }, { Indicator: 'Modified Collaboration Coefficient, MCC (Savanur and Srikanth 2010)', Value: CO.MCC }, { Indicator: 'Median authors per record', Value: CO.median }, { Indicator: 'Largest team', Value: CO.max }];
    const t3 = A.slice(0, 3).map(a => `${a.name} (${a.rec} record${a.rec === 1 ? '' : 's'}, fractional ${f2(a.frac)}${a.cl.length ? `, ${fmt(a.cit)} ${lbl(ds, ky)}` : ''})`).join('; ');
    const sentence = `The ${fmt(CO.N)} records were written by ${fmt(LK.authors)} distinct author names (${fmt(inst)} authorships); collaboration was CI = ${f2(CO.CI)}, DC = ${f2(CO.DC)}, CC = ${f2(CO.CC)} and MCC = ${f2(CO.MCC)}. ${isNum(LK.n) ? `Lotka's exponent was n = ${f2(LK.n, 3)}${isNum(LK.C) ? ` (C = ${f2(LK.C, 3)}); the Kolmogorov–Smirnov statistic D = ${f2(LK.D, 4)} was ${LK.fits ? 'below' : 'above'} the critical value ${f2(LK.crit01, 4)} (α = .01), so the Kolmogorov–Smirnov test ${LK.fits ? 'did not reject' : 'rejected'} Lotka's law with this exponent` : ''}. ` : ''}The most ${by === 'cites' ? 'cited' : 'productive'} authors were ${t3}.`;
    out.cautions.push('Authors are matched by name after removing case, accents and punctuation. Different people with the same name are merged and one person using two name forms is split; check the leading names (and ORCID iDs) before reporting.');
    if (isNum(LK.n) && LK.levels < 5) out.cautions.push(`Only ${LK.levels} productivity levels (records per author) are present, so the Lotka exponent rests on ${LK.levels} points and is unstable; a larger, subject-complete set is needed for a firm test.`);
    if (LK.authors < 100) out.cautions.push('Fewer than 100 authors; tests of Lotka\'s law have little power with small sets.');
    if (SP.batch?.owner === 'author') out.cautions.push('This retrieval is one author\'s outputs, so that author dominates every count; Lotka\'s law is meaningful for a subject or journal set.');
    const P = pal(); const top = T.slice(0, topN);
    const figs = [{ title: `Most ${by === 'cites' ? 'cited' : 'productive'} authors (top ${top.length})`, caption: 'Full counting gives each author one credit per record; fractional counting divides each record equally among its authors.', h: Math.max(240, 70 + top.length * 28),
      def: { title: `Most ${by === 'cites' ? 'cited' : 'productive'} authors`, file: 'fig_lab_authors', build: () => ({ type: 'bar', data: { labels: top.map(t => t.Author), datasets: by === 'cites' ? [{ label: `${lbl(ds, ky)} (full)`, data: top.map(t => t[`${lbl(ds, ky)} (full)`]), backgroundColor: P[0] }, { label: `${lbl(ds, ky)} (fractional)`, data: top.map(t => t[`${lbl(ds, ky)} (fractional)`]), backgroundColor: P[1] }] : [{ label: 'Records (full counting)', data: top.map(t => t.Records), backgroundColor: P[0] }, { label: 'Fractional count', data: top.map(t => t['Fractional count']), backgroundColor: P[1] }] }, options: baseOpts({ indexAxis: 'y', scales: { x: axis(by === 'cites' ? lbl(ds, ky) : 'Records', { beginAtZero: true }), y: axis('', { ticks: { autoSkip: false, font: { family: FIG_FONT, size: 11 }, color: '#374151' } }) } }) }), data: () => top } }];
    if (LK.rows && LK.rows.length >= 2) figs.push({ title: "Author productivity and Lotka's law", caption: `Points: observed share of authors with x records. Lines: Lotka's law with the fitted exponent${isNum(LK.n) ? ` (n = ${f2(LK.n, 3)})` : ''} and the classic inverse square (n = 2). Both axes logarithmic.`, h: 320,
      def: { title: "Author productivity and Lotka's law", file: 'fig_lab_lotka', wIn: 6, hIn: 4.6, build: () => ({ type: 'scatter', data: { datasets: [{ label: 'Observed', data: T2.map(r => ({ x: r['Records per author (x)'], y: r['Observed (%)'] })), backgroundColor: P[0], borderColor: P[0], pointRadius: 5 }, ...(isNum(LK.C) ? [{ label: `Lotka, fitted n = ${f2(LK.n, 2)}`, data: T2.map(r => ({ x: r['Records per author (x)'], y: r["Expected, Lotka fitted n (%)"] })), showLine: true, borderColor: P[1], backgroundColor: P[1], pointRadius: 0, borderWidth: 2 }] : []), { label: 'Classic, n = 2', data: T2.map(r => ({ x: r['Records per author (x)'], y: r['Expected, classic n = 2 (%)'] })), showLine: true, borderColor: '#6b7280', borderDash: [5, 4], pointRadius: 0, borderWidth: 1.4 }] }, options: baseOpts({ scales: { x: axis('Records per author (log scale)', { type: 'logarithmic' }), y: axis('Authors (%, log scale)', { type: 'logarithmic' }) } }) }), data: () => T2 } });
    const tl = Object.keys(tsz).map(Number).sort((a, b) => a - b); const bins = tl.filter(v => v <= 10).map(String); const big = tl.filter(v => v > 10).reduce((s, v) => s + tsz[v], 0); const bv = tl.filter(v => v <= 10).map(v => tsz[v]); if (big) { bins.push('11+'); bv.push(big); }
    figs.push({ title: 'Authors per record', caption: `CI = ${f2(CO.CI)}, DC = ${f2(CO.DC)}, CC = ${f2(CO.CC)}, MCC = ${f2(CO.MCC)}.`, h: 260, def: { title: 'Authors per record', file: 'fig_lab_team_size', build: () => ({ type: 'bar', data: { labels: bins, datasets: [{ label: 'Records', data: bv, backgroundColor: P[2] }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis('Number of authors'), y: axis('Records', { beginAtZero: true, ticks: { precision: 0 } }) } }) }), data: () => bins.map((b, i) => ({ authors: b, records: bv[i] })) } });
    return { title: "Authors: productivity, impact, Lotka's law and collaboration", vars: `${BIB_LBL.au}; ${lbl(ds, ky)}`, n: CO.N, sentence, file: 'authors', tables: [{ title: 'Authors', rows: T, limit: 50 }, { title: "Lotka's law (author productivity)", rows: T2, limit: 60 }, { title: "Lotka's law: fit", rows: T3 }, { title: 'Collaboration indicators', rows: T4 }], figs };
  }
  function boxFig(title, labels, st, yl) {
    const P = pal();
    return { title, caption: 'Bars span the interquartile range (Q1–Q3); dark markers show the median and open markers the mean.', h: 320, def: { title, file: 'fig_lab_groups', build: () => ({ type: 'bar', data: { labels, datasets: [{ type: 'bar', label: 'Interquartile range', data: st.map(d => [d.q1, d.q3]), backgroundColor: P[0] + '66', borderColor: P[0], borderWidth: 1, barPercentage: .55 }, { type: 'line', label: 'Median', data: st.map(d => d.median), showLine: false, pointStyle: 'rectRot', pointRadius: 7, pointBackgroundColor: '#111827', borderColor: '#111827' }, { type: 'line', label: 'Mean', data: st.map(d => d.mean), showLine: false, pointRadius: 5, pointBackgroundColor: '#fff', borderColor: P[1], borderWidth: 2 }] }, options: baseOpts({ scales: { x: axis(''), y: axis(yl, { beginAtZero: true }) } }) }), data: () => labels.map((l, i) => ({ group: l, n: st[i].n, q1: st[i].q1, median: st[i].median, q3: st[i].q3, mean: st[i].mean })) } };
  }
  function histFig(x0, name) {
    const x = x0.filter(isNum); const d = ST.describe(x); const lg = d.skewness > 2 && d.min >= 0; let edges;
    if (lg) { const mx = Math.log10(d.max + 1); edges = Array.from({ length: 13 }, (_, i) => Math.pow(10, mx * i / 12) - 1); } else { edges = Array.from({ length: 16 }, (_, i) => d.min + (d.max - d.min) * i / 15); }
    const counts = edges.slice(0, -1).map((e, i) => x.filter(v => v >= e && (i === edges.length - 2 ? v <= edges[i + 1] : v < edges[i + 1])).length);
    const labels = edges.slice(0, -1).map((e, i) => `${f2(e, e < 10 ? 1 : 0)}–${f2(edges[i + 1], edges[i + 1] < 10 ? 1 : 0)}`); const P = pal();
    return { title: `Distribution of ${name}`, caption: `${lg ? 'Logarithmic bins because the distribution is strongly skewed. ' : ''}n = ${fmt(d.n)}; median ${f2(d.median)}.`, h: 300, def: { title: `Distribution of ${name}`, file: 'fig_lab_histogram', build: () => ({ type: 'bar', data: { labels, datasets: [{ label: 'Records', data: counts, backgroundColor: P[0], barPercentage: 1, categoryPercentage: .95 }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis(name), y: axis('Records', { beginAtZero: true }) } }) }), data: () => labels.map((l, i) => ({ bin: l, records: counts[i] })) } };
  }
  /* ---------------- 4.9.9 analyses: normality, partial correlation, logistic regression, PCA ---------------- */
  const isCount = x => x.filter(isNum).every(v => v >= 0 && Number.isInteger(v));
  const tx = (x, on) => on && x.filter(isNum).every(v => v >= 0) ? x.map(v => isNum(v) ? Math.log1p(v) : v) : x;
  const nmT = (ds, k, on) => on ? `log(${lbl(ds, k)} + 1)` : lbl(ds, k);
  const refLine = (axisId, val, color = '#6b7280') => ({ id: 'refLine', afterDatasetsDraw(ch) { const s = ch.scales[axisId]; if (!s) return; const c = ch.ctx, a = ch.chartArea; const p = s.getPixelForValue(val); if (!isFinite(p)) return; c.save(); c.strokeStyle = color; c.setLineDash([5, 4]); c.lineWidth = 1.2; c.beginPath(); if (axisId === 'x') { c.moveTo(p, a.top); c.lineTo(p, a.bottom); } else { c.moveTo(a.left, p); c.lineTo(a.right, p); } c.stroke(); c.restore(); } });
  function runNorm(ds, rows, col, out) {
    const ks = checked('lbVars'); if (!ks.length) throw new Error('Choose at least one variable.'); const lg = $('#lbTr').value === 'log1p';
    const T = [], figs = []; const P = pal(); const notes = [];
    ks.forEach((k, j) => {
      const x = tx(col(k), lg).filter(isNum); const nm = nmT(ds, k, lg); if (x.length < 3) return; const d = ST.describe(x); const sw = ST.shapiroWilk(x); const dp = ST.dagostino(x);
      const nonN = (isNum(sw.p) && sw.p < .05) || (isNum(dp.p) && dp.p < .05);
      T.push({ Variable: nm, n: d.n, Mean: d.mean, SD: d.sd, Median: d.median, Skewness: dp.skew ?? d.skewness, 'Excess kurtosis': dp.kurt_excess ?? null, 'Shapiro–Wilk W': sw.W ?? null, 'p (W)': sw.p ?? null, "D'Agostino K²": dp.K2 ?? null, 'p (K²)': dp.p ?? null, 'z (skewness)': dp.z_skew ?? null, 'z (kurtosis)': dp.z_kurt ?? null, Verdict: nonN ? 'Departs from normality' : 'No evidence against normality' });
      notes.push(`${nm}: ${isNum(sw.W) ? `W = ${f3n(sw.W)}, p ${pS(sw.p)}` : sw.error || ''}`);
      if (j < 4) { const q = ST.qqPoints(x); const qp = q.map(o => ({ x: o.q, y: o.v })); const ql = [{ x: q[0].q, y: q[0].line }, { x: q[q.length - 1].q, y: q[q.length - 1].line }];
        figs.push({ title: `Normal Q–Q plot: ${nm}`, caption: `Points follow the dashed line when the data are normal. Blom positions (i − 3/8)/(n + 1/4); n = ${fmt(d.n)}.`, h: 320, def: { title: `Normal Q–Q plot: ${nm}`, file: `fig_lab_qq_${j + 1}`, wIn: 5.5, hIn: 4.4, build: () => ({ type: 'scatter', data: { datasets: [{ label: 'Observed', data: qp, backgroundColor: P[0] + '99', borderColor: P[0], pointRadius: 2.6 }, { label: 'Normal reference (mean, SD)', data: ql, type: 'line', showLine: true, borderColor: P[1] || '#E69F00', borderDash: [6, 4], pointRadius: 0, fill: false }] }, options: baseOpts({ scales: { x: axis('Theoretical normal quantile'), y: axis(nm) } }) }), data: () => q.map(o => ({ theoretical_quantile: o.q, observed: o.v, reference_line: o.line })) } }); }
    });
    if (!T.length) throw new Error('No variable has three or more values.');
    const f0 = ks[0]; figs.push(histFig(tx(col(f0), lg), nmT(ds, f0, lg)));
    if (T.some(t => t.n > 300)) out.cautions.push('With more than 300 values, normality tests flag even trivial departures; judge the Q–Q plot and the skewness as well as p.');
    if (T.some(t => t.n < 20)) out.cautions.push("Fewer than 20 values: the D'Agostino kurtosis test is approximate; rely on Shapiro–Wilk.");
    const dep = T.filter(t => t.Verdict.startsWith('Departs')).map(t => t.Variable);
    const sentence = `Shapiro–Wilk tests (${notes.join('; ')}) ${dep.length ? `indicated departures from normality for ${dep.join(', ')}, so rank-based methods (Spearman, Mann–Whitney, Kruskal–Wallis) or count models are appropriate` : 'gave no evidence against normality'}.`;
    return { title: 'Normality and distribution', vars: T.map(t => t.Variable).join(', '), n: Math.max(...T.map(t => t.n)), sentence, file: 'normality', tables: [{ title: 'Normality tests', rows: T }], figs };
  }
  function runPcor(ds, rows, col, out) {
    const kx = $('#lbX').value, ky = $('#lbY').value, m = $('#lbM').value; if (kx === ky) throw new Error('Choose two different variables.');
    const ctl = checked('lbVars').filter(k => k !== kx && k !== ky); if (!ctl.length) throw new Error('Choose at least one control variable that differs from X and Y.');
    const r = ST.partialCorr(col(kx), col(ky), ctl.map(col), m); if (r.error) throw new Error(r.error);
    const z0 = ST.corrTest(col(kx), col(ky), m); const sym = m === 'spearman' ? 'rs' : 'r'; const cn = ctl.map(k => lbl(ds, k)).join(', ');
    const T = [{ Coefficient: 'Zero-order (complete cases for X, Y)', n: z0.n, Estimate: z0.r, '95% CI low': z0.ci_low, '95% CI high': z0.ci_high, df: z0.df, p: z0.p }, { Coefficient: `Partial, controlling for ${cn}`, n: r.n, Estimate: r.r, '95% CI low': r.ci_low, '95% CI high': r.ci_high, df: r.df, p: r.p }];
    const T2 = [{ Statistic: 'Method', Value: m === 'spearman' ? 'Spearman (ranks residualised on ranked controls)' : 'Pearson (residual method)' }, { Statistic: 'Control variables', Value: cn }, { Statistic: 'Zero-order r (same complete cases)', Value: r.r_zero }, { Statistic: 'Partial r', Value: r.r }, { Statistic: 't', Value: r.t }, { Statistic: 'df (n − 2 − k)', Value: r.df }, { Statistic: 'p', Value: r.p }, { Statistic: 'Change from zero-order', Value: r.r - r.r_zero }];
    const P = pal(); const pts = r.ex.map((v, i) => ({ x: v, y: r.ey[i] }));
    const sentence = `Controlling for ${cn}, the partial ${m === 'spearman' ? 'Spearman' : 'Pearson'} correlation between ${lbl(ds, kx)} and ${lbl(ds, ky)} was ${sym}(${r.df}) = ${f3n(r.r)}, 95% CI [${f3n(r.ci_low)}, ${f3n(r.ci_high)}], p ${pS(r.p)}, n = ${fmt(r.n)}, compared with a zero-order ${sym} of ${f3n(r.r_zero)}.`;
    if (r.n < 30) out.cautions.push('Fewer than 30 complete cases; the confidence interval is wide.');
    const fig = { title: 'Residual (partial) scatter plot', caption: `Residuals of ${lbl(ds, ky)} and ${lbl(ds, kx)} after removing ${cn}${m === 'spearman' ? ' (rank scale)' : ''}. The correlation of these residuals is the partial coefficient.`, def: { title: 'Partial correlation: residual scatter', file: 'fig_lab_partial', build: () => ({ type: 'scatter', data: { datasets: [{ label: `partial ${sym} = ${f3n(r.r)}`, data: pts, backgroundColor: P[2] + '99', borderColor: P[2], pointRadius: 3 }] }, options: baseOpts({ scales: { x: axis(`Residual of ${lbl(ds, kx)}`), y: axis(`Residual of ${lbl(ds, ky)}`) } }) }), data: () => pts.map(p => ({ residual_x: p.x, residual_y: p.y })) } };
    return { title: 'Partial correlation', vars: `${lbl(ds, kx)} × ${lbl(ds, ky)} | ${cn}`, n: r.n, sentence, file: 'partial_correlation', tables: [{ title: 'Zero-order and partial correlation', rows: T }, { title: 'Details', rows: T2 }], fig };
  }
  function fillEv(ds) { const b = $('#lbBin'); if (!b || !$('#lbEv')) return; const [t, k] = [b.value.slice(0, 1), b.value.slice(2)]; if (t === 'g') { $('#lbEv').innerHTML = '<option value="1">Value above zero</option>'; return; } const L = levels(ds, k); const pref = L.find(([v]) => /^(yes|true|1)$/i.test(v)) || L[1] || L[0]; $('#lbEv').innerHTML = L.map(([v, c]) => `<option value="${esc(v)}" ${pref && v === pref[0] ? 'selected' : ''}>${esc(v)} (n = ${c})</option>`).join(''); }
  function runLogit(ds, rows, col, out) {
    const bv = $('#lbBin').value; const t = bv.slice(0, 1), k = bv.slice(2); const ev = $('#lbEv').value; const lgX = $('#lbLogX').checked;
    const y = t === 'g' ? col(k).map(v => isNum(v) ? (v > 0 ? 1 : 0) : null) : rows.map(r => { const v = r[k]; return v === '' || v === null || v === undefined ? null : String(v) === ev ? 1 : 0; });
    const ks = checked('lbVars').filter(x => !(t === 'g' && x === k)); if (!ks.length) throw new Error('Choose at least one predictor that is not the outcome.');
    const used = ks.map(x => { const v = col(x); const on = lgX && isCount(v); return { k: x, on, v: on ? tx(v, true) : v, nm: on ? `log(${lbl(ds, x)} + 1)` : lbl(ds, x) }; });
    const X = rows.map((_, i) => used.map(u => u.v[i])); const m = ST.logit(y, X, used.map(u => u.nm)); if (m.error) throw new Error(m.error);
    const yName = t === 'g' ? `${lbl(ds, k)} above zero` : `${lbl(ds, k)} = ${ev}`;
    if (m.epv < 10) out.cautions.push(`Only ${f2(m.epv, 1)} events per predictor (fewer than 10); estimates may be unstable. Use fewer predictors or more records.`);
    if (m.separation) out.cautions.push('Some fitted probabilities are at 0 or 1 (possible separation); odds ratios and their standard errors may be unreliable.');
    if (!m.converged) out.cautions.push('The model did not converge within 100 iterations.');
    const C = m.coef.slice(1); const sig = C.filter(c => c.p < .05).map(c => `${c.term} (OR = ${f2(c.or)}, 95% CI [${f2(c.or_low)}, ${f2(c.or_high)}], p ${pS(c.p)})`);
    const sentence = `A binary logistic regression of ${yName} (${fmt(m.events)} events among ${fmt(m.n)} records) on ${used.length} predictor${used.length > 1 ? 's' : ''} was significant overall, likelihood-ratio χ²(${m.df}) = ${f2(m.lr)}, p ${pS(m.p_lr)}, Nagelkerke R² = ${f3n(m.nagelkerke)}, AUC = ${f3n(m.auc)}. ${sig.length ? `Significant predictors: ${sig.join('; ')}.` : 'No predictor was significant at α = .05.'}`.replace('was significant overall', m.p_lr < .05 ? 'was significant overall' : 'was not significant overall');
    const T = m.coef.map(c => ({ Term: c.term, B: c.b, SE: c.se, z: c.z, p: c.p, 'Odds ratio': c.or, '95% CI low (OR)': c.or_low, '95% CI high (OR)': c.or_high }));
    const T2 = [{ Statistic: 'Outcome (coded 1)', Value: yName }, { Statistic: 'n (complete cases)', Value: m.n }, { Statistic: 'Events', Value: m.events }, { Statistic: 'Log-likelihood', Value: m.ll }, { Statistic: 'Null log-likelihood', Value: m.ll0 }, { Statistic: 'Likelihood-ratio χ²', Value: m.lr }, { Statistic: 'df', Value: m.df }, { Statistic: 'p (LR test)', Value: m.p_lr }, { Statistic: 'McFadden R²', Value: m.mcfadden }, { Statistic: 'Cox–Snell R²', Value: m.coxsnell }, { Statistic: 'Nagelkerke R²', Value: m.nagelkerke }, { Statistic: 'AIC', Value: m.aic }, { Statistic: 'BIC', Value: m.bic }, { Statistic: 'AUC (ROC)', Value: m.auc }, { Statistic: 'Accuracy at p = .5', Value: m.accuracy }, { Statistic: 'Events per predictor', Value: m.epv }, { Statistic: 'Iterations', Value: m.iterations }];
    const P = pal(); const roc = m.roc;
    const f1 = { title: 'Odds ratios with 95% confidence intervals', caption: `Outcome: ${yName}. Logarithmic axis; the dashed line marks OR = 1 (no association).`, h: Math.max(240, 70 + C.length * 36), def: { title: 'Odds ratios (95% CI)', file: 'fig_lab_odds_ratios', build: () => ({ type: 'bar', data: { labels: C.map(c => wrapL(c.term)), datasets: [{ type: 'bar', label: '95% CI', data: C.map(c => [c.or_low, c.or_high]), backgroundColor: C.map(c => (c.p < .05 ? P[0] : '#9ca3af') + '88'), barThickness: 12 }, { type: 'line', label: 'Odds ratio', data: C.map(c => c.or), showLine: false, pointRadius: 5, pointBackgroundColor: '#111827', borderColor: '#111827' }] }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Odds ratio (log scale)', { type: 'logarithmic', ticks: { font: { family: FIG_FONT, size: 11 }, color: '#374151', callback: logTick } }), y: axis('', { ticks: { autoSkip: false, font: { family: FIG_FONT, size: 11 }, color: '#374151' } }) } }), plugins: [refLine('x', 1)] }), data: () => C.map(c => ({ term: c.term, odds_ratio: c.or, ci_low: c.or_low, ci_high: c.or_high, p: c.p })) } };
    const f2_ = { title: 'ROC curve', caption: `Area under the curve = ${f3n(m.auc)} (0.5 = chance). In-sample discrimination; it is optimistic for prediction in new data.`, h: 320, def: { title: `ROC curve (AUC = ${f3n(m.auc)})`, file: 'fig_lab_roc', wIn: 5, hIn: 4.6, build: () => ({ type: 'scatter', data: { datasets: [{ label: 'Model', data: roc.map(p => ({ x: p.fpr, y: p.tpr })), showLine: true, borderColor: P[0], backgroundColor: P[0], pointRadius: 0, borderWidth: 2, stepped: false }, { label: 'Chance', data: [{ x: 0, y: 0 }, { x: 1, y: 1 }], showLine: true, borderColor: '#9ca3af', borderDash: [5, 4], pointRadius: 0 }] }, options: baseOpts({ scales: { x: axis('False-positive rate (1 − specificity)', { min: 0, max: 1 }), y: axis('True-positive rate (sensitivity)', { min: 0, max: 1 }) } }) }), data: () => roc.map(p => ({ false_positive_rate: p.fpr, true_positive_rate: p.tpr, threshold: p.thr ?? null })) } };
    return { title: 'Logistic regression', vars: `${yName} ~ ${used.map(u => u.nm).join(' + ')}`, n: m.n, sentence, file: 'logistic_regression', tables: [{ title: 'Coefficients and odds ratios', rows: T }, { title: 'Model fit', rows: T2 }], figs: [f1, f2_] };
  }
  function logTick(v) { const span = Math.log10(this.max / this.min); const l = Math.log10(v), r = Math.round(l); const dec = Math.abs(l - r) < 1e-6; const m = v / Math.pow(10, Math.floor(l + 1e-9)); const show = dec || (span < 2.2 && (Math.abs(m - 2) < 1e-6 || Math.abs(m - 5) < 1e-6)); return show ? (v >= 1 ? String(+v.toFixed(0)) : String(+v.toPrecision(1))) : ''; }
  const kmoLabel = v => !isNum(v) ? 'n/a' : v >= .9 ? 'marvellous' : v >= .8 ? 'meritorious' : v >= .7 ? 'middling' : v >= .6 ? 'mediocre' : v >= .5 ? 'miserable' : 'unacceptable';
  function runPca(ds, rows, col, out) {
    const ks = checked('lbVars'); if (ks.length < 3) throw new Error('Choose at least three variables.'); if (ks.length > 14) throw new Error('Choose at most 14 variables.');
    const lgX = $('#lbLogX').checked; const nc = +$('#lbNc').value || null; const rot = $('#lbRot').checked;
    const used = ks.map(k => { const v = col(k); const on = lgX && isCount(v); return { k, v: on ? tx(v, true) : v, nm: on ? `log(${lbl(ds, k)} + 1)` : lbl(ds, k) }; });
    const r = ST.pca(used.map(u => u.v), { nComp: nc, rotate: rot }); if (r.error) throw new Error(r.error);
    const cn = i => `PC${i + 1}`; const T1 = r.eig.map(e => ({ Component: cn(e.comp - 1), Eigenvalue: e.eigen, 'Variance (%)': e.pct, 'Cumulative (%)': e.cum, Retained: e.comp <= r.m ? 'Yes' : 'No' }));
    const ld = (L, lab2) => used.map((u, i) => { const o = { Variable: u.nm }; for (let c = 0; c < r.m; c++) o[`${cn(c)}${lab2}`] = L[i][c]; o.Communality = r.communality[i]; o['KMO (variable)'] = r.kmoVar ? r.kmoVar[i] : null; return o; });
    const L = r.rotated || r.loadings; const T2 = ld(r.loadings, ''); const T3 = r.rotated ? ld(r.rotated, ' (varimax)') : null;
    const T4 = [{ Statistic: 'n (complete cases)', Value: r.n }, { Statistic: 'Variables', Value: r.p }, { Statistic: 'Kaiser–Meyer–Olkin (KMO)', Value: r.kmo }, { Statistic: 'KMO interpretation (Kaiser, 1974)', Value: kmoLabel(r.kmo) }, { Statistic: "Bartlett's test χ²", Value: r.bartlett.chi2 }, { Statistic: 'df', Value: r.bartlett.df }, { Statistic: 'p', Value: r.bartlett.p }, { Statistic: 'Components with eigenvalue above 1', Value: r.kaiser }, { Statistic: 'Components retained', Value: r.m }, { Statistic: 'Rotation', Value: r.rotated ? 'Varimax (Kaiser normalisation)' : 'None' }];
    if (isNum(r.kmo) && r.kmo < .6) out.cautions.push(`KMO = ${f3n(r.kmo)} (${kmoLabel(r.kmo)}); the variables share little common variance, so components may not be meaningful.`);
    if (r.n < 5 * r.p) out.cautions.push(`Only ${fmt(r.n)} complete cases for ${r.p} variables (fewer than five per variable); loadings may be unstable.`);
    const top = []; for (let c = 0; c < r.m; c++) { const s = used.map((u, i) => [u.nm, L[i][c]]).filter(x => Math.abs(x[1]) >= .5).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(x => x[0]); top.push(`${cn(c)}: ${s.length ? s.join(', ') : 'no loading of 0.50 or more'}`); }
    const cum = r.eig[r.m - 1].cum;
    const sentence = `A principal component analysis of ${r.p} variables (n = ${fmt(r.n)}; KMO = ${f3n(r.kmo)}, ${kmoLabel(r.kmo)}; Bartlett's χ²(${r.bartlett.df}) = ${f2(r.bartlett.chi2)}, p ${pS(r.bartlett.p)}) retained ${r.m} component${r.m > 1 ? 's' : ''}${nc ? '' : ' with eigenvalues above 1'}, explaining ${f2(cum, 1)}% of the variance${r.rotated ? ' (varimax rotation)' : ''}. Loadings of 0.50 or more: ${top.join('; ')}.`;
    const P = pal();
    const fS = { title: 'Scree plot', caption: 'Eigenvalues of the correlation matrix; the dashed line marks the Kaiser criterion (eigenvalue = 1).', h: 300, def: { title: 'Scree plot', file: 'fig_lab_scree', build: () => ({ type: 'bar', data: { labels: r.eig.map(e => cn(e.comp - 1)), datasets: [{ type: 'line', label: 'Eigenvalue', data: r.eig.map(e => e.eigen), borderColor: '#111827', backgroundColor: '#111827', pointRadius: 4, fill: false }, { type: 'bar', label: 'Eigenvalue (bar)', data: r.eig.map(e => e.eigen), backgroundColor: r.eig.map(e => (e.comp <= r.m ? P[0] : '#9ca3af') + '88') }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis('Component'), y: axis('Eigenvalue', { beginAtZero: true }) } }), plugins: [refLine('y', 1)] }), data: () => T1 } };
    const fL = { title: `Component loadings${r.rotated ? ' (varimax)' : ''}`, caption: 'Loadings are correlations between each variable and each component; |loading| ≥ 0.50 is usually taken as salient.', h: Math.max(260, 60 + used.length * 30 * Math.min(r.m, 3)), def: { title: `Component loadings${r.rotated ? ' (varimax)' : ''}`, file: 'fig_lab_loadings', build: () => ({ type: 'bar', data: { labels: used.map(u => wrapL(u.nm)), datasets: Array.from({ length: r.m }, (_, c) => ({ label: cn(c), data: used.map((_, i) => L[i][c]), backgroundColor: P[c % P.length] })) }, options: baseOpts({ indexAxis: 'y', scales: { x: axis('Loading', { min: -1, max: 1 }), y: axis('', { ticks: { autoSkip: false, font: { family: FIG_FONT, size: 11 }, color: '#374151' } }) } }) }), data: () => (T3 || T2) } };
    const tables = [{ title: 'Eigenvalues and variance explained', rows: T1 }, { title: 'Unrotated loadings', rows: T2 }]; if (T3) tables.push({ title: 'Rotated loadings (varimax)', rows: T3 }); tables.push({ title: 'Sampling adequacy', rows: T4 });
    return { title: 'Principal component analysis', vars: used.map(u => u.nm).join(', '), n: r.n, sentence, file: 'pca', tables, figs: [fS, fL] };
  }

  /* ---------------- Word (.docx) export of tables, APA style ---------------- */
  const xe = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cellTxt = (v, k) => isNum(v) && /^(Year|Publication year|First year|Last year|Rank|No|n|df|Events|Iterations|Variables|Component)$/i.test(k) ? String(v) : isNum(v) && /(%|\(%\))/.test(k) ? f2(v, 1) : isNum(v) ? (Number.isInteger(v) ? fmt(v) : /^p\b|^p \(|^p$/.test(k) ? (v < .001 ? '< .001' : v.toFixed(3).replace(/^0/, '')) : Math.abs(v) < .001 && v !== 0 ? v.toExponential(2) : f2(v, 3)) : (v ?? '–');
  const run_ = (t, { b, i, sz } = {}) => `<w:r><w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xe(t)}</w:t></w:r>`;
  const para = (inner, { after = 120, before = 0, keep = false, jc } = {}) => `<w:p><w:pPr>${keep ? '<w:keepNext/>' : ''}<w:spacing w:before="${before}" w:after="${after}" w:line="360" w:lineRule="auto"/>${jc ? `<w:jc w:val="${jc}"/>` : ''}</w:pPr>${inner}</w:p>`;
  function docTable(rows, no, title, max = 500) {
    if (!rows.length) return ''; const ks = Object.keys(rows[0]); const sz = ks.length > 8 ? 16 : ks.length > 5 ? 18 : 20; const R = rows.slice(0, max);
    const bd = (top, bot) => `<w:tcBorders>${top ? '<w:top w:val="single" w:sz="8" w:space="0" w:color="000000"/>' : ''}${bot ? '<w:bottom w:val="single" w:sz="8" w:space="0" w:color="000000"/>' : ''}</w:tcBorders>`;
    const tc = (t, { b, top, bot, num } = {}) => `<w:tc><w:tcPr>${bd(top, bot)}</w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/>${num ? '<w:jc w:val="right"/>' : ''}</w:pPr>${run_(t, { b, sz })}</w:p></w:tc>`;
    const hdr = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${ks.map(k => tc(k, { top: true, bot: true, num: isNum(R[0][k]) })).join('')}</w:tr>`;
    const body = R.map((r, i) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${ks.map(k => tc(cellTxt(r[k], k), { bot: i === R.length - 1, num: isNum(r[k]) })).join('')}</w:tr>`).join('');
    const note = rows.length > max ? para(run_('Note. ', { i: true }) + run_(`The first ${fmt(max)} of ${fmt(rows.length)} rows are shown; the Excel workbook contains every row.`), { after: 240 }) : '';
    return para(run_(`Table ${no}`, { b: true }), { after: 0, keep: true, before: 240 }) + para(run_(title, { i: true }), { after: 60, keep: true }) + `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="autofit"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr>${hdr}${body}</w:tbl>` + (note || para('', { after: 120 }));
  }
  async function buildDocx(runs, heading) {
    if (!window.JSZip) { toast('ZIP library is still loading; try again in a moment'); return null; }
    let tno = 0; const D = LAB.ds; let body = para(run_(heading, { b: true, sz: 28 }), { after: 120 }) + para(run_(`Dataset: ${D ? D.name : ''}. Prepared with SoMeMetric ${(typeof SP_VERSION !== 'undefined' ? SP_VERSION : '')} on ${new Date().toISOString().slice(0, 10)}. Tests are two-sided at α = .05; indicators are taken from Altmetric and Dimensions as retrieved.`, { sz: 20 }), { after: 240 });
    runs.forEach(r => {
      body += para(run_(`${r.no}. ${r.res.title}`, { b: true }), { before: 360, after: 60, keep: true }) + para(run_('Variables: ', { i: true }) + run_(r.res.vars || '') + (r.subset ? run_(`; subset: ${r.subset}`) : '') + run_(`; n = ${fmt(r.res.n)}.`)) + para(run_(r.res.sentence));
      (r.cautions || []).forEach(c => { body += para(run_('Caution. ', { i: true }) + run_(c), { after: 60 }); });
      r.res.tables.forEach(t => { tno++; body += docTable(t.rows, tno, t.title); });
    });
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1134" w:bottom="1440" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;
    const z = new JSZip();
    z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
    z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    z.file('word/document.xml', doc); z.file('word/styles.xml', styles);
    return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }
  async function wordOut(runs, file, heading) { if (!runs.length) return toast('No analyses run yet'); const b = await buildDocx(runs, heading); if (!b) return; download(`somemetric_${file}_${new Date().toISOString().slice(0, 10)}.docx`, b); toast(`Word file saved (${runs.reduce((s, r) => s + r.res.tables.length, 0)} tables)`); }
  /* ---------------- all figures of the session: PNG and TIFF at 600 dpi plus data and legends ---------------- */
  async function allFigures() {
    if (!LAB.runs.length) return toast('No analyses run yet'); if (!window.JSZip) return toast('ZIP library is still loading; try again in a moment');
    const z = new JSZip(); const leg = []; let k = 0; const total = LAB.runs.reduce((s, r) => s + figList(r.res).length, 0); if (!total) return toast('These analyses have no figures');
    for (const r of LAB.runs) { const fl = figList(r.res); for (let i = 0; i < fl.length; i++) { const f = fl[i]; const id = `labrun-${r.no}-${i}`; f.def.base = f.def.base || { wIn: f.def.wIn || 7, hIn: f.def.hIn || 4.4 }; registerFigure(id, f.def); const stem = `${String(r.no).padStart(2, '0')}_${(f.def.file || 'figure').replace(/^fig_lab_/, '')}`; k++; toast(`Rendering figure ${k} of ${total}…`);
      for (const fm of ['png', 'tiff']) { const o = await renderFigureBlob(id, 600, fm); if (o) z.file(`${fm === 'png' ? 'PNG_600dpi' : 'TIFF_600dpi'}/${stem}.${fm === 'png' ? 'png' : 'tif'}`, o.blob); }
      if (f.def.data) z.file(`figure_data/${stem}_data.csv`, toCSVrows(f.def.data())); leg.push({ File: stem, Analysis: `${r.no}. ${r.res.title}`, Title: f.title, Legend: String(f.caption || '').replace(/<[^>]+>/g, ''), 'Width (in)': f.def.wIn || 7, 'Height (in)': f.def.hIn || 4.4 }); } }
    z.file('figure_legends.csv', toCSVrows(leg)); const b = await z.generateAsync({ type: 'blob' }); download(`somemetric_lab_figures_${new Date().toISOString().slice(0, 10)}.zip`, b); toast(`${total} figures saved as PNG and TIFF at 600 dpi`);
  }

  /* ---------------- one-click standard report ---------------- */
  function standardReport(ds, bind) {
    const plan = [['desc', 'Descriptive statistics'], ['norm', 'Normality'], ['prev', 'Coverage of indicators'], ['ineq', 'Distribution and inequality'], ['cmat', 'Correlation matrix'], ['corr', 'Correlation']];
    if (yearVars(ds).length) plan.push(['trend', 'Trend over years']); if (ds.num.length >= 3) plan.push(['pca', 'Principal component analysis']);
    const keep = $('#lbKind').value; const done = [], skipped = [];
    plan.forEach(([k, l]) => { $('#lbKind').value = k; LAB.kind = k; $('#lbFields').innerHTML = fields(k, ds); bind();
      try { const r = run(ds, { quiet: true }); if (r) done.push(LAB.runs[LAB.runs.length - 1]); } catch (e) { skipped.push(`${l}: ${e.message}`); } });
    $('#lbKind').value = keep; LAB.kind = keep; $('#lbFields').innerHTML = fields(keep, ds); bind();
    $('#lbRes').innerHTML = `<section class="panel"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Standard report: ${done.length} analyses</h3><span class="flex gap-2 flex-wrap"><button class="btn-o" id="lbStdW">Report tables (Word)</button><button class="btn-o" id="lbStdX">All results (Excel)</button><button class="btn-o" id="lbStdF">All figures (ZIP, 600 dpi)</button></span></div>
      <p class="muted text-xs mt-1">Every analysis below is also in the analysis log. Choose View to see its tables and figures. Regressions are not run automatically because they need researcher-chosen outcomes and predictors.</p>
      <ol class="lab-std mt-3">${done.map(r => `<li class="mt-3"><b>${esc(r.res.title)}</b> <button class="tool" data-lbview="${r.no}">View</button><p class="lab-sentence mt-1">${esc(r.res.sentence)}</p>${r.cautions.length ? `<ul class="lab-cav">${r.cautions.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>
      ${skipped.length ? `<p class="caveat text-xs mt-3">Not run for this dataset: ${esc(skipped.join(' · '))}</p>` : ''}</section>`;
    $('#lbStdW').onclick = () => wordOut(done, 'standard_report', 'SoMeMetric standard report'); $('#lbStdX').onclick = allExcel; $('#lbStdF').onclick = () => allFigures().catch(e => toast('Figures could not be rendered: ' + e.message));
    document.querySelectorAll('[data-lbview]').forEach(b => b.onclick = () => { const r = LAB.runs.find(x => x.no === +b.dataset.lbview); if (!r) return; LAB.last = r.res; render(r.res, { subset: r.subset, cautions: r.cautions }); });
    toast(`Standard report: ${done.length} analyses run`);
  }

  /* ---------------- entry points ---------------- */
  window.tabLab = function (R) { const B = SP.batch; labUI($('#btab'), dsFromRetrieval(R, `${({ batch: 'Bulk DOIs', author: 'Author', journal: 'Journal', jset: 'Journal comparison' })[B.owner] || 'Retrieval'}: ${B.overviewLabel && B.ctx?.name ? B.ctx.name : B.ctx?.title || fmt(R.length) + ' outputs'}`)); };
  function pageInit() {
    const host = $('#labPage'); if (!host) return;
    const useCur = () => { const B = SP.batch; if (!B.results?.length) return toast('No retrieval in this session yet. Run Bulk DOIs, Author or Journal metrics first, or upload a file.'); labUI($('#labHost'), dsFromRetrieval(B.results.map(flatRow), `Current retrieval (${fmt(B.results.length)} outputs)`)); };
    $('#labUseCur').onclick = useCur;
    $('#labFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return; $('#labSheetWrap').classList.add('hidden');
      try {
        if (/\.json$/i.test(f.name)) { const j = JSON.parse(await f.text()); if (!Array.isArray(j.results)) throw new Error('Not a SoMeMetric session file.'); labUI($('#labHost'), dsFromRetrieval(j.results.map(flatRow), `Session file: ${f.name}`)); return; }
        if (!window.XLSX) throw new Error('The spreadsheet library is still loading; try again in a moment.');
        const isText = /\.(csv|tsv|txt)$/i.test(f.name); const wb = isText ? XLSX.read((await f.text()).replace(/^\ufeff/, ''), { type: 'string', raw: false }) : XLSX.read(await f.arrayBuffer(), { type: 'array' }); const names = wb.SheetNames;
        const load = n => { const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null }); labUI($('#labHost'), dsFromTable(rows, `${f.name} › ${n}`)); };
        const first = names.includes('Indicators') ? 'Indicators' : names[0];
        if (names.length > 1) { $('#labSheet').innerHTML = names.map(n => `<option ${n === first ? 'selected' : ''}>${esc(n)}</option>`).join(''); $('#labSheetWrap').classList.remove('hidden'); $('#labSheet').onchange = () => { try { load($('#labSheet').value); } catch (er) { toast(er.message); } }; }
        load(first);
      } catch (er) { $('#labHost').innerHTML = `<section class="panel"><p class="caveat">The file could not be read: ${esc(er.message)}</p></section>`; }
      e.target.value = '';
    };
    document.querySelectorAll('[data-go="lab"]').forEach(b => b.addEventListener('click', () => { if (!LAB.ds && SP.batch.results?.length) useCur(); }));
  }
  window._lab = { dsFromRetrieval, dsFromTable, parseNum, labUI };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pageInit); else pageInit();
})();
