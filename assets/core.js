/* SoMeMetric core: settings, throttled fetching, source connectors, bulk retrieval, derivation */
'use strict';
const MAX_RUN = 5000;
/* Altmetric tracks the output (Mendeley readers are listed) but shows no Attention Score in Context yet */
const DEMO_ONLY = 'Tracked; no Attention Score yet (demographics only)';
const stReturned = st => st === 'ok' || st === DEMO_ONLY;
/* answers that mean the provider holds no such record (not a failed request): never retried, shown grey */
const NO_CTX = 'Altmetric shows no Attention Score in Context for this output';
const stNone = st => st === 'Not indexed' || st === 'No Altmetric attention recorded' || st === NO_CTX; /* DOIs per bulk, author, journal or identifier run (raised from 2,000 in 4.9.12) */
const SP_VERSION = '4.9';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { toast('Browser storage is unavailable or full; the setting was not saved.'); return false; } }, del(k) { try { localStorage.removeItem(k); } catch { } } };
function orcidValid(id) { const d = String(id || '').replace(/-/g, '').toUpperCase(); if (!/^\d{15}[\dX]$/.test(d)) return false; let t = 0; for (let i = 0; i < 15; i++) t = (t + +d[i]) * 2; const r = (12 - t % 11) % 11; return d[15] === (r === 10 ? 'X' : String(r)); }
function issnValid(issn) { const d = String(issn || '').replace(/-/g, '').toUpperCase(); if (!/^\d{7}[\dX]$/.test(d)) return false; let t = 0; for (let i = 0; i < 7; i++) t += +d[i] * (8 - i); const r = (11 - t % 11) % 11; return d[7] === (r === 10 ? 'X' : String(r)); }
const isNum = v => typeof v === 'number' && !Number.isNaN(v);
const fmt = (n, dp = 2) => !isNum(n) ? '–' : (Number.isInteger(n) ? n.toLocaleString('en-GB') : n.toLocaleString('en-GB', { maximumFractionDigits: dp }));
const deEnt = t => String(t || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const enc = d => encodeURIComponent(d);
function toast(m, t = 3200) { const e = $('#toast'); if (!e) return; e.textContent = m; e.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => e.classList.remove('show'), t); }

/* ---------------- settings ---------------- */
/* Indicators come from two providers only: Dimensions (citations, FCR, RCR) and Altmetric (attention).
   Bibliographic metadata (title, journal, publication date, authors) are read from the public Dimensions
   record of each DOI (badge.dimensions.ai), because the Dimensions Metrics API returns numbers only; DataCite is
   used only for DataCite DOIs (datasets, software) that Dimensions does not hold. */
const ALT_W = { news: 8, blogs: 5, podcasts: 5, policy: 3, guidelines: 3, patents: 3, wikipedia: 3, seminars: 3, peer: 1, weibo: 1, gplus: 1, f1000: 1, syllabi: 1, linkedin: 0.5, x: 0.25, bluesky: 0.25, facebook: 0.25, reddit: 0.25, pinterest: 0.25, qna: 0.25, youtube: 0.25, mendeley: 0 };
const PALETTES = {
  okabe: { name: 'Okabe–Ito (colour-blind safe)', c: ['#0072B2', '#D55E00', '#009E73', '#E69F00', '#CC79A7', '#56B4E9', '#F0E442', '#000000', '#999999'] },
  tol: { name: 'Paul Tol muted (colour-blind safe)', c: ['#332288', '#CC6677', '#117733', '#DDCC77', '#882255', '#88CCEE', '#44AA99', '#999933', '#AA4499'] },
  grey: { name: 'Greyscale (print)', c: ['#111111', '#555555', '#888888', '#aaaaaa', '#333333', '#777777', '#cccccc', '#000000', '#999999'] }
};
const ATT_IDX = { news: 1, blogs: 3, policy: 0, patents: 2, wikipedia: 5, x: 4, facebook: 6, bluesky: 8, reddit: 7, youtube: 4, podcasts: 3, guidelines: 2, peer: 5, qna: 8 };
const cfg = {
  get email() { return LS.get('sp_email') || ''; },
  get alt() { return LS.get('sp_alt') || ''; },
  get palette() { return LS.get('sp_pal') || 'okabe'; },
  get dpi() { return +(LS.get('sp_dpi') || 300); }
};
const pal = () => (PALETTES[cfg.palette] || PALETTES.okabe).c;
const attColor = k => pal()[ATT_IDX[k] ?? 7];
const mailtoQ = () => cfg.email ? `mailto=${enc(cfg.email)}` : '';

/* ---------------- DOI parsing ---------------- */
/* the optional tail keeps SICI-style DOIs whole, e.g. 10.1130/0091-7613(1995)023<0821:TROTPA>2.3.CO;2 */
const DOI_RE = /10\.\d{4,9}\/[^\s"'<>,;{}\]\[|\\]+(?:<[^\s"'<>]*:[^\s"'<>]*>[^\s"'<>,;{}\]\[|\\]*(?:;[0-9][0-9A-Za-z-]*)?)?/gi;
function cleanDoi(s) {
  if (!s) return '';
  try { s = decodeURIComponent(String(s).trim()); } catch { s = String(s).trim(); }
  s = s.replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  const m = s.match(/10\.\d{4,9}\/\S+/i); if (!m) return '';
  return m[0].replace(/[.)\]}>]+$/, '').toLowerCase();
}
function extractDois(text) { const out = new Set(); (String(text).replace(/%2F/gi, '/').replace(/%28/gi, '(').replace(/%29/gi, ')').replace(/%3A/gi, ':').match(DOI_RE) || []).forEach(d => { const c = cleanDoi(d); if (c) out.add(c); }); return [...out]; }

