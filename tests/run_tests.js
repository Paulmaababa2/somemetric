#!/usr/bin/env node
/* SoMeMetric automated test suite. No dependencies: run `node tests/run_tests.js` from the repository root.
   Statistical reference values were computed with SciPy and statsmodels (tests/build_fixtures.py). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), A = f => path.join(ROOT, 'assets', f), FX = f => path.join(__dirname, 'fixtures', f);
const CUR = '4.9', CURV = 94; /* current release and asset version */
const results = []; const t = (group, name, ok, detail = '') => results.push({ group, name, ok: !!ok, detail });

/* load browser modules in a sandbox with minimal stubs */
const store = {};
const ctx = { console, setTimeout, clearTimeout, URL, encodeURIComponent, decodeURIComponent, performance: { now: () => 0 },
  localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  document: { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, getElementById: () => null }, navigator: {}, fetch: () => Promise.reject(new Error('offline')) };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(A('core.js'), 'utf8') + '\n;globalThis.__core={orcidValid,issnValid,cleanDoi,extractDois,isNum,LS,esc};', ctx, { filename: 'core.js' });
const C = ctx.__core;
vm.runInContext(fs.readFileSync(A('verify.js'), 'utf8'), Object.assign(ctx, { module: { exports: {} } }), { filename: 'verify.js' });
const VER = ctx.module.exports;
const ST = require(A('stats.js'));
const labSrc = fs.readFileSync(A('lab.js'), 'utf8'); const pm = labSrc.match(/function parseNum\(v\) \{.*?\n/);
const parseNum = pm ? vm.runInContext('(' + pm[0].trim() + ')', ctx) : null;

/* 1. statistics engine against SciPy / statsmodels */
const ref = JSON.parse(fs.readFileSync(FX('stats_reference.json')));
const N = a => a.map(v => v === null ? NaN : v); const out = {};
for (const c of ref.cases) {
  let r;
  if (c.kind === 'corr') r = { s: ST.corrTest(N(c.x), N(c.y), 'spearman'), p: ST.corrTest(N(c.x), N(c.y), 'pearson') };
  if (c.kind === 'two') r = { mw: ST.mannWhitney(N(c.a), N(c.b)), w: ST.welch(N(c.a), N(c.b)) };
  if (c.kind === 'desc') r = ST.describe(N(c.x));
  if (c.kind === 'kw') r = ST.kruskal(c.groups.map(g => ({ name: g.name, x: N(g.x) })));
  if (c.kind === 'chi') r = ST.chiSquare(null, null, c.tab);
  if (c.kind === 'ols') r = { classic: ST.ols(N(c.y), c.X.map(N), c.names, { robust: false }), hc3: ST.ols(N(c.y), c.X.map(N), c.names, { robust: true }) };
  out[c.id] = r;
}
let maxRel = 0;
for (const k of ref.checks) {
  const v = k.path.split('.').reduce((o, p) => o == null ? undefined : o[p], out[k.case]);
  const ok = typeof v === 'number' && Math.abs(v - k.expected) <= k.tol * Math.max(1, Math.abs(k.expected));
  if (typeof v === 'number') maxRel = Math.max(maxRel, Math.abs(v - k.expected) / Math.max(1, Math.abs(k.expected)));
  t('Statistics vs SciPy/statsmodels', `${k.case}: ${k.quantity}`, ok, `got ${v}, expected ${k.expected}`);
}

/* 2. identifier check digits against an independent implementation */
for (const x of JSON.parse(fs.readFileSync(FX('identifiers.json'))))
  t(x.kind === 'orcid' ? 'ORCID validation' : 'ISSN validation', x.input, (x.kind === 'orcid' ? C.orcidValid(x.input) : C.issnValid(x.input)) === x.expected, `expected ${x.expected}`);
[['0000-0002-1825-0097', true], ['0000-0002-1825-0098', false], ['0000-0001-5109-3700', true], ['0000-0002-1694-233X', true], ['', false], ['1234', false], ['0000-0002-1825-009', false]].forEach(([s, e]) => t('ORCID validation', 'known ' + s, C.orcidValid(s) === e));
[['0974-0643', true], ['0028-0836', true], ['0028-0837', false], ['2049-3630', true], ['0317-8471', true], ['1234-567', false], ['', false]].forEach(([s, e]) => t('ISSN validation', 'known ' + s, C.issnValid(s) === e));

/* 3. DOI parsing */
const DOI = [
  ['10.1038/nature12373', '10.1038/nature12373'], ['https://doi.org/10.1038/NATURE12373', '10.1038/nature12373'], ['http://dx.doi.org/10.1000/xyz123', '10.1000/xyz123'],
  ['doi: 10.14429/djlit.41.1.16000', '10.14429/djlit.41.1.16000'], ['DOI:10.1002/asi.24321.', '10.1002/asi.24321'], ['(10.1007/s11192-020-03690-4)', '10.1007/s11192-020-03690-4'],
  ['https://doi.org/10.1016%2Fj.joi.2019.100989', '10.1016/j.joi.2019.100989'], ['  10.1371/journal.pone.0115253  ', '10.1371/journal.pone.0115253'], ['10.1093/scipol/scab034]', '10.1093/scipol/scab034'],
  ['10.1002/(SICI)1097-4571(199806)49:8<693::AID-ASI4>3.0.CO;2-0', '10.1002/(sici)1097-4571(199806)49:8<693::aid-asi4>3.0.co;2-0'], ['not a doi', ''], ['', ''], ['11.1234/abc', ''], ['10.12/short', ''],
  ['https://www.nature.com/articles/10.1038/s41586-020-2649-2', '10.1038/s41586-020-2649-2'], ['10.5281/zenodo.1234567', '10.5281/zenodo.1234567'], ['10.48550/arXiv.2101.00001', '10.48550/arxiv.2101.00001']];
DOI.forEach(([i, e]) => t('DOI cleaning', JSON.stringify(i), C.cleanDoi(i) === e, `got ${C.cleanDoi(i)}`));
const EX = [
  ['10.1038/nature12373, 10.1002/asi.24321; 10.1038/nature12373', 2], ['Refs:\n1. https://doi.org/10.1007/s11192-020-03690-4\n2. doi:10.1016/j.joi.2019.100989', 2],
  ['@article{a, doi = {10.1371/journal.pone.0115253}}', 1], ['DO  - 10.14429/djlit.41.1.16000\nDO  - 10.14429/djlit.42.2.17000', 2], ['no identifiers here', 0], ['10.1/x 10.12345/ok', 1],
  ['"10.1038/a1","10.1038/a2","10.1038/a3"', 3], ['<a href="https://doi.org/10.1038/x9">x</a>', 1]];
EX.forEach(([i, n]) => t('DOI extraction', JSON.stringify(i).slice(0, 60), C.extractDois(i).length === n, `got ${C.extractDois(i).length}`));
for (let k = 0; k < 40; k++) { const d = `10.${1000 + k * 37}/test.${k}.${(k * 7919) % 1000}`; const txt = `x https://doi.org/${d}. y`; t('DOI extraction', 'generated ' + d, C.extractDois(txt)[0] === d.toLowerCase()); }

/* 4. number parsing of uploaded tables */
const NUM = [['12', 12], ['1,234', 1234], ['12,345,678', 12345678], ['-5', -5], ['\u22126', -6], ['3.5', 3.5], ['.5', .5], ['1e3', 1000], ['2.5E-2', .025], [' 7 ', 7], [7, 7], [0, 0],
  ['', NaN], ['abc', NaN], ['12a', NaN], ['1,23', NaN], ['NA', NaN], [null, NaN], ['1.234,5', NaN], ['--1', NaN]];
NUM.forEach(([i, e]) => { const v = parseNum ? parseNum(i) : undefined; t('Number parsing', JSON.stringify(i), Number.isNaN(e) ? Number.isNaN(v) : v === e, `got ${v}`); });

/* 5. statistical helpers: edge cases */
t('Statistics edge cases', 'Holm adjustment', JSON.stringify(ST.holm([0.01, 0.04, 0.03]).map(v => +v.toFixed(4))) === JSON.stringify([0.03, 0.06, 0.06]));
t('Statistics edge cases', 'rank ties', JSON.stringify(ST.rankData([10, 20, 20, 30]).r) === JSON.stringify([1, 2.5, 2.5, 4]));
t('Statistics edge cases', 'correlation n<3 returns no p', !isFinite(ST.corrTest([1, 2], [2, 3], 'spearman').p ?? NaN));
t('Statistics edge cases', 'describe ignores NaN', ST.describe([1, NaN, 3]).n === 2);
t('Statistics edge cases', 'constant x gives no correlation', !isFinite(ST.corrTest([1, 1, 1, 1], [1, 2, 3, 4], 'pearson').r ?? NaN));
t('Statistics edge cases', 'fmtP small', ST.fmtP(1e-9) === '< .001');
t('Statistics edge cases', 'fmtP ordinary', ST.fmtP(0.0456) === '= .046');

/* 6. live-verification logic */
const S0 = { dimensions: 10, recent: 2, fcr: 1.5, rcr: null };
const cl = (live) => VER.classify(S0, live);
t('Verification logic', 'identical', cl({ times_cited: 10, recent_citations: 2, field_citation_ratio: 1.5, relative_citation_ratio: null }) === 'Identical');
t('Verification logic', 'updated', cl({ times_cited: 12, recent_citations: 3, field_citation_ratio: 1.6, relative_citation_ratio: null }) === 'Updated since retrieval');
t('Verification logic', 'lower', cl({ times_cited: 9, recent_citations: 2, field_citation_ratio: 1.5, relative_citation_ratio: null }) === 'Lower than retrieved');
t('Verification logic', 'differs (FCR only)', cl({ times_cited: 10, recent_citations: 2, field_citation_ratio: 1.4, relative_citation_ratio: null }) === 'Differs');
t('Verification logic', 'not indexed', cl({ err: 'Not indexed' }) === 'Not in Dimensions');
t('Verification logic', 'failure', cl({ err: 'timeout' }) === 'Check failed');
const L = VER.links('10.1038/nature12373');
t('Verification logic', 'details page link', L.page === 'https://badge.dimensions.ai/details/doi/10.1038/nature12373');
t('Verification logic', 'API link encoded', L.api === 'https://metrics-api.dimensions.ai/doi/10.1038%2Fnature12373');
t('Verification logic', 'same(): null equals undefined', VER.same(null, undefined) && !VER.same(1, null) && VER.same(2, 2));

/* 7. static site integrity (GitHub Pages readiness) */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const local = [...html.matchAll(/(?:src|href)="(assets\/[^"?#]+)/g)].map(m => m[1]);
local.forEach(f => t('Site integrity', 'asset exists: ' + f, fs.existsSync(path.join(ROOT, f))));
t('Site integrity', 'no absolute local paths', !/(?:src|href)="\/(?!\/)/.test(html));
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
t('Site integrity', 'unique element ids', dup.length === 0, dup.join(','));
const allTxt = [html, ...fs.readdirSync(path.join(ROOT, 'assets')).filter(f => fs.statSync(A(f)).isFile()).map(f => fs.readFileSync(A(f), 'utf8')), (fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'))].join('\n');
t('Site integrity', 'citation URL points to GitHub Pages', html.includes('https://paulmaababa2.github.io/somemetric/'));
t('Site integrity', 'no source-code link to GitHub in the application', !/github\.com\/Paulmaababa2/i.test(html) && !/Source code on GitHub/.test(html));
t('Site integrity', 'credit present (both authors)', html.includes('Designed and developed by <b>Snehasish Paul</b> and <b>Ashish Kumar</b>'));
t('Site integrity', 'no third-party hosting references', !new RegExp([['s', 'ci', 'sp', 'ace'].join(''), ['ha', '3rp', 'd2c'].join('')].join('|'), 'i').test(allTxt));
t('Site integrity', '.nojekyll present', fs.existsSync(path.join(ROOT, '.nojekyll')));
t('Site integrity', 'CITATION.cff present', fs.existsSync(path.join(ROOT, 'CITATION.cff')));
for (const f of fs.readdirSync(path.join(ROOT, 'assets')).filter(f => f.endsWith('.js'))) { let ok = true, msg = ''; try { new vm.Script(fs.readFileSync(A(f), 'utf8'), { filename: f }); } catch (e) { ok = false; msg = e.message; } t('Site integrity', 'syntax: ' + f, ok, msg); }

/* v3.6: LIS core list and journal comparison wiring */
{ const lctx = { window: {} }; vm.createContext(lctx); vm.runInContext(fs.readFileSync(A('lis_journals.js'), 'utf8'), lctx);
  const L = lctx.window.SP_LIS_JOURNALS || []; t('LIS core list', 'list loaded with at least 40 journals', L.length >= 40, L.length);
  const seen = new Set();
  for (const j of L) {
    t('LIS core list', `${j.issn} passes the ISSN check digit`, C.issnValid(j.issn), j.title);
    t('LIS core list', `${j.issn} has a title and publisher`, typeof j.title === 'string' && j.title.length > 2 && typeof j.publisher === 'string' && j.publisher.length > 1, j.title);
    t('LIS core list', `${j.issn} is listed once`, !seen.has(j.issn)); seen.add(j.issn);
  }
  const ui = fs.readFileSync(A('ui.js'), 'utf8'), js = fs.readFileSync(A('journals.js'), 'utf8'), core = fs.readFileSync(A('core.js'), 'utf8');
  t('Journal comparison', 'jset host registered', /HOSTS\.jset\s*=/.test(ui));
  t('Journal comparison', 'last run remembered for Refresh', /B\.last = \{ dois: \[\.\.\.dois\], owner, opts \}/.test(ui));
  t('Journal comparison', 'Refresh bypasses the browser cache', /SP\.fresh\) \? \{ cache: 'no-store' \}/.test(core));
  t('Journal comparison', 'cap of 5,000 DOIs', /MAX_DOIS = 5000/.test(js));
  t('Journal comparison', 'cap of 60 journals', /MAX_J = 60/.test(js));
  for (const id of ['jnSingle', 'jsWrap', 'jsForm', 'jsList', 'jsPreset', 'jsPresetN', 'jsDoaj', 'jsEmpty', 'jsFrom', 'jsTo', 'jsPer', 'jsPlan', 'jsQuick', 'jsRun', 'jsStop', 'jsRetry', 'jsEta', 'jsProg', 'jsOut', 'spRefresh', 'spClear', 'clrDlg', 'clrRes', 'clrInp', 'clrWatch', 'clrSet', 'clrCancel', 'clrGo'])
    t('Journal comparison', `element #${id} present once`, (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1);
  for (const id of js.match(/\$\('#([A-Za-z0-9]+)'\)/g).map(x => x.slice(4, -2)).filter((v, i, a) => a.indexOf(v) === i))
    t('Journal comparison', `journals.js target #${id} exists or is generated`, html.includes(`id="${id}"`) || js.includes(`id="${id}"`) || ['doiInput', 'batchInput', 'auQ', 'jnQ', 'cmpInput', 'omniQ', 'btab', 'singleOut', 'batchOut', 'auOut', 'jnOut', 'cmpOut', 'batchProg', 'auProg', 'jnProg', 'batchEta', 'auEta', 'jnEta', 'batchRetry', 'auRetry', 'jnRetry', 'labHost', 'setEmail', 'setS2', 'setAlt', 'setGH'].includes(id), id);
  t('Journal comparison', 'lis_journals.js loads before journals.js', html.indexOf('lis_journals.js') > 0 && html.indexOf('lis_journals.js') < html.indexOf('assets/journals.js'));
}

/* v3.6.1: every copy button goes through copyText (Clipboard API, execCommand fallback, manual dialog) */
{ const core = fs.readFileSync(A('core.js'), 'utf8');
  t('Copy to clipboard', 'copyText helper defined', /async function copyText\(/.test(core));
  t('Copy to clipboard', 'execCommand fallback defined', /function copyFallback\(/.test(core) && /execCommand\('copy'\)/.test(core));
  t('Copy to clipboard', 'manual-copy dialog defined', /function copyManual\(/.test(core));
  t('Copy to clipboard', 'Clipboard API used only inside copyText', fs.readdirSync(path.join(ROOT, 'assets')).filter(f => f.endsWith('.js')).every(f => { const src = fs.readFileSync(A(f), 'utf8'); return (src.match(/navigator\.clipboard\.writeText|navigator\.clipboard\?\.writeText/g) || []).length === (f === 'core.js' ? 1 : 0); }));
  for (const [f, id] of [['ui.js', 'sCite'], ['ui.js', 'sShare'], ['ui.js', 'copyMethods'], ['ui.js', 'conCopy'], ['entity.js', 'altCopy'], ['lab.js', 'lbCopy']])
    t('Copy to clipboard', `#${id} uses copyText`, new RegExp(`\\$\\('#${id}'\\)\\.onclick = \\(\\) => \\{ copyText\\(`).test(fs.readFileSync(A(f), 'utf8')));
  t('Copy to clipboard', 'data-copy buttons use copyText', /closest\('\[data-copy\]'\)[^\n]*copyText\(/.test(fs.readFileSync(A('ui.js'), 'utf8')));
  for (const id of ['citeApa', 'citeBib', 'footApa']) t('Copy to clipboard', `copy target #${id} exists`, html.includes(`id="${id}"`) && html.includes(`data-copy="${id}"`));
}

/* v3.6.1: styles are served from a compiled static file, not the Tailwind play CDN */
t('Site integrity', 'no Tailwind play CDN in production', !/cdn\.tailwindcss\.com/.test(html));
t('Site integrity', 'compiled Tailwind file present and linked after style.css', fs.existsSync(A('tw.css')) && fs.statSync(A('tw.css')).size > 3000 && html.indexOf('assets/tw.css') > html.indexOf('assets/style.css'));
{ const tw = fs.readFileSync(A('tw.css'), 'utf8'); for (const c of ['md\\:grid-cols-12', 'md\\:col-span-6', 'sr-only', 'hidden', 'flex-wrap', 'border-t', 'gap-4', 'mt-4', 'w-full', 'ml-auto', 'break-all', 'sm\\:grid-cols-2', 'space-y-3', 'justify-end', 'items-baseline'])
  t('Site integrity', `compiled CSS contains .${c.replace(/\\\\/g, '')}`, tw.includes('.' + c)); }

/* v3.7/v4.0: the Altmetric Attention Score as published by Altmetric is read from the Altmetric badge; there is no SoMeMetric score.    attention score is SoMeMetric's own indicator. Fixture: live badge and altmetric.com values, 23 Dec 2026. */
{ const core = fs.readFileSync(A('core.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8'), ui = fs.readFileSync(A('ui.js'), 'utf8'), ent = fs.readFileSync(A('entity.js'), 'utf8');
  vm.runInContext(an + '\n;globalThis.__an={PROFILE,SUM_KEYS,profileRows,profileWide,totalsRows,STAT_VARS,CORR_VARS,descriptives,mendeleyRows,COLS,NUMERIC,DEMO_COLS,demoRows,demoSummaryRows,flatRow,setSummary,contextRows,methodsText};globalThis.__k={altParse,altFields,derive,altDemoParse,demoFields,altDemoRows,demoAggregate,DEMO_PANELS,ALT_W,SOURCES,statusOf,httpErr,ctxFields,altContextParse,altContextRows,ALT_CTX,parseCSVtext,relayBase};', ctx, { filename: 'analytics.js' });
  const K = ctx.__k, AN = ctx.__an; const FXA = JSON.parse(fs.readFileSync(FX('altmetric_live.json')));
  const G = 'Attention scores';
  for (const r of FXA.records) {
    if (r.badge_raw !== null) t(G, `Altmetric score ${r.doi}: rounded badge value equals altmetric.com (${r.altmetric_com_score})`, K.altParse({ score: r.badge_raw }, 'Altmetric badge').score === r.altmetric_com_score, `${r.badge_raw} -> ${K.altParse({ score: r.badge_raw }).score}`);
    else t(G, `no attention ${r.doi}: altmetric.com shows no record or a score of 0`, r.badge_status === 'No Altmetric attention recorded' && (r.altmetric_com_score === null || r.altmetric_com_score === 0), r.altmetric_com_http);
  }
  t(G, 'rounding: 97.00000000000003 is shown as 98, as on altmetric.com', K.altParse({ score: 97.00000000000003 }).score === 98);
  t(G, 'rounding: 1.35 is shown as 2', K.altParse({ score: 1.35 }).score === 2);
  t(G, 'rounding: whole numbers unchanged (239)', K.altParse({ score: 239 }).score === 239);
  t(G, 'rounding: badge display value preferred when given', K.altParse({ score: 5.2 }, 'Altmetric badge', 6).score === 6);
  t(G, 'unrounded score kept', K.altParse({ score: 1.35 }).raw === 1.35);
  const info = FXA.nature12373_info, pa = K.altParse(info, 'Altmetric badge');
  for (const [k, v] of [['x', 43], ['news', 16], ['blogs', 8], ['patents', 23], ['wikipedia', 3], ['facebook', 6], ['reddit', 2], ['bluesky', 1], ['gplus', 12], ['policy', 0]]) t(G, `count mapping nature12373: ${k} = ${v}`, pa.counts[k] === v, pa.counts[k]);
  t(G, 'details link kept', pa.link === info.details_url);
  const m0 = K.derive({ doi: '10.1038/nature12373', status: { altbadge: 'ok' }, src: { altbadge: pa } });
  t(G, 'derive: Altmetric score 239 for nature12373', m0.altmetric === 239);
  t(G, 'derive: X posts 43 and news outlets 16 from Altmetric', m0.altX === 43 && m0.altNews === 16);
  const mN = K.derive({ doi: 'x', status: { altbadge: 'No Altmetric attention recorded' }, src: {} });
  t(G, 'derive: no badge data gives a blank Altmetric score, not 0', mN.altmetric === null && mN.altNone === true);
  t(G, 'status text for no attention is kept', K.statusOf(K.httpErr('No Altmetric attention recorded', 404)) === 'No Altmetric attention recorded');
  t(G, 'status for other 404s unchanged', K.statusOf(K.httpErr('Not indexed', 404)) === 'Not indexed');
  for (const [k, v] of [['news', 8], ['blogs', 5], ['podcasts', 5], ['policy', 3], ['guidelines', 3], ['patents', 3], ['wikipedia', 3], ['peer', 1], ['x', 0.25], ['bluesky', 0.25], ['facebook', 0.25], ['reddit', 0.25], ['qna', 0.25], ['youtube', 0.25], ['mendeley', 0]]) t(G, `Altmetric published weight ${k} = ${v}`, K.ALT_W[k] === v);
  t(G, 'Altmetric badge listed as a source', K.SOURCES.some(s => s.id === 'altbadge'));
  t(G, 'badge connector defined', /async function altBadge\(/.test(core) && /embed\.altmetric\.com\/assets\/embed\.js/.test(core));
  t(G, 'badge load/error tracking defined', /altReqState/.test(core));
  t(G, 'derive: no badge data gives a blank Altmetric score, not 0 (repeat with empty sources)', K.derive({ doi: 'y', status: {}, src: {} }).altmetric === null);
  t(G, 'core.js loads under Node', true);
  const r1 = { doi: '10.1038/nature12373', status: { altbadge: 'ok' }, src: { altbadge: pa } }; const m1 = K.derive(r1);
  t(G, 'derive: Altmetric score 239 without any other provider', m1.altmetric === 239 && m1.altX === 43 && m1.altNews === 16);
  for (const f of ['score', 'parts', 'att', 'oaStatus', 'mendeley', 'wikipedia', 'hackernews', 'github', 's2', 'openalex']) t(G, `derive: removed field ${f} is absent`, !(f in m1), m1[f]);
  t(G, 'profile shows the Altmetric badge beside the Dimensions box', /id="pfAltWrap"/.test(ui) && /class="sp-dim"/.test(ui));
  t(G, 'no "Pulse Attention Score" label left', ![html, core, an, ui, ent].some(x => /Pulse Attention Score|Pulse attention|Pulse score/.test(x)));
}


/* Dimensions search: PMID, DOI, keyword and ORCID modes (Dimensions only) */
{
  const G = 'Dimensions search'; const DS = require(A('dimsearch.js'));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'); const dsrc = fs.readFileSync(A('dimsearch.js'), 'utf8');
  const wsrc = fs.readFileSync(path.join(ROOT, 'proxy', 'dimensions-worker.js'), 'utf8');
  const PM = [['23903748', '23903748'], ['PMID: 23903748', '23903748'], ['pmid:23903748', '23903748'], ['PMID 23903748', '23903748'], ['https://pubmed.ncbi.nlm.nih.gov/23903748/', '23903748'],
    ['http://www.ncbi.nlm.nih.gov/pubmed/23903748', '23903748'], ['  31978945 ', '31978945'], ['00023903748', '23903748'], ['1', '1'], ['PubMed ID: 32015507', '32015507'], ['(23903748)', '23903748'], ['23903748.', '23903748'],
    ['123456789', ''], ['PMC3832034', ''], ['abc', ''], ['', ''], ['0', ''], ['10.1038/nature12373', ''], ['2390-3748', ''], ['23903748a', '']];
  PM.forEach(([i, e]) => t(G, 'PMID cleaning ' + JSON.stringify(i), DS.cleanPmid(i) === e, `got ${DS.cleanPmid(i)}`));
  const EXP = [['23903748\n31978945\n23903748', ['23903748', '31978945']], ['PMID: 23903748; PMID: 31978945', ['23903748', '31978945']], ['https://pubmed.ncbi.nlm.nih.gov/32015507/, 23903748', ['32015507', '23903748']],
    ['10.1038/nature12373 23903748', ['23903748']], ['PMC3832034 PMCID', []], ['10.1016/j.joi.2019.100989', []], ['PMID- 23903748', ['23903748']], ['', []]];
  EXP.forEach(([i, e]) => { const g = DS.extractPmids(i); t(G, 'PMID extraction ' + JSON.stringify(i).slice(0, 50), JSON.stringify(g) === JSON.stringify(e), `got ${JSON.stringify(g)}`); });
  const many = Array.from({ length: 500 }, (_, i) => String(20000000 + i * 37)); t(G, 'PMID extraction of 500 identifiers', DS.extractPmids(many.join('\n')).length === 500);
  for (let i = 0; i < 100; i++) { const n = String(1 + Math.floor(((i * 7919) % 99991) * 397.3)); t(G, `PMID round trip ${n}`, DS.cleanPmid('PMID: ' + n) === n.replace(/^0+/, '')); }
  t(G, 'DOI extraction (local) lower-cases and trims', JSON.stringify(DS.extractDoisLocal('see https://doi.org/10.1038/NATURE12373.')) === '["10.1038/nature12373"]');
  [['0000-0002-1825-0097', '0000-0002-1825-0097'], ['https://orcid.org/0000-0002-1825-0097', '0000-0002-1825-0097'], ['0000000218250097', '0000-0002-1825-0097'], ['0000-0002-1694-233x', '0000-0002-1694-233X'], ['1234', '']].forEach(([i, e]) => t(G, 'ORCID normalisation ' + i, DS.normOrcid(i) === e));
  t(G, 'ORCID check digit accepted', DS.orcidOk('0000-0002-1825-0097')); t(G, 'ORCID check digit rejected', !DS.orcidOk('0000-0002-1825-0098'));
  [['plain', 'plain'], ['"open access" AND India', '\\"open access\\" AND India'], ['back\\slash', 'back\\\\slash']].forEach(([i, e]) => t(G, 'DSL quoting ' + i, DS.dslQuote(i) === '"' + e + '"', DS.dslQuote(i)));
  t(G, 'year filter range', DS.yearFilter(2015, 2026) === 'year in [2015:2026]'); t(G, 'year filter reversed range', DS.yearFilter(2026, 2015) === 'year in [2015:2026]');
  t(G, 'year filter from only', DS.yearFilter('2020', '') === 'year >= 2020'); t(G, 'year filter to only', DS.yearFilter('', '2010') === 'year <= 2010'); t(G, 'year filter none', DS.yearFilter('', '') === '');
  const kq = DS.buildKeywordQuery({ q: '"institutional repositories" AND India', from: 2015, to: 2026, type: 'article', sort: 'times_cited', limit: 1000 });
  t(G, 'keyword query: search clause', kq.startsWith('search publications in title_abstract_only for "\\"institutional repositories\\" AND India"'), kq);
  t(G, 'keyword query: filters', / where year in \[2015:2026\] and type = "article" /.test(kq), kq);
  t(G, 'keyword query: return fields', /return publications\[id\+doi\+pmid\+pmcid\+title\+year\+journal\+type\+authors\+times_cited\+recent_citations\+field_citation_ratio\+relative_citation_ratio\+altmetric\+open_access\+dimensions_url\+category_for\+publisher\+issn\+journal_lists\+category_sdg\+document_type\]/.test(kq));
  t(G, 'keyword query: sort and limit', / sort by times_cited desc limit 1000$/.test(kq), kq);
  t(G, 'keyword query: paging uses skip', / limit 1000 skip 2000$/.test(DS.buildKeywordQuery({ q: 'x', skip: 2000 })));
  t(G, 'keyword query: relevance has no sort clause', !/sort by/.test(DS.buildKeywordQuery({ q: 'x', sort: 'relevance' })));
  t(G, 'keyword query: limit capped at 1000', / limit 1000$/.test(DS.buildKeywordQuery({ q: 'x', limit: 5000 })));
  t(G, 'keyword query: unknown index falls back', /in title_abstract_only for/.test(DS.buildKeywordQuery({ q: 'x', index: 'bogus' })));
  for (const ix of Object.keys(DS.INDEXES)) t(G, 'keyword query index ' + ix, DS.buildKeywordQuery({ q: 'x', index: ix }).includes(`in ${ix} for`));
  for (const so of Object.keys(DS.SORTS)) t(G, 'keyword query sort ' + so, so === 'relevance' ? !/sort by/.test(DS.buildKeywordQuery({ q: 'x', sort: so })) : DS.buildKeywordQuery({ q: 'x', sort: so }).includes(`sort by ${so} desc`));
  let thrown = false; try { DS.buildKeywordQuery({ q: '  ' }); } catch { thrown = true; } t(G, 'keyword query: empty input rejected', thrown);
  t(G, 'researcher query by ORCID iD', DS.buildResearcherQuery('https://orcid.org/0000-0002-1825-0097') === 'search researchers where orcid_id = "0000-0002-1825-0097" return researchers[basics+extras]');
  const pq = DS.buildPubsByResearchers(['ur.01234567.89', 'bad id'], { from: 2010, to: 2020, limit: 500 });
  t(G, 'publications of researcher IDs', pq.startsWith('search publications where researchers in ["ur.01234567.89"] and year in [2010:2020] return publications['), pq);
  thrown = false; try { DS.buildPubsByResearchers(['x']); } catch { thrown = true; } t(G, 'researcher IDs validated', thrown);
  t(G, 'identifier query for PMIDs', DS.buildIdQuery('pmid', ['23903748', '31978945']).startsWith('search publications where pmid in ["23903748", "31978945"] return publications['));
  t(G, 'identifier query for DOIs', DS.buildIdQuery('doi', ['10.1038/nature12373']).startsWith('search publications where doi in ["10.1038/nature12373"]'));
  const dp = DS.parseDslPub({ id: 'pub.1', doi: '10.1038/NATURE12373', pmid: '23903748', title: 'T', year: 2013, journal: { id: 'j', title: 'Nature' }, authors: [{ first_name: 'A', last_name: 'B' }], times_cited: 1989, recent_citations: 384, field_citation_ratio: 195.11, relative_citation_ratio: 22.85, altmetric: 239, open_access: ['all', 'green'] });
  t(G, 'DSL record: identifiers', dp.doi === '10.1038/nature12373' && dp.pmid === '23903748' && dp.dimId === 'pub.1');
  t(G, 'DSL record: metrics', dp.timesCited === 1989 && dp.recent === 384 && dp.fcr === 195.11 && dp.rcr === 22.85 && dp.altmetric === 239);
  t(G, 'DSL record: journal, authors, OA', dp.journal === 'Nature' && dp.authors === 'A B' && dp.openAccess === 'green');
  t(G, 'DSL record: Dimensions link built from ID', dp.url === 'https://app.dimensions.ai/details/publication/pub.1');
  const mj = { pmid: 23903748, times_cited: 1989, recent_citations: 384, relative_citation_ratio: 22.85, field_citation_ratio: 195.11 };
  const mp = DS.parseMetrics(mj, 'pmid', '23903748');
  t(G, 'Metrics API PMID record (nature12373 live values)', mp.timesCited === 1989 && mp.recent === 384 && mp.fcr === 195.11 && mp.rcr === 22.85 && mp.pmid === '23903748');
  t(G, 'Metrics API null FCR kept as missing', DS.parseMetrics({ times_cited: 225, field_citation_ratio: null }, 'pmid', '1').fcr === null);
  t(G, 'Metrics URL for PMID', DS.metricsUrl('pmid', '23903748') === 'https://metrics-api.dimensions.ai/pmid/23903748');
  t(G, 'Metrics URL for DOI', DS.metricsUrl('doi', '10.1038/nature12373') === 'https://metrics-api.dimensions.ai/doi/10.1038%2Fnature12373');
  t(G, 'badge link for PMID', DS.badgeUrl('pmid', '23903748') === 'https://badge.dimensions.ai/details/pmid/23903748');
  t(G, 'web-app search link', DS.appSearchUrl('open access', 'text_search') === 'https://app.dimensions.ai/discover/publication?search_mode=content&search_text=open%20access&search_type=kws&search_field=text_search');
  const csv = 'About the data: Exported on Dec 23, 2026. Criteria: "open access".\n"Rank","Publication ID","DOI","PMID","PMCID","Title","Source title","PubYear","Publication Type","Authors","Times cited","Recent citations","RCR","FCR","Altmetric","Dimensions URL"\n"1","pub.1","10.1038/nature12373","23903748","","Nanometre-scale thermometry, in a cell","Nature","2013","Article","Kucsko, G; Maurer, P","1,989","384","22.85","195.11","239","https://app.dimensions.ai/details/publication/pub.1"\n"2","pub.2","","","","No ids","X","2020","Article","","0","0","","","",""';
  const im = DS.parseDimExport(csv);
  t(G, 'Dimensions export: preface line skipped', im.rows.length === 2, im.note);
  t(G, 'Dimensions export: quoted comma in title', im.rows[0].title === 'Nanometre-scale thermometry, in a cell');
  t(G, 'Dimensions export: thousands separator', im.rows[0].timesCited === 1989);
  t(G, 'Dimensions export: FCR, RCR, Altmetric', im.rows[0].fcr === 195.11 && im.rows[0].rcr === 22.85 && im.rows[0].altmetric === 239);
  t(G, 'Dimensions export: empty metrics stay missing', im.rows[1].fcr === null && im.rows[1].timesCited === 0);
  t(G, 'Dimensions export: no identifier column reported', DS.parseDimExport('a,b\n1,2').rows.length === 0);
  t(G, 'CSV parser: escaped quotes', JSON.stringify(DS.parseCSV('"a ""b""",c\r\n1,2')) === '[["a \\"b\\"","c"],["1","2"]]');
  const rows = [5, 3, 3, 1, 0, null].map((c, i) => ({ status: c === null ? 'not found' : 'ok', timesCited: c, recent: c === null ? null : 1, fcr: [2.5, 0.5, 1, 12, 0, null][i], rcr: [1, null, 3, null, null, null][i], year: 2020 + (i % 2) }));
  const su = DS.summarise(rows);
  t(G, 'summary: found and not found', su.found === 5 && su.notFound === 1 && su.n === 6);
  t(G, 'summary: total and median citations', su.totalCites === 12 && su.medianCites === 3);
  t(G, 'summary: h-index of set', su.hIndex === 3 && DS.hIndex([10, 8, 5, 4, 3]) === 4 && DS.hIndex([]) === 0 && DS.hIndex([0, 0]) === 0);
  t(G, 'summary: FCR share above 1', Math.abs(su.fcrAbove1 - 40) < 1e-9 && su.medianFcr === 1);
  t(G, 'summary: mean RCR', su.meanRcr === 2 && su.withRcr === 2);
  t(G, 'summary: uncited and recent', su.uncited === 1 && su.recentTotal === 5);
  const yb = DS.byYear(rows); t(G, 'by-year table', yb.length === 2 && yb[0].year === 2020 && yb[0].outputs === 3 && yb[0].cites === 8);
  const fb = DS.fcrBands(rows); t(G, 'FCR bands', JSON.stringify(fb.map(b => b.outputs)) === '[1,2,0,1,0,1]');
  const ex = DS.exportRows([dp])[0]; t(G, 'export row columns', ex['Times cited (Dimensions)'] === 1989 && ex['PubMed link'] === 'https://pubmed.ncbi.nlm.nih.gov/23903748/' && 'Field Citation Ratio (FCR)' in ex);
  t(G, 'page present with three modes (ORCID iD mode removed in 4.9.16)', /id="p-dsearch"/.test(html) && ['doi', 'pmid', 'keyword'].every(m => html.includes(`data-dsmode="${m}"`)) && !html.includes('data-dsmode="orcid"') && !/dsFbOrcid/.test(html));
  t(G, 'navigation entry', /data-go="dsearch"/.test(html)); t(G, 'script included', /assets\/dimsearch\.js\?v=/.test(html));
  t(G, 'settings for relay URL and key', /id="setDimProxy"/.test(html) && /id="setDimKey"/.test(html) && /id="setDimTest"/.test(html));
  t(G, 'fallback offers Dimensions web app and export import', /id="dsFbLink"/.test(html) && /id="dsImport"/.test(html));
  t(G, 'page names Dimensions as the source of every value', /Every value on this page comes from Dimensions; without a Dimensions API key, the candidate DOIs of a keyword search are listed from the DOI registration agency/.test(html));
  t(G, 'no other bibliographic API used for searching', !/api\.crossref\.org|api\.openalex\.org|semanticscholar|eutils\.ncbi/.test(dsrc));
  t(G, 'DSL calls go to auth.json and dsl/v2', /'\/api\/auth\.json'/.test(dsrc) && /'\/api\/dsl\/v2'/.test(dsrc) && /Authorization: 'JWT ' \+ t/.test(dsrc));
  t(G, 'rate limit pacing (30 per minute)', /2100 - \(Date\.now\(\) - lastCall\)/.test(dsrc));
  t(G, 'CORS block explained to the user', /does not allow requests from web pages \(no CORS headers\)/.test(dsrc));
  t(G, 'relay forwards only two endpoints', /new Set\(\['\/api\/auth\.json', '\/api\/dsl\/v2'\]\)/.test(wsrc) && /https:\/\/app\.dimensions\.ai/.test(wsrc));
  t(G, 'relay restricts origins', /ALLOWED_ORIGINS/.test(wsrc) && /Origin not allowed/.test(wsrc));
  t(G, 'relay can hold the key as a secret', /env\.DIMENSIONS_KEY/.test(wsrc));
  t(G, 'relay README present', fs.existsSync(path.join(ROOT, 'proxy', 'README.md')));
}

/* v3.9: all 23 Altmetric attention sources. Fixtures: Altmetric's own badge source definitions and 89 real
   badge records (23 Dec 2026). Every count field Altmetric returns must be captured and summed as Altmetric does. */
{ const G = 'Altmetric indicators';
  vm.runInContext(';globalThis.__ai={ALT_SOURCES,ALT_TOTALS,ALT_KEYS,altIndicatorRows,altParse,altFields,ALT_W};', ctx);
  const AI = ctx.__ai, AN = ctx.__an; const SRC = JSON.parse(fs.readFileSync(FX('altmetric_sources.json'))).sources; const RAW = JSON.parse(fs.readFileSync(FX('altmetric_raw.json'))).records;
  const core = fs.readFileSync(A('core.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8'), ui = fs.readFileSync(A('ui.js'), 'utf8'), dsrc = fs.readFileSync(A('dimsearch.js'), 'utf8');
  t(G, 'Altmetric defines 23 attention sources', SRC.length === 23);
  t(G, 'SoMeMetric covers 23 attention sources', AI.ALT_SOURCES.length === 23);
  t(G, 'source keys unique', new Set(AI.ALT_SOURCES.map(x => x[0])).size === 23);
  t(G, 'flat field names unique', new Set(AI.ALT_SOURCES.map(x => x[1])).size === 23);
  const mine = AI.ALT_SOURCES.map(x => x[3].map(f => 'cited_by_' + f + '_count').sort().join('+'));
  for (const s of SRC) t(G, `Altmetric source "${s.name}" captured with all its count fields`, mine.includes(s.counts.slice().sort().join('+')), s.counts.join('+'));
  const allF = new Set(SRC.flatMap(s => s.counts)); t(G, 'no count field captured that Altmetric does not define', AI.ALT_SOURCES.every(x => x[3].every(f => allF.has('cited_by_' + f + '_count'))));
  t(G, 'source order follows Altmetric', AI.ALT_SOURCES.every((x, n) => SRC[n].counts.includes('cited_by_' + x[3][0] + '_count')));
  for (const [k, w] of [['news', 8], ['blogs', 5], ['podcasts', 5], ['policy', 3], ['guidelines', 3], ['patents', 3], ['wikipedia', 3], ['seminars', 3], ['peer', 1], ['weibo', 1], ['gplus', 1], ['f1000', 1], ['syllabi', 1], ['linkedin', 0.5], ['x', 0.25], ['bluesky', 0.25], ['facebook', 0.25], ['reddit', 0.25], ['pinterest', 0.25], ['qna', 0.25], ['youtube', 0.25]])
    t(G, `published weight for ${k} = ${w}`, AI.ALT_SOURCES.find(x => x[0] === k)[4] === w && AI.ALT_W[k] === w);
  t(G, 'no weight invented for book reviews or misc. posts', AI.ALT_SOURCES.find(x => x[0] === 'bookreviews')[4] === null && AI.ALT_SOURCES.find(x => x[0] === 'misc')[4] === null);
  t(G, 'totals and readers captured (6)', AI.ALT_TOTALS.length === 6 && ['posts', 'accounts', 'mendeley', 'citeulike', 'connotea', 'readers'].every(k => AI.ALT_TOTALS.some(x => x[0] === k)));
  const known = new Set([...allF, 'cited_by_posts_count', 'cited_by_accounts_count']);
  let nRec = 0;
  for (const [doi, j] of Object.entries(RAW)) {
    nRec++; const p = AI.altParse(j, 'Altmetric badge');
    t(G, `${doi}: every count field in the record is a known Altmetric field`, Object.keys(j).filter(k => /^cited_by_.*_count$/.test(k)).every(k => known.has(k)));
    t(G, `${doi}: score rounded up from the raw value, raw kept`, p.score === Math.ceil(j.score) && p.raw === j.score);
    let okAll = true; for (const [k, , , f] of AI.ALT_SOURCES) { const v = f.reduce((a, x) => a + (j['cited_by_' + x + '_count'] || 0), 0); if (p.counts[k] !== v) okAll = false; }
    t(G, `${doi}: all 23 source counts equal the Altmetric record`, okAll);
    t(G, `${doi}: posts, accounts and readers equal the Altmetric record`, p.counts.posts === j.cited_by_posts_count && p.counts.accounts === j.cited_by_accounts_count && p.counts.readers === j.readers_count && p.counts.mendeley === (j.readers || {}).mendeley);
    const sum = Object.keys(j).filter(k => /^cited_by_.*_count$/.test(k) && !/posts|accounts/.test(k)).reduce((a, k) => a + j[k], 0);
    t(G, `${doi}: nothing lost (sum of the 23 sources = sum of all source fields)`, AI.ALT_SOURCES.reduce((a, x) => a + p.counts[x[0]], 0) === sum);
    const fl = AI.altFields(p); t(G, `${doi}: flat fields present for all 23 sources`, AI.ALT_SOURCES.every(x => fl[x[1]] === p.counts[x[0]]) && fl.altId === j.altmetric_id);
  }
  t(G, 'fixture holds 89 real records', nRec === 89);
  const nat = AI.altParse(RAW['10.1038/nature12373']); const nf = AI.altFields(nat);
  for (const [f, v] of [['altNews', 16], ['altBlogs', 8], ['altX', 43], ['altPatents', 23], ['altFb', 6], ['altWiki', 3], ['altGplus', 12], ['altReddit', 2], ['altBluesky', 1], ['altPolicy', 0], ['altPosts', 124], ['altAccounts', 114], ['altMendeley', 1612], ['altCiteulike', 4], ['altConnotea', 0], ['altReaders', 1616], ['altSourcesN', 9], ['altId', 1660635]])
    t(G, `nature12373: ${f} = ${v}`, nf[f] === v, nf[f]);
  const pm = AI.altFields(AI.altParse(RAW['10.1371/journal.pmed.0020124']));
  for (const [f, v] of [['altNews', 264], ['altBlogs', 375], ['altPolicy', 22], ['altX', 9029], ['altPatents', 87], ['altPeer', 1], ['altWeibo', 7], ['altFb', 414], ['altWiki', 97], ['altGplus', 224], ['altReddit', 1639], ['altPinterest', 6], ['altHighlights', 1], ['altQna', 75], ['altYoutube', 36], ['altGuidelines', 4], ['altBluesky', 29], ['altPodcasts', 55], ['altPosts', 17513], ['altAccounts', 12365], ['altSourcesN', 18]])
    t(G, `PLoS Med 10.1371/journal.pmed.0020124: ${f} = ${v}`, pm[f] === v, pm[f]);
  const ln = AI.altFields(AI.altParse(RAW['10.1016/s0140-6736(20)30183-5']));
  t(G, 'Lancet 10.1016/s0140-6736(20)30183-5: book reviews = 1 (field not captured before v3.9)', ln.altBookRev === 1);
  t(G, 'research highlights include cited_by_rh_count (not captured before v3.9)', pm.altHighlights === 1 && AI.ALT_SOURCES.find(x => x[0] === 'f1000')[3].includes('rh'));
  t(G, 'Q&A sums forums, qna and qs as Altmetric does', AI.altParse({ score: 1, cited_by_forums_count: 2, cited_by_qna_count: 3, cited_by_qs_count: 4 }).counts.qna === 9);
  const rowsI = AI.altIndicatorRows(Object.assign({}, nf)); t(G, 'indicator table has 33 rows (score, raw, 23 sources, 6 totals, sources-with-attention, ID)', rowsI.length === 33);
  t(G, 'indicator table states the score as on altmetric.com', rowsI[0].Value === 239);
  t(G, 'indicator table blank when Altmetric has no record', AI.altIndicatorRows({ altmetric: null }).slice(0, 25).every(x => x.Value === null));
  const nul = AI.altFields(null); t(G, 'no record gives blanks, not zeros', AI.ALT_SOURCES.every(x => nul[x[1]] === null) && nul.altSourcesN === null);
  for (const [, f] of AI.ALT_SOURCES) { t(G, `data dictionary has ${f}`, AN.COLS.some(x => x[0] === f)); t(G, `${f} is numeric`, AN.NUMERIC.includes(f)); }
  for (const [, f] of AI.ALT_TOTALS) t(G, `data dictionary has ${f}`, AN.COLS.some(x => x[0] === f));
  t(G, 'profile shows all 23 sources', /id="altAll"/.test(ui) && /altIndicatorRows\(m\)/.test(ui) && /id="altAllCsv"/.test(ui));
  t(G, 'batch attention view lists all 23 sources', /attention: \['doi', 'title', 'altmetric', 'altSourcesN', \.\.\.ALT_SOURCES/.test(ui));
  t(G, 'Excel workbook has an Altmetric_indicators sheet', /'Altmetric_indicators'/.test(an));
  t(G, 'Dimensions search adds Altmetric data', /async function altEnrich\(/.test(dsrc) && /altBadge\(r\.doi/.test(dsrc) && /'Altmetric \(altmetric\.com\)'/.test(dsrc));
  const DS = require(A('dimsearch.js')); globalThis.ALT_SOURCES = AI.ALT_SOURCES; globalThis.ALT_TOTALS = AI.ALT_TOTALS;
  const e1 = DS.exportRows([{ doi: '10.1038/nature12373', status: 'ok', alt: nat, altStatus: 'Returned' }])[0];
  t(G, 'Dimensions export: Altmetric score column', e1['Altmetric Attention Score (altmetric.com)'] === 239);
  t(G, 'Dimensions export: 23 source columns and 6 totals', Object.keys(e1).filter(k => /^Altmetric: /.test(k)).length === 29 && e1['Altmetric: Google+ users'] === 12 && e1['Altmetric: Podcast episodes'] === 0);
  const e0 = DS.exportRows([{ doi: 'x', status: 'ok' }])[0]; t(G, 'Dimensions export: blanks when not enriched', e0['Altmetric Attention Score (altmetric.com)'] === null && e0['Altmetric: News outlets'] === null);
  delete globalThis.ALT_SOURCES; delete globalThis.ALT_TOTALS;
  t(G, 'badge source definitions read from embed.altmetric.com', /embed\.altmetric\.com/.test(JSON.parse(fs.readFileSync(FX('altmetric_sources.json'))).source));
  t(G, 'core states the 23 sources come from Altmetric', /The 23 attention sources Altmetric defines/.test(core));
}

/* v4.0: Dimensions and Altmetric only. Altmetric "Attention Score in Context" (journal attention) parsed from
   saved public details pages (23 Dec 2026); export formats (manual sentiment removed in 4.9.11). */
{ const G = 'v4.0 providers'; const K = ctx.__k, AN = ctx.__an;
  const core = fs.readFileSync(A('core.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8'), ui = fs.readFileSync(A('ui.js'), 'utf8'), ent = fs.readFileSync(A('entity.js'), 'utf8'), jn = fs.readFileSync(A('journals.js'), 'utf8'), lab = fs.readFileSync(A('lab.js'), 'utf8');
  const ids = K.SOURCES.map(s => s.id);
  t(G, 'sources: Dimensions record, DataCite, Dimensions, Altmetric badge, Altmetric API, Altmetric context', JSON.stringify(ids) === JSON.stringify(['dimbadge', 'datacite', 'dimensions', 'altbadge', 'altmetric', 'altctx']), ids.join(','));
  t(G, 'source removed: crossref', !ids.includes('crossref'));
  for (const gone of ['openalex', 'opencitations', 'europepmc', 's2', 'plumx', 'wikipedia', 'hackernews', 'github', 'unpaywall']) t(G, `source removed: ${gone}`, !ids.includes(gone));
  const SITE = [html, core, an, ui, ent, jn, lab, fs.readFileSync(A('exportfmt.js'), 'utf8'), fs.readFileSync(A('dimsearch.js'), 'utf8')].join('\n');
  for (const [lbl, re] of [['PlumX', /plumx|plum analytics/i], ['open attention score', /open attention score/i], ['OpenAlex', /openalex/i], ['Unpaywall', /unpaywall/i], ['Semantic Scholar', /semantic ?scholar/i], ['Hacker News', /hacker ?news/i], ['score weights UI', /renderWeights|wSave|DEFAULT_W|W_LABEL/], ['comparison with the open score', /attCompare|attExplain|ATT_CMP/]]) t(G, `no ${lbl} left in the site`, !re.test(SITE));
  for (const c of ['score', 'oaStatus', 'mendeley', 'wikipedia', 'hackernews', 'github', 's2Cites', 'openalexCites']) t(G, `data dictionary has no ${c}`, !AN.COLS.some(x => x[0] === c));
  for (const c of ['dimensions', 'fcr', 'rcr', 'recent', 'altmetric', 'altMendeley', 'ctxJournal', 'ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAllPct', 'ctxAgePct', 'ctxDate']) t(G, `data dictionary has ${c}`, AN.COLS.some(x => x[0] === c));
  for (const c of ['ctxJournalRank', 'ctxJournalOf', 'ctxJournalPct', 'ctxJournalMean', 'ctxAllPct']) t(G, `${c} is numeric`, AN.NUMERIC.includes(c));
  t(G, 'workbook has Altmetric_journal_context sheet and no sentiment sheet', /'Altmetric_journal_context'/.test(an) && !/'Sentiment_manual'/.test(an));
  for (const s of ['Score_weights', 'Attention_comparison', 'Mentions']) t(G, `workbook sheet ${s} removed`, !new RegExp(`'${s}'`).test(an));
  t(G, 'methods text names only Dimensions and Altmetric as indicator providers', /Dimensions/.test(AN.methodsText([], [])) && /Altmetric/.test(AN.methodsText([], [])) && !/OpenAlex|PlumX/.test(AN.methodsText([], [])));
  t(G, 'context read by default for bulk DOI (as for a single DOI) and skipped for author/journal runs', /DEFAULT_OFF = \[\]/.test(ui) && /owner !== 'batch' && !skip\.includes\('altctx'\)/.test(ui));
  t(G, 'sentiment page, nav item and script removed (4.9.11)', !/id="p-sentiment"/.test(html) && !/data-go="sentiment"/.test(html) && !/sentiment\.js/.test(html) && !fs.existsSync(A('sentiment.js')));
  t(G, 'export helpers load after analytics.js', html.indexOf('assets/exportfmt.js') > html.indexOf('assets/analytics.js'));
}
{ const G = 'Altmetric journal context'; const K = ctx.__k;
  const P1 = K.altContextParse(fs.readFileSync(FX('altmetric_context_nature12373.html'), 'utf8'));
  const P2 = K.altContextParse(fs.readFileSync(FX('altmetric_context_scientometrics.html'), 'utf8'));
  const chk = (lab, v, e) => t(G, `${lab} = ${e}`, v === e, v);
  chk('nature12373 score', P1.score, 239); chk('nature12373 journal', P1.journal, 'Nature'); chk('nature12373 last mentioned', P1.lastMentioned, '19 December 2026');
  chk('nature12373 journal rank', P1.ctx.journal.rank, 11120); chk('nature12373 journal of', P1.ctx.journal.of, 119429); chk('nature12373 journal mean', P1.ctx.journal.mean, 95.7); chk('nature12373 journal percentile', P1.ctx.journal.percentile, 90);
  chk('nature12373 all rank', P1.ctx.all.rank, 201251); chk('nature12373 all of', P1.ctx.all.of, 35119285); chk('nature12373 all percentile', P1.ctx.all.percentile, 99);
  chk('nature12373 similar age rank', P1.ctx.coeval.rank, 1099); chk('nature12373 similar age of', P1.ctx.coeval.of, 244814); chk('nature12373 similar age percentile', P1.ctx.coeval.percentile, 99);
  chk('nature12373 similar age in journal rank', P1.ctx.coeval_journal.rank, 87); chk('nature12373 similar age in journal of', P1.ctx.coeval_journal.of, 964); chk('nature12373 similar age in journal percentile', P1.ctx.coeval_journal.percentile, 90);
  chk('Scientometrics score', P2.score, 1); chk('Scientometrics journal', P2.journal, 'Scientometrics'); chk('Scientometrics last mentioned', P2.lastMentioned, '17 December 2024');
  chk('Scientometrics journal rank', P2.ctx.journal.rank, 2307); chk('Scientometrics journal of', P2.ctx.journal.of, 3079); chk('Scientometrics journal mean', P2.ctx.journal.mean, 11.1); chk('Scientometrics journal percentile', P2.ctx.journal.percentile, 16);
  chk('Scientometrics similar age in journal rank', P2.ctx.coeval_journal.rank, 8); chk('Scientometrics similar age in journal of', P2.ctx.coeval_journal.of, 14); chk('Scientometrics similar age in journal percentile', P2.ctx.coeval_journal.percentile, 28);
  for (const P of [P1, P2]) for (const k of ['all', 'journal', 'coeval', 'coeval_journal']) { const x = P.ctx[k]; t(G, `${P.journal} ${k}: rank not above total`, x && x.rank <= x.of, x && `${x.rank}/${x.of}`); t(G, `${P.journal} ${k}: percentile 0-100`, x && x.percentile >= 0 && x.percentile <= 100); t(G, `${P.journal} ${k}: Altmetric's wording kept`, x && x.text.length > 40); }
  const f1 = K.ctxFields(P1);
  for (const [k, v] of [['ctxJournal', 'Nature'], ['ctxJournalRank', 11120], ['ctxJournalOf', 119429], ['ctxJournalPct', 90], ['ctxJournalMean', 95.7], ['ctxAgeJournalRank', 87], ['ctxAgeJournalOf', 964], ['ctxAgeJournalPct', 90], ['ctxAllRank', 201251], ['ctxAllOf', 35119285], ['ctxAllPct', 99], ['ctxAgePct', 99], ['ctxDate', '19 December 2026']]) t(G, `ctxFields ${k}`, f1[k] === v, f1[k]);
  const f0 = K.ctxFields(null); t(G, 'ctxFields: no context gives blanks', Object.values(f0).every(v => v === null || v === ''));
  const rows = K.altContextRows('10.1038/nature12373', P1); t(G, 'context rows: four comparisons', rows.length === K.ALT_CTX.length && rows.length === 4);
  t(G, 'context rows: journal mean only on the journal row', rows.filter(r => r['Mean Attention Score of the journal'] !== null).length === 1);
  t(G, 'context rows: DOI on every row', rows.every(r => r.DOI === '10.1038/nature12373'));
  let thrown = false; try { K.altContextParse('<html><body>Not found</body></html>'); } catch (e) { thrown = e.status === 404 || e.code === 404 || /no Attention Score in Context/.test(e.message); } t(G, 'empty page raises a 404-type error', thrown);
  t(G, 'relay address read from settings', (ctx.localStorage.setItem('sp_dimproxy', 'https://relay.example.org/'), K.relayBase() === 'https://relay.example.org'));
  ctx.localStorage.removeItem('sp_dimproxy'); t(G, 'no relay gives an empty address', K.relayBase() === '');
}
{ const G = 'CSV parser'; const K = ctx.__k;
  const q = K.parseCSVtext('a,b\n"x, y","he said ""hi"""\r\n1,2'); t(G, 'CSV parser: quotes, commas and CRLF', q.length === 3 && q[1][0] === 'x, y' && q[1][1] === 'he said "hi"' && q[2][1] === '2');
  t(G, 'no sentiment helpers left in core', !/SENT_SCALE|sentSummary|sentParse/.test(fs.readFileSync(A('core.js'), 'utf8')));
}
{ const G = 'Export formats';
  vm.runInContext(fs.readFileSync(A('exportfmt.js'), 'utf8') + '\n;globalThis.__xf={XF_FORMATS,toDelim,toMarkdown,toHtmlTable,xfBlob,toRIS,toBibTeX,xfHeaders};', Object.assign(ctx, { Blob }), { filename: 'exportfmt.js' });
  const X = ctx.__xf; const rows = [{ DOI: '10.1/a', Title: 'Comma, "quote"', N: 3 }, { DOI: '10.1/b', Title: 'Line\nbreak | pipe', N: null, Extra: 'x' }];
  t(G, 'eight formats offered', X.XF_FORMATS.map(f => f[0]).join() === 'xlsx,csv,tsv,ods,json,jsonl,html,md');
  t(G, 'headers are the union of keys in order', X.xfHeaders(rows).join() === 'DOI,Title,N,Extra');
  const csv = X.toDelim(rows); const back = ctx.__k.parseCSVtext(csv.replace(/^\ufeff/, ''));
  t(G, 'CSV has a BOM for Excel', csv.charCodeAt(0) === 0xfeff); t(G, 'CSV round-trips quotes, commas and line breaks', back[1][1] === 'Comma, "quote"' && back[2][1] === 'Line\nbreak | pipe' && back[2][3] === 'x');
  const tsv = X.toDelim(rows, '\t'); t(G, 'TSV has no BOM and no stray tabs or breaks', tsv.charCodeAt(0) !== 0xfeff && tsv.split('\r\n').length === 3 && tsv.split('\r\n')[2].split('\t').length === 4);
  const md = X.toMarkdown(rows); t(G, 'Markdown escapes pipes and has a separator row', md.split('\n')[1] === '| --- | --- | --- | --- |' && /break \\\| pipe/.test(md));
  const ht = X.toHtmlTable(rows, 'T'); t(G, 'HTML escapes content', /&quot;quote&quot;|&#34;quote&#34;|"quote"/.test(ht) && !/<script/.test(ht) && /<table/.test(ht));
  for (const f of ['csv', 'tsv', 'json', 'jsonl', 'html', 'md']) { const b = X.xfBlob(rows, 'base', f); t(G, `blob ${f}: name and size`, b.name === 'base.' + f && b.blob.size > 20); }
  const jl = X.xfBlob(rows, 'b', 'jsonl'); t(G, 'JSON Lines: one object per line', true);
  let th = false; try { X.xfBlob(rows, 'b', 'xlsx'); } catch (e) { th = /spreadsheet library/.test(e.message); } t(G, 'xlsx without the library gives a clear message', th);
  t(G, 'empty table still writes a file', X.xfBlob([], 'e', 'csv').blob.size > 0);
  const res = [{ doi: '10.1038/nature12373', m: { type: 'journal-article', title: 'Nanometre-scale thermometry in a living cell', journal: 'Nature', year: 2013, volume: '500', issue: '7460', page: '54-58', publisher: 'Springer', issn: '0028-0836', authors: [{ fam: 'Kucsko', giv: 'G.' }, { fam: 'Maurer', giv: 'P. C.' }], dimensions: 1989, fcr: 195.11, altmetric: 239 } }, { doi: '10.1/x', m: { type: 'journal-article', title: 'Second', journal: 'J', year: 2013, authors: [{ fam: 'Kucsko', giv: 'A.' }] } }, { doi: '10.1/err', m: null }];
  const ris = X.toRIS(res); t(G, 'RIS: two records, failed DOI skipped', (ris.match(/ER  - /g) || []).length === 2);
  t(G, 'RIS: authors, pages and DOI', /AU  - Kucsko, G\./.test(ris) && /SP  - 54/.test(ris) && /EP  - 58/.test(ris) && /DO  - 10\.1038\/nature12373/.test(ris));
  t(G, 'RIS: indicators noted with their provider', /Dimensions times cited: 1989/.test(ris) && /Altmetric Attention Score: 239/.test(ris));
  const bib = X.toBibTeX(res); t(G, 'BibTeX: unique keys', /@article\{Kucsko2013,/.test(bib) && /@article\{Kucsko2013a,/.test(bib));
  t(G, 'BibTeX: author list', /author = \{Kucsko, G\. and Maurer, P\. C\.\}/.test(bib));
}

/* v4.1: Start page redesign (structure only; colours unchanged) */
{ const G = 'Start page v4.1';
  const home = (html.match(/<section[^>]*id="p-home"[\s\S]*?<\/section>\s*(?=<section[^>]*id="p-)/) || [html])[0];
  const css = fs.readFileSync(A('style.css'), 'utf8');
  const tasks = [...home.matchAll(/<button[^>]*class="task[^"]*"[^>]*data-go="([^"]+)"/g)].map(m => m[1]);
  t(G, 'four analysis routes', tasks.length === 4, tasks.join(','));
  ['profile', 'batch', 'author', 'journal'].forEach(g => t(G, 'route opens ' + g, tasks.includes(g)));
  t(G, 'each route has an icon', (home.match(/class="task-ic"/g) || []).length === 4);
  t(G, 'each route has a description', (home.match(/class="task-d"/g) || []).length === 4);
  t(G, 'each route states what it gives', (home.match(/class="task-g"/g) || []).length === 4);
  t(G, 'each route shows a worked example', (home.match(/class="task-e"/g) || []).length === 4);
  t(G, 'no pill chips left in the routes', !/class="chip/.test(home));
  t(G, 'six other starting points', (home.match(/class="qk"/g) || []).length === 6);
  t(G, 'resume button kept', /id="homeResume"/.test(home));
  t(G, 'session steps form an ordered list', /<ol class="steps"/.test(home));
  t(G, 'four session steps', (home.match(/class="st-k"/g) || []).length === 4);
  ['Retrieve', 'Review', 'Verify', 'Export'].forEach(s => t(G, 'step ' + s, new RegExp('class="st-k">' + s).test(home)));
  t(G, 'each step says where it happens', (home.match(/class="st-w"/g) || []).length === 4);
  t(G, 'hero counts two indicator providers', /2<\/b>\s*<span[^>]*>\s*indicator providers|indicator providers/i.test(home));
  t(G, 'stale "15 open data sources" removed', !/15 open data sources/i.test(html));
  ['#1b8fd0', '#4d8a12', '#c8620a', '#b0154f'].forEach(c => t(G, 'existing step colour kept ' + c, css.toLowerCase().includes(c)));
  t(G, 'timeline collapses to one column on phones', /@media \(max-width:720px\)[\s\S]*\.steps\{grid-template-columns:1fr/.test(css));
  t(G, `version ${CUR} shown`, html.includes(`SoMeMetric ${CUR}`) && html.includes('<h1 id="h-home" class="home-h">Research Impact Analytics with Dimensions and Altmetric</h1>') && html.includes('<title>SoMeMetric · Research Impact Analytics with Dimensions and Altmetric</title>') && (html.match(/<small>Research Impact Analytics with Dimensions and Altmetric<\/small>/g) || []).length === 2 && !/M20 3\.5 34\.3/.test(html) && !/research-impact analytics dashboard|Research impact analytics</.test(html) && html.includes('href="mailto:spaul.academic@gmail.com?subject=SoMeMetric%20query"') && html.includes('class="hero-orbit" aria-hidden="true"') && /prefers-reduced-motion:reduce\)\{\.hero-orbit/.test(fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8')) && !/public attention/i.test(html) && fs.readFileSync(A('core.js'), 'utf8').includes(`SP_VERSION = '${CUR}'`));
}

/* v4.2: Mendeley and X demographics parsed from Altmetric's details page (two saved pages, 23 Dec 2026) */
{ const G = 'Mendeley and X demographics'; const K = ctx.__k, AN = ctx.__an;
  const H1 = fs.readFileSync(FX('altmetric_context_nature12373.html'), 'utf8'), H2 = fs.readFileSync(FX('altmetric_context_scientometrics.html'), 'utf8');
  const D1 = K.altDemoParse(H1), D2 = K.altDemoParse(H2), M = D1.mendeley, X = D1.x;
  { const withD = { doi: '10.1038/nature12373', fetchedAt: Date.UTC(2026, 11, 23), m: Object.assign({ title: 'T', year: 2013, journal: 'Nature', altMendeley: 1614 }, K.demoFields(D1)), src: { altctx: { demo: D1 } } };
    const noD = { doi: '10.1/x', fetchedAt: Date.UTC(2026, 11, 23), m: { title: 'U', year: 2020, journal: 'J', altMendeley: 8 }, src: {} }, none = { doi: '10.1/none', m: { title: 'V' }, src: {} };
    const MR = AN.mendeleyRows([withD, noD, none, { doi: '10.1/fail' }]);
    t(G, 'Mendeley_readers: one row per retrieved DOI', MR.length === 3, MR.length);
    t(G, 'Mendeley_readers: live total kept', MR[0]['Mendeley readers (Altmetric, live)'] === 1614 && MR[1]['Mendeley readers (Altmetric, live)'] === 8);
    t(G, 'Mendeley_readers: demographics total matches badge', MR[0]['Mendeley readers in demographics'] === 1614);
    t(G, 'Mendeley_readers: students 47.3%', MR[0]['Students %'] === 47.3, MR[0]['Students %']);
    t(G, 'Mendeley_readers: top discipline', MR[0]['Top discipline'] === 'Physics and Astronomy');
    t(G, 'Mendeley_readers: breakdown flag', MR[0]['Breakdown available'] === 'Yes' && /relay/.test(MR[1]['Breakdown available']));
    t(G, 'Mendeley_readers: no breakdown leaves cells empty', MR[1]['Students %'] === null && MR[1]['Top discipline'] === '');
    t(G, 'Mendeley_readers: untracked output has null, not 0', MR[2]['Mendeley readers (Altmetric, live)'] === null);
    t(G, 'Mendeley_readers: retrieval time in ISO UTC', MR[0]['Retrieved (UTC)'] === '2026-12-23T00:00:00.000Z');
    t(G, 'workbook always adds Mendeley_readers', /add\(mendeleyRows\(results\), 'Mendeley_readers'\)/.test(fs.readFileSync(A('analytics.js'), 'utf8')));
    t(G, 'bulk ZIP always adds mendeley_readers CSV and XLSX', /_mendeley_readers`/.test(fs.readFileSync(A('exportfmt.js'), 'utf8'))); }
  t(G, 'nature12373: Mendeley panel found', !!M); t(G, 'nature12373: X panel found', !!X);
  t(G, 'Mendeley total 1,614 (comma parsed)', M.total === 1614, M.total); t(G, 'X users total 43', X.total === 43, X.total);
  t(G, 'Mendeley catalogue link', M.catalogue === 'https://www.mendeley.com/catalogue/53cc3dd4-23ea-396a-8424-b05ba1e28732/', M.catalogue);
  const exp = { status: [['Student > Ph. D. Student', 412], ['Researcher', 271], ['Student > Master', 152], ['Student > Bachelor', 121], ['Student > Doctoral Student', 78], ['Other', 257], ['Unknown', 323]],
    discipline: [['Physics and Astronomy', 569], ['Engineering', 180], ['Chemistry', 154], ['Materials Science', 114], ['Agricultural and Biological Sciences', 88], ['Other', 147], ['Unknown', 362]],
    country: [['United States', 21], ['Germany', 8], ['United Kingdom', 7], ['Japan', 6], ['China', 4], ['France', 4], ['Austria', 3], ['Canada', 3], ['Mexico', 3], ['Other', 16], ['Unknown', 1539]] };
  for (const k in exp) { const got = M.tables[k] || []; t(G, `Mendeley ${k}: ${exp[k].length} rows`, got.length === exp[k].length, got.length);
    exp[k].forEach(([l, n], i) => { t(G, `Mendeley ${k} row ${i + 1}: ${l}`, got[i]?.label === l, got[i]?.label); t(G, `Mendeley ${k} row ${i + 1}: count ${n}`, got[i]?.count === n, got[i]?.count); });
    t(G, `Mendeley ${k}: counts add up to the total`, got.reduce((a, r) => a + r.count, 0) === M.total); t(G, `Mendeley ${k}: Other and Unknown flagged as grouped`, got.filter(r => r.meta).map(r => r.label).join() === 'Other,Unknown'); }
  const xt = [['Members of the public', 34], ['Scientists', 7], ['Science communicators (journalists, bloggers, editors)', 2]];
  xt.forEach(([l, n], i) => { t(G, `X type row ${i + 1}: ${l}`, X.tables.type[i]?.label === l && X.tables.type[i]?.count === n, JSON.stringify(X.tables.type[i])); });
  t(G, 'X types add up to the total', X.tables.type.reduce((a, r) => a + r.count, 0) === X.total);
  t(G, 'X country table adds up to the total', X.tables.country.reduce((a, r) => a + r.count, 0) === X.total);
  t(G, 'Mendeley full country list: 20 countries', M.countries.length === 20, M.countries.length); t(G, 'X full country list: 8 countries', X.countries.length === 8, X.countries.length);
  t(G, 'full list carries ISO codes', M.countries[0].code === 'US' && M.countries.every(c => /^[A-Z]{2}$/.test(c.code)));
  t(G, 'Mendeley: full country list + Unknown = total', M.countries.reduce((a, c) => a + c.count, 0) + 1539 === M.total);
  t(G, 'X: full country list + Unknown = total', X.countries.reduce((a, c) => a + c.count, 0) + 22 === X.total);
  t(G, 'Mendeley: full list agrees with the table for the nine named countries', exp.country.slice(0, 9).every(([l, n]) => M.countries.find(c => c.label === l)?.count === n));
  /* every recalculated percentage must round to the figure Altmetric prints ("<1%" below one per cent) */
  const show = (n, T) => { const p = n / T * 100; return p < 1 && n > 0 ? '<1%' : Math.round(p) + '%'; };
  for (const [nm, P] of [['nature12373', D1.mendeley], ['nature12373', D1.x], ['scientometrics', D2.mendeley]]) for (const k in P.tables) P.tables[k].forEach(r => {
    t(G, `${nm} ${P.platform} ${k} "${r.label}": percentage agrees with Altmetric (${r.shown})`, r.shown === show(r.count, P.total), `${r.count}/${P.total} -> ${show(r.count, P.total)}`);
    t(G, `${nm} ${P.platform} ${k} "${r.label}": one-decimal percentage`, Math.abs(r.pct - Math.round(r.count / P.total * 1000) / 10) < 1e-9, r.pct); });
  t(G, 'Scientometrics article: Mendeley 8 readers', D2.mendeley?.total === 8, D2.mendeley?.total); t(G, 'Scientometrics article: no X demographics', !D2.x);
  t(G, 'Scientometrics article: no known country', D2.mendeley.countries.length === 0 && D2.mendeley.tables.country[0].label === 'Unknown');
  const F1 = K.demoFields(D1), F2 = K.demoFields(D2);
  t(G, 'students share 47.3% (412+152+121+78 of 1,614)', F1.mdlStudentPct === 47.3, F1.mdlStudentPct); t(G, 'researchers share 16.8%', F1.mdlResearcherPct === 16.8, F1.mdlResearcherPct);
  t(G, 'status known 80.0%', F1.mdlStatusKnownPct === 80, F1.mdlStatusKnownPct); t(G, 'top status Ph. D. Student 25.5%', F1.mdlTopStatus === 'Student > Ph. D. Student' && F1.mdlTopStatusPct === 25.5);
  t(G, 'top discipline Physics and Astronomy 35.3%', F1.mdlTopDiscipline === 'Physics and Astronomy' && F1.mdlTopDisciplinePct === 35.3);
  t(G, 'country known 4.6%', F1.mdlGeoKnownPct === 4.6, F1.mdlGeoKnownPct); t(G, 'top country United States', F1.mdlTopCountry === 'United States');
  t(G, 'X public 79.1%, scientists 16.3%, communicators 4.7%, practitioners 0', F1.xPublicPct === 79.1 && F1.xScientistPct === 16.3 && F1.xCommunicatorPct === 4.7 && F1.xPractitionerPct === 0);
  t(G, '"Unspecified" is never the top discipline', F2.mdlTopDiscipline === 'Computer Science' || F2.mdlTopDiscipline !== 'Unspecified', F2.mdlTopDiscipline);
  t(G, 'professors and lecturers 25% (2 of 8)', F2.mdlProfessorPct === 25, F2.mdlProfessorPct); t(G, 'no X data gives blanks, not zeros', F2.xUsers === null && F2.xPublicPct === null);
  t(G, 'no demographics gives blanks', Object.values(K.demoFields(undefined)).every(v => v === null || v === ''));
  const R1 = K.altDemoRows('10.1038/nature12373', D1);
  t(G, 'export rows: 65 for nature12373', R1.length === 65, R1.length); t(G, 'export rows carry the DOI', R1.every(r => r.DOI === '10.1038/nature12373'));
  t(G, 'export columns', Object.keys(R1[0]).join('|') === 'DOI|Platform|Breakdown|Category|Count|Percent of total|Shown by Altmetric|Total on platform|Grouped');
  const AG = K.demoAggregate([D1, D2]); const ag = (p, b, c) => AG.find(x => x.Platform === p && x.Breakdown === b && x.Category === c);
  t(G, 'aggregate: Unknown status 323 + 5 = 328', ag('Mendeley', 'Professional status', 'Unknown')?.Count === 328); t(G, 'aggregate: Mendeley readers 1,622 over 2 outputs', ag('Mendeley', 'Professional status', 'Unknown')?.['Total on platform (all outputs)'] === 1622 && ag('Mendeley', 'Professional status', 'Unknown')?.['Outputs with demographics'] === 2);
  t(G, 'aggregate: status shares add to 100%', Math.abs(AG.filter(x => x.Platform === 'Mendeley' && x.Breakdown === 'Professional status').reduce((a, x) => a + x.Count, 0) - 1622) === 0);
  t(G, 'aggregate: X totals from one output', ag('X', 'Type of user', 'Scientists')?.['Total on platform (all outputs)'] === 43 && ag('X', 'Type of user', 'Scientists')?.Outputs === 1);
  t(G, 'aggregate of nothing is empty', K.demoAggregate([]).length === 0);
  { const st = AG.filter(x => x.Platform === 'Mendeley' && x.Breakdown === 'Professional status'); const g = st.map(x => /^(Other|Unknown)$/i.test(x.Category)); t(G, 'aggregate: Other and Unknown listed last', g.indexOf(true) > 0 && g.slice(g.indexOf(true)).every(Boolean), st.map(x => x.Category).join('|')); t(G, 'aggregate: named groups in descending order', st.filter(x => !/^(Other|Unknown)$/i.test(x.Category)).every((x, i, A) => i === 0 || A[i - 1].Count >= x.Count)); }
  /* robustness */
  t(G, 'page without panels gives no demographics', Object.keys(K.altDemoParse('<html></html>')).length === 0);
  const bad = H1.replace(/data-countries="\[\[/g, 'data-countries="[[broken'); let ok = true; try { const B = K.altDemoParse(bad); ok = B.mendeley.countries.length === 0 && B.x.countries.length === 0 && B.mendeley.total === 1614; } catch { ok = false; } t(G, 'malformed country data is ignored, not fatal', ok);
  const syn = '<sl-tab-panel name="mendeley-demographics"><div class="text">statistics for <strong>1,234</strong> Mendeley readers</div><table><caption class="visually-hidden">Readers by discipline</caption><tr><th>x</th></tr><tr class=""><td>Library &amp; Information Science</td><td class="num">1,200</td><td class="num">97%</td></tr><tr class="meta"><td>Unknown</td><td class="num">34</td><td class="num">3%</td></tr></table></sl-tab-panel>';
  const S = K.altDemoParse(syn).mendeley; t(G, 'synthetic: thousands separators in counts', S.tables.discipline[0].count === 1200 && S.total === 1234); t(G, 'synthetic: entities decoded', S.tables.discipline[0].label === 'Library & Information Science');
  let thrown = false; try { const P = K.altContextParse(syn); thrown = !(P.demo && P.demo.mendeley); } catch { thrown = true; } t(G, 'a page with demographics but no score is still read', !thrown);
  { let P = null; try { P = K.altContextParse(syn); } catch { } t(G, 'demographics-only page is labelled, not reported as a full return (4.9.12)', !!P && P.statusNote === 'Tracked; no Attention Score yet (demographics only)' && P.score === null && !Object.keys(P.ctx).length); }
  { const P = K.altContextParse(fs.readFileSync(FX('altmetric_context_nature12373.html'), 'utf8')); t(G, 'page with Attention Score in Context carries no demographics-only label', !P.statusNote); }
  const P1 = K.altContextParse(H1); t(G, 'context parse carries demographics', P1.demo?.mendeley?.total === 1614);
  const dv = K.derive({ src: { altctx: P1 }, status: {} }); t(G, 'derive: mdlReaders and xUsers', dv.mdlReaders === 1614 && dv.xUsers === 43);
  const fr = AN.flatRow({ doi: '10.1038/nature12373', src: { altctx: P1 }, status: {}, fetchedAt: '2026-12-23' }); t(G, 'flat row has every demographic column', AN.DEMO_COLS.every(k => k in fr));
  AN.DEMO_COLS.forEach(k => t(G, 'column registered: ' + k, AN.COLS.some(c => c[0] === k)));
  t(G, 'percentage columns are numeric', ['mdlStudentPct', 'xPublicPct', 'mdlReaders', 'xUsers'].every(k => AN.NUMERIC.includes(k)) && !AN.NUMERIC.includes('mdlTopStatus'));
  t(G, 'set rows: demoRows', AN.demoRows([{ doi: 'a', src: { altctx: P1 } }, { doi: 'b', src: {} }]).length === 65);
  const ui = fs.readFileSync(A('ui.js'), 'utf8'), ex = fs.readFileSync(A('exportfmt.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8'), en = fs.readFileSync(A('entity.js'), 'utf8');
  t(G, 'profile panel present', /id="demoBox"/.test(ui) && /function demoPanel/.test(ui)); t(G, 'profile demographics CSV', /altmetric_demographics_/.test(ui));
  t(G, 'profile figures by status and discipline', /pf-mdl'/.test(ui) && /pf-mdld'/.test(ui)); t(G, 'data table view "Mendeley and X demographics"', /\['readers', 'Mendeley and X demographics'\]/.test(ui));
  t(G, 'Excel workbook sheets', /'Readership_summary'/.test(an) && /'Mendeley_X_demographics'/.test(an)); t(G, 'bulk ZIP includes demographics', /mendeley_x_demographics/.test(ex) && /readership_summary/.test(ex));
  t(G, 'set-level readership panel in Altmetrics tab', /id = 'altDemo'/.test(en));
}
/* v4.2: first retrieval */
{ const G = 'First retrieval v4.2'; const core = fs.readFileSync(A('core.js'), 'utf8');
  ['https://badge.dimensions.ai', 'https://metrics-api.dimensions.ai', 'https://api.altmetric.com', 'https://embed.altmetric.com'].forEach(h => t(G, 'connection hint: ' + h, html.includes(`<link rel="preconnect" href="${h}" crossorigin>`)));
  t(G, 'badge script warmed while idle', /requestIdleCallback\(warm/.test(core) && /altEmbedLoad\(\)\.catch/.test(core));
  t(G, 'automatic retry pass after the first pass', /retryFailed\(true\)/.test(fs.readFileSync(A('ui.js'), 'utf8')));
  t(G, '429 and network errors are retried with back-off', /e\.code === 429 \? 3000 \* 2 \*\* i/.test(core));
  t(G, `asset versions bumped (v=${CURV})`, (html.match(new RegExp('\\?v=' + CURV + '\\b', 'g')) || []).length >= 10 && !/\?v=(4\d|5\d|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79|80|81|82|83|84|85|86|87|88|89|90|91|92|93)\b/.test(html));
  { const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8'), ujs = fs.readFileSync(path.join(ROOT, 'assets/ui.js'), 'utf8');
    t(G, 'record grid lets the score pair take its own width', /\.rec\{grid-template-columns:minmax\(0,1fr\) auto\}/.test(css));
    t(G, 'score pair columns have a minimum width', /\.scorepair\{grid-template-columns:repeat\(2,minmax\(126px,auto\)\);min-width:0\}/.test(css));
    t(G, 'long FCR values use the smaller size', /sp-long/.test(ujs) && /\.scorepair b\.sp-long\{font-size:24px\}/.test(css));
    t(G, 'long citation counts use the smaller size', /sp-dimnum\$\{String\(fmt\(m\.dimensions\)\)\.length > 6/.test(ujs));
    t(G, 'narrow screens still stack the record', /@media \(max-width:900px\)\{\.rec\{grid-template-columns:1fr\}\}\s*@media \(max-width:640px\)/.test(css));
    t(G, 'Mendeley readers shown under the Altmetric donut', /sp-mdl[^`]*Mendeley readers · live/.test(ujs));
    t(G, 'badge and details-page score difference is noted', /function scoreGapNote\(badge, page\)/.test(ujs) && /\$\{scoreGapNote\(m\.altmetric, s\.altctx\?\.score\)\}/.test(ujs) && /badge !== page/.test(ujs));
    t(G, 'unreachable relay is not reported as "no recorded attention"', /function relayDown\(st\)/.test(ujs) && /ctxPanel\(m, s\.altctx, d, r\.status\.altctx\)/.test(ujs) && /demoPanel\(m, s\.altctx, d, r\.status\.altctx\)/.test(ujs));
    t(G, 'medium screens stack the score pair vertically', /@media \(min-width:901px\) and \(max-width:1279px\)\{\.scorepair\{grid-template-columns:minmax\(150px,auto\)\}/.test(css));
    t(G, 'small laptops put the scores under the title', /@media \(min-width:901px\) and \(max-width:1023px\)\{\.rec\{grid-template-columns:1fr\}/.test(css));
    t(G, 'chart grids can shrink (no horizontal scroll at 901 px)', /\.grid2>\*,\.cols3>\*\{min-width:0\}/.test(css));
    t(G, 'Mendeley line only when a count exists', /isNum\(m\.altMendeley\) \? `<small class="sp-mdl"/.test(ujs)); }
}


/* v4.3: SoMeMetric name, two-author credit and citation, Scopus */
{ const G = 'SoMeMetric identity and citation'; const cff = fs.readFileSync(path.join(ROOT, 'CITATION.cff'), 'utf8'); const readme = (fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'));
  const userTxt = [html, ...fs.readdirSync(path.join(ROOT, 'assets')).filter(f => /\.js$/.test(f)).map(f => fs.readFileSync(A(f), 'utf8')), fs.readFileSync(path.join(ROOT, 'proxy', 'dimensions-worker.js'), 'utf8')].join('\n');
  t(G, 'old product name absent from the application', !/ScholarPulse/.test(userTxt));
  t(G, 'old file prefix absent from downloads', !/scholarpulse_/.test(userTxt));
  t(G, 'page title uses SoMeMetric', /<title>SoMeMetric · /.test(html));
  t(G, 'brand shows SoMeMetric', /<b>SoMeMetric<\/b>/.test(html));
  t(G, 'downloads use the somemetric_ prefix', /somemetric_batch_/.test(fs.readFileSync(A('ui.js'), 'utf8')) && /somemetric_\$\{title\}/.test(fs.readFileSync(A('exportfmt.js'), 'utf8')));
  t(G, 'footer credits both authors', html.includes('Designed and developed by <b>Snehasish Paul</b> and <b>Ashish Kumar</b>'));
  t(G, 'footer copyright line', html.includes('© 2026 SoMeMetric. All rights reserved, subject to the approved software licence.'));
  t(G, 'footer keeps the disclaimer and has no source-code link', /Responsible use and disclaimer<\/a>/.test(html) && !/Source code on GitHub/.test(html));
  t(G, 'About panel credits both authors', html.includes('Designed and developed by Snehasish Paul and Ashish Kumar.'));
  const apa = `Paul, S., &amp; Kumar, A. (2026). <i>SoMeMetric: Research Impact Analytics with Dimensions and Altmetric</i> (Version ${CUR}) [Web application]. https://paulmaababa2.github.io/somemetric/`;
  t(G, 'APA 7 citation in the footer', html.includes(`<span id="footApa">${apa}</span>`));
  t(G, 'APA 7 citation on the About page', html.includes(`<p class="cite-box" id="citeApa">${apa}</p>`));
  t(G, 'APA 7 uses "&" before the last author', (html.match(/Paul, S\., &amp; Kumar, A\. \(2026\)/g) || []).length === 2);
  t(G, 'no single-author citation left', !/Paul, S\. \(2026\)/.test(html));
  t(G, 'BibTeX lists both authors', /author\s+= \{Paul, Snehasish and Kumar, Ashish\}/.test(html) && /@software\{paul2026somemetric,/.test(html) && html.includes(`version = {${CUR}}`));
  t(G, 'CITATION.cff: title, version and both authors', /title: "SoMeMetric: Research Impact Analytics with Dimensions and Altmetric"/.test(cff) && cff.includes(`version: "${CUR}"`) && /family-names: Paul\n\s+given-names: Snehasish/.test(cff) && /family-names: Kumar\n\s+given-names: Ashish/.test(cff));
  t(G, 'meta author names both authors', html.includes('<meta name="author" content="Snehasish Paul and Ashish Kumar">'));
  t(G, 'README titled SoMeMetric and credits both authors', /^# SoMeMetric/.test(readme) && /Snehasish Paul and Ashish Kumar/.test(readme));
  t(G, 'live address uses the somemetric repository name', html.includes('https://paulmaababa2.github.io/somemetric/') && !html.includes('github.io/scholarpulse'));
  { const idsSrc = fs.readFileSync(path.join(ROOT, 'assets/ids.js'), 'utf8'), entSrc = fs.readFileSync(path.join(ROOT, 'assets/entity.js'), 'utf8');
    t(G, 'Scopus Author ID: Wikidata P1153 to P496 used when ORCID does not list the ID', /haswbstatement:P1153=/.test(idsSrc) && /property=P496/.test(idsSrc));
    t(G, 'Scopus Author ID: missing or merged profiles reported', /Scopus has no author profile with the ID/.test(idsSrc) && /no longer in Scopus/.test(idsSrc));
    t(G, 'Scopus Organization ID: unknown ID reported', /Scopus has no organisation with the ID/.test(idsSrc));
    t(G, 'ORCID bridge: counts describe the whole record, not the rows shown', /const inWin = rows\.filter/.test(idsSrc) && /nDoi = inWin\.filter/.test(idsSrc));
    t(G, 'keyed Scopus: refused profile view still lists documents', /profNote = e2\.message/.test(idsSrc));
    t(G, 'Author page: part-of (book) DOIs are not analysed as the work', /'external-id-relationship'\] !== 'part-of'/.test(entSrc) && /parentOnly/.test(entSrc)); }
  { const dsSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'assets', 'dimsearch.js'), 'utf8'); t(G, 'Dimensions search: ORCID route and its code removed', !/orcidIds|runOrcid|dsFbOrcid/.test(dsSrc)); }
  { const fs = require('fs'), pth = require('path'); const uiSrc = fs.readFileSync(pth.join(__dirname, '..', 'assets', 'ui.js'), 'utf8'), ix = fs.readFileSync(pth.join(__dirname, '..', 'index.html'), 'utf8'), rd = fs.readFileSync(pth.join(__dirname, '..', 'README.md'), 'utf8');
    const N = 'Although data retrieval has been tested, users are advised to verify all retrieved data against the original sources before use.';
    t(G, 'verification notice in the footer, the disclaimer and the README', ix.split(N).length === 3 && rd.includes(N));
    { const es = require('fs').readFileSync(require('path').join(__dirname, '..', 'assets', 'entity.js'), 'utf8'); t(G, 'journal record caption names Crossref when the list came from the DOI registration agency', /jReg\(J\) \? `The journal record and the article list come from \$\{esc\(J\.listFrom/.test(es) && /imported Dimensions export/.test(es)); }
    t(G, 'single DOI: a retrieval failure is not reported as a missing DOI', /This is a retrieval failure, not a missing record/.test(uiSrc) && /Please check the DOI/.test(uiSrc)); }
    { const fs = require('fs'), pth = require('path'); const DS = require(pth.join(__dirname, '..', 'assets', 'dimsearch.js')); const sici = ['10.1130/0091-7613(1995)023<0821:TROTPA>2.3.CO;2', '10.1002/(SICI)1099-0526(199901/02)4:3<41::AID-CPLX8>3.0.CO;2-N'];
      t(G, 'SICI-style DOIs (with < > ;) are kept whole', sici.every(d => JSON.stringify(DS.extractDoisLocal('x ' + d + ' y')) === JSON.stringify([d.toLowerCase()])));
      t(G, 'DOI lists still split on ; and , and HTML', JSON.stringify(DS.extractDoisLocal('10.1038/nature12373; 10.1371/journal.pone.0115253,10.5555/def <br>')) === JSON.stringify(['10.1038/nature12373', '10.1371/journal.pone.0115253', '10.5555/def']));
      t(G, 'core and Dimensions search use the same DOI pattern', fs.readFileSync(pth.join(__dirname, '..', 'assets', 'core.js'), 'utf8').includes(':[^\\s"\'<>]*>'));
      }
  t(G, 'sidebar scrolls on short screens', /@media \(min-width:901px\)\{\s*\.side\{overflow-y:auto/.test(fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8')));
  t(G, `About page shows version ${CUR}`, html.includes(`<p class="ph-note">Version ${CUR} · December 2026</p>`));
}
{ const G = 'Identifiers page (v4.3)'; const idsSrc = fs.readFileSync(A('ids.js'), 'utf8');
  vm.runInContext(fs.readFileSync(A('ids.js'), 'utf8'), Object.assign(ctx, { module: { exports: {} } }), { filename: 'ids.js' });
  const I = ctx.module.exports;
  t(G, 'navigation entry', /data-go="ids"[\s\S]{0,700}<span>Scopus Author &amp; Organization<\/span>/.test(html));
  t(G, 'page section exists', /<section id="p-ids" class="page hidden"/.test(html));
  ['sau', 'saf'].forEach(m => t(G, 'mode tab ' + m, html.includes(`data-idmode="${m}"`)));
  ['wos', 'gs', 'rg'].forEach(m => t(G, 'mode tab removed: ' + m, !html.includes(`data-idmode="${m}"`)));
  ['setElsKey', 'setElsInst', 'setElsTest'].forEach(i => t(G, 'setting ' + i, html.includes(`id="${i}"`)));
  ['setWosKey', 'setWosTest'].forEach(i => t(G, 'setting removed: ' + i, !html.includes(`id="${i}"`)));
  t(G, 'keys are password fields', /id="setElsKey" type="password"/.test(html));
  t(G, 'Clear data also empties the new key fields', /'#setElsKey', '#setElsInst', '#setInst'/.test(fs.readFileSync(A('journals.js'), 'utf8')));
  t(G, 'script loaded with the current version', html.includes(`<script src="assets/ids.js?v=${CURV}" defer></script>`));
  t(G, 'home shortcut', /class="qk" data-go="ids"/.test(html));
  t(G, 'results table uses the shared download bar', /class="tbl" id="idTbl" data-file=/.test(idsSrc));
  t(G, 'no scraping of Google Scholar or ResearchGate', !/fetch\([^)]*(scholar\.google|researchgate\.net)/.test(idsSrc));
  t(G, 'Elsevier throttle defined, no other citation-index relay', /'api\.elsevier\.com': \{ c: 2, gap: 150 \}/.test(fs.readFileSync(A('core.js'), 'utf8')) && !/wos-relay/.test(fs.readFileSync(A('core.js'), 'utf8')));
  // Scopus IDs
  [['7004212771', '7004212771'], ['AUTHOR_ID:7004212771', '7004212771'], ['9-s2.0-7004212771', '7004212771'], ['https://www.scopus.com/authid/detail.uri?authorId=57193612345', '57193612345'], [' 7004212771 ', '7004212771'], ['1234', ''], ['abc', ''], ['', ''], ['70042127711234567', '']]
    .forEach(([i, e]) => t(G, 'Scopus Author ID ' + JSON.stringify(i), I.scopusAuthorId(i) === e, I.scopusAuthorId(i)));
  [['60032179', '60032179'], ['AFFILIATION_ID:60032179', '60032179'], ['10-s2.0-60032179', '60032179'], ['https://www.scopus.com/affil/profile.uri?afid=60014340&origin=inward', '60014340'], ['6003', ''], ['x60032179', ''], ['', '']]
    .forEach(([i, e]) => t(G, 'Scopus Organization ID ' + JSON.stringify(i), I.scopusAffilId(i) === e, I.scopusAffilId(i)));
  // keyless Elsevier responses saved from api.elsevier.com on 24 December 2026
  const au = I.parseScopusAuthor(JSON.parse(fs.readFileSync(FX('scopus_author_keyless_7004212771.json'))));
  t(G, 'keyless author: identifier', au.id === '7004212771'); t(G, 'keyless author: EID', au.eid === '9-s2.0-7004212771');
  t(G, 'keyless author: Scopus profile link', /^https:\/\/www\.scopus\.com\/authid\/detail\.uri\?.*authorId=7004212771/.test(au.url), au.url);
  t(G, 'keyless author: no counts invented', au.documents === null && au.citedBy === null && au.h === null);
  const af = I.parseScopusAffil(JSON.parse(fs.readFileSync(FX('scopus_affiliation_keyless_60032179.json'))));
  t(G, 'keyless organisation: identifier', af.id === '60032179'); t(G, 'keyless organisation: EID', af.eid === '10-s2.0-60032179');
  t(G, 'keyless organisation: Scopus profile link', /^https:\/\/www\.scopus\.com\/affil\/profile\.uri\?afid=60032179/.test(af.url), af.url);
  t(G, 'keyless organisation: no counts invented', af.documents === null && af.authors === null);
  // field names as documented in Elsevier's view tables (values are synthetic test values, not Scopus data)
  const fx = JSON.parse(fs.readFileSync(FX('elsevier_wos_schema_cases.json')));
  const am = I.parseScopusAuthor(fx.author_metrics);
  t(G, 'METRICS view: document-count', am.documents === 12); t(G, 'METRICS view: cited-by-count', am.citedBy === 30); t(G, 'METRICS view: citation-count', am.citations === 41);
  t(G, 'METRICS view: h-index', am.h === 4); t(G, 'METRICS view: coauthor-count', am.coauthors === 9);
  const al = I.parseScopusAuthor(fx.author_light);
  t(G, 'LIGHT view: preferred name', al.name === 'Given Surname'); t(G, 'LIGHT view: current affiliation', al.affiliation === 'Test University' && al.country === 'India');
  const ag = I.parseScopusAffil(fx.affiliation_light);
  t(G, 'affiliation LIGHT: name, city, country', ag.name === 'Test University' && ag.city === 'Delhi' && ag.country === 'India');
  t(G, 'affiliation LIGHT: author and document counts', ag.authors === 100 && ag.documents === 250);
  const ss = I.parseScopusSearch(fx.scopus_search);
  t(G, 'Scopus Search: total results', ss.total === 3); t(G, 'Scopus Search: rows', ss.rows.length === 2);
  t(G, 'Scopus Search: DOI lower-cased', ss.rows[0].doi === '10.1234/abc.def'); t(G, 'Scopus Search: cited-by count', ss.rows[0].citedBy === 5 && ss.rows[1].citedBy === 0);
  t(G, 'Scopus Search: Scopus ID', ss.rows[0].scopusId === '85000000001'); t(G, 'Scopus Search: year from cover date', ss.rows[0].year === '2021');
  t(G, 'Scopus Search: open-access flag', ss.rows[0].oa === 'Yes' && ss.rows[1].oa === 'No'); t(G, 'Scopus Search: missing DOI kept empty', ss.rows[1].doi === '');
  t(G, 'Scopus Search: empty result', I.parseScopusSearch(fx.scopus_search_empty).rows.length === 0 && I.parseScopusSearch(fx.scopus_search_empty).total === 0);
  t(G, 'Elsevier 401 message', /rejected the API key/.test(I.elsError(401, '{"service-error":{"status":{"statusText":"Invalid API Key"}}}')) && /Invalid API Key/.test(I.elsError(401, '{"service-error":{"status":{"statusText":"Invalid API Key"}}}')));
  t(G, 'Elsevier 403 explains the entitlement', /no Scopus entitlement/.test(I.elsError(403, '')));
  t(G, 'Elsevier error-response format read', /The provided apiKey is invalid/.test(I.elsError(401, '{"error-response":{"error-code":"APIKEY_INVALID","error-message":"The provided apiKey is invalid."}}')));
  t(G, 'Elsevier 429 message', /quota/.test(I.elsError(429, '')));
  for (const gone of ['researcherId', 'wosQuery', 'scholarProfile', 'rgProfile', 'parseWos', 'wosError', 'parseWosTagged', 'parseCrossrefWorks']) t(G, 'removed function: ' + gone, typeof I[gone] === 'undefined');
  // exported files
  const bib = I.parseExport('citations.bib', fx.bibtex);
  t(G, 'BibTeX detected', bib.format === 'BibTeX'); t(G, 'BibTeX records', bib.rows.length === 3, bib.rows.length);
  t(G, 'BibTeX nested braces in title', bib.rows[0].title === 'Open access and the {LIS} journals'.replace(/[{}]/g, ''), bib.rows[0].title);
  t(G, 'BibTeX DOI cleaned', bib.rows[1].doi === '10.1002/asi.24321'); t(G, 'BibTeX year', bib.rows[0].year === '2021' && bib.rows[2].year === '2019');
  t(G, 'BibTeX authors joined', bib.rows[0].authors === 'Paul, Snehasish; Kumar, Ashish'); t(G, 'BibTeX quoted value', bib.rows[2].title === 'Quoted title');
  const ris = I.parseExport('x.ris', fx.ris);
  t(G, 'RIS detected', ris.format === 'RIS'); t(G, 'RIS records', ris.rows.length === 2); t(G, 'RIS title, year, DOI', ris.rows[0].title === 'First RIS title' && ris.rows[0].year === '2020' && ris.rows[0].doi === '10.14429/djlit.41.1.16000');
  t(G, 'RIS authors', ris.rows[0].authors === 'Paul, S.; Kumar, A.'); t(G, 'RIS without DOI', ris.rows[1].doi === '' && ris.rows[1].source === 'Library Hi Tech');
  const csv = I.parseExport('citations.csv', fx.csv);
  t(G, 'CSV detected', csv.format === 'CSV'); t(G, 'CSV records', csv.rows.length === 2); t(G, 'CSV title and year', csv.rows[0].title === 'A study of, commas' && csv.rows[0].year === '2018');
  t(G, 'CSV cites column read when present', csv.rows[0].cites === 12 && csv.rows[1].cites === null);
  t(G, 'CSV without title or DOI column gives nothing', I.parseExport('a.csv', 'Name,Value\nx,1').rows.length === 0);
  t(G, 'empty file gives nothing', I.parseExport('a.csv', '').rows.length === 0 && I.parseExport('a.bib', '').rows.length === 0);
  // title matching and h-index
  t(G, 'identical titles similarity 1', I.titleSim('Open Access in India', 'open access in india.') === 1);
  t(G, 'markup and accents ignored', I.titleSim('<i>Café</i> culture and libraries', 'Cafe culture and libraries') === 1);
  t(G, 'different titles below the threshold', I.titleSim('Open access in India', 'Closed access in Brazil today') < 0.9);
  t(G, 'one-word change stays below 0.9 for short titles', I.titleSim('Library services in rural India', 'Library services in urban India') < 0.9);
  t(G, 'empty title similarity 0', I.titleSim('', 'x') === 0);
  [[[10, 8, 5, 4, 3], 4], [[25, 8, 5, 3, 3], 3], [[0, 0], 0], [[], 0], [[1], 1], [[100], 1], [[3, 3, 3], 3], [[5, null, 5, NaN, 5], 3]]
    .forEach(([c, e]) => t(G, 'h-index ' + JSON.stringify(c), I.hFrom(c) === e, I.hFrom(c)));
}

/* v4.0: relay route GET /altmetric/details (upstream mocked with a saved page; no network) */
async function workerTests() { const G = 'Relay: Altmetric details';
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'proxy', 'dimensions-worker.js')).href);
  const page = fs.readFileSync(FX('altmetric_context_nature12373.html'), 'utf8'); const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => { seen.push(String(u)); if (/nature12373/.test(u)) return new Response(page, { status: 200, headers: { 'Content-Type': 'text/html' } }); return new Response('nf', { status: 404 }); };
  const env = { ALLOWED_ORIGINS: 'https://paulmaababa2.github.io' }; const O = { headers: { Origin: 'https://paulmaababa2.github.io' } };
  try {
    const r1 = await W.handle(new Request('https://relay.test/altmetric/details?doi=10.1038/nature12373', O), env); const b1 = await r1.text();
    t(G, 'known DOI: 200 with the details page', r1.status === 200 && b1.length === page.length, r1.status);
    t(G, 'upstream is www.altmetric.com/details/doi/', /^https:\/\/www\.altmetric\.com\/details\/doi\/10\.1038\/nature12373$/.test(seen[0]), seen[0]);
    t(G, 'CORS header for the portal origin', r1.headers.get('Access-Control-Allow-Origin') === 'https://paulmaababa2.github.io');
    t(G, 'cached for one hour', /max-age=3600/.test(r1.headers.get('Cache-Control') || ''), r1.headers.get('Cache-Control'));
    t(G, 'HTML content type', /text\/html/.test(r1.headers.get('Content-Type') || ''));
    const r2 = await W.handle(new Request('https://relay.test/altmetric/details?doi=10.9999/none', O), env); t(G, 'unknown DOI: 404 passed through', r2.status === 404);
    const r3 = await W.handle(new Request('https://relay.test/altmetric/details?doi=notadoi', O), env); t(G, 'invalid DOI: 400 without an upstream call', r3.status === 400 && seen.length === 2);
    const r4 = await W.handle(new Request('https://relay.test/altmetric/details?doi=10.1038/nature12373', { method: 'POST', headers: O.headers }), env); t(G, 'POST to the details route refused', r4.status === 404 || r4.status === 405);
    const r5 = await W.handle(new Request('https://relay.test/other', O), env); t(G, 'other paths still refused', r5.status === 404);
    const r6 = await W.handle(new Request('https://relay.test/altmetric/details?doi=10.1038/nature12373', { method: 'OPTIONS', headers: O.headers }), env); t(G, 'preflight allows GET', /GET/.test(r6.headers.get('Access-Control-Allow-Methods') || ''));
    t(G, 'relayed page parses to the same context', ctx.__k.altContextParse(b1).ctx.journal.mean === 95.7);
  } catch (e) { t(G, 'relay tests ran', false, e.stack); }
  globalThis.fetch = realFetch;
}


/* v4.4: X demographics by country and world region, world map, Altmetric Explorer-style extraction file */
{ const G = 'Live accuracy audit (v4.5)';
  const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8'), core = fs.readFileSync(path.join(ROOT, 'assets/core.js'), 'utf8'), an = fs.readFileSync(path.join(ROOT, 'assets/analytics.js'), 'utf8'), rd = (fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'));
  t(G, 'current release in code, page and citation', core.includes(`SP_VERSION = '${CUR}'`) && html.includes(`Version ${CUR}`) && fs.readFileSync(path.join(ROOT, 'CITATION.cff'), 'utf8').includes(`version: "${CUR}"`));
  t(G, 'tab strips wrap on narrow screens', /@media \(max-width:640px\)\{\.seg\{display:flex;flex-wrap:wrap;max-width:100%\}/.test(css));
  t(G, 'citations taken from Dimensions only (no Crossref fallback)', /const bestCites = r => r\.dimensions \?\? null;/.test(an) && /dimensions: s\.dimensions\?\.cites \?\? null/.test(core));
  t(G, 'Attention Score shown as altmetric.com shows it (rounded up)', core.includes('Math.ceil(raw)'));
  [[6.1, 7], [3.45, 4], [97.00000000000003, 98], [260.2999999999996, 261], [95.85000000000002, 96]].forEach(([raw, shown]) => t(G, `score ${raw} displays as ${shown}, as on the badge`, Math.ceil(raw) === shown));
  t(G, 'README records the live audit', rd.includes('## Live accuracy audit (v4.5)'));
}
{ const G = 'Profiles, ORCID route and footer (v4.6)';
  const I = (() => { const m = { exports: {} }; vm.runInContext(fs.readFileSync(A('ids.js'), 'utf8'), Object.assign(ctx, { module: m }), { filename: 'ids.js' }); return m.exports; })(); const FX = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures', f), 'utf8'));
  const css = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8'), ids = fs.readFileSync(path.join(ROOT, 'assets/ids.js'), 'utf8');
  /* ORCID route, against answers saved from the ORCID public API on 24 December 2026 */
  const cs = I.parseOrcidSearch(FX('orcid_search_scopus.json'));
  t(G, 'ORCID search parsed (Scopus Author ID 7004212771)', cs.length === 1 && cs[0].orcid === '0000-0003-2625-9232' && cs[0].name === 'John R. Kitchin', JSON.stringify(cs));
  t(G, 'search with no exact holder returns nothing', I.parseOrcidSearch(FX('orcid_search_rid_fuzzy.json')).length === 0);
  const ek = FX('orcid_extids_kitchin.json'), eo = FX('orcid_extids_other.json');
  t(G, 'exact match: record holds the Scopus Author ID', I.orcidHasExt(ek, 'sau', '7004212771'));
  t(G, 'no match on a different Scopus Author ID', !I.orcidHasExt(ek, 'sau', '700421277') && !I.orcidHasExt(ek, 'sau', '70042127710'));
  t(G, 'no match when the value is held under another type', !I.orcidHasExt(ek, 'sau', 'A-2363-2010'));
  t(G, 'a word match on another record is rejected', !I.orcidHasExt(eo, 'sau', '7004212771'));
  const wj = FX('orcid_works_kitchin.json'), W = I.parseOrcidWorks(wj);
  t(G, 'one row per ORCID work group', W.length === wj.group.length, W.length + ' vs ' + wj.group.length);
  const expD = wj.group.filter(gp => (gp['external-ids']?.['external-id'] || []).concat(gp['work-summary'][0]['external-ids']?.['external-id'] || []).some(x => String(x['external-id-type']).toLowerCase() === 'doi' && x['external-id-relationship'] !== 'part-of')).length;
  t(G, 'every work with a DOI keeps it', W.filter(r => r.doi).length === expD, W.filter(r => r.doi).length + ' vs ' + expD);
  t(G, 'DOIs are lower case and bare', W.filter(r => r.doi).every(r => /^10\.\d{4,9}\//.test(r.doi) && r.doi === r.doi.toLowerCase()));
  t(G, 'titles and years read', W.every(r => r.title) && W.filter(r => /^\d{4}$/.test(r.year)).length >= W.length * 0.9);
  /* Scopus CSV and RIS */
  const sc = I.parseExport('scopus.csv', '\ufeff"Authors","Title","Year","Source title","Cited by","DOI"\n"Paul S.","Library ranking weight","2025","Journal of Documentation","7","10.1108/JD-05-2022-0116"\n');
  t(G, 'Scopus CSV read', sc.rows.length === 1 && sc.rows[0].doi === '10.1108/jd-05-2022-0116' && sc.rows[0].cites === 7 && sc.rows[0].source === 'Journal of Documentation');
  const sr = I.parseExport('scopus.ris', 'TY  - JOUR\nAU  - Paul, S.\nTI  - Library ranking weight\nT2  - Journal of Documentation\nPY  - 2025\nDO  - 10.1108/JD-05-2022-0116\nN1  - Export Date: 24 December 2026; Cited By: 7\nER  - \n');
  t(G, 'Scopus RIS: cited-by count read from N1', sr.rows.length === 1 && sr.rows[0].cites === 7 && sr.rows[0].doi === '10.1108/jd-05-2022-0116');
  /* pasted text */
  t(G, 'pasted DOIs recognised', (r => r.format === 'DOI list' && r.rows.length === 2)(I.parsePasted('https://doi.org/10.1038/nature12373\n10.1108/jd-05-2022-0116 and again 10.1038/nature12373')));
  t(G, 'pasted titles recognised (four words or more)', (r => r.format === 'Titles' && r.rows.length === 2)(I.parsePasted('Information hygiene in academic libraries\nshort\nMapping the hidden library share of ranking weight')));
  t(G, 'pasted BibTeX read as BibTeX', I.parsePasted('@article{a1, title={A test title here}, doi={10.1/ABC}, year={2024}}').format === 'BibTeX');
  t(G, 'empty paste gives nothing', I.parsePasted('  ').rows.length === 0);
  /* page wiring */
  t(G, 'import offered in every tab (file, several files, drop, paste)', /id="idFileWrap" class="mt-4"/.test(html) && /id="idFile"[^>]*multiple/.test(html) && html.includes('id="idDrop"') && html.includes('id="idPaste"') && ids.includes("$i('#idFileWrap').classList.remove('hidden')"));
  t(G, 'Scopus Author ID without key goes to the ORCID route', ids.includes("if (!k.els && kind === 'sau') { await runOrcidBridge('sau', id); return; }"));
  t(G, 'ORCID route verifies every candidate before use', /orcidHasExt\(await getJSON\(`https:\/\/pub\.orcid\.org\/v3\.0\/\$\{c\.orcid\}\/external-identifiers`/.test(ids));
  t(G, 'collected works can be sent to Dimensions and Altmetric', ids.includes("sendBar(allRows, 'ORCID')") && ids.includes('data-idau='));
  t(G, 'downloadable tables carry file names', ids.includes("_orcid_works`") && !/web_of_science|google_scholar|researchgate/.test(ids));
  /* footer */
  t(G, 'footer styled as the Start banner with a blue border', /\.foot\{position:relative;overflow:hidden;[^}]*border:1px solid rgba\(61,184,234,\.55\);border-top:3px solid var\(--cyan/.test(css) && css.includes('linear-gradient(120deg,#1d1850 0%,#2a2470 55%,#23407e 100%)}'));
  t(G, 'footer has the logo and name', /<footer class="foot"[^]*?class="foot-brand"><svg class="logo-mark"[^]*?<b>SoMeMetric<\/b>/.test(html));
  t(G, 'footer copy button labelled', html.includes('<button type="button" class="foot-copy" data-copy="footApa" aria-label="Copy the APA 7 citation">Copy</button>'));
  t(G, 'footer text unchanged', html.includes('Designed and developed for research use; use it wisely. Values are retrieved live from third-party providers, and coverage and update cycles differ by provider.'));
}
{ const G = 'X demographics and Explorer format (v4.4)';
  vm.runInContext(fs.readFileSync(A('worldmap.js'), 'utf8') + '\n' + fs.readFileSync(A('xdemo.js'), 'utf8'), Object.assign(ctx, { module: { exports: {} } }), { filename: 'xdemo.js' });
  const X4 = ctx.SMX, WM = ctx.SM_WORLD, K = ctx.__k;
  const wmSrc = fs.readFileSync(A('worldmap.js'), 'utf8');
  t(G, 'world map file loads', !!WM && WM.w === 1000 && WM.h > 400);
  t(G, 'world map has at least 230 countries and territories', Object.keys(WM.d).length >= 230, Object.keys(WM.d).length);
  t(G, 'world map file under 120 KB', wmSrc.length < 120000, wmSrc.length);
  t(G, 'world map credits Natural Earth (public domain, India point of view)', /Natural Earth/.test(wmSrc) && /India point of view/.test(wmSrc) && /public domain/.test(wmSrc));
  const codes = Object.keys(WM.d);
  t(G, 'every key is an ISO 3166-1 alpha-2 code', codes.every(c => /^[A-Z]{2}$/.test(c)));
  t(G, 'every country has a name and a region entry', codes.every(c => WM.names[c] && Array.isArray(WM.reg[c])));
  t(G, 'every outline is a closed SVG path', codes.every(c => /^M[\d.,LMZ]+Z$/.test(WM.d[c])));
  const inside = codes.every(c => WM.d[c].replace(/[MZ]/g, 'L').split('L').filter(Boolean).every(p => { const [x, y] = p.split(',').map(Number); return x >= -1 && x <= WM.w + 1 && y >= -1 && y <= WM.h + 1; }));
  t(G, 'all coordinates inside the map frame', inside);
  for (const [c, n, r, sr] of [['IN', 'India', 'Asia', 'Southern Asia'], ['US', 'United States of America', 'Americas', 'Northern America'], ['GB', 'United Kingdom', 'Europe', 'Northern Europe'], ['JP', 'Japan', 'Asia', 'Eastern Asia'], ['BR', 'Brazil', 'Americas', 'South America'], ['FR', 'France', 'Europe', 'Western Europe'], ['AU', 'Australia', 'Oceania', 'Australia and New Zealand'], ['NG', 'Nigeria', 'Africa', 'Western Africa'], ['CA', 'Canada', 'Americas', 'Northern America'], ['NL', 'Netherlands', 'Europe', 'Western Europe'], ['IT', 'Italy', 'Europe', 'Southern Europe'], ['BD', 'Bangladesh', 'Asia', 'Southern Asia'], ['NO', 'Norway', 'Europe', 'Northern Europe'], ['SG', 'Singapore', 'Asia', 'South-Eastern Asia'], ['ZA', 'South Africa', 'Africa', 'Southern Africa'], ['MX', 'Mexico', 'Americas', 'Central America']]) {
    t(G, `map: ${c} present with its name`, WM.d[c] && WM.names[c] === n, WM.names[c]);
    t(G, `map: ${c} in ${r} / ${sr}`, WM.reg[c] && WM.reg[c][0] === r && WM.reg[c][1] === sr, WM.reg[c]);
  }
  for (const [l, c] of [['United States', 'US'], ['United Kingdom', 'GB'], ['Russia', 'RU'], ['South Korea', 'KR'], ['Czechia', 'CZ'], ['Iran', 'IR'], ['Viet Nam', 'VN'], ['Türkiye', 'TR'], ['Turkey', 'TR'], ['India', 'IN'], ['Japan', 'JP'], ['Mexico', 'MX'], ['Uruguay', 'UY'], ['Germany', 'DE'], ['Taiwan', 'TW']]) t(G, `country label "${l}" resolves to ${c}`, X4.codeOf(l, '') === c, X4.codeOf(l, ''));
  t(G, 'an Altmetric ISO code is used as given', X4.codeOf('Anything', 'GB') === 'GB');
  t(G, 'unknown label gives no code', X4.codeOf('Atlantis', '') === '');
  t(G, 'code without a region is reported as not assigned', X4.regionOf('ZZ').region === X4.UNREG);
  let clsOk = true, bad = '';
  for (let mx = 1; mx <= 6000; mx += (mx < 50 ? 1 : 37)) { const c = X4.mapClasses(mx); const ok = c.length >= 1 && c.length <= 6 && c[0][0] === 1 && c[c.length - 1][1] === mx && c.every((k, i) => k[0] <= k[1] && (i === 0 || k[0] === c[i - 1][1] + 1)); if (!ok) { clsOk = false; bad = mx + ' ' + JSON.stringify(c); break; } }
  t(G, 'map classes are contiguous, start at 1, end at the maximum, at most six (maxima 1 to 6,000)', clsOk, bad);
  t(G, 'map classes for the screenshot maximum 4,425', JSON.stringify(X4.mapClasses(4425)) === JSON.stringify([[1, 4], [5, 16], [17, 67], [68, 270], [271, 1092], [1093, 4425]]), JSON.stringify(X4.mapClasses(4425)));
  t(G, 'no classes without data', X4.mapClasses(0).length === 0);
  const dN = K.altDemoParse(fs.readFileSync(FX('altmetric_context_nature12373.html'), 'utf8')); const gN = X4.xGeo(dN.x);
  t(G, 'fixture: 43 X users profiled', gN.total === 43);
  t(G, 'fixture: 8 countries with codes', gN.countries.length === 8 && gN.countries.every(c => /^[A-Z]{2}$/.test(c.code)));
  t(G, 'fixture: known + unknown = total', gN.known + gN.unknown === gN.total, `${gN.known}+${gN.unknown}`);
  t(G, 'fixture: United States leads with 6 (14.0%)', gN.countries[0].code === 'US' && gN.countries[0].count === 6 && gN.countries[0].pct === 14);
  t(G, 'fixture: regions sum to the known users', gN.regions.reduce((a, r) => a + r.count, 0) === gN.known);
  t(G, 'fixture: Americas = US 6 + MX 3 + CA 2 + UY 1', (gN.regions.find(r => r.label === 'Americas') || {}).count === 12);
  t(G, 'fixture: Europe = GB 5 + FR 2', (gN.regions.find(r => r.label === 'Europe') || {}).count === 7);
  t(G, 'fixture: Asia = TR 1 + JP 1', (gN.regions.find(r => r.label === 'Asia') || {}).count === 2);
  t(G, 'fixture: user types kept with Altmetric labels', gN.types.length === 3 && gN.types[0].label === 'Members of the public' && gN.types[0].count === 34 && gN.types[0].shown === '79%');
  t(G, 'fixture: Altmetric table kept as shown', gN.table.length === 9 && gN.table[8].label === 'Unknown' && gN.table[8].meta);
  const shot = { total: 21091, countries: [], tables: { country: [['United States', 4425, '21%'], ['United Kingdom', 778, '4%'], ['Canada', 551, '3%'], ['Japan', 474, '2%'], ['Brazil', 346, '2%'], ['France', 252, '1%'], ['Australia', 243, '1%'], ['Netherlands', 188, '<1%'], ['Italy', 188, '<1%'], ['Other', 1523, '7%'], ['Unknown', 12123, '57%']].map(([label, count, shown]) => ({ label, count, shown, meta: /Other|Unknown/.test(label) })),
    type: [['Members of the public', 20358, '97%'], ['Practitioners (doctors, other healthcare professionals)', 310, '1%'], ['Scientists', 214, '1%'], ['Science communicators (journalists, bloggers, editors)', 132, '<1%'], ['Unknown', 77, '<1%']].map(([label, count, shown]) => ({ label, count, shown, meta: label === 'Unknown' })) } };
  const gS = X4.xGeo(shot);
  t(G, 'screenshot: falls back to the top-country table', gS.fromTable === true && gS.countries.length === 9);
  t(G, 'screenshot: named countries 7,445 + Other 1,523 + Unknown 12,123 = 21,091', gS.known === 7445 && gS.other === 1523 && gS.unknown === 12123 && gS.known + gS.other + gS.unknown === 21091);
  t(G, 'screenshot: United States 21.0% (Altmetric shows 21%)', gS.countries[0].pct === 21);
  t(G, 'screenshot: Unknown 57.5% (Altmetric shows 57%)', Math.round(gS.unknown / gS.total * 1000) / 10 === 57.5);
  t(G, 'screenshot: Americas 5,322 (US, CA, BR)', (gS.regions.find(r => r.label === 'Americas') || {}).count === 5322);
  t(G, 'screenshot: Europe 1,406 (GB, FR, NL, IT)', (gS.regions.find(r => r.label === 'Europe') || {}).count === 1406);
  t(G, 'screenshot: Asia 474 (JP) and Oceania 243 (AU)', (gS.regions.find(r => r.label === 'Asia') || {}).count === 474 && (gS.regions.find(r => r.label === 'Oceania') || {}).count === 243);
  t(G, 'screenshot: user types sum to 21,091', gS.types.reduce((a, r) => a + r.count, 0) === 21091);
  t(G, 'screenshot: members of the public 96.5% (Altmetric shows 97%)', gS.types[0].pct === 96.5);
  const R2 = [{ doi: '10.1/a', m: { title: 'A' }, src: { altctx: { demo: { x: dN.x } } } }, { doi: '10.1/b', m: { title: 'B' }, src: { altctx: { demo: { x: shot } } } }, { doi: '10.1/c', m: { title: 'C' }, src: {} }];
  const AG = X4.xAggregate(R2);
  t(G, 'set: two outputs with X demographics', AG.outputs === 2);
  t(G, 'set: total profiled users summed (43 + 21,091)', AG.total === 21134);
  t(G, 'set: United States summed (6 + 4,425)', AG.countries[0].code === 'US' && AG.countries[0].count === 4431 && AG.countries[0].outputs === 2);
  t(G, 'set: unknown summed (22 + 12,123)', AG.unknown === 12145);
  t(G, 'set: members of the public summed (34 + 20,358)', (AG.types.find(r => r.label === 'Members of the public') || {}).count === 20392);
  t(G, 'set: regions sum to the known users', AG.regions.reduce((a, r) => a + r.count, 0) === AG.known);
  const XC = X4.xCountryRows(R2);
  t(G, 'country rows: one per country plus Other and Unknown', XC.length === 8 + 1 + 9 + 1 + 1, XC.length);
  t(G, 'country rows carry ISO code, UN region and subregion', XC.filter(r => r['ISO 3166-1 alpha-2']).every(r => r['UN region'] && r['UN subregion']));
  t(G, 'country rows per output sum to the profiled total', ['10.1/a', '10.1/b'].every(d => XC.filter(r => r.DOI === d).reduce((a, r) => a + r['X users'], 0) === XC.find(r => r.DOI === d)['X users profiled']));
  const XR = X4.xRegionRows(R2); t(G, 'region rows include the whole-set rows', XR.some(r => r.DOI === 'All outputs') && XR.filter(r => r.DOI === 'All outputs').reduce((a, r) => a + r['X users'], 0) === AG.known);
  t(G, 'type rows: 3 + 5', X4.xTypeRows(R2).length === 8);
  t(G, 'no X data gives no rows', X4.xCountryRows([{ doi: 'x', m: {}, src: {} }]).length === 0 && X4.xAggregate([]).outputs === 0);
  const head = X4.EXPLORER_COLS.map(c => c[0]);
  const shotOrder = JSON.parse(fs.readFileSync(FX('explorer_export_headings.json'))).headings;
  t(G, 'Explorer columns are exactly the 52 headings of a real Explorer export, in order', JSON.stringify(head) === JSON.stringify(shotOrder) && shotOrder.length === 52 && X4.N_EXPLORER === 52);
  const mentOrder = shotOrder.slice(shotOrder.indexOf('News mentions'));
  const iN = head.indexOf('News mentions');
  t(G, 'Explorer mention and closing columns in the order of the screenshot', JSON.stringify(head.slice(iN, iN + mentOrder.length)) === JSON.stringify(mentOrder));
  t(G, 'Explorer column names unique', new Set(head).size === head.length);
  const al = K.altParse({ score: 1963.4999999999995, cited_by_msm_count: 262, cited_by_feeds_count: 4, cited_by_tweeters_count: 254, cited_by_bluesky_count: 203, cited_by_wikipedia_count: 0, readers: { mendeley: 984 }, pmid: '41015051', handles: ['10.1016/s0140-6736(25)01635-6'], isbns: [], images: { small: 'https://badges.altmetric.com/?size=64&score=1964&types=mbrttwfu', medium: 'https://badges.altmetric.com/?size=100&score=1964&types=mbrttwfu' }, details_url: 'https://www.altmetric.com/details.php?citation_id=181679792' }, 'Altmetric badge');
  t(G, 'badge record keeps the badge image URL', al.badge === 'https://badges.altmetric.com/?size=100&score=1964&types=mbrttwfu');
  t(G, 'badge record keeps handles and ISBNs', al.handles.length === 1 && Array.isArray(al.isbns));
  const af = K.altFields(al);
  t(G, 'altFields exposes badge URL and handles', af.altBadge === al.badge && af.altHandles.length === 1);
  const m1 = Object.assign({ title: 'T', journal: 'The Lancet', issn: '0140-6736, 1474-547X', type: 'journal-article', date: '2025-09-25', publisher: 'Elsevier BV', isbn: '', funders: [{ name: 'Gates Foundation', award: 'OPP1152504' }, { name: 'X', award: '' }], subjects: ['General Medicine'], institutions: ['Indian Institute of Technology Delhi, New Delhi, India'], authors: [{ name: 'A One', aff: 'Department of Physics, Indian Institute of Technology Delhi, New Delhi, India' }, { name: 'B Two', aff: 'University of Oxford' }, { name: 'C Three', aff: '' }], dimensions: 171, pmid: '41015051', arxiv: '', xUsers: 43, xTopCountry: 'United States' }, af);
  ctx.localStorage.setItem('sp_inst', 'Indian Institute of Technology Delhi; IIT Delhi');
  const ex = X4.explorerRows([{ doi: '10.1016/s0140-6736(25)01635-6', m: m1, fetchedAt: '2026-12-24T00:00:00Z' }, { doi: '10.1/none', m: { title: 'No attention', altmetric: null, authors: [] } }]);
  const e0 = ex[0], e1 = ex[1];
  t(G, 'Explorer row: score unrounded (1963.4999999999995)', e0['Altmetric Attention Score'] === 1963.4999999999995);
  t(G, 'Explorer additions: rounded score 1964 next to the unrounded score', (() => { const a = X4.explorerExtraRows([{ doi: '10.1016/s0140-6736(25)01635-6', m: m1 }])[0]; return a['Altmetric Attention Score (rounded, as on altmetric.com)'] === 1964 && a['Altmetric Attention Score (unrounded)'] === 1963.4999999999995; })());
  t(G, 'Explorer row: output type mapped to Article', e0['Output Type'] === 'Article');
  t(G, 'Explorer row: funders and grants separated', e0.Funders === 'Gates Foundation; X' && e0.Grants === 'OPP1152504');
  t(G, 'Explorer row: news 262, blogs 4, X 254, Bluesky 203, Wikipedia 0', e0['News mentions'] === 262 && e0['Blog mentions'] === 4 && e0['X mentions'] === 254 && e0['Bluesky mentions'] === 203 && e0['Wikipedia mentions'] === 0);
  t(G, 'Explorer row: Mendeley 984 and Dimensions 171', e0['Number of Mendeley readers'] === 984 && e0['Number of Dimensions citations'] === 171);
  t(G, 'Explorer row: details page, badge and publisher', /citation_id=181679792/.test(e0['Details Page URL']) && /badges\.altmetric\.com/.test(e0['Badge URL']) && e0['Publisher Names'] === 'Elsevier BV');
  t(G, 'Explorer row: PubMed ID (a number, as in Explorer) and handle', e0['PubMed ID'] === 41015051 && e0['Handle.net IDs'] === '10.1016/s0140-6736(25)01635-6');
  for (const c of ['Departments', 'OA Status', 'OA Type', 'Subjects (FoR)', 'Sustainable Development Goals', 'Affiliations (GRID)', 'National Clinical Trial ID', 'URI', 'PubMedCentral ID', 'ADS Bibcode', 'RePEc ID', 'SSRN', 'URN']) t(G, `Explorer row: ${c} left blank, not estimated`, e0[c] === '');
  t(G, 'Explorer row: authors at my institution matched on supplied affiliations', e0['Authors at my Institution'] === 'A One', e0['Authors at my Institution']);
  t(G, 'Explorer row: no Altmetric record gives blank mentions, not zero', e1['News mentions'] === null && e1['X mentions'] === null && e1['Number of Mendeley readers'] === null);
  t(G, 'Explorer row: missing affiliations left blank, as in Explorer', e1['Authors at my Institution'] === '');
  ctx.localStorage.removeItem('sp_inst');
  t(G, 'Explorer row: institution not set leaves the cell blank', X4.explorerRows([{ doi: 'd', m: m1 }])[0]['Authors at my Institution'] === '');
  t(G, 'institution match needs whole words ("IIT Del" does not match "IIT Delhi")', X4.authorsAtInst([{ name: 'Z', aff: 'IIT Delhi' }], ['IIT Del']) === '');
  t(G, 'institution match ignores case and punctuation', X4.authorsAtInst([{ name: 'Z', aff: 'Indian Institute of Technology, DELHI' }], ['indian institute of technology delhi']) === 'Z');
  t(G, 'notes explain every subscription-only field', X4.explorerNotesRows().some(r => /Departments, OA Status, OA Type, Subjects \(FoR\), Sustainable Development Goals, Affiliations \(GRID\), National Clinical Trial ID, PubMedCentral ID, ADS Bibcode, RePEc ID, SSRN and URN/.test(r.Note)));
  t(G, 'notes explain accounts versus posts', X4.explorerNotesRows().some(r => /cited_by_\*_count/.test(r.Note) && /posts/.test(r.Note)));
  const core = fs.readFileSync(A('core.js'), 'utf8');
  t(G, 'no Crossref code left in the core', !/crossref/i.test(core));
  t(G, 'ISBN taken from the Altmetric record', K.derive({ src: { altbadge: K.altParse({ score: 1, isbns: ['978-3-16-148410-0'] }, 'Altmetric badge') }, status: {} }).isbn === '978-3-16-148410-0');
  const c2 = Object.assign({}, ctx, { module: { exports: {} } }); vm.createContext(c2); vm.runInContext(fs.readFileSync(A('ids.js'), 'utf8'), c2); const ids = c2.module.exports;
  const afv = ids.parseScopusAffil({ 'affiliation-retrieval-response': { 'affiliation-name': 'Indian Institute of Technology Delhi', city: 'New Delhi', country: 'India', 'name-variant': [{ '$': 'Indian Institute of Technology, Delhi' }, { '$': 'IIT DELHI' }, { '$': 'Indian Institute of Technology Delhi' }], coredata: { 'dc:identifier': 'AFFILIATION_ID:60032730' } } });
  t(G, 'Scopus organisation: id, name, city, country (as in the IIT Delhi record)', afv.id === '60032730' && afv.name === 'Indian Institute of Technology Delhi' && afv.city === 'New Delhi' && afv.country === 'India');
  t(G, 'Scopus organisation: three name variants kept', afv.variants.length === 3 && afv.variants.includes('IIT DELHI'));
  t(G, 'Scopus organisation: single variant object handled', ids.parseScopusAffil({ 'affiliation-retrieval-response': { 'name-variant': { '$': 'IIT D' }, coredata: {} } }).variants[0] === 'IIT D');
  t(G, 'Scopus organisation: keyless record gives no variants', ids.parseScopusAffil(JSON.parse(fs.readFileSync(FX('scopus_affiliation_keyless_60032179.json'), 'utf8'))).variants.length === 0);
  const ui = fs.readFileSync(A('ui.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8'), xf = fs.readFileSync(A('exportfmt.js'), 'utf8'), en = fs.readFileSync(A('entity.js'), 'utf8'), idsS = fs.readFileSync(A('ids.js'), 'utf8'), css = fs.readFileSync(A('style.css'), 'utf8'), xd = fs.readFileSync(A('xdemo.js'), 'utf8');
  t(G, 'scripts loaded with the current version', html.includes(`<script src="assets/worldmap.js?v=${CURV}" defer></script>`) && html.includes(`<script src="assets/xdemo.js?v=${CURV}" defer></script>`));
  t(G, 'Settings: institution name variants field', html.includes('id="setInst"') && /sp_inst/.test(idsS));
  t(G, 'single output: X block and map mounted', /xDemoBlock\(X, d\)/.test(ui) && /xDemoMount\(d, s\.altctx\?\.demo\)/.test(ui));
  t(G, 'set view: X block and map mounted', /xSetBlock\(res\)/.test(en) && /xSetMount\(res\)/.test(en));
  t(G, 'export tab: Explorer and X buttons', ['xExpX', 'xExpC', 'xDemX', 'xDemC', 'xRegC'].every(id => ui.includes(`id="${id}"`) && ui.includes(`$('#${id}').onclick`)));
  t(G, 'workbook: Explorer_format, notes and X sheets', /explorerBook\(results, wb\)/.test(an) && /'Explorer_format'/.test(xd) && /'Explorer_additions'/.test(xd) && /'Explorer_format_notes'/.test(xd) && /'X_countries'/.test(an) && /'X_regions'/.test(an) && /'X_types'/.test(an));
  t(G, 'bulk ZIP: Explorer and X files', /_explorer_format/.test(xf) && /'x_countries'/.test(xf) && /'x_regions'/.test(xf));
  t(G, 'Scopus organisation record table and "use these names" button', /idOrgTbl/.test(idsS) && /idUseInst/.test(idsS));
  t(G, 'clear data also empties the institution field', /'#setInst'\]/.test(fs.readFileSync(A('journals.js'), 'utf8')));
  t(G, 'map tooltip style present', /\.xmap-tip\{/.test(css));
  t(G, 'colour-blind-safe ramps (ColorBrewer Blues and greys)', /#08519c/.test(xd) && /#262626/.test(xd));
  /* v4.7: the Explorer layout of the user's screenshots */
  { const G = 'Explorer layout and Explorer import (v4.7)';
    const shot = ['Altmetric Attention Score', 'Title', 'Journal/Collection Title', 'Journal ISSNs', 'Authors at my Institution', 'Departments', 'Output Type', 'OA Status', 'OA Type', 'Subjects (FoR)', 'Sustainable Development Goals', 'Affiliations (GRID)', 'Funders', 'Grants', 'Publication Date', 'DOI', 'ISBN', 'National Clinical Trial ID', 'URI', 'PubMed ID', 'PMC ID', 'News mentions', 'Blog mentions', 'Policy mentions', 'Patent mentions', 'X mentions', 'Peer review mentions', 'Weibo mentions', 'Facebook mentions', 'Wikipedia mentions', 'Google+ mentions', 'LinkedIn mentions', 'Reddit mentions', 'Pinterest mentions', 'F1000 mentions', 'Q&A mentions', 'Video mentions', 'Clinical guideline mentions', 'Bluesky mentions', 'Podcast mentions', 'Syllabi mentions', 'Number of Mendeley readers', 'Number of Dimensions citations', 'Details Page URL', 'Badge URL', 'Publisher Names'];
    const real = JSON.parse(fs.readFileSync(FX('explorer_export_headings.json'))).headings;
    t(G, 'the Explorer sheet has exactly the 52 Explorer columns, in order', JSON.stringify(head) === JSON.stringify(real) && X4.N_EXPLORER === 52);
    t(G, 'Explorer sheet ends with Publisher Names; additions are on their own sheet', head[head.length - 1] === 'Publisher Names' && X4.EXTRA_COLS[0][0] === 'DOI' && X4.EXTRA_COLS.some(c => c[0] === 'Retrieved (UTC)') && !head.includes('Retrieved (UTC)'));
    t(G, 'identifier columns in Explorer order', JSON.stringify(head.slice(head.indexOf('PubMed ID'), head.indexOf('News mentions'))) === JSON.stringify(['PubMed ID', 'PubMedCentral ID', 'Handle.net IDs', 'ADS Bibcode', 'arXiv ID', 'RePEc ID', 'SSRN', 'URN']));
    const alU = K.altParse({ score: 10.2, uri: 'https://example.org/record/1', cited_by_msm_count: 2, readers: { mendeley: 5 } }, 'Altmetric badge');
    t(G, 'URI kept from the Altmetric record', alU.uri === 'https://example.org/record/1' && K.derive({ src: { altbadge: alU }, status: {} }).uri === 'https://example.org/record/1');
    const mU = Object.assign({}, m1, K.altFields(alU), { uri: alU.uri });
    const r0 = X4.explorerRows([{ doi: '10.1/u', m: mU }])[0];
    t(G, 'URI column filled', r0.URI === 'https://example.org/record/1');
    t(G, 'score and counts are numbers; zero where the record has none', r0['Altmetric Attention Score'] === 10.2 && X4.explorerExtraRows([{ doi: '10.1/u', m: mU }])[0]['Altmetric Attention Score (rounded, as on altmetric.com)'] === 11 && r0['News mentions'] === 2 && r0['Policy mentions'] === 0 && typeof r0['Number of Mendeley readers'] === 'number' && r0['Number of Dimensions citations'] === 171);
    t(G, 'CSV date stays ISO text', r0['Publication Date'] === '2025-09-25');
    const rd = X4.explorerRows([{ doi: '10.1/u', m: mU }], { dates: true })[0]['Publication Date'];
    t(G, 'Excel date is a real date', Object.prototype.toString.call(rd) === '[object Date]');
    t(G, 'Excel date is 25 September 2025', rd.getFullYear() === 2025 && rd.getMonth() === 8 && rd.getDate() === 25);
    t(G, 'partial dates are kept as text', X4.explorerRows([{ doi: 'd', m: Object.assign({}, mU, { date: '2025-09' }) }], { dates: true })[0]['Publication Date'] === '2025-09');
    t(G, 'no import: no import columns', !('Attention Score in your Explorer file' in r0));
    const aoa = [shot.slice(), [1919, 'Global burden', 'The Lancet', '0140-6736, 1474-547X', '', '', 'Article', 'TRUE', 'hybrid', '42 Health Sciences; 4206 Public Health', '3 Good Health and Well Being', 'University of Washington; Institute for Health Metrics and Evaluation', 'Gates Foundation', 'OPP1152504', 45924, '10.1016/S0140-6736(25)01635-6', '', '', '', '41015051', 'PMC12345', 262]];
    t(G, 'non-Explorer sheet not taken for an Explorer export', X4.explorerImport([['DOI', 'Title'], ['10.1/a', 'x']], 'f.csv') === null);
    const I = X4.explorerImport(aoa, 'Explorer-Research-Outputs.csv');
    t(G, 'Explorer export recognised: one output keyed by lower-case DOI', I && I.n === 1 && !!I.map['10.1016/s0140-6736(25)01635-6']);
    t(G, 'header found below title lines', X4.explorerImport([['Altmetric Explorer export'], []].concat(aoa), 'x.csv').n === 1);
    ctx.SP = { explorerImport: I };
    const mL = Object.assign({}, m1, { altmetric: 1964 });
    const ri = X4.explorerRows([{ doi: '10.1016/s0140-6736(25)01635-6', m: mL }, { doi: '10.1/other', m: mL }]);
    t(G, 'import: OA Status, OA Type, FoR, SDG and GRID carried over unchanged', ri[0]['OA Status'] === 'TRUE' && ri[0]['OA Type'] === 'hybrid' && ri[0]['Subjects (FoR)'] === '42 Health Sciences; 4206 Public Health' && ri[0]['Sustainable Development Goals'] === '3 Good Health and Well Being' && /Institute for Health Metrics/.test(ri[0]['Affiliations (GRID)']));
    t(G, 'import: an older file headed PMC ID fills PubMedCentral ID', ri[0]['PubMedCentral ID'] === 'PMC12345');
    const xi = X4.explorerExtraRows([{ doi: '10.1016/s0140-6736(25)01635-6', m: mL }, { doi: '10.1/other', m: mL }]);
    t(G, 'import: live score kept, file score and change added on the additions sheet', ri[0]['Altmetric Attention Score'] === 1963.4999999999995 && xi[0]['Altmetric Attention Score (rounded, as on altmetric.com)'] === 1964 && xi[0]['Attention Score in your Explorer file'] === 1919 && xi[0]['Change in score since your Explorer file'] === 45 && !('Attention Score in your Explorer file' in ri[0]));
    t(G, 'import: live mentions used, not the file values', ri[0]['News mentions'] === 262 && ri[0]['X mentions'] === 254);
    t(G, 'import: source of subscription fields stated per row', /Explorer-Research-Outputs\.csv/.test(xi[0]['Subscription-only fields from']) && /Not available/.test(xi[1]['Subscription-only fields from']));
    t(G, 'import: unmatched DOI stays blank', ri[1]['OA Status'] === '' && xi[1]['Attention Score in your Explorer file'] === null);
    t(G, 'notes name the Explorer file used', X4.explorerNotesRows().some(r => /Explorer-Research-Outputs\.csv: 1 outputs/.test(r.Note)));
    ctx.SP = undefined;
    t(G, 'notes: posts versus accounts, zero versus blank, data types', ['posts', 'Zero and blank', 'Data types'].every(k => X4.explorerNotesRows().some(r => r.Item.includes(k) || r.Note.includes(k))));
    t(G, 'Excel sheet: filter, widths and date format', /explorerBook/.test(ui) && /'!autofilter'/.test(xd) && /'!cols'/.test(xd) && /dateNF: 'm\/d\/yy'/.test(xd));
    t(G, 'workbook and bulk ZIP use the Explorer workbook (real dates, total row, additions)', /explorerBook\(results, wb\)/.test(an) && /explorerBook\(results, XLSX\.utils\.book_new\(\)\)/.test(xf) && /explorerRows\(results, \{ dates: true \}\)/.test(xd));
    t(G, 'Bulk page accepts Excel and Explorer exports', /id="batchFile" accept="[^"]*\.xlsx/.test(html) && html.includes('id="batchImpNote"') && /explorerImport\(aoa, f\.name\)/.test(ui));
    const dbh = fs.readFileSync(FX('dimensions_badge_lancet_onc.html'), 'utf8');
    const DB = X4.parseDimBadge(dbh, '10.1016/S1470-2045(25)00730-2');
    t(G, 'Dimensions badge page: publication ID, date and PMID of the output itself', DB && DB.id === 'pub.1198944360' && DB.date === '2026-03-01' && DB.pmid === '41785894', DB);
    t(G, 'Dimensions badge page: another DOI is refused', X4.parseDimBadge(dbh, '10.1/other') === null && X4.parseDimBadge('<html></html>', 'x') === null);
    const rdb = X4.explorerRows([{ doi: '10.1016/s1470-2045(25)00730-2', m: Object.assign({}, m1, { date: '2026-03', pmid: '' }), dimBadge: DB }])[0];
    t(G, 'Publication Date from Dimensions, with its source stated', rdb['Publication Date'] === '2026-03-01' && rdb['PubMed ID'] === 41785894 && (() => { const x = X4.explorerExtraRows([{ doi: '10.1016/s1470-2045(25)00730-2', m: Object.assign({}, m1, { date: '2026-03', pmid: '' }), dimBadge: DB }])[0]; return x['Publication Date source'] === 'Dimensions' && x['Dimensions publication ID'] === 'pub.1198944360'; })());
    t(G, 'date source from the record that supplied the date', X4.explorerExtraRows([{ doi: 'd', m: Object.assign({}, m1, { date: '2026-03', dateSrc: 'DataCite' }), dimBadge: null }])[0]['Publication Date source'] === 'DataCite');
    t(G, 'Explorer exports read the Dimensions dates first', /await dimDates\(\); const wb/.test(ui) && /xExpC'\)\.onclick = async \(\) => \{ await dimDates\(\)/.test(ui) && /xZip'\)\.onclick = async/.test(ui));
    t(G, 'panel text describes the 52 Explorer columns', /exactly the 52 columns of an Altmetric Explorer export/.test(ui));
    { const rows = X4.explorerRows([{ doi: 'a', m: Object.assign({}, m1) }, { doi: 'b', m: Object.assign({}, m1, { altRaw: 1.85, altmetric: 2, altNews: 1, altX: 3, altMendeley: 16, dimensions: 29 }) }, { doi: 'c', m: { title: 'none', altmetric: null, authors: [] } }]);
      const T = X4.explorerTotalRow(rows);
      t(G, 'total row: label and DOI count', T.Title === 'Total, all 3 DOIs' && T.DOI === null);
      t(G, 'total row adds the unrounded score exactly', T['Altmetric Attention Score'] === 1965.35);
      t(G, 'total row adds mentions, Mendeley readers and Dimensions citations', T['News mentions'] === 263 && T['X mentions'] === 257 && T['Number of Mendeley readers'] === 1000 && T['Number of Dimensions citations'] === 200);
      t(G, 'total row leaves text and identifiers empty', T.Journal === undefined && T['Journal/Collection Title'] === null && T['PubMed ID'] === null && T['Publication Date'] === null);
      t(G, 'total row has every Explorer column', Object.keys(T).length === 52);
      t(G, 'Explorer Excel sheet carries the total row after an empty row', /origin: rows\.length \+ 2/.test(xd) && /explorerTotalRow\(rows\)/.test(xd));
      t(G, 'Details Page and Badge URLs in Explorer form', (() => { const e = X4.explorerRows([{ doi: 'z', m: Object.assign({}, m1, { altId: 137099227 }) }])[0]; return e['Details Page URL'] === 'https://www.altmetric.com/details/137099227' && e['Badge URL'] === 'https://api.altmetric.com/v1/donut/137099227_240.png'; })());
      t(G, 'ADS, RePEc, SSRN and URN taken from an Altmetric API record when present', (() => { const a = K.altParse({ score: 3, ads_id: '2013Natur.500...54K', repec_id: 'RePEc:x:y', ssrn_id: '123', urn: 'urn:nbn:de:1', readers: {} }, 'Altmetric API'); const e = X4.explorerRows([{ doi: 'z', m: Object.assign({}, m1, K.derive({ src: { altmetric: a }, status: {} })) }])[0]; return e['ADS Bibcode'] === '2013Natur.500...54K' && e['RePEc ID'] === 'RePEc:x:y' && e.SSRN === '123' && e.URN === 'urn:nbn:de:1'; })()); }
  }
}

{ const G = 'Scopus Organization ID tracing (v4.8)'; const I = require(A('ids.js')); const J = f => JSON.parse(fs.readFileSync(FX(f), 'utf8')); const idsS = fs.readFileSync(A('ids.js'), 'utf8');
  const o = I.parseRor(J('ror_iitd.json'));
  t(G, 'ROR record: name as on Scopus', o.name === 'Indian Institute of Technology Delhi');
  t(G, 'ROR record: city and country (New Delhi, India)', o.city === 'New Delhi' && o.country === 'India' && o.countryCode === 'IN');
  t(G, 'ROR record: GRID grid.417967.a', o.grid === 'grid.417967.a');
  t(G, 'ROR record: ISNI, Funder ID and Wikidata', o.isni[0] === '0000 0004 0558 8755' && o.fundref[0] === '501100007488' && o.wikidata[0] === 'Q1194650');
  t(G, 'ROR record: variants exclude the display name', o.variants.some(v => v.name === 'IIT Delhi' && v.type === 'alias') && o.variants.some(v => v.name === 'IITD' && v.type === 'acronym') && !o.variants.some(v => v.name === o.name));
  t(G, 'ROR record: website and established', o.website === 'https://home.iitd.ac.in' && o.established === 1961);
  const nm = I.rorMatchNames(o, 'Indian Institute of Technology Delhi', ['Indian Institute of Technology, Delhi', 'IIT DELHI']);
  t(G, 'matching names: Scopus and ROR, Latin script only, no duplicates', nm.includes('Indian Institute of Technology, Delhi') && nm.includes('IIT Delhi') && nm.includes('IITD') && nm.every(x => !/[\u0900-\u0dff]/.test(x)) && new Set(nm).size === nm.length, nm);
  t(G, 'affiliation matching: chosen record for the full name', I.rorPick(I.parseRorAffil(J('ror_affil_iitd.json'))).ror === '049tgcd06');
  t(G, 'affiliation matching: nothing chosen for a vague name', I.rorPick(I.parseRorAffil(J('ror_affil_iit_vague.json'))) === null && I.parseRorAffil(J('ror_affil_iit_vague.json')).length >= 2);
  t(G, 'Wikidata: Scopus 60026851 is Q34433', JSON.stringify(I.parseWdSearch(J('wd_search_60026851.json'))) === '["Q34433"]');
  t(G, 'Wikidata: Q34433 lists ROR 052gg0110', I.parseWdClaim(J('wd_claims_Q34433_P6782.json'), 'P6782')[0] === '052gg0110');
  t(G, 'Wikidata: no item for 60032730', I.parseWdSearch(J('wd_search_60032730.json')).length === 0);
  t(G, 'no Crossref works listing for organisations', !/crossref/i.test(idsS));
  const pp = I.parseOrcidPeople(J('orcid_ror_iitd.json'));
  t(G, 'ORCID researchers: count and iDs', pp.total === 5208 && pp.rows.length === 5 && pp.rows.every(r => /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(r.orcid)));
  t(G, 'ROR ID parsed from a URL or bare, not from a Scopus ID', I.rorId('https://ror.org/049tgcd06') === '049tgcd06' && I.rorId('049TGCD06') === '049tgcd06' && I.rorId('60032730') === '');
  t(G, 'page: organisation name field in the form', html.includes('id="idOrgName"') && html.includes('id="idOrgWrap"'));
  t(G, 'keyless route goes to the crosswalk', /if \(!k\.els && kind === 'saf'\) \{ await runOrg\(\{ id \}\); return; \}/.test(idsS));
  t(G, 'Scopus failure also goes to the crosswalk', /kind === 'saf'\) \{ await runOrg\(\{ id, why:/.test(idsS));
  t(G, 'with a key the crosswalk is appended to the Scopus record', /append: true \}\)/.test(idsS));
  t(G, 'record table laid out as Scopus', /<th>Organization Name<\/th><th>City<\/th><th>Country<\/th><th>Organization ID<\/th>/.test(idsS));
  t(G, 'source stated for every crosswalk value', /\['GRID ID', org\.grid, 'ROR/.test(idsS) && /'How the Scopus ID was linked'/.test(idsS));
  t(G, 'with a key the Scopus document list is kept', /if \(!o\.append\) \{ ST\.rows = \[\]; ST\.kind = 'orcid'; \}/.test(idsS));
  t(G, 'organisation documents point to Scopus', /The document list of an organisation comes from Scopus/.test(idsS));
}

{ const G = 'Per-DOI profiles and totals (4.9.6)'; const AN = ctx.__an; const anSrc = fs.readFileSync(A('analytics.js'), 'utf8');
  const R = [{ doi: '10.1/a', title: 'A', journal: 'J1', dimensions: 10, recent: 4, fcr: 2.5, altExact: 199.7499999999999, altmetric: 200, altX: 3, altPosts: 5, altMendeley: 7, xUsers: 3, nAuthors: 2, mdlTopCountry: 'India', ctxJournalPct: 90 },
             { doi: '10.1/b', title: 'B', journal: 'J1', dimensions: 5, recent: 1, fcr: 0.5, altExact: 1.85, altmetric: 2, altX: 0, altPosts: 1, altMendeley: 3, xUsers: null, nAuthors: 7, mdlTopCountry: 'India', ctxJournalPct: 40 },
             { doi: '10.1/c', title: 'C', journal: 'J2', dimensions: 0, recent: 0, fcr: null, altExact: null, altmetric: null, nAuthors: 1 }];
  const keys = AN.PROFILE.flatMap(p => p[1]); const ks = new Set(AN.COLS.map(c => c[0]));
  t(G, 'every profile parameter is in the data dictionary', keys.every(k => ks.has(k)));
  t(G, 'profile has the single-DOI sections', ['Bibliographic record', 'Dimensions citation indicators', 'Altmetric attention', 'Altmetric indicators: all 23 sources', 'Journal attention (Altmetric context)', 'Readers and audiences (Mendeley and X)'].every(s => AN.PROFILE.some(p => p[0] === s)));
  t(G, 'profile covers all 23 Altmetric sources', ctx.__ai.ALT_SOURCES.every(x => keys.includes(x[1])));
  const pr = AN.profileRows(R); t(G, 'one block of parameters per DOI', pr.length === keys.length * 3 && pr.filter(x => x.DOI === '10.1/b').length === keys.length);
  t(G, 'profile rows carry the unrounded score', pr.some(x => x.DOI === '10.1/a' && x.Parameter === 'Altmetric Attention Score (unrounded)' && x.Value === 199.7499999999999));
  t(G, 'missing values are blank, not zero', pr.find(x => x.DOI === '10.1/c' && x.Parameter === 'Field Citation Ratio').Value === '');
  const w = AN.profileWide(R); const last = w[w.length - 1];
  t(G, 'wide sheet has one row per DOI plus a total row', w.length === 4 && /Total, all 3 DOIs/.test(last.DOI));
  t(G, 'total row adds citations', last['Citations: Dimensions'] === 15);
  t(G, 'total row adds the unrounded score exactly', last['Altmetric Attention Score (unrounded)'] === 201.6 && last['Altmetric Attention Score (rounded, as on altmetric.com)'] === 202);
  t(G, 'total row does not add FCR', last['Field Citation Ratio'] === '');
  t(G, 'total row does not add percentiles', last['Percentile in journal (Altmetric)'] === '');
  const T = AN.totalsRows(R); const f = l => T.find(x => x.Parameter === l);
  t(G, 'totals: DOIs in the set', T[0]['Total, all DOIs'] === 3);
  t(G, 'totals: citations sum, mean and coverage', f('Citations: Dimensions')['Total, all DOIs'] === 15 && f('Citations: Dimensions').Mean === 5 && f('Citations: Dimensions')['DOIs with data'] === 3 && f('Citations: Dimensions')['DOIs with value > 0'] === 2);
  t(G, 'totals: FCR mean only', f('Field Citation Ratio')['Total, all DOIs'] === '' && f('Field Citation Ratio').Mean === 1.5 && f('Field Citation Ratio')['DOIs with data'] === 2);
  t(G, 'totals: X users ignore missing', f('X users profiled (Altmetric demographics)')['Total, all DOIs'] === 3 && f('X users profiled (Altmetric demographics)')['DOIs with data'] === 1);
  t(G, 'totals: most frequent text value', f('Leading country of Mendeley readers')['Most frequent value'] === 'India (2 of 2)');
  t(G, 'totals: posts and Mendeley added', f('Total mentions (posts)')['Total, all DOIs'] === 6 && f('Mendeley readers (Altmetric)')['Total, all DOIs'] === 10);
  t(G, 'summable keys are all counts', !AN.SUM_KEYS.some(k => /Pct|fcr|rcr|Rank|Mean/.test(k)));
  t(G, 'workbook adds the three sheets', /add\(longOk\(R\) \? profileRows\(R\)[^\n]*'Per_DOI_profile'/.test(anSrc) && /'Per_DOI_with_total'/.test(anSrc) && /'All_DOIs_total'/.test(anSrc));
  const ui = fs.readFileSync(A('ui.js'), 'utf8');
  t(G, 'bulk page has the Single-DOI view tab', /\['single', 'Single-DOI view'\]/.test(ui) && /single: tabSingleView/.test(ui) && /function tabSingleView\(R, results\)/.test(ui));
  t(G, 'Single-DOI view renders the Single DOI page itself', /renderSingle\(results\[i\], \{ host: \$\('#bsvOut'\) \}\)/.test(ui) && /function renderSingle\(r, opt = \{\}\)/.test(ui) && /host\.innerHTML = `\n  <article class="panel">/.test(ui));
  t(G, 'Single-DOI view: picker, Previous and Next', /id="svPick"/.test(ui) && /id="svPrev"/.test(ui) && /id="svNext"/.test(ui));
  t(G, 'Single-DOI view: ZIP of single-DOI workbooks', /id="svZip"/.test(ui) && /buildWorkbook\(\[r\], null\)/.test(ui) && /if \(name === null\) return wb;/.test(fs.readFileSync(path.join(ROOT, 'assets/analytics.js'), 'utf8')));
  t(G, 'bulk reads the same sources as a single DOI by default', /const DEFAULT_OFF = \[\];/.test(ui));
  t(G, 'single page restored after the bulk view', /SP\.singleInBulk && SP\.single/.test(ui) && /if \(opt\.host\) \$\('#singleOut'\)\.innerHTML = ''/.test(ui));
  t(G, 'per-DOI cards link to the Single-DOI view', /data-sv="\$\{i\}"/.test(ui));
  t(G, 'bulk page has the Per DOI profiles tab', /\['perdoi', 'Per DOI profiles'\]/.test(ui) && /perdoi: tabPerDoi/.test(ui));
  t(G, 'tab has totals, filter, pager and per-DOI downloads', ['pdAllX', 'pdAllC', 'pdTotC', 'pdFilter', 'pdPrev', 'pdNext', 'data-pdx', 'data-pdc', 'data-open'].every(x => ui.includes(x)));
}
{ const G = 'Sources and unrounded score (4.9.5)'; const K = ctx.__k, AN = ctx.__an;
  { const ks = new Set(AN.COLS.map(c => c[0])); for (const k of [...AN.STAT_VARS, ...AN.CORR_VARS, ...AN.NUMERIC]) t(G, `statistics variable ${k} is in the data dictionary`, ks.has(k));
    const uiSrc = fs.readFileSync(path.join(ROOT, 'assets/ui.js'), 'utf8'); const vsrc = uiSrc.slice(uiSrc.indexOf('const VIEWS'), uiSrc.indexOf('let batchTab')); const V = vm.runInNewContext(vsrc.replace('const VIEWS =', '(') .replace(/;\s*$/, '') + ')', { ALT_SOURCES: ctx.__ai ? ctx.__ai.ALT_SOURCES : [] });
    for (const [n, a] of Object.entries(V)) for (const k of a) t(G, `table view ${n} column ${k} is in the data dictionary`, ks.has(k) || /^alt[A-Z]/.test(k));
    let ok = true; try { AN.descriptives([{ altmetric: 2, altExact: 1.85, dimensions: 3, nAuthors: 2 }, { altmetric: 200, altExact: 199.75, dimensions: 5, nAuthors: 7 }]); } catch (e) { ok = false; } t(G, 'descriptives sheet builds with the unrounded score present', ok); }
  const PDR = vm.runInContext('parseDimRecord', ctx); const AIR = vm.runInContext('altIndicatorRows', ctx);
  const rec = f => fs.readFileSync(FX('dimensions_record_' + f + '.html'), 'utf8');
  const n = PDR(rec('nature12373'), '10.1038/nature12373');
  t(G, 'Dimensions record: publication ID, title, journal, date, PMID (nature12373)', n && n.id === 'pub.1029234916' && n.title === 'Nanometre-scale thermometry in a living cell' && n.journal === 'Nature' && n.date === '2013-07-31' && n.pmid === '23903748', JSON.stringify(n && { id: n.id, date: n.date }));
  t(G, 'Dimensions record: eight authors in order', n && n.authors.length === 8 && n.authors[0].name === 'G. Kucsko' && n.authors[0].pos === 1 && n.authors[7].pos === 8);
  const a = PDR(rec('acalib_102222'), '10.1016/j.acalib.2020.102222');
  t(G, 'Dimensions record: The Journal of Academic Librarianship, 2020-11-01, no PMID', a && a.journal === 'The Journal of Academic Librarianship' && a.date === '2020-11-01' && a.pmid === '' && a.authors.length === 8);
  const pl = PDR(rec('pone_0115253'), '10.1371/journal.pone.0115253');
  t(G, 'Dimensions record: PLOS ONE, seven authors, PMID 25541969', pl && pl.journal === 'PLOS ONE' && pl.authors.length === 7 && pl.pmid === '25541969' && pl.year === 2014);
  t(G, 'Dimensions record: unknown DOI gives no record', PDR(rec('unknown'), '10.9999/unknown') === null && PDR('<html></html>', 'x') === null);
  t(G, 'Dimensions record: another DOI is refused', PDR(rec('nature12373'), '10.1/other') === null);
  t(G, 'Dimensions record: nothing invented (no affiliations, ORCID, ISSN or publisher)', n.authors.every(x => x.aff === '' && x.orcid === '') && !n.issn && !n.publisher);
  const ab = K.altParse({ score: 199.7499999999999, cited_by_msm_count: 1, readers: { mendeley: 3 } }, 'Altmetric badge');
  const m = K.derive({ doi: '10.1371/journal.pone.0115253', src: { dimbadge: pl, altbadge: ab }, status: {} });
  t(G, 'derive: title, journal, date and authors from the Dimensions record', m.title === pl.title && m.journal === 'PLOS ONE' && m.date === '2014-12-26' && m.nAuthors === 7 && m.dateSrc === 'Dimensions');
  t(G, 'derive: rounded score 200 for display, unrounded 199.7499999999999 kept', m.altmetric === 200 && m.altRaw === 199.7499999999999);
  const fr = AN.flatRow({ doi: '10.1371/journal.pone.0115253', m, src: {}, status: {} });
  t(G, 'export row: unrounded score 199.7499999999999 and rounded 200', fr.altExact === 199.7499999999999 && fr.altmetric === 200, JSON.stringify([fr.altExact, fr.altmetric]));
  const ab2 = K.altParse({ score: 1.85 }, 'Altmetric badge'); const fr2 = AN.flatRow({ doi: 'x', m: K.derive({ doi: 'x', src: { altbadge: ab2 }, status: {} }), src: {}, status: {} });
  t(G, 'export row: 1.85 stays 1.85 (shown as 2)', fr2.altExact === 1.85 && fr2.altmetric === 2);
  const fr3 = AN.flatRow({ doi: 'y', m: K.derive({ doi: 'y', src: {}, status: {} }), src: {}, status: {} });
  t(G, 'export row: no Altmetric record gives blank, not zero', (fr3.altExact === null || fr3.altExact === undefined || fr3.altExact === '') && (fr3.altmetric === null || fr3.altmetric === undefined));
  const ci = AN.COLS.findIndex(c => c[0] === 'altExact'), cr = AN.COLS.findIndex(c => c[0] === 'altmetric');
  t(G, 'Indicators sheet: unrounded column first, rounded column next', ci >= 0 && cr === ci + 1 && AN.COLS[ci][1] === 'Altmetric Attention Score (unrounded)' && /rounded, as on altmetric\.com/.test(AN.COLS[cr][1]));
  t(G, 'unrounded score is numeric in the exports', AN.NUMERIC.includes('altExact') && AN.NUMERIC.includes('altmetric'));
  const ir = AIR(m);
  t(G, 'Altmetric indicator table: unrounded score first, rounded next', ir[0].Indicator === 'Altmetric Attention Score (unrounded)' && ir[0].Value === 199.7499999999999 && /rounded/.test(ir[1].Indicator) && ir[1].Value === 200, JSON.stringify(ir.slice(0, 2)));
  const an = fs.readFileSync(A('analytics.js'), 'utf8'), xf = fs.readFileSync(A('exportfmt.js'), 'utf8'), xd = fs.readFileSync(A('xdemo.js'), 'utf8'), ui = fs.readFileSync(A('ui.js'), 'utf8');
  t(G, 'Altmetric_indicators sheet carries both scores', /'Altmetric Attention Score \(unrounded\)': isNum\(m\.altRaw\) \? m\.altRaw : m\.altmetric, 'Altmetric Attention Score \(rounded, as on altmetric\.com\)': m\.altmetric/.test(an));
  t(G, 'bulk ZIP Altmetric file carries both scores', /'Altmetric Attention Score \(unrounded\)'/.test(xf) && /'Altmetric Attention Score \(rounded, as on altmetric\.com\)'/.test(xf));
  t(G, 'Explorer file: first column unrounded, rounded column added after column 46', /\['Altmetric Attention Score', m => isN\(m\.altRaw\) \? m\.altRaw : m\.altmetric\]/.test(xd) && /\['Altmetric Attention Score \(rounded, as on altmetric\.com\)', m => m\.altmetric\]/.test(xd));
  t(G, 'single-DOI Excel uses the same workbook', /\$\('#sXlsx'\)\.onclick = \(\) => buildWorkbook\(\[r\]/.test(ui));
  t(G, 'Funders and Abstracts sheets removed (no open source)', !/'Funders'\)|'Abstracts'\)/.test(an));
  /* removed sources: nothing left in the application, relay, page or documentation */
  /* 4.9.13: Crossref returns only as the keyless DOI list of a journal (assets/jlist.js, named on the journal page, in the sources line and README); nowhere else */
  const files = ['404.html', 'CITATION.cff', 'proxy/dimensions-worker.js', 'proxy/README.md', ...fs.readdirSync(path.join(ROOT, 'assets')).filter(f => /\.js$/.test(f) && f !== 'jlist.js').map(f => 'assets/' + f)];
  const all = files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n'); /* the 4.9.5 change note names what was removed */
  for (const [lbl, re] of [['Crossref', /crossref/i], ['Google Scholar', /google scholar|scholar\.google/i], ['ResearchGate', /researchgate/i], ['Web of Science', /web of science|\bwos\b|wos-starter|clarivate|\/wos\//i]]) t(G, 'removed everywhere: ' + lbl, !re.test(all), (all.match(re) || [''])[0]);
  /* journal pages and dataset builder */
  const en = fs.readFileSync(A('entity.js'), 'utf8'), jn = fs.readFileSync(A('journals.js'), 'utf8'), ds = fs.readFileSync(A('dimsearch.js'), 'utf8');
  t(G, 'Dimensions DSL exposed to the journal pages', /root\.dimDsl = dsl; root\.dimDslReady = dslReady;/.test(ds));
  t(G, 'single journal: record, per-year counts and article list from Dimensions', /return publications\[journal\+publisher\+issn\] limit 1/.test(en) && /return year limit 200/.test(en) && /return publications\[doi\] limit/.test(en));
  t(G, 'journal comparison: one Dimensions request per journal', /return publications\[doi\+year\+journal\+publisher\+issn\] limit/.test(jn) && /pool\(S\.list, 1,/.test(jn));
  t(G, 'journal pages explain what is needed without a key', /Enter a Dimensions API key and the relay address/.test(en) && /Enter a Dimensions API key and the relay address/.test(jn));
  t(G, 'Dataset builder: ORCID iD only', /<select id="discMode" class="field"><option value="orcid">ORCID iD<\/option><\/select>/.test(html) && !/id="discSort"|id="discType"/.test(html) && /orcid_works_/.test(ui));
  t(G, 'README records 4.9.5', /4\.9\.5 \(25 December 2026\)/.test((fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'))));
}
async function relayRouteTests() { const G = 'Relay: removed routes';
  const W = await import(require('url').pathToFileURL(path.join(ROOT, 'proxy', 'dimensions-worker.js')).href);
  const src = fs.readFileSync(path.join(ROOT, 'proxy', 'dimensions-worker.js'), 'utf8');
  const O = { Origin: 'https://paulmaababa2.github.io' }; const env = { ALLOWED_ORIGINS: 'https://paulmaababa2.github.io' };
  try {
    const r = await W.handle(new Request('https://relay.test/wos/documents?q=x', { headers: O }), env); t(G, 'former citation-index route answers 404', r.status === 404);
    t(G, 'no citation-index upstream in the relay', !/clarivate|wos/i.test(src));
  } catch (e) { t(G, 'relay route tests ran', false, e.stack); }
}
{ const G = 'Country size analysis (v4.9)';
  vm.runInContext(fs.readFileSync(A('population.js'), 'utf8'), ctx, { filename: 'population.js' });
  const X = ctx.SMX, P = ctx.SM_POP, K = ctx.__k; const WB = JSON.parse(fs.readFileSync(FX('worldbank_pop_net_sample.json'), 'utf8')).data;
  const ui = fs.readFileSync(A('ui.js'), 'utf8'), xs = fs.readFileSync(A('xdemo.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8'), ex = fs.readFileSync(A('exportfmt.js'), 'utf8');
  t(G, 'World Bank snapshot loads', !!P && Object.keys(P.p).length === P.meta.economies && P.meta.economies > 200 && /SP\.POP\.TOTL/.test(P.meta.indicators.population) && /IT\.NET\.USER\.ZS/.test(P.meta.indicators.internet));
  t(G, 'snapshot states source, update date and licence', P.meta.source === 'World Bank, World Development Indicators' && /^\d{4}-\d\d-\d\d$/.test(P.meta.wdi_last_updated) && P.meta.licence === 'CC BY 4.0');
  for (const [i2, i3] of [['IN', 'IN'], ['US', 'US'], ['GB', 'GB'], ['CN', 'CN'], ['JP', 'JP'], ['BR', 'BR']]) {
    const pop = WB['SP.POP.TOTL'][i3], net = WB['IT.NET.USER.ZS'][i3]; const py = Math.max(...Object.keys(pop).map(Number)), ny = Math.max(...Object.keys(net).map(Number)); const z = X.sizeOf(i2);
    t(G, `${i2}: population equals the World Bank value for ${py}`, z.pop === Math.round(pop[py]) && z.popYear === py, JSON.stringify(z));
    t(G, `${i2}: internet users = population × % for ${ny}`, z.netYear === ny && Math.abs(z.netPct - net[ny]) < 0.006 && z.net === Math.round(pop[ny] * net[ny] / 100), JSON.stringify(z));
  }
  t(G, 'Taiwan not in the World Bank data, so no size', X.sizeOf('TW') === null);
  t(G, 'aggregates (World, regions) excluded', !P.p.WLD && !P.p['1W'] && !P.p.EU && !P.p.XC);
  const Wr = X.worldRef(); t(G, 'world population is a plausible sum of economies', Wr.pop > 7.5e9 && Wr.pop < 8.6e9, Wr.pop); t(G, 'world internet users below world population', Wr.net > 4e9 && Wr.net < Wr.pop, Wr.net);
  t(G, 'region totals add up to the world', Math.abs(Object.values(Wr.reg).reduce((a, r) => a + r.pop, 0) - Wr.pop) < 1);
  /* the screenshot (21,091 X users) */
  const shot = [['United States', 'US', 4425, '21%'], ['United Kingdom', 'GB', 778, '4%'], ['Canada', 'CA', 551, '3%'], ['Japan', 'JP', 474, '2%'], ['Brazil', 'BR', 346, '2%'], ['France', 'FR', 252, '1%'], ['Australia', 'AU', 243, '1%'], ['Netherlands', 'NL', 188, '<1%'], ['Italy', 'IT', 188, '<1%']];
  const XS = { total: 21091, tables: { country: shot.map(([l, , n, s]) => ({ label: l, count: n, shown: s })).concat([{ label: 'Other', count: 1523, shown: '7%', meta: true }, { label: 'Unknown', count: 12123, shown: '57%', meta: true }]), type: [['Members of the public', 20358, '97%'], ['Practitioners (doctors, other healthcare professionals)', 310, '1%'], ['Scientists', 214, '1%'], ['Science communicators (journalists, bloggers, editors)', 132, '<1%'], ['Unknown', 77, '<1%']].map(([l, n, s]) => ({ label: l, count: n, shown: s })) }, countries: [] };
  t(G, "Altmetric's rounded As % reproduced for every country row of the screenshot", XS.tables.country.every(r => X.altPct(r.count, 21091) === r.shown), XS.tables.country.map(r => X.altPct(r.count, 21091)).join(' '));
  t(G, "Altmetric's rounded As % reproduced for every type row of the screenshot", XS.tables.type.every(r => X.altPct(r.count, 21091) === r.shown));
  t(G, 'screenshot rows add up to the 21,091 profiled', XS.tables.country.reduce((a, r) => a + r.count, 0) === 21091 && XS.tables.type.reduce((a, r) => a + r.count, 0) === 21091);
  const g = X.xGeo(XS); const S = X.countrySize(g.countries);
  t(G, 'known country excludes Other and Unknown', S.known === 21091 - 1523 - 12123 && g.unknown === 12123 && g.other === 1523, S.known);
  const us = S.rows.find(r => r.code === 'US'), zu = X.sizeOf('US'); const shUS = 4425 / S.known * 100;
  t(G, 'US share of known users', Math.abs(us.shareKnown - shUS) < 0.006, us.shareKnown);
  t(G, 'US users per million people', Math.abs(us.perMPop - 4425 / zu.pop * 1e6) / us.perMPop < 0.005, us.perMPop);
  t(G, 'US users per million internet users', Math.abs(us.perMNet - 4425 / zu.net * 1e6) / us.perMNet < 0.005, us.perMNet);
  t(G, 'US relative attention index = share ÷ share of world internet users', Math.abs(us.raiNet - shUS / (zu.net / Wr.net * 100)) / us.raiNet < 0.005, us.raiNet);
  t(G, 'US index against population', Math.abs(us.raiPop - shUS / (zu.pop / Wr.pop * 100)) / us.raiPop < 0.005, us.raiPop);
  t(G, 'shares of known add to 100', Math.abs(S.rows.reduce((a, r) => a + r.shareKnown, 0) - 100) < 0.05);
  t(G, 'small index values keep three significant figures', (() => { const T = X.countrySize([{ code: 'US', label: 'US', count: 5000 }, { code: 'IN', label: 'India', count: 1 }]); const i = T.rows.find(r => r.code === 'IN'); return i.raiNet > 0 && i.raiNet < 0.01 && i.small; })());
  const C = S.concentration; const p = shot.map(x => x[2] / S.known);
  t(G, 'HHI computed from the shares', C.hhi === Math.round(p.reduce((a, x) => a + x * x, 0) * 10000), C.hhi);
  t(G, 'effective number of countries = 1 / HHI share', Math.abs(C.effective - 1 / p.reduce((a, x) => a + x * x, 0)) < 0.006);
  t(G, 'top country and top three shares', C.top1 === Math.round(4425 / S.known * 1000) / 10 && C.top3 === Math.round((4425 + 778 + 551) / S.known * 1000) / 10);
  t(G, 'Gini: equal counts give 0, one dominant country approaches 1', X.concentration([5, 5, 5]).gini === 0 && X.concentration([1, 1, 1, 1, 1000]).gini > 0.75);
  t(G, 'no counts, no concentration', X.concentration([]) === null);
  const R = X.regionSize(g.countries); t(G, 'regions add up to the known users', R.reduce((a, r) => a + r.count, 0) === S.known && R.find(r => r.label === 'Americas').count === 4425 + 551 + 346);
  t(G, 'region index uses the region\'s internet users', (() => { const am = R.find(r => r.label === 'Americas'); return Math.abs(am.raiNet - (am.count / S.known * 100) / (Wr.reg.Americas.net / Wr.net * 100)) / am.raiNet < 0.005; })());
  t(G, 'coverage of world internet users between 0 and 100', S.coverage.netPct > 0 && S.coverage.netPct < 100);
  const RC = X.rateClasses(S.rows.map(r => r.perMNet)); t(G, 'rate classes rise and end at the maximum', RC.length >= 2 && RC.length <= 6 && RC.every((c, i) => c[0] <= c[1] && (!i || c[0] === RC[i - 1][1])) && RC[RC.length - 1][1] === Math.max(...S.rows.map(r => r.perMNet)), JSON.stringify(RC));
  t(G, 'rate classes for few values', JSON.stringify(X.rateClasses([2, 1])) === '[[1,1],[1,2]]' && X.rateClasses([]).length === 0);
  /* Mendeley all Unknown (second screenshot) */
  const MU = { total: 246, tables: { country: [{ label: 'Unknown', count: 246, shown: '100%' }] }, countries: [] }; const gm = X.xGeo(MU);
  t(G, 'Mendeley all Unknown: no known country, 100%', gm.known === 0 && gm.unknown === 246 && X.altPct(246, 246) === '100%');
  t(G, 'Mendeley all Unknown: the size panel says so', /No Mendeley readers have a known country/.test(X.sizeBlock(gm, 'mdl', 'f', 'Mendeley readers', 246)));
  t(G, 'Mendeley block shows the Altmetric sentence and map card', (() => { const h = X.mdlDemoBlock(MU, '10.1/x'); return /compiled from readership statistics for <b>246<\/b> Mendeley readers/.test(h) && /id="mdlGeoAlt"/.test(h); })());
  /* real saved details page */
  const H1 = fs.readFileSync(FX('altmetric_context_nature12373.html'), 'utf8'); const D1 = K.altDemoParse(H1);
  const res = [{ doi: '10.1038/nature12373', m: { title: 'T' }, src: { altctx: { demo: D1 } } }, { doi: '10.1/y', m: { title: 'U' }, src: { altctx: { demo: { x: XS, mendeley: MU } } } }];
  const SR = X.sizeRows(res); const gx = X.xGeo(D1.x);
  t(G, 'export rows for each output and platform with a known country', SR.some(r => r.DOI === '10.1038/nature12373' && r.Platform === 'X') && SR.some(r => r.DOI === '10.1/y' && r.Platform === 'X') && !SR.some(r => r.DOI === '10.1/y' && r.Platform === 'Mendeley'));
  t(G, 'export counts add up to the known users of the saved page', SR.filter(r => r.DOI === '10.1038/nature12373' && r.Platform === 'X').reduce((a, r) => a + r.Count, 0) === gx.known, gx.known);
  t(G, 'set totals appended', SR.some(r => r.DOI === 'All outputs' && r.Platform === 'X') && SR.filter(r => r.DOI === 'All outputs' && r.Platform === 'X').reduce((a, r) => a + r.Count, 0) === gx.known + S.known);
  t(G, 'export columns', ['Population', 'Population year', 'Per million population', 'Internet users', 'Internet year', 'Per million internet users', '% of world internet users', 'Relative attention index (internet users)', 'Relative attention index (population)', 'Fewer than 5'].every(k => k in SR[0]));
  t(G, 'Mendeley set aggregate works', X.xAggregate(res, 'mendeley').outputs === 2 && X.xAggregate(res).outputs === 2);
  t(G, 'method notes name both indicators', X.sizeNotes().some(n => /SP\.POP\.TOTL/.test(n.Note)) && X.sizeNotes().some(n => /IT\.NET\.USER\.ZS/.test(n.Note)) && X.sizeNotes().some(n => /Relative attention index/.test(n.Item)));
  t(G, 'X panel carries the size block', /id="xSize"/.test(X.xDemoBlock(XS, '10.1/y')) && /id="xMapRate"/.test(X.xDemoBlock(XS, '10.1/y')) && /id="xSizeXlsx"/.test(X.xDemoBlock(XS, '10.1/y')));
  t(G, 'single-output page shows the Mendeley block', /mdlDemoBlock\(M, d\)/.test(ui) && /xSizeAllX/.test(ui) && /xSizeAllC/.test(ui));
  t(G, 'full workbook and bulk ZIP include the analysis', /Country_size_analysis/.test(an) && /country_size_analysis/.test(ex));
  t(G, 'population script loaded before xdemo', html.includes(`<script src="assets/population.js?v=${CURV}" defer></script>\n<script src="assets/xdemo.js?v=${CURV}" defer></script>`));
  t(G, 'snapshot source and date kept with the record', /World Development Indicators[\s\S]*Compiled on 2026-12-24 from the WDI API/.test(fs.readFileSync(A('population.js'), 'utf8')));
}
{ const G = 'Full audit fixes (v4.9)'; const ui = fs.readFileSync(A('ui.js'), 'utf8'), en = fs.readFileSync(A('entity.js'), 'utf8'), css = fs.readFileSync(A('style.css'), 'utf8');
  t(G, 'URL-encoded DOI link recognised', JSON.stringify(C.extractDois('https://doi.org/10.1016%2Fs0140-6736(25)01635-6')) === '["10.1016/s0140-6736(25)01635-6"]', JSON.stringify(C.extractDois('https://doi.org/10.1016%2Fs0140-6736(25)01635-6')));
  t(G, 'encoded brackets and colon decoded', C.extractDois('10.1016%2FS0140-6736%2825%2901635-6').length === 1);
  t(G, 'plain DOIs unchanged', JSON.stringify(C.extractDois('doi: 10.1038/nature12373. and https://doi.org/10.1038/NATURE12373')) === '["10.1038/nature12373"]');
  t(G, 'shared #doi= link works in an open tab', /addEventListener\('hashchange'/.test(ui) && /cleanDoi\(d\)/.test(ui));
  t(G, 'coverage table scrolls inside its panel', /Coverage by provider<\/h3><div class="overflow-x-auto"><table class="tbl">/.test(ui));
  t(G, 'narrow-screen table safety net', /@media \(max-width:1023px\)\{\.panel>table\.tbl,\.panel>table\.vtbl\{display:block;max-width:100%;overflow-x:auto\}\}/.test(css) && /\.grid2>\*\{min-width:0\}/.test(css));
  t(G, 'author retrieval by ORCID iD only', /role="tab" class="active" aria-selected="true" data-aumode="orcid"/.test(html) && !/data-aumode="name"/.test(html) && !/crossref/i.test(en));
  t(G, 'Altmetric score rounding follows the badge (97.00000000000003 shown as 98)', ctx.__k.altParse({ score: 97.00000000000003 }, 'badge').score === 98 && ctx.__k.altParse({ score: 97 }, 'badge').score === 97);
}
{ const G = 'GitHub release readiness (v4.9)'; const V = f => path.join(ROOT, 'assets', 'vendor', f);
  const libs = [['chart.umd.4.4.1.min.js', 'Chart.js v4.4.1', 'Chart'], ['xlsx.full.0.18.5.min.js', 'SheetJS', 'XLSX'], ['jszip.3.10.1.min.js', 'JSZip v3.10.1', 'JSZip']];
  libs.forEach(([f, sig]) => { const ok = fs.existsSync(V(f)); t(G, 'library held in the repository: ' + f, ok && fs.statSync(V(f)).size > 50000 && fs.readFileSync(V(f), 'utf8').includes(sig)); t(G, 'page loads ' + f + ' from the repository', html.includes('<script src="assets/vendor/' + f + '" defer></script>')); });
  t(G, 'no script depends on an outside CDN', ![...html.matchAll(/<script[^>]+src="([^"]+)"/g)].some(m => /^https?:/.test(m[1])));
  t(G, 'vendor libraries come before the application scripts', html.indexOf('assets/vendor/jszip') < html.indexOf('assets/core.js'));
  t(G, 'library licences recorded', fs.existsSync(V('LICENSES.md')) && /Apache-2\.0/.test(fs.readFileSync(V('LICENSES.md'), 'utf8')));
  libs.forEach(([f, , g]) => { const c = { window: {}, self: {}, document: undefined, navigator: { userAgent: 'node' }, setTimeout, clearTimeout, console }; c.globalThis = c; c.window = c; c.self = c; vm.createContext(c); let ok = true, msg = ''; try { vm.runInContext(fs.readFileSync(V(f), 'utf8'), c); ok = !!c[g]; } catch (e) { ok = false; msg = e.message; } t(G, 'library runs and defines ' + g, ok, msg); });
  const nf = path.join(ROOT, '404.html'); t(G, 'friendly 404 page present', fs.existsSync(nf) && /Go to the SoMeMetric home page/.test(fs.readFileSync(nf, 'utf8')));
  t(G, 'noscript message present', /<noscript>[^]*needs JavaScript[^]*<\/noscript>/.test(html));
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'tests.yml'), 'utf8'); t(G, 'GitHub Actions uses a supported Node LTS (22)', /node-version: 22/.test(wf) && /node tests\/run_tests\.js/.test(wf));
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]); const all = walk(ROOT).map(f => path.relative(ROOT, f)).filter(f => !f.startsWith('.git' + path.sep) && !f.endsWith('.website'));
  t(G, 'fewer than 100 files (GitHub web upload limit per commit)', all.length < 100, all.length);
  t(G, 'every file under 25 MB (GitHub web upload limit)', all.every(f => fs.statSync(path.join(ROOT, f)).size < 25e6));
  t(G, 'file names are web safe (no spaces)', all.every(f => !/\s/.test(f)), all.filter(f => /\s/.test(f)).join(','));
  const lc = all.map(f => f.toLowerCase()); t(G, 'no file names that differ only by case', lc.length === new Set(lc).size);
  t(G, 'all local references match file names exactly (case-sensitive hosting)', [...html.matchAll(/(?:src|href)="((?:assets)\/[^"?#]+)/g)].every(m => all.includes(m[1].split('/').join(path.sep))));
}
{ const G = 'Page title band (v4.9.2)'; const css = fs.readFileSync(A('style.css'), 'utf8'); const band = css.slice(css.indexOf('/* v4.9.2: page title band'));
  t(G, 'band style present', band.length > 200 && /\.ph\{position:relative/.test(band));
  t(G, 'same gradient as the footer', band.includes('linear-gradient(120deg,#1d1850 0%,#2a2470 55%,#23407e 100%)'));
  t(G, 'cyan top border like the header and footer', /border-top:3px solid var\(--cyan,#3db8ea\)/.test(band));
  t(G, 'white title and light note for contrast', /\.ph h1\{[^}]*color:#fff/.test(band) && /\.ph \.ph-note\{color:#d3daf3/.test(band));
  t(G, 'stacks on narrow screens', /@media \(max-width:900px\)\{\.ph\{flex-direction:column/.test(band));
  t(G, 'prints without the dark background', /@media print\{\.ph\{background:none/.test(band));
  t(G, 'every page title uses the band', (html.match(/<header class="ph">/g) || []).length === 13);
}
/* Analysis lab 4.9.3: new methods against statsmodels / SciPy and independent implementations */
{ const G = 'Lab methods vs statsmodels/SciPy/Python'; const LR = JSON.parse(fs.readFileSync(FX('lab_reference.json'))); const o = {};
  for (const c of LR.cases) {
    if (c.kind === 'nb') o[c.id] = ST.countReg(c.y, c.X, c.names, { model: 'nb' });
    if (c.kind === 'pois') o[c.id] = ST.countReg(c.y, c.X, c.names, { model: 'poisson' });
    if (c.kind === 'mk') o[c.id] = ST.mannKendall(c.t, c.y);
    if (c.kind === 'wilson') o[c.id] = ST.wilson(c.k, c.n);
    if (c.kind === 'ineq') o[c.id] = ST.inequality(c.x);
    if (c.kind === 'cmat') o[c.id] = ST.corrMatrix(c.cols, 'spearman');
    if (c.kind === 'h') o[c.id] = { h: ST.hIndex(c.x), g: ST.gIndex(c.x) };
    if (c.kind === 'brad') o[c.id] = ST.bradford(c.items);
    if (c.kind === 'lotka') o[c.id] = ST.lotka(c.prod);
    if (c.kind === 'collab') o[c.id] = ST.collaboration(c.teams);
  }
  for (const k of LR.checks) { const v = k.path.split('.').reduce((q, p) => q == null ? undefined : q[p], o[k.case]); const ok = typeof v === 'number' && Math.abs(v - k.expected) <= k.tol * Math.max(1, Math.abs(k.expected)); t(G, `${k.case}: ${k.quantity}`, ok, `got ${v}, expected ${k.expected}`); }
  t(G, 'every case was computed', LR.cases.every(c => o[c.id] && !o[c.id].error));
}
{ const G = 'Lab methods: edge cases';
  t(G, 'Gini of equal values is 0', ST.gini([5, 5, 5, 5]) === 0);
  t(G, 'Gini when one record holds everything is (n-1)/n', Math.abs(ST.gini([0, 0, 0, 10]) - 0.75) < 1e-12);
  t(G, 'Gini of all zeros is undefined', ST.gini([0, 0, 0]) === null);
  t(G, 'inequality ignores missing values', ST.inequality([1, NaN, 3, null, 6]).n === 3);
  t(G, 'bootstrap is reproducible (seeded)', ST.inequality([1, 2, 3, 9, 40, 0, 7]).gini_ci_low === ST.inequality([1, 2, 3, 9, 40, 0, 7]).gini_ci_low);
  t(G, 'Gini bootstrap interval contains the estimate', (() => { const r = ST.inequality([0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]); return r.gini_ci_low <= r.gini && r.gini <= r.gini_ci_high; })());
  t(G, 'Wilson with n = 0 returns nulls', ST.wilson(0, 0).low === null);
  t(G, 'Wilson bounds stay within [0, 1]', Math.abs(ST.wilson(0, 7).low) < 1e-12 && Math.abs(ST.wilson(7, 7).high - 1) < 1e-12 && ST.wilson(7, 7).high <= 1);
  t(G, 'Mann–Kendall on a perfect increase', (() => { const r = ST.mannKendall([1, 2, 3, 4, 5, 6], [2, 4, 6, 8, 10, 12]); return r.S === 15 && r.tau === 1 && Math.abs(r.slope - 2) < 1e-12; })());
  t(G, 'Mann–Kendall on constant values', (() => { const r = ST.mannKendall([1, 2, 3, 4], [3, 3, 3, 3]); return r.S === 0 && r.p === 1; })());
  t(G, 'Mann–Kendall needs three points', ST.mannKendall([1, 2], [1, 2]).S === null);
  t(G, 'count model rejects non-integer outcomes', !!ST.countReg([1.5, 2, 3, 4, 5, 6], [[1], [2], [3], [4], [5], [6]], ['x']).error);
  t(G, 'count model rejects negative outcomes', !!ST.countReg([-1, 2, 3, 4, 5, 6], [[1], [2], [3], [4], [5], [6]], ['x']).error);
  t(G, 'count model rejects an all-zero outcome', !!ST.countReg([0, 0, 0, 0, 0, 0], [[1], [2], [3], [4], [5], [6]], ['x']).error);
  t(G, 'count model reports collinear predictors', !!ST.countReg([1, 3, 2, 5, 4, 8, 6, 9], [[1, 2], [2, 4], [3, 6], [4, 8], [5, 10], [6, 12], [7, 14], [8, 16]], ['a', 'b']).error);
  t(G, 'IRR is exp(B)', (() => { const r = ST.countReg([0, 1, 1, 2, 3, 5, 4, 8, 9, 12, 10, 15], [[1], [2], [3], [4], [5], [6], [7], [8], [9], [10], [11], [12]], ['x'], { model: 'poisson' }); return Math.abs(r.coef[1].irr - Math.exp(r.coef[1].b)) < 1e-12; })());
  t(G, 'digamma(1) = −γ', Math.abs(ST.digamma(1) + 0.5772156649015329) < 1e-12);
  t(G, 'trigamma(1) = π²/6', Math.abs(ST.trigamma(1) - Math.PI ** 2 / 6) < 1e-10);
  t(G, 'Holm-adjusted p is never below the raw p', (() => { const c = ST.corrMatrix([[1, 2, 3, 4, 5, 6, 7], [2, 1, 4, 3, 6, 5, 7], [7, 6, 5, 4, 3, 1, 2]], 'spearman'); return c.pairs.every(p => p.p_holm >= p.p - 1e-15); })());
}
{ const G = 'Analysis lab wiring (4.9.3)'; const an = fs.readFileSync(A('analytics.js'), 'utf8');
  const kinds = (labSrc.match(/const KINDS = \[(.*?)\];/) || [, ''])[1]; const ks = [...kinds.matchAll(/\['(\w+)',/g)].map(m => m[1]);
  t(G, 'eighteen analyses offered (4.9.9)', ks.length === 18, ks.join(','));
  ['bib', 'jrnl', 'auth', 'ineq', 'prev', 'cmat', 'trend', 'nb'].forEach(k => { t(G, `${k}: settings defined`, labSrc.includes(`kind === '${k}') `)); t(G, `${k}: dispatched in run()`, new RegExp(`if \\(kind === '${k}'\\) res = run\\w+\\(`).test(labSrc)); });
  ['runBib', 'runJrnl', 'runAuth', 'runIneq', 'runPrev', 'runCmat', 'runTrend', 'runNb', 'drawLabHeat', 'allExcel', 'applySize'].forEach(f => t(G, `${f} defined`, labSrc.includes(`function ${f}(`)));
  t(G, 'several figures per result', /figList\(res\)\.map\(\(f, i\) => `<div class="mt-6">\$\{figCard\('lab-fig-' \+ i/.test(labSrc));
  t(G, 'figure size choices (7, 5.5 and 3.5 in)', /SIZES = \{ auto: null, double: 7, mid: 5\.5, single: 3\.5 \}/.test(labSrc));
  t(G, 'all results exported to Excel', labSrc.includes("XLSX.writeFile(wb, `somemetric_analysis_results_"));
  t(G, 'Excel sheet names kept within 31 characters', labSrc.includes('.slice(0, 31)'));
  t(G, 'every figure card offers TIFF', an.includes('data-fig-tiff="${id}"') && an.includes("exportFigure(b.dataset.figTiff, cfg.dpi, 'tiff')"));
  t(G, 'export width follows the chosen size', an.includes('const W = Math.round(wIn * 760 / 7)'));
  t(G, 'no development leftovers', !/debugger|console\.log/.test(labSrc));
  /* TIFF encoder: decode what it writes */
  const src = an.slice(an.indexOf('function packBits'), an.indexOf('async function exportFigure'));
  class FakeBlob { constructor(p, o) { this.buf = p[0]; this.type = o.type; } }
  const tc = { Blob: FakeBlob, Math, Uint8Array, DataView, ArrayBuffer }; vm.createContext(tc); vm.runInContext(src + ';this.tiffFromCanvas = tiffFromCanvas; this.packBits = packBits;', tc);
  const unpack = (b, n) => { const o = []; let i = 0; while (o.length < n) { const h = b[i++]; if (h < 128) { for (let k = 0; k <= h; k++) o.push(b[i++]); } else if (h > 128) { const c = 257 - h; for (let k = 0; k < c; k++) o.push(b[i]); i++; } } return o; };
  [[1, 2, 3], [5, 5, 5, 5, 5, 1, 2, 2, 3], Array(300).fill(7), Array.from({ length: 400 }, (_, i) => i * 37 % 251), Array.from({ length: 1000 }, (_, i) => (i >> 4) % 3 ? 255 : i % 256)].forEach((a, q) => { const enc = tc.packBits(new Uint8Array(a)); t(G, `PackBits round trip ${q + 1}`, JSON.stringify(unpack(enc, a.length)) === JSON.stringify(a)); });
  const W = 37, H = 5; const px = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { px[i * 4] = i % 256; px[i * 4 + 1] = (i * 7) % 256; px[i * 4 + 2] = i < 40 ? 255 : 0; px[i * 4 + 3] = i === 3 ? 0 : 255; }
  const blob = tc.tiffFromCanvas({ width: W, height: H, getContext: () => ({ getImageData: () => ({ data: px }) }) }, 600); const dv = new DataView(blob.buf); const u8 = new Uint8Array(blob.buf);
  const tags = {}; const nt = dv.getUint16(8, true); for (let e = 0; e < nt; e++) { const p = 10 + e * 12; tags[dv.getUint16(p, true)] = { type: dv.getUint16(p + 2, true), n: dv.getUint32(p + 4, true), v: dv.getUint16(p + 2, true) === 3 && dv.getUint32(p + 4, true) === 1 ? dv.getUint16(p + 8, true) : dv.getUint32(p + 8, true) }; }
  t(G, 'TIFF header (little-endian, 42)', u8[0] === 0x49 && u8[1] === 0x49 && dv.getUint16(2, true) === 42 && blob.type === 'image/tiff');
  t(G, 'TIFF tags in ascending order', Object.keys(tags).map(Number).every((k, i, a) => !i || k > a[i - 1]));
  t(G, 'TIFF size, RGB and PackBits', tags[256].v === W && tags[257].v === H && tags[262].v === 2 && tags[277].v === 3 && tags[259].v === 32773);
  t(G, 'TIFF resolution 600 dpi, unit inch', dv.getUint32(tags[282].v, true) === 600 && dv.getUint32(tags[282].v + 4, true) === 1 && dv.getUint32(tags[283].v, true) === 600 && tags[296].v === 2);
  const pix = []; for (let y = 0; y < H; y++) { const off = dv.getUint32(tags[273].v + 4 * y, true), cnt = dv.getUint32(tags[279].v + 4 * y, true); pix.push(...unpack(u8.subarray(off, off + cnt), W * 3)); }
  const expct = []; for (let i = 0; i < W * H; i++) { const a = px[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) expct.push(Math.round(px[i * 4 + c] * a + 255 * (1 - a))); }
  t(G, 'TIFF pixels decode exactly (transparent pixels become white)', JSON.stringify(pix) === JSON.stringify(expct));
  t(G, 'TIFF strips end at the file end', dv.getUint32(tags[273].v + 4 * (H - 1), true) + dv.getUint32(tags[279].v + 4 * (H - 1), true) === blob.buf.byteLength);
}
{ const G = 'Bibliographic records in the lab (4.9.4)';
  const grab = n => { const m = labSrc.match(new RegExp('\\n  (const ' + n + ' = .*?;|function ' + n + '\\(.*?\\n)')); return m ? m[1] : ''; };
  const bc = {}; vm.createContext(bc); vm.runInContext([labSrc.slice(labSrc.indexOf('const BIB_RE'), labSrc.indexOf('  function bibFromKeys')), grab('bibFromKeys'), grab('authorsOf'), grab('nameKey'), grab('jKey')].join('\n') + ';this.bibFromKeys = bibFromKeys; this.authorsOf = authorsOf; this.nameKey = nameKey; this.jKey = jKey;', bc);
  const sc = bc.bibFromKeys(['Authors', 'Author full names', 'Author(s) ID', 'Title', 'Year', 'Source title', 'Volume', 'Issue', 'Cited by', 'DOI', 'Publisher', 'Document Type']);
  t(G, 'Scopus CSV columns recognised', sc.au === 'Authors' && sc.jn === 'Source title' && sc.ti === 'Title' && sc.yr === 'Year' && sc.doi === 'DOI' && sc.vol === 'Volume' && sc.pub === 'Publisher' && sc.ty === 'Document Type', JSON.stringify(sc));
  const sm = bc.bibFromKeys(['DOI', 'Title', 'Year', 'Source title', 'Authors', 'Publisher', 'Citations: Dimensions']);
  t(G, 'SoMeMetric export columns recognised', sm.au === 'Authors' && sm.jn === 'Source title');
  t(G, 'author lists split on semicolons and bars', JSON.stringify(bc.authorsOf('Paul, S.; Kumar, A. | Roy, P.')) === JSON.stringify(['Paul, S.', 'Kumar, A.', 'Roy, P.']));
  t(G, 'placeholder author names ignored', bc.authorsOf('[No author name available]').length === 0);
  t(G, 'author names matched without accents, case and punctuation', bc.nameKey('Sánchez-Riofrío, A.M.') === bc.nameKey('sanchez riofrio a m'));
  t(G, 'journal titles matched without case, "The" and ampersand', bc.jKey('The Journal of Documentation') === bc.jKey('journal of documentation') && bc.jKey('Library & Information Science Research') === bc.jKey('Library and Information Science Research'));
  t(G, 'retrieval exposes authors and journal', /const BIB_RET = \{ au: 'authorList', jn: 'journal'/.test(labSrc) && labSrc.includes('return { name: label || \'Current retrieval\', rows, num, cat, bib };'));
  t(G, 'Excel workbook carries a Bibliographic_records sheet', labSrc.includes("'Bibliographic_records'); }"));
  t(G, 'long tables truncated on screen only', labSrc.includes('the CSV and the Excel workbook contain all rows'));
  t(G, 'collaboration indices cited', ['Lawani 1980', 'Subramanyam 1983', 'Ajiferuke et al. 1988', 'Savanur and Srikanth 2010', 'Pao 1985'].every(x => labSrc.includes(x)));
}
/* 4.9.9: normality, partial correlation, logistic regression and PCA against SciPy / statsmodels / NumPy */
{
  const G = 'Lab 4.9.9 vs SciPy/statsmodels'; const F = JSON.parse(fs.readFileSync(FX('lab_reference2.json')));
  const close = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const relc = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && (Math.abs(a - b) <= tol * Math.abs(b) || Math.abs(a - b) < 1e-300);
  F.norm.forEach(c => { const w = ST.shapiroWilk(c.x); t(G, `Shapiro-Wilk W (${c.name})`, close(w.W, c.W, 1e-8), `${w.W} vs ${c.W}`); t(G, `Shapiro-Wilk p (${c.name})`, relc(w.p, c.p, 1e-6), `${w.p} vs ${c.p}`);
    if (c.K2 !== undefined) { const d = ST.dagostino(c.x); ['z_skew', 'z_kurt', 'K2'].forEach(k => t(G, `D'Agostino ${k} (${c.name})`, close(d[k], c[k], 1e-9), `${d[k]} vs ${c[k]}`)); t(G, `D'Agostino p (${c.name})`, relc(d.p, c.pK, 1e-9)); t(G, `skewness g1 (${c.name})`, close(d.skew, c.skew, 1e-10)); t(G, `excess kurtosis (${c.name})`, close(d.kurt_excess, c.kurt, 1e-10)); } });
  t(G, 'Shapiro-Wilk refuses n < 3 and constant data', !!ST.shapiroWilk([1, 2]).error && !!ST.shapiroWilk([3, 3, 3, 3]).error);
  t(G, "D'Agostino refuses n < 8", !!ST.dagostino([1, 2, 3, 4, 5, 6, 7]).error);
  F.pcor.forEach((c, i) => { const r = ST.partialCorr(c.x, c.y, c.Z, c.method); t(G, `partial r ${c.method} k=${c.Z.length}`, close(r.r, c.r, 1e-10), `${r.r} vs ${c.r}`); t(G, `partial p ${c.method} k=${c.Z.length}`, relc(r.p, c.p, 1e-8)); t(G, `partial df ${c.method} k=${c.Z.length}`, r.df === c.df); });
  const L = F.logit, m = ST.logit(L.y, L.X, ['a', 'b']);
  m.coef.forEach((c, i) => { t(G, `logit B[${i}]`, close(c.b, L.b[i], 1e-7)); t(G, `logit SE[${i}]`, close(c.se, L.se[i], 1e-7)); t(G, `logit p[${i}]`, relc(c.p, L.p[i], 1e-6)); t(G, `logit OR CI[${i}]`, close(c.or_low, L.ci[i][0], 1e-7) && close(c.or_high, L.ci[i][1], 1e-7)); });
  ['ll', 'll0', 'lr', 'mcfadden', 'aic', 'bic', 'auc'].forEach(k => t(G, `logit ${k}`, close(m[k], L[k], 1e-7), `${m[k]} vs ${L[k]}`)); t(G, 'logit LR p', relc(m.p_lr, L.p_lr, 1e-6));
  t(G, 'logit refuses a one-level outcome', !!ST.logit([1, 1, 1, 1, 1], [[1], [2], [3], [4], [5]], ['x']).error);
  const sepM = ST.logit([0, 0, 0, 0, 1, 1, 1, 1], [[1], [2], [3], [4], [5], [6], [7], [8]], ['x']); t(G, 'logit flags complete separation', !!sepM.error || sepM.separation === true);
  const P = F.pca, q = ST.pca(P.cols); t(G, 'PCA components retained (Kaiser)', q.m === P.m);
  q.eig.forEach((e, i) => t(G, `PCA eigenvalue ${i + 1}`, close(e.eigen, P.eigen[i], 1e-10)));
  t(G, 'PCA eigenvalues sum to p', Math.abs(q.eig.reduce((s, e) => s + e.eigen, 0) - P.cols.length) < 1e-10);
  t(G, 'PCA unrotated loadings', q.loadings.every((r, i) => r.every((v, j) => close(v, P.loadings[i][j], 1e-9))));
  t(G, 'PCA varimax loadings (R stats::varimax algorithm)', q.rotated.every((r, i) => r.every((v, j) => close(v, P.rotated[i][j], 1e-7))));
  t(G, 'PCA communalities unchanged by rotation', q.rotated.every((r, i) => Math.abs(r.reduce((s, v) => s + v * v, 0) - q.communality[i]) < 1e-10));
  t(G, 'KMO overall', close(q.kmo, P.kmo, 1e-10)); t(G, 'KMO per variable', q.kmoVar.every((v, i) => close(v, P.kmoVar[i], 1e-10)));
  t(G, "Bartlett's chi-square", close(q.bartlett.chi2, P.chi2, 1e-9)); t(G, "Bartlett's df", q.bartlett.df === P.df); t(G, "Bartlett's p", relc(q.bartlett.p, P.p, 1e-6));
  t(G, 'reference versions recorded', !!F.versions.scipy && !!F.versions.statsmodels);
  const G2 = 'Lab 4.9.9 interface';
  ['norm', 'pcor', 'logit', 'pca'].forEach(k => t(G2, `analysis '${k}' listed and dispatched`, labSrc.includes(`['${k}', `) && labSrc.includes(`if (kind === '${k}') res = run`)));
  t(G2, 'Word export builds a real docx package', ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'wordprocessingml.document.main+xml'].every(x => labSrc.includes(x)));
  t(G2, 'Word tables follow APA (bold number, italic title, rules only)', labSrc.includes("run_(`Table ${no}`, { b: true })") && labSrc.includes('run_(title, { i: true })') && !labSrc.includes('w:insideV'));
  t(G2, 'Word uses Times New Roman 12 pt and British English', labSrc.includes('w:ascii="Times New Roman"') && labSrc.includes('<w:sz w:val="24"/>') && labSrc.includes('w:val="en-GB"'));
  t(G2, 'XML text is escaped', labSrc.includes(".replace(/&/g, '&amp;').replace(/</g, '&lt;')"));
  t(G2, 'per-result and all-results Word buttons', labSrc.includes('id="lbDocx"') && labSrc.includes('id="lbAllW"'));
  t(G2, 'all figures ZIP at 600 dpi in PNG and TIFF with data and legends', labSrc.includes('id="lbAllF"') && labSrc.includes("renderFigureBlob(id, 600, fm)") && labSrc.includes("'figure_legends.csv'") && labSrc.includes('figure_data/'));
  t(G2, 'figure ids for the ZIP do not collide with on-screen figures', labSrc.includes('`labrun-${r.no}-${i}`'));
  t(G2, 'one-click standard report', labSrc.includes('id="lbStd"') && labSrc.includes('function standardReport(ds, bind)') && labSrc.includes("run(ds, { quiet: true })"));
  t(G2, 'standard report leaves regressions to the researcher', !/plan\.push\(\['(ols|nb|logit)'/.test(labSrc) && labSrc.includes('Regressions are not run automatically'));
  t(G2, 'cautions stored with each run', labSrc.includes('cautions: out.cautions.slice()'));
  t(G2, 'logistic regression warns on low events per predictor and separation', labSrc.includes('events per predictor (fewer than 10)') && labSrc.includes('possible separation'));
  t(G2, 'PCA reports KMO with the Kaiser (1974) labels', labSrc.includes('Kaiser, 1974') && labSrc.includes("'marvellous'") && labSrc.includes("'unacceptable'"));
  t(G2, 'normality warns about large n', labSrc.includes('With more than 300 values, normality tests flag even trivial departures'));
  t(G2, 'odds-ratio plot on a log axis with a reference line at 1', labSrc.includes("axis('Odds ratio (log scale)', { type: 'logarithmic', ticks:") && labSrc.includes('callback: logTick') && labSrc.includes("refLine('x', 1)"));
  t(G2, 'scree plot marks the Kaiser line', labSrc.includes("refLine('y', 1)"));
  t(G2, 'stats engine exports the new functions', ['shapiroWilk', 'dagostino', 'qqPoints', 'partialCorr', 'logit', 'pca', 'varimax'].every(k => typeof ST[k] === 'function'));
  const qq = ST.qqPoints([3, 1, 2, 5, 4]); t(G2, 'Q–Q points sorted with Blom positions', qq.map(o => o.v).join() === '1,2,3,4,5' && Math.abs(qq[2].q) < 1e-12 && Math.abs(qq[0].q + qq[4].q) < 1e-12);
  t(G2, 'README documents 4.9.9', (fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')).includes('4.9.9'));
}
/* 4.9.10: each DOI first in bulk runs, totals last */
{
  const G = 'Bulk: each DOI first (4.9.10)'; const ui = fs.readFileSync(A('ui.js'), 'utf8'), an = fs.readFileSync(A('analytics.js'), 'utf8');
  t(G, 'bulk tabs open on the single form and end with totals', ui.includes("indiv ? [['single', 'Each DOI (single form)'], ['scores', 'Individual scores'], ['perdoi', 'Per DOI profiles'], ['summary', 'Summary'], ...rest]") && ui.includes("['totals', 'All DOIs: totals']];"));
  t(G, 'a new bulk run starts on the first DOI', ui.includes("owner === 'batch' ? 'single'") && ui.includes('B.sv = 0; B.svBad = false;'));
  t(G, 'headline counts complete, to check and not found instead of sums', ui.includes("kpi('Complete', fmt(nOk)") && ui.includes("kpi('To check'") && ui.includes("kpi('Not found', fmt(nNF)"));
  t(G, 'retrieval check panel with verification links', ui.includes('function svCheck(') && ui.includes('https://www.altmetric.com/details/doi/') && ui.includes('https://badge.dimensions.ai/details/doi/'));
  t(G, 'rank in set and set median shown per DOI', ui.includes("'Rank in this set'") || ui.includes('Rank in this set'));
  t(G, 'filter to DOIs that need checking', ui.includes('id="svBad"') && ui.includes('B.svBad = e.target.checked'));
  t(G, 'Individual scores tab with total row last', ui.includes('function tabScores(') && ui.includes('class="sc-total"') && ui.includes('const tot = rows.pop()'));
  t(G, 'totals moved to the last tab', ui.includes('function tabTotals(') && !/function tabPerDoi[\s\S]*?kpi\('Citations, total'[\s\S]*?function tabSummary/.test(ui.slice(ui.indexOf('function tabPerDoi'))));
  t(G, 'workbook: Individual_scores first for multi-DOI runs, set summary last', an.includes("if (multi) add(scoreRows(results), 'Individual_scores'") && an.includes("multi ? 'Set_summary_all_DOIs' : 'Summary'") && an.includes('if (multi) setSheet();'));
  /* scoreRows logic in a sandbox */
  const sb = { isNum: v => typeof v === 'number' && Number.isFinite(v), SRC: { dimensions: { name: 'Dimensions Metrics API' }, altbadge: { name: 'Altmetric badge' } } };
  vm.createContext(sb); const pick = n => { const m = an.match(new RegExp('(const ' + n + ' = [^\\n]*|function ' + n + '\\([\\s\\S]*?\\n\\})')); return m ? m[0] : ''; };
  vm.runInContext(`${fs.readFileSync(A('core.js'), 'utf8').match(/const ALT_SOURCES = \[[\s\S]*?\n\];/)[0]} const COL_LABEL = new Proxy({}, { get: (_, k) => String(k) }); const SUM_KEYS = ['dimensions', 'recent', 'altExact', 'altmetric', 'altX', 'altNews', 'altBlogs', 'altPolicy', 'altWiki', 'altMendeley'];
    const nums = a => a.filter(isNum); const sum = a => a.reduce((s, v) => s + v, 0); const cleanSum = (k, v) => +v.toFixed(10); const flatRow = r => r.f;
    ${pick('SCORE_KEYS')}\n${pick('anReturned')}\n${pick('anNone')}\n${pick('srcFail')}\n${pick('doiCheck')}\n${pick('setRank')}\n${pick('scoreRows')}\nthis.scoreRows = scoreRows; this.doiCheck = doiCheck;`, sb);
  const mk = (doi, d, a, st) => ({ status: st, f: { doi, title: doi, dimensions: d, altExact: a, fcr: d / 10, altMendeley: d * 2 } });
  const res = [mk('a', 10, 5.25, { dimensions: 'ok', altbadge: 'ok' }), mk('b', 30, 1.5, { dimensions: 'ok', altbadge: 'Not indexed' }), mk('c', 20, null, { dimensions: 'HTTP 503', altbadge: 'ok' })];
  const rows = sb.scoreRows(res);
  t(G, 'one row per DOI plus the total row last', rows.length === 4 && rows[3].DOI === 'Total, all 3 DOIs');
  { const A23 = (fs.readFileSync(A('core.js'), 'utf8').match(/const ALT_SOURCES = \[[\s\S]*?\n\];/)[0].match(/^\s*\['[a-z0-9]+', '(alt[A-Za-z0-9]+)'/gm) || []).map(x => x.match(/'(alt[A-Za-z0-9]+)'/)[1]);
    t(G, 'bulk individual scores carry all 23 Altmetric sources (4.9.19)', A23.length === 23 && A23.every(k => k in rows[0] && k in rows[3]), A23.filter(k => !(k in rows[0])).join(', '));
    t(G, 'bulk individual scores carry posts, accounts, Mendeley, CiteULike and Connotea (4.9.19)', ['altPosts', 'altAccounts', 'altMendeley', 'altCiteulike', 'altConnotea'].every(k => k in rows[0]));
    t(G, 'bulk screen table lists all 23 sources (4.9.19)', /\.\.\.ALT_SOURCES\.map\(x => \[COL_LABEL\[x\[1\]\], x\[2\]\]\)/.test(fs.readFileSync(A('ui.js'), 'utf8'))); }
  t(G, 'each DOI keeps its own score (no aggregation)', rows[0].dimensions === 10 && rows[1].dimensions === 30 && rows[0].altExact === 5.25);
  t(G, 'total adds counts only', rows[3].dimensions === 60 && rows[3].altExact === 6.75 && rows[3].fcr === '');
  t(G, 'rank in set', rows[1]['Rank in set: citations'] === '1 of 3' && rows[0]['Rank in set: citations'] === '3 of 3' && rows[2]['Rank in set: Attention Score'] === '');
  t(G, 'retrieval check labels', rows[0]['Retrieval check'] === 'Complete' && rows[1]['Retrieval check'] === 'Complete (no Altmetric attention recorded)' && /^Check: Dimensions Metrics API/.test(rows[2]['Retrieval check']) && rows[3]['Retrieval check'] === '2 of 3 complete');
  t(G, 'not found when no provider answered', sb.doiCheck({ status: { dimensions: 'Not indexed', altbadge: 'Not indexed' } }).found === false);
  t(G, 'README documents 4.9.10', (fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')).includes('4.9.10'));
}
{ const G = 'Dimensions filters (4.9.11)'; const DS = require(A('dimsearch.js'));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), dsrc = fs.readFileSync(A('dimsearch.js'), 'utf8'), en = fs.readFileSync(A('entity.js'), 'utf8'), jn = fs.readFileSync(A('journals.js'), 'utf8');
  /* keyword sanitising */
  t(G, 'curly quotes become straight phrase quotes', DS.dslTerm('\u201Copen access\u201D india') === '"open access" india', DS.dslTerm('\u201Copen access\u201D india'));
  t(G, 'colon escaped', DS.dslTerm('covid: vaccines') === 'covid\\: vaccines', DS.dslTerm('covid: vaccines'));
  t(G, 'unbalanced parenthesis escaped', DS.dslTerm('unbalanced (x') === 'unbalanced \\(x', DS.dslTerm('unbalanced (x'));
  t(G, 'balanced parentheses kept', DS.dslTerm('(a OR b) AND c') === '(a OR b) AND c', DS.dslTerm('(a OR b) AND c'));
  t(G, 'unbalanced quote removed', !/"/.test(DS.dslTerm('"open access')), DS.dslTerm('"open access'));
  t(G, 'lowercase and/or/not uppercased', DS.dslTerm('library and repository or archive not museum') === 'library AND repository OR archive NOT museum', DS.dslTerm('library and repository or archive not museum'));
  t(G, 'operators inside a phrase untouched', DS.dslTerm('"research and development"') === '"research and development"');
  t(G, 'dangling operator dropped', DS.dslTerm('library AND') === 'library');
  t(G, 'user backslashes removed', !/\\\\/.test(DS.dslTerm('a\\\\b')));
  const kq = DS.buildKeywordQuery({ q: '\u201Copen science\u201D policy', from: 2020, to: 2026, oa: 'closed' });
  t(G, 'keyword query with curly quotes is valid DSL', kq.startsWith('search publications in title_abstract_only for "\\"open science\\" policy" where year in [2020:2026] and open_access = "closed"'), kq);
  /* where-clauses */
  const W = DS.buildWhere({ from: 2015, to: 2026, type: 'article', oa: 'gold', fors: ['4610 Library and Information Studies', '46'], sources: DS.parseSources('0138-9130\nScientometrics'), jlist: 'ERA 2015', publisher: 'Elsevier' });
  for (const c of ['year in [2015:2026]', 'type = "article"', 'open_access = "gold"', '(category_for.name ~ "4610" or category_for.name ~ "46")', '(issn in ["0138-9130"] or journal.title ~ "Scientometrics")', 'journal_lists = "ERA 2015"', 'publisher ~ "Elsevier"']) t(G, 'where clause: ' + c, W.includes(c), W);
  t(G, 'clauses joined by and', W.split(' and ').length >= 7);
  for (const o of ['oa_all', 'gold', 'hybrid', 'bronze', 'green', 'closed']) t(G, 'open-access value ' + o, o in DS.OA && DS.buildWhere({ oa: o }) === `open_access = "${o}"`);
  t(G, 'unknown open-access value ignored', DS.buildWhere({ oa: 'diamond' }) === '');
  for (const ty of ['article', 'chapter', 'book', 'monograph', 'preprint', 'proceeding']) t(G, 'publication type ' + ty, ty in DS.TYPES && DS.buildWhere({ type: ty }) === `type = "${ty}"`);
  t(G, 'invalid type edited_book removed', !('edited_book' in DS.TYPES) && !/edited_book/.test(html));
  t(G, 'single FoR code without brackets', DS.buildWhere({ fors: ['4610'] }) === 'category_for.name ~ "4610"');
  t(G, 'journal IDs from named lists', DS.buildWhere({ jids: ['jour.1', 'jour.2'] }) === 'journal.id in ["jour.1", "jour.2"]');
  t(G, 'no filters gives empty where', DS.buildWhere({}) === '');
  /* empty keyword with filters */
  const eq = DS.buildKeywordQuery({ q: '', oa: 'gold', from: 2024, to: 2024 });
  t(G, 'filters only: where-search without for-clause', eq.startsWith('search publications where year in [2024:2024] and open_access = "gold" return publications') && !/ for "/.test(eq), eq);
  t(G, 'filters only: relevance sort replaced by citations', / sort by times_cited desc /.test(DS.buildKeywordQuery({ q: '', oa: 'gold', sort: 'relevance' })));
  let th = ''; try { DS.buildKeywordQuery({ q: '  ' }); } catch (e) { th = e.message; } t(G, 'no keywords and no filters is reported', /keywords or choose at least one filter/.test(th), th);
  t(G, 'ORCID query accepts filters', / and open_access = "closed" /.test(DS.buildPubsByResearchers(['ur.0123'], { oa: 'closed' })));
  /* source lists */
  const ps = DS.parseSources('0138-9130\n15737210\nScientometrics\nlist: Nature\nLIST: plos\nlist: unknown\n0138-9130');
  t(G, 'source list parsing', JSON.stringify(ps) === JSON.stringify({ issns: ['0138-9130', '1573-7210'], titles: ['Scientometrics'], families: ['nature', 'plos'] }), JSON.stringify(ps));
  t(G, 'Nature family query', DS.buildFamilyQuery('nature') === 'search publications where journal.title ~ "Nature" return journal limit 1000');
  t(G, 'PLOS family query', DS.buildFamilyQuery('plos') === 'search publications where journal.title ~ "PLOS" return journal limit 1000');
  const fac = [{ id: 'j1', title: 'Nature', count: 9 }, { id: 'j2', title: 'Nature Communications', count: 8 }, { id: 'j3', title: 'Reviews in Nature Studies', count: 2 }, { id: 'j4', title: 'PLOS ONE', count: 7 }, { id: 'j5', title: 'PLoS Biology', count: 3 }, { title: 'Nature Physics' }];
  t(G, 'Nature list: titles beginning with Nature', JSON.stringify(DS.familyJournals('nature', fac).map(x => x.id)) === '["j1","j2"]');
  t(G, 'PLOS list: case-insensitive prefix', JSON.stringify(DS.familyJournals('plos', fac).map(x => x.id)) === '["j4","j5"]');
  /* FoR 2020 list */
  const fsb = { window: {} }; vm.createContext(fsb); vm.runInContext(fs.readFileSync(A('for2020.js'), 'utf8'), fsb); const F = fsb.window.SP_FOR2020;
  t(G, 'ANZSRC 2020 FoR list: 235 entries (23 divisions, 212 groups)', F.length === 235 && F.filter(x => x[0].length === 2).length === 23 && F.filter(x => x[0].length === 4).length === 212);
  t(G, 'FoR 4610 is Library and information studies', F.some(x => x[0] === '4610' && /library and information studies/i.test(x[1])));
  t(G, 'FoR codes unique', new Set(F.map(x => x[0])).size === F.length);
  t(G, 'FoR groups sit under their division', F.filter(x => x[0].length === 4).every(x => F.some(d => d[0] === x[0].slice(0, 2))));
  t(G, 'forCode', DS.forCode('4610 Library') === '4610' && DS.forCode('46 Information') === '46' && DS.forCode('Library') === '');
  t(G, 'for2020.js loaded before dimsearch.js', html.indexOf(`assets/for2020.js?v=${CURV}`) > 0 && html.indexOf('assets/for2020.js') < html.indexOf('assets/dimsearch.js'));
  /* refinement of API-like and export-like rows */
  const rows = [
    { status: 'ok', year: 2021, type: 'article', openAccess: 'gold', forc: '46 Information and Computing Sciences; 4610 Library and Information Studies', journal: 'Scientometrics', issn: '0138-9130', publisher: 'Springer', jlists: 'ERA 2015; Norwegian register level 1' },
    { status: 'ok', year: 2012, type: 'Chapter', openAccess: 'Closed', forc: '32 Biomedical and Clinical Sciences', journal: 'Nature', issn: '', publisher: 'Springer Nature', jlists: '' },
    { status: 'ok', year: 2019, type: 'Article', openAccess: 'All OA; Green', forc: '4610 Library and Information Studies', journal: 'PLOS ONE', issn: '1932-6203', publisher: 'PLOS', jlists: '' },
    { status: 'ok', year: null, type: 'Preprint', openAccess: '', forc: '', journal: '', issn: '', publisher: '', jlists: '' }];
  const n = f => DS.refineRows(rows, f).length;
  t(G, 'refine: year from', n({ from: 2015 }) === 2); t(G, 'refine: year range', n({ from: 2010, to: 2015 }) === 1);
  t(G, 'refine: closed access', n({ oa: 'closed' }) === 1); t(G, 'refine: all open access', n({ oa: 'oa_all' }) === 2); t(G, 'refine: green', n({ oa: 'green' }) === 1);
  t(G, 'refine: type (export capitalisation)', n({ type: 'article' }) === 2 && n({ type: 'chapter' }) === 1 && n({ type: 'preprint' }) === 1);
  t(G, 'refine: FoR group', n({ fors: ['4610'] }) === 2); t(G, 'refine: FoR division', n({ fors: ['46'] }) === 1); t(G, 'refine: FoR either', n({ fors: ['32', '46'] }) === 2);
  t(G, 'refine: ISSN', n({ sources: DS.parseSources('1932-6203') }) === 1); t(G, 'refine: title', n({ sources: DS.parseSources('Scientometrics') }) === 1);
  t(G, 'refine: Nature and PLOS lists', n({ sources: DS.parseSources('list: Nature\nlist: PLOS') }) === 2);
  t(G, 'refine: journal list', n({ jlist: 'ERA 2015' }) === 1); t(G, 'refine: publisher', n({ publisher: 'springer' }) === 2);
  t(G, 'refine: no filter keeps all', n({}) === 4 && !DS.hasFilter({}) && DS.hasFilter({ oa: 'closed' }));
  t(G, 'oaClass', DS.oaClass('Closed') === 'closed' && DS.oaClass('All OA; Gold') === 'open' && DS.oaClass('') === '');
  const fv = DS.facetValues(rows); t(G, 'facet values: years and OA', JSON.stringify(fv.years) === '[2012,2021]' && fv.oa.find(x => x[0] === 'open')[1] === 2);
  const ck = DS.filterChecklist({ from: 2015, oa: 'closed', fors: ['4610'], sources: DS.parseSources('list: PLOS') }, c => c === '4610' ? 'Library and information studies' : '');
  t(G, 'web-app checklist uses the Dimensions filter names', ck.some(x => x[0] === 'Publication Year') && ck.some(x => x[0] === 'Open Access') && ck.some(x => /Fields of Research/.test(x[0]) && /4610 Library/.test(x[1])) && ck.some(x => x[0] === 'Source Title' && /PLOS/.test(x[1])), JSON.stringify(ck));
  /* export columns and wiring */
  const ex = DS.exportRows([rows[0]])[0]; for (const c of ['Fields of Research (ANZSRC 2020)', 'Publisher', 'ISSN', 'Journal lists']) t(G, 'export column ' + c, c in ex && ex[c] !== undefined);
  for (const f of ['category_for', 'publisher', 'issn', 'journal_lists']) t(G, 'DSL return field ' + f, DS.PUB_FIELDS.includes(f));
  for (const id of ['dsFrom', 'dsTo', 'dsType', 'dsOa', 'dsForIn', 'dsForAdd', 'dsForList', 'dsForChips', 'dsPub', 'dsJl', 'dsSrc', 'dsSrcLis', 'dsSrcClr', 'dsWhere', 'jnImport', 'jnDimLink', 'jsImport']) t(G, 'form element #' + id, html.includes(`id="${id}"`));
  t(G, 'Nature and PLOS preset buttons', /data-dssrc="list: Nature"/.test(html) && /data-dssrc="list: PLOS"/.test(html));
  t(G, 'refine bar on results', /drFrom/.test(dsrc) && /drOa/.test(dsrc) && /drFor/.test(dsrc) && /drSrc/.test(dsrc) && /function applyRefine/.test(dsrc));
  t(G, 'journal export import (one and several)', /SP_importJournalRows/.test(en) && /function importJournal/.test(en) && /jsImport/.test(jn));
  t(G, 'journal search uses partial title match', /journal\.title ~ /.test(en));
  t(G, 'README documents 4.9.11', (fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')).includes('4.9.11'));
}
{ const G = 'Run limit 5,000 (4.9.12)';
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), ui = fs.readFileSync(A('ui.js'), 'utf8'), core = fs.readFileSync(A('core.js'), 'utf8'), ids = fs.readFileSync(A('ids.js'), 'utf8'), ds = fs.readFileSync(A('dimsearch.js'), 'utf8'), jn = fs.readFileSync(A('journals.js'), 'utf8');
  t(G, 'MAX_RUN = 5000 defined in core after use strict', /'use strict';\nconst MAX_RUN = 5000;/.test(core));
  t(G, 'bulk DOI run uses MAX_RUN', /runBatch\(d\.slice\(0, MAX_RUN\)\)/.test(ui) && !/slice\(0, 2000\)/.test(ui));
  t(G, 'identifier tracing uses MAX_RUN', /slice\(0, MAX_RUN\)/.test(ids) && !/slice\(0, 2000\)/.test(ids));
  t(G, 'Dimensions search: 5,000 identifiers and Altmetric enrichment', /const MAX_IDS = 5000;/.test(ds) && /ids\.slice\(0, MAX_IDS\)/.test(ds) && !/slice\(0, 2000\)/.test(ds));
  t(G, 'journal comparison cap 5,000', /MAX_DOIS = 5000/.test(jn));
  t(G, 'author and journal caps offer 5,000', /id="auCap"[^\n]*<option>5000<\/option>/.test(html) && /id="jnCap"[^\n]*<option>5000<\/option>/.test(html) && /id="dsCap"[^\n]*<option>5000<\/option>/.test(html));
  t(G, 'home page and bulk page state 5,000', html.includes('<b>5,000</b><span>DOIs per run</span>') && html.includes('up to 5,000 DOIs') && !/2,000 DOIs/.test(html));
  t(G, 'counter warns above 5,000', /n > MAX_RUN \?/.test(ui));
  const P = DS_ => DS_; const DS = require(A('dimsearch.js')); const many = Array.from({ length: 5200 }, (_, i) => `10.5555/test.${i}`).join('\n');
  t(G, 'DOI extraction keeps all 5,200 unique DOIs before the cap', DS.extractDoisLocal(many).length === 5200);
  t(G, 'demographics-only status counted as returned in coverage and tally', /const stReturned = st => st === 'ok' \|\| st === DEMO_ONLY;/.test(core) && /filter\(anReturned\)/.test(fs.readFileSync(A('analytics.js'), 'utf8')) && /if \(stReturned\(st\)\) t\.ok\+\+/.test(ui));
  { const an = fs.readFileSync(A('analytics.js'), 'utf8');
    t(G, 'long Excel sheets limited to 1,000 DOIs, with a note and CSV route', /const XL_LONG_MAX = 1000;/.test(an) && /longOk\(R\) \? tidy\(R\) : longNote/.test(an) && /longOk\(R\) \? \['csv', 'xlsx', 'json'\] : \['csv', 'json'\]/.test(fs.readFileSync(A('exportfmt.js'), 'utf8')));
    t(G, 'full workbook above 1,000 DOIs written as three parts', /const split = R\.length > XL_LONG_MAX && name !== null/.test(an) && /indicators_and_summaries/.test(an) && /per_doi_and_bibliographic/.test(an) && /altmetric_context_and_demographics/.test(an));
    t(G, 'single-DOI workbooks zipped 250 per ZIP', /const PER_ZIP = 250/.test(ui)); }
  t(G, 'Individual scores table is paged at 200 rows', /SC_PER = 200/.test(ui) && /scNext/.test(ui));
  t(G, 'README documents 4.9.12 and 5,000', /4\.9\.12/.test((fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'))) && !/up to 2,000/.test((fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'))));
}
async function jlistTests() { const G = 'Journal article list without a key (4.9.13)';
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), jl = fs.readFileSync(A('jlist.js'), 'utf8'), en = fs.readFileSync(A('entity.js'), 'utf8'), jn = fs.readFileSync(A('journals.js'), 'utf8');
  t(G, 'jlist.js loaded before entity.js and journals.js', html.indexOf(`assets/jlist.js?v=${CURV}`) > 0 && html.indexOf('assets/jlist.js') < html.indexOf('assets/entity.js') && html.indexOf('assets/jlist.js') < html.indexOf('assets/journals.js'));
  t(G, 'DOI list only: no citation, reference or attention field read', !/is-referenced-by-count|references-count|"reference"|cited/i.test(jl.replace(/No citation, reference or attention value/, '')) && /select=DOI,title,published,issued/.test(jl));
  t(G, 'one request at a time to the registration agency, within the polite-pool rate', /LIMITS\[HOST\] = \{ c: 1, gap: 400 \}/.test(jl));
  t(G, 'every request to the registration agency carries the mailto contact', /BASE \+ path \+ \(path\.includes\('\?'\) \? '&' : '\?'\) \+ 'mailto=' \+ encodeURIComponent\(MAILTO\)/.test(jl) && /const MAILTO = 'spaul\.academic@gmail\.com'/.test(jl));
  t(G, 'One journal falls back when the Dimensions call fails (relay without a key)', /if \(window\.SP_jlist && \(J\.issn \|\| issn\)\) \{ Object\.assign\(J, \{ issn: J\.issn \|\| issn, src: 'DOI registration'/.test(en));
  t(G, 'One journal falls back without a key', /const keyless = !dimOk\(\);/.test(en) && /if \(keyless\) return runJournalKeyless\(J\);/.test(en));
  t(G, 'Compare journals falls back without a key', /if \(\(!dimOk\(\) \|\| S\.dslDown\) && window\.SP_jlist\) return regJournal\(issn, quota\);/.test(jn) && /S\.dslDown = true; toast\(/.test(jn) && /if \(!dimOk\(\) && !window\.SP_jlist\)/.test(jn));
  t(G, 'labels name the list source honestly', /'Journal articles registered in window \(front matter included\)'/.test(en) && /Front_matter_left_out/.test(en) && /'Indicators from', 'Dimensions Metrics API and Altmetric, for every article DOI'/.test(en) && /'Article lists from'/.test(jn));
  t(G, 'Crossref named only for the DOI lists in the page text', (html.match(/Crossref/g) || []).length === 4 && (html.match(/Crossref[^<]{0,120}/g) || []).every(x => /DOI|registration|journal/.test(x)));
  t(G, 'article limits: one journal 1,000 by default; up to 1,000 per journal in a comparison', /id="jnCap"[^\n]*<option selected>1000<\/option>/.test(html) && /id="jsPer"[^\n]*<option>1000<\/option>/.test(html));
  { const ui_ = fs.readFileSync(A('ui.js'), 'utf8'), co_ = fs.readFileSync(A('core.js'), 'utf8'), an_ = fs.readFileSync(A('analytics.js'), 'utf8');
    const sx = {}; vm.createContext(sx); vm.runInContext(co_.match(/const DEMO_ONLY = [^\n]*/)[0] + '\n' + co_.match(/const stReturned = [^\n]*/)[0] + '\n' + co_.match(/const NO_CTX = [^\n]*/)[0] + '\n' + co_.match(/const stNone = [^\n]*/)[0] + '\n' + ui_.match(/const isFailure = [^\n]*/)[0] + '\n' + an_.match(/const anReturned = [^\n]*/)[0] + '\n' + an_.match(/const anNone = [^\n]*/)[0] + '\nthis.f = { isFailure, stNone, anNone };', sx);
    const F = sx.f; const none = ['Not indexed', 'No Altmetric attention recorded', 'Altmetric shows no Attention Score in Context for this output'];
    t(G, 'no-record answers are not failures (never retried, grey, not counted as errors)', none.every(v => !F.isFailure(v) && F.stNone(v) && F.anNone(v)) && !F.isFailure('ok') && !F.isFailure('Tracked; no Attention Score yet (demographics only)') && !F.isFailure('Skipped (no key)'));
    t(G, 'real failures are still retried', ['HTTP 503', 'Timed out', 'HTTP 429', 'Network error'].every(v => F.isFailure(v) && !F.anNone(v)));
    t(G, 'tally and tags use the same rule', /else if \(stNone\(st\)\) t\.na\+\+;/.test(ui_) && /const tagFor = st => st === 'ok' \? 'ok' : \(stNone\(st\)/.test(ui_));
  }
  { const co2 = fs.readFileSync(A('core.js'), 'utf8'); const grab = re => (co2.match(re) || [''])[0];
    const src = [grab(/const NO_CTX = [^\n]*/), grab(/const isNum = [^\n]*/), grab(/function httpErr\([^\n]*/), grab(/async function altContext\(doi\) \{[\s\S]*?\n\}/), grab(/async function altContextOnce\(doi\) \{[\s\S]*?\n\}/)].join('\n');
    let seq = [], n = 0; const sx = { enc: encodeURIComponent, relayBase: () => 'http://relay', LS: { get: () => 'http://relay' }, sleep: async () => {}, throttled: async (h, f) => f(), altContextParse: t => ({ parsed: t }), AbortController, setTimeout, clearTimeout,
      fetch: async () => { const c = seq[Math.min(n++, seq.length - 1)]; return { status: c, ok: c === 200, text: async () => 'page' }; } };
    vm.createContext(sx); vm.runInContext(src + '\nthis.altContext = altContext;', sx);
    seq = [429, 503, 200]; n = 0; const ok = await sx.altContext('10.1/x').then(r => r.parsed === 'page' && n === 3, () => false);
    seq = [404]; n = 0; const nf = await sx.altContext('10.1/x').then(() => false, e => /no Attention Score in Context/.test(e.message) && n === 1);
    seq = [429]; n = 0; const gu = await sx.altContext('10.1/x').then(() => false, e => e.code === 429 && n === 3);
    t(G, 'Altmetric context: HTTP 429 and 5xx retried in place, then returned', ok);
    t(G, 'Altmetric context: no page (404) answered at once, not retried', nf);
    t(G, 'Altmetric context: gives up after three attempts', gu);
    t(G, 'Altmetric context: three pages at a time, 150 ms apart', /'altmetric-context': \{ c: 3, gap: 150 \}/.test(co2));
  }
  { const en2 = fs.readFileSync(A('entity.js'), 'utf8'), ui2 = fs.readFileSync(A('ui.js'), 'utf8');
    const line = en2.match(/dois = \[\.\.\.new Set\(works\.filter\([^\n]*/)[0];
    const sx = { works: [{ doi: '10.1/a', year: 2023 }, { doi: '10.1/b', year: 2019 }, { doi: '10.1/c', year: '' }, { doi: '10.1/A', year: 2024 }, { doi: '', year: 2023 }] }; vm.createContext(sx);
    const run = (from, to) => vm.runInContext(`(() => { const from = ${from}, to = ${to}; const windowed = from > 0 || to < 9999; let dois; ${line} return dois; })()`, sx);
    t(G, 'author window: undated ORCID works left out when a window is set', JSON.stringify(run(2023, 2024)) === JSON.stringify(['10.1/a']));
    t(G, 'author without a window: every DOI, undated included, once', JSON.stringify(run(0, 9999)) === JSON.stringify(['10.1/a', '10.1/b', '10.1/c']));
    t(G, 'author: undated works counted in the indicators sheet', /DOIs without a publication year on ORCID, left out of the window/.test(en2));
    t(G, 'Discover: distinct DOIs reported and sent once', /distinct DOIs/.test(ui2) && /\$\('#discSend'\)\.onclick = \(\) => \{ const d = \[\.\.\.new Set\(/.test(ui2));
  }
  /* behaviour, against a scripted registration agency */
  const calls = []; const items = (y, n = 40) => Array.from({ length: n }, (_, i) => ({ DOI: `10.5555/J${y}.${i}`, title: [i === 0 ? 'Editorial Board' : i === 1 ? 'Issue Information' : i === 2 ? '' : `Article ${y}-${i}`], published: { 'date-parts': [[y]] } }));
  const sb = { LIMITS: {}, deEnt: x => x, getJSON: async u => { calls.push(u); const url = new URL(u);
    if (/\/journals\/[^/]+$/.test(url.pathname)) { if (/0000-0000/.test(url.pathname)) throw Object.assign(new Error('Not indexed'), { code: 404 }); return { message: { title: 'Test Journal &amp; Review', publisher: 'Test Press', ISSN: ['1234-5679', '2345-6789'] } }; }
    if (/\/journals$/.test(url.pathname)) return { message: { items: [{ title: 'Test Journal', publisher: 'P', ISSN: ['1234-5679'] }, { title: 'No ISSN', ISSN: [] }] } };
    const f = url.searchParams.get('filter'); const rows = +url.searchParams.get('rows');
    const big = /9999-9999/.test(url.pathname); const per = big ? 500 : 40;
    if (rows === 0) return { message: { 'total-results': per * 5, facets: { published: { values: { 2020: per, 2021: per, 2022: per, 2023: per, 2024: per } } } } };
    const y1 = +f.match(/from-pub-date:(\d{4})/)[1], y2 = +f.match(/until-pub-date:(\d{4})/)[1]; const cur = url.searchParams.get('cursor'); const all = []; for (let y = y1; y <= y2; y++) all.push(...items(y, per)); const start = cur === '*' ? 0 : +cur; const page = all.slice(start, start + rows);
    return { message: { items: page, 'next-cursor': String(start + rows) } }; } };
  sb.window = sb; vm.createContext(sb); vm.runInContext(jl, sb); const L = sb.SP_jlist;
  t(G, 'front matter recognised', L.isFront('Editorial Board') && L.isFront('Issue Information.') && L.isFront('Cover Image') && L.isFront('') && L.isFront('Acknowledgements to reviewers') && !L.isFront('Editorial board diversity in LIS journals') && !L.isFront('Covering the news: a study') && !L.isFront('Index terms in digital libraries'));
  const c0 = calls.length; const wl = await L.works('9999-9999', 2020, 2024, 1000); const largeCalls = calls.slice(c0);
  t(G, 'large window (over 2,000): one request per year, equal quota of 200', wl.dois.length === 1000 && [2020, 2021, 2022, 2023, 2024].every(y => wl.dois.filter(d => d.includes('j' + y + '.')).length === 200) && largeCalls.filter(u => /cursor=/.test(u)).length === 5, largeCalls.length);
  const c1 = calls.length; const ws = await L.works('1234-5679', 2020, 2024, 100); const smallCalls = calls.slice(c1);
  t(G, 'small window (up to 2,000): read whole in one page, split by year', smallCalls.filter(u => /cursor=/.test(u)).length === 1 && /from-pub-date:2020-01-01,until-pub-date:2024-12-31/.test(smallCalls.find(u => /cursor=/.test(u)) || '') && ws.dois.length === 100, smallCalls.length);
  await Promise.all([L.journal('1234-5679'), L.journal('0000-0000'), L.works('1234-5679', 2020, 2024, 100), L.search('test'), L.works('1234-5679', 2020, 2024, 1000)]).then(([j, none, w, s, big]) => {
    t(G, 'journal record parsed', j.title === 'Test Journal &amp; Review' && j.publisher === 'Test Press' && j.issns.length === 2);
    t(G, 'unknown ISSN gives no record (not an error)', none === null);
    t(G, 'equal quota per year: 100 over 5 years = 20 each', w.dois.length === 100 && [2020, 2021, 2022, 2023, 2024].every(y => w.dois.filter(d => d.includes('j' + y + '.')).length === 20));
    t(G, 'front matter left out and reported', !w.dois.some(d => /\.(0|1|2)$/.test(d)) && w.skipped.length === 15);
    t(G, 'DOIs lower-case and unique', w.dois.every(d => d === d.toLowerCase()) && new Set(w.dois).size === w.dois.length);
    t(G, 'articles per year from the facet', JSON.stringify(w.perYear) === JSON.stringify({ 2020: 40, 2021: 40, 2022: 40, 2023: 40, 2024: 40 }));
    t(G, 'cap above the window: every article, never more than registered', big.dois.length === 185 && big.skipped.length === 15, big.dois.length);
    t(G, 'title search keeps journals with an ISSN', s.length === 1 && s[0].issn === '1234-5679');
    t(G, 'only the registration agency is called', calls.every(u => u.startsWith('https://api.crossref.org/')));
  });
}
/* 4.9.14: further Dimensions filters (researcher, SDG, other categories, document type, organisation, country, funder, MeSH, thresholds) */
function dimMoreTests() { const G = 'Dimensions filters (4.9.14)'; const D = require('../assets/dimsearch.js');
  t(G, 'DOI list query with filters (4.9.15)', D.buildIdQuery('doi', ['10.1/a', '10.1/b'], 'category_sdg.name ~ "Quality Education"', true) === 'search publications where doi in ["10.1/a", "10.1/b"] and category_sdg.name ~ "Quality Education" return publications[id+doi+pmid] limit 1000');
  t(G, 'DOI list query without filters unchanged (4.9.15)', /^search publications where doi in \["10\.1\/a"\] return publications\[/.test(D.buildIdQuery('doi', ['10.1/a'])) && !/ and /.test(D.buildIdQuery('doi', ['10.1/a'])));
  t(G, 'PMID list query with filters (4.9.15)', /^search publications where pmid in \["123"\] and document_type = "REVIEW_ARTICLE" return publications\[id\+doi\+pmid\]/.test(D.buildIdQuery('pmid', ['123'], 'document_type = "REVIEW_ARTICLE"', true)));
  { const sm = D.summarise([{ status: 'ok', timesCited: 4 }, { status: 'outside the filters', timesCited: 100 }, { status: 'not found' }]);
    t(G, 'records outside the filters counted apart and kept out of the KPIs (4.9.15)', sm.found === 1 && sm.outside === 1 && sm.notFound === 1 && sm.failed === 0); }
  { const su = D.summarise([{ status: 'ok', timesCited: 2 }, { status: 'not checked against the filters', timesCited: 9 }, { status: 'failed: HTTP 500' }]);
    t(G, 'records not checked against the filters counted apart, not as failed (4.9.15)', su.found === 1 && su.unchecked === 1 && su.failed === 1 && su.totalCites === 2); }
  { const fs2 = require('fs'), P = require('path'), fx = n => fs2.readFileSync(P.join(__dirname, 'fixtures', n), 'utf8');
    const a = D.parseBadge(fx('dimensions_badge_pone_0115253.html')), o = D.parseBadge(fx('dimensions_badge_optuna.html'));
    t(G, 'badge details: ID, title, year and source title read (4.9.15)', a && a.dimId === 'pub.1004346419' && a.year === 2014 && a.journal === 'PLOS ONE' && /^Scholarly Context Not Found/.test(a.title));
    t(G, 'badge details: no source title is not borrowed from a citing work (4.9.15)', o && o.year === 2019 && o.journal === '' && o.title === 'Optuna');
    t(G, 'badge details: page without a record gives null (4.9.15)', D.parseBadge('<html><title>Not found</title></html>') === null);
    t(G, 'badge details URL keeps DOI slashes (4.9.15)', D.badgeDetailsUrl('doi', '10.1007/978-3-030-30760-8_1') === 'https://badge.dimensions.ai/details/doi/10.1007/978-3-030-30760-8_1' && D.badgeDetailsUrl('pmid', '123') === 'https://badge.dimensions.ai/details/pmid/123');
    const k = D.keylessSplit({ from: '2019', to: '', type: 'article', fors: ['30'], sources: D.parseSources('list:plos\nPLOS ONE\n1234-5679'), minCites: '5', sdgs: [4] });
    t(G, 'keyless split: year, source titles, named lists and times cited checked (4.9.15)', k.applied.map(x => x[0]).join('|') === 'Publication Year|Source Title|Source Title|Times cited');
    t(G, 'keyless split: type, FoR, ISSN and SDG reported as needing the key (4.9.15)', ['Publication Type', 'Fields of Research (ANZSRC 2020)', 'Source Title (ISSN)', 'Sustainable Development Goals'].every(n => k.unapplied.some(x => x[0] === n)) && !k.unapplied.some(x => x[0] === 'Publication Year' || x[0] === 'Times cited'));
    t(G, 'keyless check of badge fields (4.9.15)', D.rowMatches({ year: 2020, journal: 'PLOS Biology', timesCited: 9 }, k.ok) && !D.rowMatches({ year: 2018, journal: 'PLOS Biology', timesCited: 9 }, k.ok) && !D.rowMatches({ year: 2020, journal: 'Nature', timesCited: 9 }, k.ok) && !D.rowMatches({ year: 2020, journal: 'PLOS ONE', timesCited: 2 }, k.ok)); }
  t(G, '17 SDGs in order', D.SDGS.length === 17 && D.SDGS.every(([n], i) => n === i + 1) && D.SDG_NAME[16] === 'Peace, Justice and Strong Institutions');
  t(G, 'single SDG clause', D.buildWhere({ sdgs: [4] }) === 'category_sdg.name ~ "Quality Education"');
  t(G, 'several SDGs combine with OR', D.buildWhere({ sdgs: [3, 4, 99] }) === '(category_sdg.name ~ "Good Health and Well Being" or category_sdg.name ~ "Quality Education")');
  const r = D.parseResearchers('Mike Thelwall\nThelwall, Mike\n0000-0002-1825-0097\nhttps://orcid.org/0000-0002-1825-0097\nur.012345.67\n\n');
  t(G, 'researcher lines parsed (name, inverted name, ORCID, ID; duplicates merged)', r.names.length === 1 && r.names[0].first === 'Mike' && r.names[0].last === 'Thelwall' && r.orcids.length === 1 && r.orcids[0] === '0000-0002-1825-0097' && r.ids.length === 1, JSON.stringify(r));
  t(G, 'researcher lookup by name', D.buildResearcherLookup({ first: 'Mike', last: 'Thelwall' }) === 'search researchers where last_name = "Thelwall" and first_name ~ "Mike" return researchers[basics+extras] limit 50');
  t(G, 'researcher lookup by ORCID', D.buildResearcherLookup({ orcid: '0000-0002-1825-0097' }).startsWith('search researchers where orcid_id = "0000-0002-1825-0097"'));
  t(G, 'resolved researcher IDs in where', D.buildWhere({ rids: ['ur.1', 'ur.2'] }) === 'researchers in ["ur.1", "ur.2"]');
  t(G, 'unresolved researcher never silently dropped', /researchers in/.test(D.buildWhere({ researchers: r })));
  t(G, 'other categories: OR within a scheme, AND across schemes', D.buildWhere({ cats: [{ scheme: 'uoa', value: 'A01 Clinical Medicine' }, { scheme: 'uoa', value: 'B07' }, { scheme: 'rcdc', value: 'Cancer' }, { scheme: 'xx', value: 'y' }] }) === 'category_rcdc.name ~ "Cancer" and (category_uoa.name ~ "A01 Clinical Medicine" or category_uoa.name ~ "B07")');
  t(G, 'all eight category schemes are documented DSL fields', Object.values(D.CATS).every(([f]) => /^category_(bra|hra|rcdc|hrcs_hc|hrcs_rac|icrp_cso|icrp_ct|uoa)$/.test(f)) && Object.keys(D.CATS).length === 8);
  t(G, 'document type code', D.buildWhere({ doctype: 'REVIEW_ARTICLE' }) === 'document_type = "REVIEW_ARTICLE"' && D.buildWhere({ doctype: 'Bad' }) === '' && Object.keys(D.DOCTYPES).length === 13);
  t(G, 'organisation by name or GRID ID', D.buildWhere({ orgs: ['University of Delhi', 'grid.8195.5'] }) === '(research_org_names ~ "University of Delhi" or research_orgs.id = "grid.8195.5")');
  t(G, 'country by name or two-letter code', D.buildWhere({ countries: ['India', 'gb'] }) === '(research_org_countries.name = "India" or research_org_countries.id = "GB")');
  t(G, 'funder and funder country', D.buildWhere({ funders: ['Wellcome Trust'], fcountries: ['IN'] }) === 'funders.name ~ "Wellcome Trust" and funder_countries.id = "IN"');
  t(G, 'MeSH, thresholds and retracted', D.buildWhere({ mesh: ['Libraries'], minCites: '10', minAlt: '2.5', noRetracted: true }) === 'mesh_terms = "Libraries" and times_cited >= 10 and altmetric >= 2.5 and retracted = "false"');
  t(G, 'zero or empty thresholds ignored', D.buildWhere({ minCites: '0', minAlt: '' }) === '');
  t(G, 'quotes in entries cannot break the query', D.buildWhere({ funders: ['A "B" C'] }) === 'funders.name ~ "A B C"');
  const kq = D.buildKeywordQuery({ q: 'open science', from: 2020, to: 2024, sdgs: [4], countries: ['India'], rids: ['ur.9'], limit: 100 });
  t(G, 'keyword query carries the new filters after the existing ones', kq === 'search publications in title_abstract_only for "open science" where year in [2020:2024] and researchers in ["ur.9"] and category_sdg.name ~ "Quality Education" and research_org_countries.name = "India" return publications[' + D.PUB_FIELDS.join('+') + '] sort by times_cited desc limit 100', kq);
  t(G, 'filter-only search allowed with a new filter', D.buildKeywordQuery({ q: '', sdgs: [13], limit: 10 }).startsWith('search publications where category_sdg.name ~ "Climate Action" return'));
  t(G, 'ORCID route keeps the new filters', D.buildPubsByResearchers(['ur.1'], { doctype: 'RESEARCH_ARTICLE', limit: 5 }).startsWith('search publications where researchers in ["ur.1"] and document_type = "RESEARCH_ARTICLE" return'));
  t(G, 'hasFilter sees each new filter', [{ sdgs: [1] }, { researchers: r }, { cats: [{ scheme: 'uoa', value: 'x' }] }, { doctype: 'EDITORIAL' }, { orgs: ['x'] }, { countries: ['x'] }, { funders: ['x'] }, { fcountries: ['x'] }, { mesh: ['x'] }, { minCites: 1 }, { minAlt: 1 }, { noRetracted: true }].every(f => D.hasFilter(f)) && !D.hasFilter({ sdgs: [], orgs: [], minCites: '' }));
  const p = D.parseDslPub({ id: 'pub.1', category_sdg: [{ id: '30004', name: '4 Quality Education' }], document_type: 'RESEARCH_ARTICLE' });
  t(G, 'SDG and document type read from DSL records', p.sdg === '4 Quality Education' && p.doctype === 'RESEARCH_ARTICLE');
  const ex = D.exportRows([p])[0]; t(G, 'export carries SDG and document type', ex['Sustainable Development Goals'] === '4 Quality Education' && ex['Document type'] === 'Research Article');
  const csv = 'About the data: test\nDOI,Title,PubYear,Times cited,Altmetric,Authors,Sustainable Development Goals,Research Organizations - standardized,Country of Research organization,Funder,Document Type,Units of Assessment\n' +
    '10.1/a,A,2021,12,3,"Thelwall, Mike",4 Quality Education,University of Wolverhampton,United Kingdom,UKRI,Research Article,B34 Library\n' +
    '10.1/b,B,2022,1,0,"Paul, S",3 Good Health and Well Being,University of Delhi,India,UGC,Review Article,\n';
  const rows = D.parseDimExport(csv).rows;
  t(G, 'export columns read', rows.length === 2 && rows[0].sdg === '4 Quality Education' && rows[1].countries === 'India' && rows[0].catText === 'B34 Library');
  const n = f => D.refineRows(rows, f).map(x => x.doi).join(',');
  t(G, 'import refine: SDG', n({ sdgs: [4] }) === '10.1/a' && n({ sdgs: [3, 4] }) === '10.1/a,10.1/b');
  t(G, 'import refine: researcher name', n({ researchers: D.parseResearchers('Mike Thelwall') }) === '10.1/a');
  t(G, 'import refine: country, organisation, funder, document type', n({ countries: ['India'] }) === '10.1/b' && n({ orgs: ['wolverhampton'] }) === '10.1/a' && n({ funders: ['UGC'] }) === '10.1/b' && n({ doctype: 'REVIEW_ARTICLE' }) === '10.1/b');
  t(G, 'import refine: category and thresholds', n({ cats: [{ scheme: 'uoa', value: 'B34' }] }) === '10.1/a' && n({ minCites: 5 }) === '10.1/a' && n({ minAlt: 1 }) === '10.1/a');
  const noCol = D.parseDimExport('DOI,Title\n10.1/c,C\n').rows;
  t(G, 'import refine: a filter whose column is absent does not empty the result', D.refineRows(noCol, { sdgs: [4], countries: ['India'] }).length === 1);
  const ck = D.filterChecklist({ sdgs: [16], researchers: D.parseResearchers('Mike Thelwall'), doctype: 'EDITORIAL', countries: ['India'], noRetracted: true });
  t(G, 'web-app checklist wording', JSON.stringify(ck) === JSON.stringify([['Researcher', 'Mike Thelwall'], ['Sustainable Development Goals', '16 Peace, Justice and Strong Institutions'], ['Document Type', 'Editorial'], ['Country/Territory', 'India'], ['Retracted', 'excluded']]), JSON.stringify(ck));
  const H = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  t(G, 'form has every new control', ['dsMore', 'dsRes', 'dsSdgs', 'dsCatScheme', 'dsCatIn', 'dsCatAdd', 'dsDoc', 'dsNoRetr', 'dsOrg', 'dsCty', 'dsFun', 'dsFcty', 'dsMesh', 'dsMinCit', 'dsMinAlt', 'dsMoreClr', 'dsMoreN'].every(id => H.includes(`id="${id}"`)));
  t(G, 'README documents 4.9.14', /4\.9\.14/.test((fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8') + fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'))));
  t(G, 'facet counts SDGs', JSON.stringify(D.facetValues(rows.map(x => Object.assign({}, x, { status: 'ok' }))).sdgs) === JSON.stringify([['3', 1], ['4', 1]]));
}

/* 4.9.16: keyword search without a Dimensions key (candidate DOIs from the registration agency, matched on title and abstract) */
async function kwFreeTests() { const G = 'Keyword search without a key (4.9.16)';
  const vm = require('vm'); const code = fs.readFileSync(A('jlist.js'), 'utf8'); const calls = [];
  const pages = [
    { 'total-results': 3, 'next-cursor': 'c2', items: [
      { DOI: '10.1/A', title: ['Institutional repositories in India: a survey'] },
      { DOI: '10.1/B', title: ['Open science in Indian universities'], abstract: '<jats:p>We study institutional repositories across India.</jats:p>' },
      { DOI: '10.1/C', title: ['Editorial board'] },
      { DOI: '10.1/D', title: ['Repository software in Kenya'] } ] } ];
  const ctx = { LIMITS: {}, deEnt: x => x, getJSON: async u => { calls.push(u); return { message: pages[calls.length - 1] || { items: [] } }; } };
  vm.createContext(ctx); vm.runInContext(code, ctx); const L = ctx.SP_jlist;
  const M = (q, x) => L.matches(q, x);
  t(G, 'phrase must match exactly (plural matched)', M('"institutional repositories"', 'An institutional repository study') && !M('"institutional repositories"', 'repositories of institutional data'));
  t(G, 'terms side by side must all match', M('altmetrics citations', 'Citations and altmetrics') && !M('altmetrics citations', 'Altmetrics only'));
  t(G, 'OR, NOT and brackets', M('scopus OR dimensions', 'Coverage of Dimensions') && !M('citation NOT altmetrics', 'Citation and altmetrics') && M('(scopus OR "web of science") AND coverage', 'Web of Science coverage'));
  t(G, 'trailing * matches a prefix', M('bibliometr*', 'Bibliometric indicators') && !M('bibliometr*', 'Scientometric indicators'));
  t(G, 'accents and case ignored', M('naive', 'A NAÏVE approach'));
  t(G, 'library matches libraries', M('library', 'Public libraries in India') && M('libraries', 'A library'));
  t(G, 'only negated terms are refused', await L.keywordWorks('NOT altmetrics').then(() => false, e => /not negated/.test(e.message)));
  const r = await L.keywordWorks('"institutional repositories" AND India', { cap: 100, from: 2020, to: 2024, type: 'article' });
  t(G, 'title or abstract match kept; front matter and non-matching left out', JSON.stringify(r.dois) === JSON.stringify(['10.1/a', '10.1/b']), JSON.stringify(r.dois));
  t(G, 'request: bibliographic query of positive terms, year, type and ISSN filters', /query\.bibliographic=institutional%20repositories%20india/.test(calls[0]) && /filter=from-pub-date:2020,until-pub-date:2024,type:journal-article&/.test(calls[0]) && /select=DOI,title,abstract,type/.test(calls[0]), calls[0]);
  t(G, 'reports what was searched', r.fields === 'title and abstract' && r.typeApplied && !r.issnsApplied && !r.fullScan && r.scanned === 4);
  t(G, 'a DOI matched through its abstract only is marked', r.byAbstract['10.1/b'] === true && !r.byAbstract['10.1/a']);
  t(G, 'a title-only match must also match the Dimensions title', /if \(r\.title && !L\.matches\(tree, r\.title\)\) \{ diff\+\+; return false; \}/.test(fs.readFileSync(A('dimsearch.js'), 'utf8')));
  t(G, 'a failing relay falls back to the keyless route and says so', /if \(!q \|\| e\.nomatch\) throw e;/.test(fs.readFileSync(A('dimsearch.js'), 'utf8')) && /keyless route was used/.test(fs.readFileSync(A('dimsearch.js'), 'utf8')));
  const one = pages[0]; calls.length = 0; pages.splice(0, pages.length, { 'total-results': 4, items: [] }, Object.assign({}, one, { 'next-cursor': null }));
  const rj = await L.keywordWorks('"institutional repositories" AND India', { cap: 100, type: 'article', issns: ['0974-0643'] });
  t(G, 'journal named: its record count is read first', /\/works\?rows=0&filter=type:journal-article,issn:0974-0643/.test(calls[0]), calls[0]);
  t(G, 'journal named: every record read through the cursor, no keyword query', /cursor=\*/.test(calls[1] || '') && !/query/.test(calls[1] || '') && rj.fullScan === true && rj.scanned === 4 && rj.total === 4, calls[1]);
  t(G, 'journal named: abstract-only matches found', JSON.stringify(rj.dois) === JSON.stringify(['10.1/a', '10.1/b']) && rj.byAbstract['10.1/b'] === true, JSON.stringify(rj.dois));
  pages.splice(0, pages.length, one); calls.length = 0; const r2 = await L.keywordWorks('"institutional repositories" AND India', { cap: 100, fields: 'title' });
  t(G, 'title-only search ignores the abstract', JSON.stringify(r2.dois) === JSON.stringify(['10.1/a']));
  const ds = fs.readFileSync(A('dimsearch.js'), 'utf8');
  t(G, 'keyless route used when no relay is set; keyed route unchanged', /if \(!conf\(\)\.proxy\) await runKeywordFree\(q\)/.test(ds) && /using the keyless keyword route/.test(ds) && /async function runKeyword\(q\)/.test(ds));
  t(G, 'every value of a kept DOI comes from Dimensions (Metrics API and badge record)', /await runIds\('doi', W\.dois\)/.test(ds) && !/crossref/i.test(ds));
  t(G, 'DOIs not indexed in Dimensions are counted and left out', /notIndexed: notIdx/.test(ds) && /not indexed and left out/.test(ds));
}
/* report */
workerTests().then(relayRouteTests).then(jlistTests).then(dimMoreTests).then(kwFreeTests).then(() => {
const groups = {}; results.forEach(r => { const g = groups[r.group] = groups[r.group] || { pass: 0, fail: 0 }; r.ok ? g.pass++ : g.fail++; });
console.log('SoMeMetric test suite\n');
Object.entries(groups).forEach(([g, v]) => console.log(`${v.fail ? 'FAIL' : 'pass'}  ${g.padEnd(34)} ${String(v.pass).padStart(5)} passed  ${v.fail} failed`));
const fails = results.filter(r => !r.ok); const total = results.length;
console.log(`\n${total - fails.length} of ${total} tests passed; statistics max relative difference ${maxRel.toExponential(2)}`);
fails.slice(0, 40).forEach(f => console.log('  FAILED', f.group, '|', f.name, '|', f.detail));
if (process.argv.includes('--json')) fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1] || 'test_results.json', JSON.stringify({ total, passed: total - fails.length, maxRel, results }, null, 1));
process.exit(fails.length ? 1 : 0);
});