/* ---------------- throttled fetch ---------------- */
const LIMITS = {
  'badge.dimensions.ai': { c: 4, gap: 60 }, 'api.datacite.org': { c: 3, gap: 100 }, 'metrics-api.dimensions.ai': { c: 4, gap: 40 },
  'api.altmetric.com': { c: 1, gap: 1000 }, 'altmetric-badge': { c: 4, gap: 120 }, 'altmetric-context': { c: 3, gap: 150 }, 'pub.orcid.org': { c: 2, gap: 200 },
  'api.elsevier.com': { c: 2, gap: 150 }
};
const Q = {};
async function throttled(host, fn) {
  const L = LIMITS[host] || { c: 4, gap: 50 };
  const q = Q[host] = Q[host] || { active: 0, last: 0, wait: [] };
  while (q.active >= L.c) await new Promise(r => q.wait.push(r));
  q.active++;
  try { const d = q.last + L.gap - Date.now(); if (d > 0) await sleep(d); q.last = Date.now(); return await fn(); }
  finally { q.active--; const n = q.wait.shift(); n && n(); }
}
/* Copy to the clipboard. Three routes, so copying works on GitHub Pages, from a local file, over plain http,
   inside an embedding frame and in older browsers: 1) Clipboard API, 2) hidden textarea + execCommand('copy'),
   3) a dialog with the text pre-selected for Ctrl+C. Resolves to true when the text reached the clipboard. */
function copyFallback(text) {
  const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.appendChild(ta); const sel = document.getSelection(), prev = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
  ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove(); if (prev && sel) { sel.removeAllRanges(); sel.addRange(prev); } return ok;
}
function copyManual(text) {
  let d = document.getElementById('copyDlg');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'copyDlg'; d.setAttribute('aria-labelledby', 'copyDlgH');
    d.innerHTML = '<h2 id="copyDlgH" class="h3">Copy the text</h2><p class="muted text-sm mt-1">This browser did not allow automatic copying. The text is selected: press Ctrl+C (Cmd+C on a Mac), then close.</p><label class="sr-only" for="copyDlgT">Text to copy</label><textarea id="copyDlgT" class="field mono mt-3" rows="7" readonly></textarea><div class="flex justify-end mt-3"><button type="button" class="btn" id="copyDlgX">Close</button></div>';
    document.body.appendChild(d); d.querySelector('#copyDlgX').onclick = () => d.close();
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
  }
  const t = d.querySelector('#copyDlgT'); t.value = text;
  if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  setTimeout(() => { t.focus(); t.select(); }, 30);
}
async function copyText(text, okMsg = 'Copied') {
  text = String(text ?? '').replace(/\u00a0/g, ' ').trim();
  const say = m => (typeof toast === 'function' ? toast(m) : null);
  if (!text) { say('Nothing to copy yet'); return false; }
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); say(okMsg); return true; }
  } catch { /* blocked (frame, focus, permissions): try the next route */ }
  if (copyFallback(text)) { say(okMsg); return true; }
  copyManual(text); return false;
}
function httpErr(msg, code) { const e = new Error(msg); e.code = code; return e; }
async function rawJSON(url, opts, timeout) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeout);
  try {
    const r = await fetch(url, { ...opts, ...((typeof SP !== 'undefined' && SP.fresh) ? { cache: 'no-store' } : {}), signal: ac.signal });
    if (r.status === 404) throw httpErr('Not indexed', 404);
    if (r.status === 429) throw httpErr('Rate limited (429)', 429);
    if (r.status === 401 || r.status === 403) throw httpErr('Access denied (' + r.status + ')', r.status);
    if (!r.ok) throw httpErr('HTTP ' + r.status, r.status);
    const tx = await r.text(); try { return JSON.parse(tx); } catch { throw httpErr('Non-JSON response', 'parse'); }
  } catch (e) { if (e.name === 'AbortError') throw httpErr('Timeout', 'timeout'); if (e.message === 'Failed to fetch') throw httpErr('Network / CORS block or rate limit', 'net'); throw e; }
  finally { clearTimeout(t); }
}
async function getJSON(url, opts = {}, timeout = 25000, tries = 5) {
  const host = new URL(url).host;
  if (typeof SP !== 'undefined' && SP.probe) { tries = 1; timeout = Math.min(timeout, 8000); } // availability probe: one quick attempt
  for (let i = 0; i < tries; i++) {
    try { const j = await throttled(host, () => rawJSON(url, opts, timeout)); if (Q[host]) Q[host].fails = 0; return j; }
    catch (e) {
      if (e.code === 404 && Q[host]) Q[host].fails = 0;
      const fatal = e.code === 404 || (isNum(e.code) && e.code >= 400 && e.code < 429) || e.code === 'parse';
      if (fatal) throw e;
      const q = Q[host] = Q[host] || { active: 0, last: 0, wait: [] };
      q.fails = (q.fails || 0) + 1;
      // circuit breaker: a run of transient failures usually means the provider is throttling this IP; cool down the whole host
      const cool = q.fails >= 8 ? 45000 : 0;
      if (i === tries - 1) throw e;
      const back = Math.max(cool, e.code === 429 ? 3000 * 2 ** i : 1500 * 2 ** i);
      q.last = Math.max(q.last, Date.now() + back); // pause the whole host queue
      if (cool) q.fails = 0;
      await sleep(back + Math.random() * 400);
    }
  }
}

/* ---------------- source registry ---------------- */
const SOURCES = [
  { id: 'dimbadge', name: 'Dimensions record (bibliographic)', key: 'No', limit: 'Fair use', gives: 'Bibliographic fields from the public Dimensions record of the DOI: title, journal, publication date, author names, PubMed ID and the Dimensions publication ID (no indicators are taken from this page; citations come from the Dimensions Metrics API)', ep: 'https://badge.dimensions.ai/details/doi/{doi}', docs: 'https://badge.dimensions.ai/', group: 'Metadata' },
  { id: 'datacite', name: 'DataCite', key: 'No', limit: 'Generous', gives: 'Datasets and software (Zenodo, Figshare, Dryad): metadata, citations, views, downloads', ep: 'https://api.datacite.org/dois/{doi}', docs: 'https://support.datacite.org/docs/api', group: 'Metadata' },
  { id: 'dimensions', name: 'Dimensions Metrics API', key: 'No', limit: 'Fair use', gives: 'Times cited, recent citations (two years), Field Citation Ratio, Relative Citation Ratio', ep: 'https://metrics-api.dimensions.ai/doi/{doi}', docs: 'https://www.dimensions.ai/products/all-products/metrics-api/', group: 'Citations' },
  { id: 'altbadge', name: 'Altmetric badge (free embed)', key: 'No', limit: 'Badge fair use', gives: 'Altmetric Attention Score as published by Altmetric and Altmetric mention counts (X, news, blogs, policy, patents, Wikipedia, Bluesky, Reddit, Facebook Pages, YouTube), the same values as altmetric.com', ep: 'https://embed.altmetric.com/assets/embed.js (badge with data-doi="{doi}")', docs: 'https://www.altmetric.com/solutions/altmetric-badges/', group: 'Attention' },
  { id: 'altmetric', name: 'Altmetric API (own key only)', key: 'Required', limit: 'Per licence', gives: 'Altmetric Attention Score as published by Altmetric and counts, only when your own key is entered', ep: 'https://api.altmetric.com/v1/doi/{doi}?key=…', docs: 'https://www.altmetric.com/solutions/altmetric-api/', group: 'Attention' },
  { id: 'altctx', name: 'Altmetric Attention Score in Context and demographics (via relay)', key: 'Relay', limit: 'One public page per DOI', gives: 'Altmetric\'s own journal attention (rank among outputs from the same journal, the journal\'s tracked outputs and mean Attention Score, percentiles against all outputs and outputs of similar age) and its audience breakdowns: Mendeley readers by professional status, discipline and country, X users by type and country', ep: 'https://www.altmetric.com/details/doi/{doi}', docs: 'https://help.altmetric.com/support/solutions/articles/6000233311', group: 'Attention' }
];
const SRC = Object.fromEntries(SOURCES.map(s => [s.id, s]));

/* ---------------- parsers ---------------- */
/* the publication object embedded in the public Dimensions record page (badge.dimensions.ai/details/doi/…) */
const jsonUnesc = v => String(v ?? '').replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, ' ').replace(/\\t/g, ' ').replace(/\\\//g, '/').replace(/\\\\/g, '\\').replace(/\s+/g, ' ').trim();
function parseDimRecord(html, doi) {
  const t = String(html || '').replace(/\\"/g, '"'); const k = t.indexOf('"publication":{"id":"pub.'); if (k < 0) return null;
  const e = t.indexOf('"citations":', k); const seg = t.slice(k, e > k ? e : k + 8000);
  const str = key => { const m = seg.match(new RegExp('"' + key + '":(null|"([\\s\\S]*?)")(?=,"[A-Za-z]+":|\\}|$)')); return m && m[2] != null ? jsonUnesc(m[2]) : ''; };
  const id = (seg.match(/"id":"(pub\.\d+)"/) || [])[1] || '', dd = str('doi');
  if (doi && dd && dd.toLowerCase() !== String(doi).toLowerCase()) return null;
  const date = (seg.match(/"publicationDate":"(\d{4}(?:-\d{2}){0,2})"/) || [])[1] || '';
  const jm = seg.match(/"journal":\{"title":"([\s\S]*?)"\}/); const journal = jm ? jsonUnesc(jm[1]) : '';
  const names = str('authorNames').split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
  return {
    id, title: deEnt(str('title')), journal: deEnt(journal), date, year: date ? +date.slice(0, 4) : null, pmid: (seg.match(/"pmid":"(\d+)"/) || [])[1] || '',
    authors: names.map((n, i) => { const w = n.split(' '); return { pos: i + 1, name: n, fam: w.length > 1 ? w[w.length - 1] : n, giv: w.slice(0, -1).join(' '), orcid: '', aff: '' }; }),
    abstract: '', type: '', publisher: ''
  };
}
/* ---------------- per-DOI fetchers ---------------- */
const fetchers = {
  async dimbadge(d) {
    return throttled('badge.dimensions.ai', async () => {
      const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 25000);
      let r; try { r = await fetch('https://badge.dimensions.ai/details/doi/' + encodeURI(d), { signal: ac.signal }); } catch (e) { throw httpErr(e.name === 'AbortError' ? 'Dimensions record timed out' : 'Dimensions record not reachable', 'net'); } finally { clearTimeout(to); }
      if (!r.ok) throw httpErr(r.status === 404 ? 'Not indexed' : 'HTTP ' + r.status, r.status);
      const v = parseDimRecord(await r.text(), d); if (!v) throw httpErr('Not indexed', 404); return v;
    });
  },
  async datacite(d) {
    const j = await getJSON(`https://api.datacite.org/dois/${enc(d)}`); const a = j.data.attributes;
    return { title: a.titles?.[0]?.title || '', publisher: typeof a.publisher === 'string' ? a.publisher : a.publisher?.name || '', year: a.publicationYear || null, type: a.types?.resourceTypeGeneral || '', authors: (a.creators || []).map((c, i) => ({ pos: i + 1, name: c.name, orcid: ((c.nameIdentifiers || []).find(n => /orcid/i.test(n.nameIdentifierScheme || ''))?.nameIdentifier || '').replace(/^https?:\/\/orcid\.org\//, ''), aff: (c.affiliation || []).map(x => x.name || x).join('; ') })), cites: a.citationCount ?? null, views: a.viewCount ?? null, downloads: a.downloadCount ?? null, subjects: (a.subjects || []).map(s => s.subject), abstract: (a.descriptions || [])[0]?.description || '', license: (a.rightsList || [])[0]?.rightsUri || '', funders: (a.fundingReferences || []).map(f => ({ name: f.funderName || '', award: f.awardNumber || '', doi: f.funderIdentifier || '' })) };
  },
  async dimensions(d) { const j = await getJSON(`https://metrics-api.dimensions.ai/doi/${enc(d)}`); return { cites: j.times_cited ?? null, recent: j.recent_citations ?? null, rcr: j.relative_citation_ratio ?? null, fcr: j.field_citation_ratio ?? null, link: `https://badge.dimensions.ai/details/doi/${d}` }; },
  async altmetric(d) {
    if (!cfg.alt) throw httpErr('No key configured', 'nokey');
    let j; try { j = await getJSON(`https://api.altmetric.com/v1/doi/${enc(d)}?key=${enc(cfg.alt)}`, {}, 25000, 2); } catch (e) { if (e.code === 404) throw httpErr('No Altmetric attention recorded', 404); throw e; }
    return altParse(j, 'Altmetric API (your key)');
  },
  async altbadge(d) { return throttled('altmetric-badge', () => altBadge(d)); },
  async altctx(d) { return altContext(d); }
};
/* ---------------- Altmetric Attention Score ----------------
   Altmetric's free badge (embed.js) is the route Altmetric provides for showing its score on any web page.
   The badge is rendered off-screen for each DOI and the data Altmetric attaches to it are read back, so the
   score and counts are exactly those shown on altmetric.com. No key is needed; with a key the API is used. */
/* The 23 attention sources Altmetric defines in its own badge code (display order as on altmetric.com).
   [key, flat field, label, Altmetric count fields summed, published weight (null = not published), note] */
const ALT_SOURCES = [
  ['news', 'altNews', 'News outlets', ['msm'], 8, ''],
  ['bookreviews', 'altBookRev', 'Book reviews', ['book_reviews'], null, 'weight not published'],
  ['blogs', 'altBlogs', 'Blogs', ['feeds'], 5, ''],
  ['policy', 'altPolicy', 'Policy sources', ['policies'], 3, ''],
  ['x', 'altX', 'X (Twitter) users', ['tweeters'], 0.25, ''],
  ['syllabi', 'altSyllabi', 'Syllabi (Open Syllabus)', ['syllabi'], 1, 'historical'],
  ['patents', 'altPatents', 'Patents', ['patents'], 3, ''],
  ['peer', 'altPeer', 'Peer review sites', ['peer_review_sites'], 1, ''],
  ['weibo', 'altWeibo', 'Weibo users', ['weibo'], 1, 'historical'],
  ['facebook', 'altFb', 'Facebook Pages', ['fbwalls'], 0.25, ''],
  ['wikipedia', 'altWiki', 'Wikipedia pages', ['wikipedia'], 3, ''],
  ['gplus', 'altGplus', 'Google+ users', ['gplus'], 1, 'historical'],
  ['linkedin', 'altLinkedin', 'LinkedIn forums', ['linkedin'], 0.5, 'historical'],
  ['reddit', 'altReddit', 'Reddit users', ['rdts'], 0.25, ''],
  ['pinterest', 'altPinterest', 'Pinterest users', ['pinners'], 0.25, 'historical'],
  ['f1000', 'altHighlights', 'Research highlight platforms (F1000 / Faculty Opinions)', ['f1000', 'rh'], 1, ''],
  ['qna', 'altQna', 'Q&A threads', ['forums', 'qna', 'qs'], 0.25, ''],
  ['youtube', 'altYoutube', 'Videos (YouTube)', ['videos'], 0.25, ''],
  ['misc', 'altMisc', 'Miscellaneous posts', ['unknown'], null, 'weight not published'],
  ['guidelines', 'altGuidelines', 'Clinical guideline sources', ['guidelines'], 3, ''],
  ['bluesky', 'altBluesky', 'Bluesky users', ['bluesky'], 0.25, ''],
  ['podcasts', 'altPodcasts', 'Podcast episodes', ['podcasts'], 5, ''],
  ['seminars', 'altSeminars', 'Seminar series', ['seminars'], 3, '']
];
/* summary indicators returned with every Altmetric record */
const ALT_TOTALS = [['posts', 'altPosts', 'Total mentions (posts)'], ['accounts', 'altAccounts', 'Unique accounts / outlets'], ['mendeley', 'altMendeley', 'Mendeley readers (Altmetric)'], ['citeulike', 'altCiteulike', 'CiteULike bookmarks (historical)'], ['connotea', 'altConnotea', 'Connotea bookmarks (historical)'], ['readers', 'altReaders', 'Readers, all reference managers']];
const ALT_KEYS = Object.fromEntries(ALT_SOURCES.map(x => [x[0], x[3][0]]).concat([['accounts', 'accounts'], ['posts', 'posts']]));
function altParse(j, via, shown) {
  const raw = +j.score; const c = {};
  for (const [k, , , f] of ALT_SOURCES) c[k] = f.reduce((a, x) => a + (+(j['cited_by_' + x + '_count'] || 0)), 0);
  c.posts = +(j.cited_by_posts_count || 0); c.accounts = +(j.cited_by_accounts_count || 0);
  const rd = j.readers || {}; c.mendeley = +(rd.mendeley || 0); c.citeulike = +(rd.citeulike || 0); c.connotea = +(rd.connotea || 0);
  c.readers = isNum(+j.readers_count) && j.readers_count !== undefined ? +j.readers_count : c.mendeley + c.citeulike + c.connotea;
  c.sources = ALT_SOURCES.filter(x => c[x[0]] > 0).length;
  /* altmetric.com and the badge show a whole number, rounded up (Math.ceil, as the badge itself does:
     97.00000000000003 is shown as 98). The badge's own displayed value is used when available. */
  /* bibliographic fields exist only in Altmetric API records (own key), not in the free badge data */
  const pd = j.published_on ? new Date(j.published_on * 1000).toISOString().slice(0, 10) : '';
  const meta = j.title ? { title: deEnt(j.title), journal: deEnt(j.journal || ''), issn: (j.issns || []).join(', '), type: j.type || '', date: pd, year: pd ? +pd.slice(0, 4) : null, authors: (j.authors || []).map((n, i) => ({ pos: i + 1, name: String(n), fam: String(n).split(' ').slice(-1)[0], giv: String(n).split(' ').slice(0, -1).join(' '), orcid: '', aff: '' })) } : null;
  return { meta, score: isNum(+shown) && shown !== null ? +shown : isNum(raw) ? Math.ceil(raw) : null, raw: isNum(raw) ? raw : null, id: j.altmetric_id || null, link: j.details_url || (j.altmetric_id ? 'https://www.altmetric.com/details/' + j.altmetric_id : ''), counts: c, via, pmid: j.pmid || '', arxiv: j.arxiv_id || '', badge: (j.images && (j.images.medium || j.images.large || j.images.small)) || '', handles: Array.isArray(j.handles) ? j.handles : [], isbns: Array.isArray(j.isbns) ? j.isbns : [], uri: j.uri || '', pmc: j.pmc || j.pmcid || '', nct: j.nct_id || '', ads: j.ads_id || '', repec: j.repec_id || (Array.isArray(j.repec_ids) ? j.repec_ids.join('; ') : ''), ssrn: j.ssrn_id || j.ssrn || '', urn: j.urn || '' };
}
function altFields(a) {
  const c = a?.counts || {};
  const g = k => a ? (c[k] ?? 0) : null;
  const o = { altmetric: a?.score ?? null, altRaw: a?.raw ?? null, altVia: a?.via || '', altUrl: a?.link || '', altId: a?.id ?? null, altCounts: a ? c : null, altBadge: a?.badge || '', altHandles: a?.handles || [], altIsbns: a?.isbns || [] };
  for (const [k, f] of ALT_SOURCES) o[f] = g(k);
  for (const [k, f] of ALT_TOTALS) o[f] = g(k);
  o.altSourcesN = a ? ALT_SOURCES.filter(x => (c[x[0]] || 0) > 0).length : null;
  return o;
}
/* every Altmetric indicator for one output, as rows (for the profile panel and exports) */
function altIndicatorRows(m) {
  const has = isNum(m?.altmetric), c = m?.altCounts || {};
  return [['Altmetric Attention Score (unrounded)', has ? (isNum(m.altRaw) ? m.altRaw : m.altmetric) : null, 'Exact value in the Altmetric record'], ['Altmetric Attention Score (rounded, as on altmetric.com)', has ? m.altmetric : null, 'Altmetric rounds up for display on altmetric.com and the Dimensions record'],
    ...ALT_SOURCES.map(([k, , l, f, w, n]) => [l, has ? (c[k] ?? 0) : null, ['Weight ' + (w === null ? 'not published' : w), n === 'historical' ? 'historical source, no longer tracked' : '', 'field ' + f.map(x => 'cited_by_' + x + '_count').join(' + ')].filter(Boolean).join('; ')]),
    ...ALT_TOTALS.map(([k, , l]) => [l, has ? (c[k] ?? 0) : null, k === 'posts' ? 'cited_by_posts_count' : k === 'accounts' ? 'cited_by_accounts_count' : k === 'readers' ? 'readers_count (not part of the score)' : 'readers.' + k + ' (not part of the score)']),
    ['Sources with attention (of 23)', has ? ALT_SOURCES.filter(x => (c[x[0]] || 0) > 0).length : null, 'Count of the 23 Altmetric source types with at least one mention'], ['Altmetric ID', m?.altId ?? null, 'altmetric_id']]
    .map(([Indicator, Value, Note]) => ({ Indicator, Value, Note }));
}
let _altLoad = null;
function altEmbedLoad() {
  if (typeof window._altmetric_embed_init === 'function') return Promise.resolve();
  if (_altLoad) return _altLoad;
  _altLoad = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'https://embed.altmetric.com/assets/embed.js'; sc.async = true;
    const to = setTimeout(() => { _altLoad = null; rej(httpErr('Altmetric badge script did not load', 'net')); }, 20000);
    sc.onload = () => { const t0 = Date.now(); (function wait() { if (typeof window._altmetric_embed_init === 'function') { clearTimeout(to); res(); } else if (Date.now() - t0 > 15000) { clearTimeout(to); _altLoad = null; rej(httpErr('Altmetric badge script blocked', 'net')); } else setTimeout(wait, 50); })(); };
    sc.onerror = () => { clearTimeout(to); _altLoad = null; rej(httpErr('Altmetric badge script blocked (network or content blocker)', 'net')); };
    document.head.appendChild(sc);
  });
  return _altLoad;
}
/* the badge requests its data with a JSONP script; its load/error event tells a tracked output from an untracked one */
const altReq = { s: {}, t: {} };
if (typeof window !== 'undefined' && window.addEventListener) ['load', 'error'].forEach(ev => window.addEventListener(ev, e => {
  const src = e.target && e.target.tagName === 'SCRIPT' ? e.target.src || '' : ''; const m = src.match(/altmetric\.com\/v1\/internal-[^/]+\/(?:doi|pmid)\/([^?]+)/i);
  if (m) { let k = m[1]; try { k = decodeURIComponent(k); } catch { } k = k.toLowerCase(); altReq.s[k] = ev; altReq.t[k] = Date.now(); }
}, true));
const altReqState = doi => altReq.s[String(doi).toLowerCase()] || '';
function altBadgeObj(el) { const B = window._altmetric?.badges || {}; for (const id in B) for (const u in B[id]) { const b = B[id][u]; if (b && (b.element === el || b.badge_element === el || (b.element && el.contains(b.element)))) return b; } return null; }
async function altBadge(doi, { el = null, timeout = 20000, type = 'donut', kind = 'doi' } = {}) {
  doi = String(doi);
  await altEmbedLoad();
  let host = null;
  if (!el) {
    host = document.getElementById('altHost');
    if (!host) { host = document.createElement('div'); host.id = 'altHost'; host.setAttribute('aria-hidden', 'true'); host.inert = true; host.setAttribute('inert', ''); host.style.cssText = 'position:absolute;left:-10000px;top:0;width:200px;height:1px;overflow:hidden'; document.body.appendChild(host); }
    el = document.createElement('div'); host.appendChild(el);
  }
  delete altReq.s[doi.toLowerCase()];
  el.className = 'altmetric-embed'; el.setAttribute('data-badge-type', type); el.removeAttribute('data-doi'); el.removeAttribute('data-pmid'); el.setAttribute(kind === 'pmid' ? 'data-pmid' : 'data-doi', doi); el.setAttribute('data-link-target', '_blank');
  window._altmetric_embed_init(el.parentNode);
  const t0 = Date.now();
  try {
    for (;;) {
      const b = altBadgeObj(el);
      if (b && b.altmetric_info) return altParse(b.altmetric_info, 'Altmetric badge', b.score);
      const st = altReqState(doi);
      if (st === 'error' || (st === 'load' && Date.now() - altReq.t[doi.toLowerCase()] > 1500)) throw httpErr('No Altmetric attention recorded', 404);
      if (Date.now() - t0 > timeout) throw httpErr('Altmetric badge timed out', 'timeout');
      await sleep(120);
    }
  } finally { if (host) el.remove(); }
}
/* request URL used for a source (for provenance and the API console) */
function sourceUrl(id, d) {
  const e = enc(d);
  return {
    dimbadge: `https://badge.dimensions.ai/details/doi/${d}`, datacite: `https://api.datacite.org/dois/${e}`, dimensions: `https://metrics-api.dimensions.ai/doi/${e}`,
    altbadge: `https://www.altmetric.com/details/doi/${d}`, altctx: `https://www.altmetric.com/details/doi/${d}`, altmetric: `https://api.altmetric.com/v1/doi/${e}?key=YOUR_KEY`
  }[id];
}

/* ---------------- orchestrate one DOI ---------------- */
const statusOf = e => e.code === 404 ? (/Altmetric/.test(e.message || '') ? e.message : 'Not indexed') : e.code === 'nokey' ? 'Skipped (no key)' : e.message;
async function analyseDoi(doi, { onSource, skip = [], pre = {}, yearly = false } = {}) {
  const res = { doi, fetchedAt: new Date().toISOString(), src: {}, status: {}, ms: {} };
  const ids = SOURCES.map(s => s.id).filter(id => id !== 'datacite' && !skip.includes(id) && !(id === 'altmetric' && !cfg.alt) && !(id === 'altctx' && !relayBase()));
  skip.forEach(id => { res.status[id] = 'Skipped'; });
  if (!cfg.alt) res.status.altmetric = 'Skipped (no key)';
  if (!relayBase() && !skip.includes('altctx')) res.status.altctx = 'Skipped (no relay)';
  const run = async id => {
    const p = pre[id];
    if (p && !p.retry) { if (p.ok) { res.src[id] = p.v; res.status[id] = p.v && p.v.statusNote ? p.v.statusNote : 'ok'; } else res.status[id] = p.err; onSource && onSource(id, res.status[id], 0); return; }
    const t0 = performance.now();
    try { res.src[id] = await fetchers[id](doi); res.status[id] = res.src[id] && res.src[id].statusNote ? res.src[id].statusNote : 'ok'; }
    catch (e) { res.status[id] = statusOf(e); }
    res.ms[id] = Math.round(performance.now() - t0); onSource && onSource(id, res.status[id], res.ms[id]);
  };
  await Promise.all(ids.map(run));
  if (!res.src.dimbadge && !skip.includes('datacite')) await run('datacite'); else if (!res.status.datacite) res.status.datacite = 'Not needed';
  if (res.src.dimbadge && res.dimBadge === undefined) res.dimBadge = { id: res.src.dimbadge.id, date: res.src.dimbadge.date, pmid: res.src.dimbadge.pmid };
  res.m = derive(res);
  return res;
}

/* ---------------- unified indicators ---------------- */
function derive(r) {
  const s = r.src || {}, db = s.dimbadge || null, dc = s.datacite || {}, al = s.altmetric || s.altbadge || null, am = (s.altmetric && s.altmetric.meta) || null;
  const md = db ? { ...db, title: db.title || am?.title || '', journal: db.journal || am?.journal || '', type: am?.type || '' } : am && am.title ? am : dc; const cr = {};
  const authors = md.authors || [];
  const af = altFields(al);
  return {
    title: md.title || '', journal: md.journal || (s.datacite ? dc.publisher : '') || '', publisher: md.publisher || '', type: md.type || '', year: md.year || null, date: md.date || (md.year ? String(md.year) : ''),
    dateSrc: md.date || md.year ? (db ? 'Dimensions' : am && am.title ? 'Altmetric record' : 'DataCite') : '',
    issn: md.issn || '', isbn: cr.isbn || (al?.isbns || []).join(', '), volume: cr.volume || '', issue: cr.issue || '', page: cr.page || '', language: cr.language || '',
    authors, nAuthors: authors.length, orcids: authors.filter(a => a.orcid).length,
    institutions: [...new Set(authors.flatMap(a => String(a.aff || '').split(/\s*;\s*/)).filter(Boolean))], funders: md.funders || [], subjects: md.subjects || [], abstract: md.abstract || '',
    license: md.license || '', refs: cr.refs ?? null,
    dimensions: s.dimensions?.cites ?? null, recent: s.dimensions?.recent ?? null, rcr: s.dimensions?.rcr ?? null, fcr: s.dimensions?.fcr ?? null,
    pmid: al?.pmid || db?.pmid || '', arxiv: al?.arxiv || '', uri: al?.uri || '', pmc: al?.pmc || '', nct: al?.nct || '', ads: al?.ads || '', repec: al?.repec || '', ssrn: al?.ssrn || '', urn: al?.urn || '', views: dc.views ?? null, downloads: dc.downloads ?? null,
    ...ctxFields(s.altctx), ...demoFields(s.altctx?.demo), ...af, altNone: !al && /No Altmetric attention/.test((r.status?.altbadge || '') + (r.status?.altmetric || '')), field: (md.subjects || [])[0] || ''
  };
}

/* ---------------- Altmetric "Attention Score in Context" ----------------
   altmetric.com publishes, on every public details page, how the output ranks against (1) all outputs,
   (2) outputs from the same journal, including the journal's tracked-output count and mean Attention Score,
   (3) outputs of similar age and (4) outputs of similar age from the same journal. These are Altmetric's own
   journal-attention figures. altmetric.com sends no CORS headers, so the page is read through the same relay
   used for the Dimensions DSL (GET /altmetric/details?doi=…); the HTML is parsed here, in the browser. */
function ctxFields(c) {
  const g = (k, f) => c?.ctx?.[k]?.[f] ?? null;
  return { ctxJournal: c?.journal || '', ctxJournalRank: g('journal', 'rank'), ctxJournalOf: g('journal', 'of'), ctxJournalPct: g('journal', 'percentile'), ctxJournalMean: g('journal', 'mean'),
    ctxAgeJournalRank: g('coeval_journal', 'rank'), ctxAgeJournalOf: g('coeval_journal', 'of'), ctxAgeJournalPct: g('coeval_journal', 'percentile'),
    ctxAllRank: g('all', 'rank'), ctxAllOf: g('all', 'of'), ctxAllPct: g('all', 'percentile'), ctxAgePct: g('coeval', 'percentile'), ctxDate: c?.lastMentioned || '' };
}
const ALT_CTX = [['all', 'All research outputs'], ['journal', 'Outputs from the same journal'], ['coeval', 'Outputs of similar age'], ['coeval_journal', 'Outputs of similar age from the same journal']];
function altContextParse(html) {
  html = String(html || '');
  const txt = h => deEnt(String(h || '').replace(/<[^>]+>/g, ' '));
  const num = s => (s === undefined || s === null || s === '') ? null : +String(s).replace(/,/g, '');
  const out = { score: null, lastMentioned: '', altmetricId: null, journal: '', ctx: {} };
  const sm = html.match(/Altmetric Attention Score<\/strong>\s*of\s*<strong>([\d,]+)<\/strong>/i); if (sm) out.score = num(sm[1]);
  const lm = html.match(/last mentioned on\s*<strong>([^<]+)<\/strong>/i); if (lm) out.lastMentioned = lm[1].trim();
  const id = html.match(/\/details\/(\d+)\/(?:twitter|news|blogs|policy|patents|wikipedia|facebook|bluesky|reddit|video|citations)/); if (id) out.altmetricId = +id[1];
  for (const [k] of ALT_CTX) {
    const tab = html.match(new RegExp(`<sl-tab panel="${k}"[^>]*>([\\s\\S]*?)<\\/sl-tab>`, 'i'));
    const pan = html.match(new RegExp(`<sl-tab-panel name="${k}"[^>]*>([\\s\\S]*?)<\\/sl-tab-panel>`, 'i'));
    if (!tab) continue;
    const t = tab[1], prelude = txt((t.match(/class="prelude">([\s\S]*?)<\/div>/) || [])[1]);
    const rank = num(((t.match(/class="large-number">([\s\S]*?)<\/div>/) || [])[1] || '').replace(/<[^>]+>|#|\s/g, ''));
    const of = num((t.match(/of\s*([\d,]+)\s*outputs/i) || [])[1]);
    const p = txt(pan ? pan[1] : '');
    const pc = p.match(/(\d+)(?:st|nd|rd|th) percentile/i), hi = p.match(/higher than (\d+)% of/i);
    const mean = p.match(/mean Attention Score of ([\d,.]+?)\.?(?:\s|$)/i), tracked = p.match(/tracked ([\d,]+) research outputs/i);
    out.ctx[k] = { label: prelude, rank: isNum(rank) ? rank : null, of: isNum(of) ? of : null, percentile: pc ? +pc[1] : hi ? +hi[1] : null, percentileText: pc ? 'percentile' : hi ? 'scored higher than' : '', mean: mean ? +mean[1].replace(/,/g, '') : null, tracked: tracked ? num(tracked[1]) : null, text: p };
    if (k === 'journal' && /^Outputs from /i.test(prelude)) out.journal = prelude.replace(/^Outputs from\s+/i, '');
  }
  out.demo = altDemoParse(html);
  if (!Object.keys(out.ctx).length && out.score === null && !Object.keys(out.demo).length) throw httpErr(NO_CTX, 404);
  if (!Object.keys(out.ctx).length && out.score === null) out.statusNote = DEMO_ONLY;
  return out;
}
/* ---------------- Mendeley and X demographics (Altmetric details page) ----------------
   The same public details page that carries "Attention Score in Context" lists Altmetric's audience
   breakdowns: Mendeley readers by professional status, discipline and country (with the Mendeley catalogue
   record), and X users by type and country. They are parsed from the page already read through the relay, so
   no extra request is made. Counts are Altmetric's; percentages are recomputed from the counts (Altmetric shows
   rounded values such as "<1%"), and Altmetric's own label is kept alongside. */
const DEMO_PANELS = [['mendeley', 'mendeley-demographics', 'Mendeley', 'Readers'], ['x', 'twitter-demographics', 'X', 'X users']];
function altDemoParse(html) {
  html = String(html || '');
  const txt = h => deEnt(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const num = s => { const v = +String(s ?? '').replace(/[,\s]/g, ''); return String(s ?? '').trim() === '' || !isFinite(v) ? null : v; };
  const out = {};
  for (const [key, panel, platform] of DEMO_PANELS) {
    const m = html.match(new RegExp(`<sl-tab-panel name="${panel}"[^>]*>([\\s\\S]*?)<\\/sl-tab-panel>`, 'i')); if (!m) continue;
    const p = m[1];
    const total = num((p.match(/statistics for\s*<strong>([\d,]+)<\/strong>/i) || p.match(/profiles of\s*<strong>([\d,]+)<\/strong>/i) || [])[1]);
    const cat = (p.match(/href='(https:\/\/www\.mendeley\.com\/catalogue\/[^']+)'/i) || [])[1] || '';
    const tables = {};
    for (const tm of p.matchAll(/<table>([\s\S]*?)<\/table>/gi)) {
      const t = tm[1], cap = txt((t.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i) || [])[1]);
      const rows = [...t.matchAll(/<tr class="([^"]*)">([\s\S]*?)<\/tr>/gi)].map(r => { const td = [...r[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(x => txt(x[1])); return { label: td[0].replace(/\s*>\s*/g, ' > '), count: num(td[1]), shown: td[2] || '', meta: /meta/.test(r[1]) }; }).filter(r => r.label && isNum(r.count));
      const k = /geograph/i.test(cap) ? 'country' : /professional status/i.test(cap) ? 'status' : /discipline/i.test(cap) ? 'discipline' : /^type$/i.test(cap) ? 'type' : cap.toLowerCase();
      tables[k] = rows;
    }
    let countries = [];
    const dc = p.match(/data-countries="([^"]*)"/i);
    if (dc) { try { countries = JSON.parse(deEnt(dc[1])).map(([c, n]) => ({ code: c?.v || '', label: c?.f || c?.v || '', count: +n })).filter(x => isNum(x.count)); } catch { countries = []; } }
    const pct = n => isNum(total) && total > 0 && isNum(n) ? Math.round(n / total * 1000) / 10 : null;
    for (const k in tables) tables[k].forEach(r => { r.pct = pct(r.count); });
    countries.forEach(r => { r.pct = pct(r.count); const t = (tables.country || []).find(x => x.label === r.label); r.shown = t ? t.shown : ''; });
    out[key] = { platform, total, catalogue: cat, tables, countries };
  }
  return out;
}
/* summary indicators from the demographics, one value per output */
function demoFields(d) {
  const M = d?.mendeley, X = d?.x, T = M?.tables || {}, U = X?.tables || {};
  const top = rows => (rows || []).filter(r => !r.meta && !/^unspecified$/i.test(r.label)).sort((a, b) => b.count - a.count)[0] || null;
  const share = (rows, re, tot) => { if (!rows || !isNum(tot) || !tot) return null; const s = rows.filter(r => !r.meta && re.test(r.label)).reduce((a, r) => a + r.count, 0); return Math.round(s / tot * 1000) / 10; };
  const known = (rows, tot) => { if (!rows || !isNum(tot) || !tot) return null; const u = rows.filter(r => /^unknown$/i.test(r.label)).reduce((a, r) => a + r.count, 0); return Math.round((tot - u) / tot * 1000) / 10; };
  const ts = top(T.status), tdi = top(T.discipline), tc = top(M?.countries), tx = top(U.type), txc = top(X?.countries);
  return {
    mdlReaders: M?.total ?? null, mdlTopStatus: ts ? ts.label : '', mdlTopStatusPct: ts ? ts.pct : null, mdlTopDiscipline: tdi ? tdi.label : '', mdlTopDisciplinePct: tdi ? tdi.pct : null,
    mdlStudentPct: share(T.status, /^Student\b/i, M?.total), mdlResearcherPct: share(T.status, /^Researcher$/i, M?.total), mdlProfessorPct: share(T.status, /^Professor\b|Lecturer/i, M?.total),
    mdlStatusKnownPct: known(T.status, M?.total), mdlCountries: M ? M.countries.length : null, mdlTopCountry: tc ? tc.label : '', mdlGeoKnownPct: M ? known(T.country, M.total) : null, mdlCatalogue: M?.catalogue || '',
    xUsers: X?.total ?? null, xPublicPct: share(U.type, /members of the public/i, X?.total), xScientistPct: share(U.type, /^scientists$/i, X?.total), xPractitionerPct: share(U.type, /practitioners/i, X?.total), xCommunicatorPct: share(U.type, /science communicators/i, X?.total),
    xTopType: tx ? tx.label : '', xCountries: X ? X.countries.length : null, xTopCountry: txc ? txc.label : ''
  };
}
/* long-format rows for exports: one row per output, platform, breakdown and category */
const DEMO_BREAK = [['status', 'Professional status'], ['discipline', 'Discipline'], ['type', 'Type of user'], ['country', 'Country (Altmetric table)']];
function altDemoRows(doi, d) {
  const rows = [];
  for (const [key] of DEMO_PANELS) {
    const P = d?.[key]; if (!P) continue;
    for (const [k, l] of DEMO_BREAK) (P.tables[k] || []).forEach(r => rows.push({ DOI: doi, Platform: P.platform, Breakdown: l, Category: r.label, Count: r.count, 'Percent of total': r.pct, 'Shown by Altmetric': r.shown, 'Total on platform': P.total, Grouped: r.meta ? 'yes (Other or Unknown)' : '' }));
    P.countries.forEach(r => rows.push({ DOI: doi, Platform: P.platform, Breakdown: 'Country (full list)', Category: r.label + (r.code ? ' (' + r.code + ')' : ''), Count: r.count, 'Percent of total': r.pct, 'Shown by Altmetric': '', 'Total on platform': P.total, Grouped: '' }));
  }
  return rows;
}
/* sums across many outputs (lists, authors, journals); "Other" and "Unknown" stay separate rows */
function demoAggregate(list) {
  const acc = {}, tot = {};
  for (const d of list) for (const [key] of DEMO_PANELS) {
    const P = d?.[key]; if (!P) continue; tot[key] = (tot[key] || { platform: P.platform, total: 0, outputs: 0 }); tot[key].total += P.total || 0; tot[key].outputs++;
    for (const [k, l] of DEMO_BREAK.filter(x => x[0] !== 'country').concat([['countries', 'Country (full list)']])) {
      const rows = k === 'countries' ? P.countries : (P.tables[k] || []);
      rows.forEach(r => { const id = key + '|' + l + '|' + r.label; const a = acc[id] = acc[id] || { Platform: P.platform, Breakdown: l, Category: r.label, Count: 0, Outputs: 0 }; a.Count += r.count; a.Outputs++; });
    }
  }
  return Object.values(acc).map(a => { const t = tot[a.Platform === 'X' ? 'x' : 'mendeley']; return { ...a, 'Percent of all': t && t.total ? Math.round(a.Count / t.total * 1000) / 10 : null, 'Total on platform (all outputs)': t ? t.total : null, 'Outputs with demographics': t ? t.outputs : null }; })
    .sort((a, b) => a.Platform.localeCompare(b.Platform) || a.Breakdown.localeCompare(b.Breakdown) || (/^(Other|Unknown)$/i.test(a.Category) - /^(Other|Unknown)$/i.test(b.Category)) || b.Count - a.Count);
}

const relayBase = () => String(LS.get('sp_dimproxy') || '').trim().replace(/\/+$/, '');
/* 4.9.13: three details pages at a time, 150 ms apart (altmetric.com answered 10 pages a second without HTTP 429 in testing);
   HTTP 429 and 5xx are retried in place with back-off, so a short throttle never ends as a failed record */
async function altContext(doi) {
  for (let i = 0; ; i++) {
    try { return await altContextOnce(doi); }
    catch (e) { if (i >= 2 || !(e.code === 429 || (isNum(e.code) && e.code >= 500))) throw e; await sleep(2000 * 2 ** i); }
  }
}
async function altContextOnce(doi) {
  const base = relayBase(); if (!base) throw httpErr('Set the relay URL under Methods & settings to read Altmetric context', 'nokey');
  return throttled('altmetric-context', async () => {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 25000);
    try {
      const r = await fetch(`${base}/altmetric/details?doi=${enc(doi)}`, { signal: ac.signal });
      if (r.status === 404) throw httpErr(NO_CTX, 404);
      if (!r.ok) throw httpErr('Relay returned HTTP ' + r.status, r.status);
      return altContextParse(await r.text());
    } catch (e) { if (e.name === 'AbortError') throw httpErr('Timeout', 'timeout'); if (e.message === 'Failed to fetch') throw httpErr('Relay unreachable', 'net'); throw e; }
    finally { clearTimeout(tm); }
  });
}
function altContextRows(doi, c) {
  return ALT_CTX.map(([k, l]) => { const x = c?.ctx?.[k] || {}; return { DOI: doi, Comparison: x.label || l, Rank: x.rank ?? null, 'Of outputs': x.of ?? null, 'Percentile (Altmetric)': x.percentile ?? null, 'Mean Attention Score of the journal': k === 'journal' ? (x.mean ?? null) : null, 'Outputs tracked from the journal': k === 'journal' ? (x.tracked ?? x.of ?? null) : null, 'Attention Score': c?.score ?? null, 'Context calculated on (last mention)': c?.lastMentioned || '' }; });
}

function parseCSVtext(t) {
  const rows = []; let row = [], cur = '', q = false;
  const delim = (t.split('\n')[0].match(/\t/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}

/* v4.2: faster first retrieval. Altmetric's badge script is the slowest part of a cold first lookup, so it is
   fetched while the browser is idle after the page loads; the first DOI then starts with it in place. */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.head) {
  const warm = () => { try { altEmbedLoad().catch(() => { }); } catch { } };
  if ('requestIdleCallback' in window) window.requestIdleCallback(warm, { timeout: 2500 }); else setTimeout(warm, 1200);
}
