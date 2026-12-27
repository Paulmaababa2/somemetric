/* SoMeMetric · Dimensions search
   Search by DOI, PubMed ID (PMID) or keywords using Dimensions only.
   - DOI and PMID: Dimensions Metrics API (free, no key, open CORS).
   - Keywords and ORCID iD: Dimensions Analytics API (DSL v2). It needs the user's own Dimensions API key and,
     because app.dimensions.ai sends no CORS headers, a small relay (proxy/dimensions-worker.js) between the browser and Dimensions.
   Pure functions are exported for the test suite; the page code runs only when #p-dsearch exists. */
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const isN = v => typeof v === 'number' && isFinite(v);
  const DIM_APP = 'https://app.dimensions.ai';
  const METRICS = 'https://metrics-api.dimensions.ai';
  const DOI_PAT = /10\.\d{4,9}\/[^\s"'<>,;{}\][|\\]+(?:<[^\s"'<>]*:[^\s"'<>]*>[^\s"'<>,;{}\][|\\]*(?:;[0-9][0-9A-Za-z-]*)?)?/gi;

  /* ---------- identifiers ---------- */
  function cleanPmid(s) {
    let x = String(s ?? '').trim();
    if (!x) return '';
    x = x.replace(/^https?:\/\/(www\.)?(pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov\/pubmed)\//i, '').replace(/^(pmid|pubmed\s*id|pubmed)\s*[:#=]?\s*/i, '').replace(/[\/.,;)\]]+$/, '').replace(/^[(\[]+/, '');
    if (!/^\d{1,12}$/.test(x)) return '';
    x = x.replace(/^0+/, '');
    if (!x || x.length > 8) return '';
    return x;
  }
  function extractPmids(text) {
    let t = String(text ?? '');
    t = t.replace(DOI_PAT, ' ').replace(/\bPMC\d+\b/gi, ' ').replace(/(pmid|pubmed\s*id|pubmed)\s*[:#=]\s*/gi, 'PMID:');
    const out = new Set();
    t.split(/[\s,;|\t]+/).forEach(tok => { const c = cleanPmid(tok); if (c) out.add(c); });
    return [...out];
  }
  function extractDoisLocal(text) {
    const out = new Set();
    (String(text ?? '').match(DOI_PAT) || []).forEach(d => {
      let c = d; try { c = decodeURIComponent(c); } catch { }
      c = c.replace(/[.)\]}>]+$/, '').toLowerCase();
      if (/^10\.\d{4,9}\/\S{2,}/.test(c)) out.add(c);
    });
    return [...out];
  }
  const extractDoisAny = text => (typeof root.extractDois === 'function' ? root.extractDois(text) : extractDoisLocal(text));
  function normOrcid(s) { const m = String(s ?? '').toUpperCase().match(/(\d{4})-?(\d{4})-?(\d{4})-?(\d{3}[\dX])/); return m ? `${m[1]}-${m[2]}-${m[3]}-${m[4]}` : ''; }
  function orcidOk(id) { const d = String(id || '').replace(/-/g, '').toUpperCase(); if (!/^\d{15}[\dX]$/.test(d)) return false; let t = 0; for (let i = 0; i < 15; i++) t = (t + +d[i]) * 2; const r = (12 - t % 11) % 11; return d[15] === (r === 10 ? 'X' : String(r)); }

  /* ---------- DSL query builders (Dimensions Analytics API, DSL v2) ---------- */
  const PUB_FIELDS = ['id', 'doi', 'pmid', 'pmcid', 'title', 'year', 'journal', 'type', 'authors', 'times_cited', 'recent_citations', 'field_citation_ratio', 'relative_citation_ratio', 'altmetric', 'open_access', 'dimensions_url', 'category_for', 'publisher', 'issn', 'journal_lists', 'category_sdg', 'document_type'];
  const RETURN_PUBS = `return publications[${PUB_FIELDS.join('+')}]`;
  const INDEXES = { title_abstract_only: 'Title and abstract', title_only: 'Title only', full_data: 'Full text and all fields', concepts: 'Concepts' };
  /* further Dimensions filters (docs.dimensions.ai/dsl/datasource-publications.html), as in the filter panel of the Dimensions web app */
  const SDGS = [[1, 'No Poverty'], [2, 'Zero Hunger'], [3, 'Good Health and Well Being'], [4, 'Quality Education'], [5, 'Gender Equality'], [6, 'Clean Water and Sanitation'], [7, 'Affordable and Clean Energy'], [8, 'Decent Work and Economic Growth'], [9, 'Industry, Innovation and Infrastructure'], [10, 'Reduced Inequalities'], [11, 'Sustainable Cities and Communities'], [12, 'Responsible Consumption and Production'], [13, 'Climate Action'], [14, 'Life Below Water'], [15, 'Life on Land'], [16, 'Peace, Justice and Strong Institutions'], [17, 'Partnerships for the Goals']];
  const SDG_NAME = Object.fromEntries(SDGS);
  const CATS = { bra: ['category_bra', 'Broad Research Areas'], hra: ['category_hra', 'Health Research Areas'], rcdc: ['category_rcdc', 'RCDC (Research, Condition and Disease Categorization)'], hrcs_hc: ['category_hrcs_hc', 'HRCS Health Categories'], hrcs_rac: ['category_hrcs_rac', 'HRCS Research Activity Codes'], icrp_cso: ['category_icrp_cso', 'ICRP Common Scientific Outline'], icrp_ct: ['category_icrp_ct', 'ICRP Cancer Types'], uoa: ['category_uoa', 'Units of Assessment'] };
  /* document_type holds the capitalised classification codes (e.g. RESEARCH_ARTICLE) */
  const DOCTYPES = { RESEARCH_ARTICLE: 'Research Article', REVIEW_ARTICLE: 'Review Article', CONFERENCE_PAPER: 'Conference Paper', CONFERENCE_ABSTRACT: 'Conference Abstract', RESEARCH_CHAPTER: 'Research Chapter', EDITORIAL: 'Editorial', LETTER_TO_EDITOR: 'Letter To Editor', BOOK_REVIEW: 'Book Review', CORRECTION_ERRATUM: 'Correction Erratum', REFERENCE_WORK: 'Reference Work', OTHER_JOURNAL_CONTENT: 'Other Journal Content', OTHER_BOOK_CONTENT: 'Other Book Content', OTHER_CONFERENCE_CONTENT: 'Other Conference Content' };
  const docKey = v => String(v ?? '').trim().toUpperCase().replace(/[\s/-]+/g, '_');
  const lines = t => [...new Set(String(t ?? '').split(/\n+/).map(x => x.replace(/"/g, '').trim()).filter(Boolean))];
  /* researcher lines: ORCID iD, Dimensions researcher ID (ur.…) or a name ("First Last" or "Last, First") */
  function parseResearchers(text) {
    const orcids = [], ids = [], names = [];
    lines(text).forEach(l => {
      if (/^ur\.[\w.]+$/i.test(l)) { if (!ids.includes(l)) ids.push(l); return; }
      const o = normOrcid(l); if (o && /\d{4}-?\d{4}-?\d{4}-?\d{3}[\dX]/i.test(l)) { if (!orcids.includes(o)) orcids.push(o); return; }
      let first = '', last = ''; const c = l.split(','); if (c.length > 1) { last = c[0].trim(); first = c.slice(1).join(' ').trim(); } else { const w = l.split(/\s+/); last = w.pop(); first = w.join(' '); }
      if (last && !names.some(n => n.first === first && n.last === last)) names.push({ first, last });
    });
    return { orcids, ids, names };
  }
  const resCount = r => !!r && (r.orcids.length + r.ids.length + r.names.length);
  function buildResearcherLookup(item) {
    if (item.orcid) return `search researchers where orcid_id = ${dslQuote(item.orcid)} return researchers[basics+extras] limit 20`;
    const w = [`last_name = ${dslQuote(item.last)}`]; if (item.first) w.push(`first_name ~ ${dslQuote(item.first)}`);
    return `search researchers where ${w.join(' and ')} return researchers[basics+extras] limit 50`;
  }
  const orJoin = L => L.length === 1 ? L[0] : '(' + L.join(' or ') + ')';
  const TYPES = { '': 'Any type', article: 'Article', chapter: 'Chapter', proceeding: 'Proceeding', preprint: 'Preprint', monograph: 'Monograph', book: 'Book' };
  /* open_access values documented for the DSL (docs.dimensions.ai/dsl, Open Access Indicators) */
  const OA = { '': 'Open and closed', oa_all: 'Open access (all)', gold: 'Gold', hybrid: 'Hybrid', bronze: 'Bronze', green: 'Green', closed: 'Closed access' };
  const SORTS = { times_cited: 'Times cited', year: 'Publication year', altmetric: 'Altmetric score', relevance: 'Relevance' };
  function dslQuote(s) { return '"' + String(s ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }
  /* Keywords as typed by a person, made safe for the Dimensions full-text grammar:
     curly quotes become straight (the DSL lexer reads U+201C/U+201D as string delimiters), unbalanced quotes or brackets are
     neutralised, the reserved characters : ^ [ ] { } / are escaped, and and/or/not between words become AND/OR/NOT. */
  function dslTerm(q) {
    let t = String(q ?? '').replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"').replace(/[\u2018\u2019\u201a\u201b]/g, "'").replace(/\s+/g, ' ').trim();
    if ((t.match(/"/g) || []).length % 2) t = t.replace(/"/g, '');
    let d = 0, ok = true; for (const c of t.replace(/"[^"]*"/g, '')) { if (c === '(') d++; else if (c === ')' && --d < 0) ok = false; } if (d) ok = false;
    t = t.replace(/\\/g, ' ').replace(/([:^\[\]{}\/])/g, '\\$1');
    if (!ok) t = t.replace(/([()])/g, '\\$1');
    t = t.split(/("[^"]*")/).map((x, i) => i % 2 ? x : x.replace(/(^|\s)(and|or|not)(?=\s)/gi, (m, a, w) => a + w.toUpperCase())).join('');
    return t.replace(/^(AND|OR|NOT)\s+|\s+(AND|OR|NOT)$/g, '').trim();
  }
  /* keyword strings keep the single-backslash escapes of the full-text grammar; only the nested quotes are escaped */
  const termQuote = t => '"' + String(t).replace(/"/g, '\\"') + '"';
  function dslSearchTerm(q) { return termQuote(dslTerm(q)); }
  /* Source list text: one ISSN, source title or named list ("list: Nature", "list: PLOS") per line */
  const MAX_IDS = 5000; /* identifiers per run (raised from 2,000 in 4.9.12) */
  const FAMILIES = { nature: { label: 'Nature journals', prefix: 'Nature', re: /^nature\b/i }, plos: { label: 'PLOS journals', prefix: 'PLOS', re: /^plos\b/i } };
  function parseSources(text) {
    const issns = [], titles = [], families = [];
    String(text ?? '').split(/\n+/).map(x => x.trim()).filter(Boolean).forEach(l => {
      const f = l.match(/^list\s*:\s*(.+)$/i); if (f) { const k = f[1].trim().toLowerCase(); if (FAMILIES[k] && !families.includes(k)) families.push(k); return; }
      const m = l.match(/\b(\d{4})-?(\d{3}[\dXx])\b/); if (m) { const is = `${m[1]}-${m[2].toUpperCase()}`; if (!issns.includes(is)) issns.push(is); return; }
      if (!titles.includes(l)) titles.push(l);
    });
    return { issns, titles, families };
  }
  const forCode = s => { const m = String(s ?? '').trim().match(/^(\d{2}|\d{4})\b/); return m ? m[1] : ''; };
  /* DSL where-clauses for the filters of the search form; jids = Dimensions journal IDs already resolved for named lists */
  function buildWhere(f = {}) {
    const w = [], y = yearFilter(f.from, f.to); if (y) w.push(y);
    if (f.type && TYPES[f.type] && f.type) w.push(`type = ${dslQuote(f.type)}`);
    if (f.oa && OA[f.oa] && f.oa) w.push(`open_access = ${dslQuote(f.oa)}`);
    const fc = [...new Set((f.fors || []).map(forCode).filter(Boolean))];
    if (fc.length) w.push(fc.length === 1 ? `category_for.name ~ ${dslQuote(fc[0])}` : '(' + fc.map(c => `category_for.name ~ ${dslQuote(c)}`).join(' or ') + ')');
    const src = f.sources || { issns: [], titles: [], families: [] }, sc = [];
    if (src.issns && src.issns.length) sc.push(`issn in [${src.issns.map(dslQuote).join(', ')}]`);
    (src.titles || []).forEach(t => sc.push(`journal.title ~ ${dslQuote(t.replace(/"/g, ''))}`));
    if (f.jids && f.jids.length) sc.push(`journal.id in [${f.jids.map(dslQuote).join(', ')}]`);
    if (sc.length) w.push(sc.length === 1 ? sc[0] : '(' + sc.join(' or ') + ')');
    if (f.jlist) w.push(`journal_lists = ${dslQuote(String(f.jlist).trim())}`);
    if (f.publisher) w.push(`publisher ~ ${dslQuote(String(f.publisher).replace(/"/g, '').trim())}`);
    if (f.rids && f.rids.length) w.push(`researchers in [${f.rids.map(dslQuote).join(', ')}]`);
    else if (resCount(f.researchers)) w.push('researchers in [IDs matched when the search runs]');
    const sd = [...new Set((f.sdgs || []).map(n => parseInt(n, 10)).filter(n => SDG_NAME[n]))];
    if (sd.length) w.push(orJoin(sd.map(n => `category_sdg.name ~ ${dslQuote(SDG_NAME[n])}`)));
    const byScheme = {}; (f.cats || []).forEach(c => { if (c && CATS[c.scheme] && String(c.value || '').trim()) (byScheme[c.scheme] = byScheme[c.scheme] || []).push(String(c.value).replace(/"/g, '').trim()); });
    Object.keys(CATS).forEach(k => { if (byScheme[k]) w.push(orJoin([...new Set(byScheme[k])].map(v => `${CATS[k][0]}.name ~ ${dslQuote(v)}`))); });
    if (f.doctype && DOCTYPES[f.doctype]) w.push(`document_type = ${dslQuote(f.doctype)}`);
    const ent = (field, L, iso) => { L = lines((L || []).join('\n')); if (!L.length) return; w.push(orJoin(L.map(v => /^grid\.[\w.]+$/i.test(v) ? `${field}.id = ${dslQuote(v)}` : iso && /^[A-Za-z]{2}$/.test(v) ? `${field}.id = ${dslQuote(v.toUpperCase())}` : iso ? `${field}.name = ${dslQuote(v)}` : `${field}.name ~ ${dslQuote(v)}`))); };
    { const L = lines((f.orgs || []).join('\n')); if (L.length) w.push(orJoin(L.map(v => /^grid\.[\w.]+$/i.test(v) ? `research_orgs.id = ${dslQuote(v)}` : `research_org_names ~ ${dslQuote(v)}`))); }
    ent('research_org_countries', f.countries, true); ent('funders', f.funders, false); ent('funder_countries', f.fcountries, true);
    { const L = lines((f.mesh || []).join('\n')); if (L.length) w.push(orJoin(L.map(v => `mesh_terms = ${dslQuote(v)}`))); }
    const mc = parseInt(f.minCites, 10); if (isN(mc) && mc > 0) w.push(`times_cited >= ${mc}`);
    const ma = parseFloat(f.minAlt); if (isN(ma) && ma > 0) w.push(`altmetric >= ${ma}`);
    if (f.noRetracted) w.push('retracted = "false"');
    return w.join(' and ');
  }
  /* named source lists are resolved to Dimensions journal IDs from the journal facet; the titles are filtered by prefix so the list is explicit */
  function buildFamilyQuery(k) { const F = FAMILIES[k]; if (!F) throw new Error('Unknown source list'); return `search publications where journal.title ~ ${dslQuote(F.prefix)} return journal limit 1000`; }
  function familyJournals(k, facet) { const F = FAMILIES[k]; return (facet || []).filter(x => x && x.id && F.re.test(String(x.title || '').trim())).map(x => ({ id: x.id, title: x.title, count: x.count })); }
  function yearFilter(from, to) {
    const a = parseInt(from, 10), b = parseInt(to, 10);
    if (isN(a) && isN(b)) return `year in [${Math.min(a, b)}:${Math.max(a, b)}]`;
    if (isN(a)) return `year >= ${a}`;
    if (isN(b)) return `year <= ${b}`;
    return '';
  }
  function tail({ sort = 'times_cited', limit = 1000, skip = 0 } = {}) {
    const lim = Math.max(1, Math.min(1000, parseInt(limit, 10) || 1000)), sk = Math.max(0, parseInt(skip, 10) || 0);
    const s = sort && sort !== 'relevance' && SORTS[sort] ? ` sort by ${sort} desc` : '';
    return `${RETURN_PUBS}${s} limit ${lim}${sk ? ` skip ${sk}` : ''}`;
  }
  function buildKeywordQuery(o = {}) {
    const { q, index = 'title_abstract_only', sort = 'times_cited', limit = 1000, skip = 0 } = o;
    const term = dslTerm(q); const idx = INDEXES[index] ? index : 'title_abstract_only';
    const w = buildWhere(o);
    if (!term && !w) throw new Error('Enter keywords or choose at least one filter');
    if (!term) return `search publications where ${w} ${tail({ sort: sort === 'relevance' ? 'times_cited' : sort, limit, skip })}`;
    return `search publications in ${idx} for ${termQuote(term)}${w ? ' where ' + w : ''} ${tail({ sort, limit, skip })}`;
  }
  function buildResearcherQuery(orcid) {
    const o = normOrcid(orcid); if (!o) throw new Error('Enter a valid ORCID iD');
    return `search researchers where orcid_id = ${dslQuote(o)} return researchers[basics+extras]`;
  }
  function buildPubsByResearchers(ids, o = {}) {
    const { sort = 'times_cited', limit = 1000, skip = 0 } = o;
    const L = (ids || []).filter(x => /^ur\.[\w.]+$/.test(x)); if (!L.length) throw new Error('No Dimensions researcher ID');
    const w = [`researchers in [${L.map(dslQuote).join(', ')}]`, buildWhere(o)].filter(Boolean);
    return `search publications where ${w.join(' and ')} ${tail({ sort, limit, skip })}`;
  }
  /* where: optional filter clauses (buildWhere); idsOnly: return only the identifiers, used to see which listed records meet the filters */
  function buildIdQuery(kind, ids, where = '', idsOnly = false) {
    const f = kind === 'pmid' ? 'pmid' : 'doi'; const L = (ids || []).filter(Boolean).slice(0, 400);
    if (!L.length) throw new Error('No identifiers');
    return `search publications where ${f} in [${L.map(dslQuote).join(', ')}]${where ? ' and ' + where : ''} ${idsOnly ? 'return publications[id+doi+pmid]' : RETURN_PUBS} limit 1000`;
  }

  /* ---------- parsers ---------- */
  function authorNames(a) {
    if (!Array.isArray(a)) return '';
    const n = a.map(x => [x.first_name, x.last_name].filter(Boolean).join(' ').trim()).filter(Boolean);
    return n.length > 6 ? n.slice(0, 6).join('; ') + `; et al. (${n.length})` : n.join('; ');
  }
  function oaLabel(o) { if (!o) return ''; const L = Array.isArray(o) ? o : [o]; return L.filter(x => x && x !== 'all').join(', '); }
  function parseDslPub(p) {
    p = p || {};
    const journal = p.journal && typeof p.journal === 'object' ? (p.journal.title || '') : (p.journal || '');
    return {
      dimId: p.id || '', doi: p.doi ? String(p.doi).toLowerCase() : '', pmid: p.pmid ? String(p.pmid) : '', pmcid: p.pmcid || '',
      title: p.title || '', year: isN(p.year) ? p.year : (parseInt(p.year, 10) || null), journal, type: p.type || '', authors: authorNames(p.authors), nAuthors: Array.isArray(p.authors) ? p.authors.length : null,
      timesCited: isN(p.times_cited) ? p.times_cited : null, recent: isN(p.recent_citations) ? p.recent_citations : null,
      fcr: isN(p.field_citation_ratio) ? p.field_citation_ratio : null, rcr: isN(p.relative_citation_ratio) ? p.relative_citation_ratio : null,
      altmetric: isN(p.altmetric) ? p.altmetric : null, openAccess: oaLabel(p.open_access), url: p.dimensions_url || (p.id ? `${DIM_APP}/details/publication/${p.id}` : ''),
      forc: (Array.isArray(p.category_for) ? p.category_for : []).map(c => c && (c.name || '')).filter(Boolean).join('; '), publisher: p.publisher || '', issn: [].concat(p.issn || []).join('; '), jlists: [].concat(p.journal_lists || []).join('; '),
      sdg: (Array.isArray(p.category_sdg) ? p.category_sdg : []).map(c => c && (c.name || '')).filter(Boolean).join('; '), doctype: typeof p.document_type === 'string' ? p.document_type : (p.document_type && p.document_type.classification) || '',
      via: 'Dimensions Analytics API', status: 'ok'
    };
  }
  function parseMetrics(j, kind, id) {
    j = j || {};
    return {
      dimId: '', doi: kind === 'doi' ? id : (j.doi || ''), pmid: kind === 'pmid' ? String(id) : (j.pmid ? String(j.pmid) : ''), pmcid: '', title: '', year: null, journal: '', type: '', authors: '', nAuthors: null,
      timesCited: isN(j.times_cited) ? j.times_cited : null, recent: isN(j.recent_citations) ? j.recent_citations : null,
      fcr: isN(j.field_citation_ratio) ? j.field_citation_ratio : null, rcr: isN(j.relative_citation_ratio) ? j.relative_citation_ratio : null,
      altmetric: null, openAccess: '', url: badgeUrl(kind, id), forc: '', publisher: '', issn: '', jlists: '', sdg: '', doctype: '', via: 'Dimensions Metrics API', status: 'ok'
    };
  }
  function badgeUrl(kind, id) { return `https://badge.dimensions.ai/details/${kind === 'pmid' ? 'pmid' : 'doi'}/${id}`; }
  function metricsUrl(kind, id) { return `${METRICS}/${kind === 'pmid' ? 'pmid' : 'doi'}/${kind === 'pmid' ? id : encodeURIComponent(id)}`; }
  function appSearchUrl(q, field = 'text_search') { return `${DIM_APP}/discover/publication?search_mode=content&search_text=${encodeURIComponent(q)}&search_type=kws&search_field=${field}`; }
  /* Dimensions badge details page (badge.dimensions.ai, readable from the browser without a key): Dimensions ID, title, publication date, source title, authors.
     It carries no publication type, field of research, open access status or SDG, so only year, source title, named lists and times cited can be checked from it. */
  const BADGE = 'https://badge.dimensions.ai/details';
  const badgeDetailsUrl = (kind, id) => `${BADGE}/${kind === 'pmid' ? 'pmid' : 'doi'}/${kind === 'pmid' ? id : String(id).split('/').map(encodeURIComponent).join('/')}`;
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function parseBadge(h) {
    h = String(h ?? ''); let p = ''; const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g; let m;
    while ((m = re.exec(h))) { try { p += JSON.parse('"' + m[1] + '"'); } catch (e) { /* skip a malformed chunk */ } }
    const o = {}; const i = p.indexOf('"publication":{"id":"pub.');
    if (i >= 0) {
      /* only the publication's own object: braces counted outside strings, so fields of citing works are never read */
      const st = p.indexOf('{', i); let dep = 0, q = false, e = st;
      for (; e < p.length; e++) { const ch = p[e]; if (q) { if (ch === '\\') e++; else if (ch === '"') q = false; continue; } if (ch === '"') q = true; else if (ch === '{') dep++; else if (ch === '}') { dep--; if (!dep) break; } }
      let t = p.slice(st, e + 1); const cut = t.indexOf('"citations":'); if (cut > 0) t = t.slice(0, cut);
      const g = k => { const r = t.match(new RegExp('"' + k + '":("(?:[^"\\\\]|\\\\.)*"|null)')); try { return r && r[1] !== 'null' ? JSON.parse(r[1]) : ''; } catch (e) { return ''; } };
      o.dimId = g('id'); o.title = g('title'); o.doi = g('doi'); o.pmid = g('pmid'); o.date = g('publicationDate');
      const j = t.match(/"journal":\{"title":("(?:[^"\\]|\\.)*")/); try { o.journal = j ? JSON.parse(j[1]) : ''; } catch (e) { o.journal = ''; }
      const a = g('authorNames'); o.authors = /^\$/.test(a) ? '' : a;
    }
    const ent = x => String(x || '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").trim();
    const row = h.match(/<tr><th>Publication<\/th><td>(.*?)<\/td><\/tr>/);
    if (row) {
      const js = row[1].match(/<strong>(.*?)<\/strong>/); if (!o.journal && js) o.journal = ent(js[1]);
      const pd = ent(row[1]).match(/published\s+(?:([A-Za-z]+)\s+)?(\d{4})/); if (!o.date && pd) { const mi = MONTHS.indexOf(String(pd[1] || '').toLowerCase()); o.date = pd[2] + (mi >= 0 ? '-' + String(mi + 1).padStart(2, '0') : ''); }
    }
    if (!o.title) { const t1 = h.match(/<title>(.*?) \| Dimensions Badges<\/title>/); if (t1) o.title = ent(t1[1]); }
    if (!o.dimId && !o.title && !o.journal) return null;
    const y = parseInt(String(o.date || '').slice(0, 4), 10); o.year = isN(y) ? y : null;
    return o;
  }
  /* parts of the search form that can be checked on a keyless list (badge details + Metrics API) and parts that need the Analytics API */
  function keylessSplit(f) {
    f = f || {}; const src = f.sources || { issns: [], titles: [], families: [] };
    const ok = { from: f.from, to: f.to, sources: { issns: [], titles: src.titles.slice(), families: src.families.slice() }, minCites: f.minCites };
    const rest = Object.assign({}, f, { from: '', to: '', minCites: '', sources: { issns: src.issns.slice(), titles: [], families: [] } });
    return { ok, rest, applied: filterChecklist(ok), unapplied: filterChecklist(rest) };
  }
  function emptyRow(kind, id, status) { return Object.assign(parseMetrics({}, kind, id), { status, via: 'Dimensions Metrics API' }); }

  /* CSV parsing for Dimensions exports (first line can be a note such as "About the data: Exported on …") */
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false; const s = String(text ?? '').replace(/^\ufeff/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim() !== ''));
  }
  const HDR = {
    dimId: /^(publication id|dimensions id|id)$/i, doi: /^doi$/i, pmid: /^(pmid|pubmed id)$/i, pmcid: /^pmcid$/i, title: /^title$/i, journal: /^(source title|journal|source)$/i,
    year: /^(pubyear|publication year|year)$/i, type: /^(publication type|type)$/i, authors: /^authors$/i, timesCited: /^(times cited|citations)$/i, recent: /^recent citations$/i,
    fcr: /^(fcr|field citation ratio)$/i, rcr: /^(rcr|relative citation ratio)$/i, altmetric: /^altmetric( attention score)?$/i, openAccess: /^open access$/i, url: /^dimensions url$/i,
    forc: /^(fields? of research|for \(anzsrc\)|for categories|anzsrc)/i, publisher: /^publisher$/i, issn: /^(issn|e?issn|print issn)$/i,
    sdg: /^(sustainable development goals|sdg|sdgs)$/i, doctype: /^document type$/i, orgs: /^research organi[sz]ations?( - standardi[sz]ed)?$/i, countries: /^countr(y|ies) of research organi[sz]ation/i,
    funders: /^funder(s)?$/i, fcountries: /^funder countr(y|ies)$/i, mesh: /^mesh terms$/i, catText: /^(units of assessment|rcdc categories|hrcs hc categories|hrcs rac categories|cancer types|cso categories|broad research areas|health research areas)$/i
  };
  function parseDimExport(text) {
    const R = parseCSV(text); let h = -1;
    for (let i = 0; i < Math.min(R.length, 10); i++) { const low = R[i].map(x => String(x).trim().toLowerCase()); if (low.includes('doi') || low.includes('pmid') || low.includes('pubmed id')) { h = i; break; } }
    if (h < 0) return { rows: [], note: 'No DOI or PMID column was found. Export the results from Dimensions as CSV and keep the header row.' };
    const head = R[h].map(x => String(x).trim()); const map = {};
    Object.entries(HDR).forEach(([k, re]) => { const i = head.findIndex(x => re.test(x)); if (i >= 0) map[k] = i; });
    const num = v => { const x = String(v ?? '').replace(/,/g, '').trim(); if (x === '') return null; const n = Number(x); return isFinite(n) ? n : null; };
    const rows = R.slice(h + 1).map(r => {
      const g = k => map[k] === undefined ? '' : String(r[map[k]] ?? '').trim();
      const opt = k => map[k] === undefined ? undefined : g(k); const cat = (() => { const ix = head.map((x, i) => HDR.catText.test(x) ? i : -1).filter(i => i >= 0); return ix.length ? ix.map(i => String(r[i] ?? '').trim()).filter(Boolean).join('; ') : undefined; })();
      return { sdg: opt('sdg'), doctype: opt('doctype'), orgs: opt('orgs'), countries: opt('countries'), funders: opt('funders'), fcountries: opt('fcountries'), mesh: opt('mesh'), catText: cat, dimId: g('dimId'), doi: g('doi').toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, ''), pmid: cleanPmid(g('pmid')), pmcid: g('pmcid'), title: g('title'), year: num(g('year')), journal: g('journal'), type: g('type'), authors: g('authors'), nAuthors: null,
        timesCited: num(g('timesCited')), recent: num(g('recent')), fcr: num(g('fcr')), rcr: num(g('rcr')), altmetric: num(g('altmetric')), openAccess: g('openAccess'), url: g('url') || (g('dimId') ? `${DIM_APP}/details/publication/${g('dimId')}` : ''),
        forc: g('forc'), publisher: g('publisher'), issn: g('issn'), jlists: '', via: 'Dimensions export (CSV)', status: 'ok' };
    }).filter(x => x.doi || x.pmid || x.dimId || x.title);
    return { rows, note: `${rows.length} records read from the Dimensions export` };
  }

  /* ---------- refinement of retrieved records (works on Analytics API results and on imported Dimensions exports) ---------- */
  function oaClass(label) { const s = String(label ?? '').toLowerCase(); if (!s.trim()) return ''; if (/closed/.test(s)) return 'closed'; if (/oa_all|all oa|gold|green|hybrid|bronze|open/.test(s)) return 'open'; return ''; }
  const typeKey = t => { const s = String(t ?? '').toLowerCase().trim().replace(/\s+/g, '_'); return s === 'edited_book' ? 'book' : s.replace(/s$/, '') === 'proceeding' ? 'proceeding' : s; };
  function rowMatches(r, f) {
    if (!r) return false; f = f || {};
    const a = parseInt(f.from, 10), b = parseInt(f.to, 10);
    if ((isN(a) || isN(b)) && !isN(r.year)) return false;
    if (isN(a) && r.year < a) return false; if (isN(b) && r.year > b) return false;
    if (f.type && typeKey(r.type) !== f.type) return false;
    if (f.oa) { const c = oaClass(r.openAccess); if (f.oa === 'oa_all' ? c !== 'open' : f.oa === 'closed' ? c !== 'closed' : !String(r.openAccess || '').toLowerCase().includes(f.oa)) return false; }
    const fc = (f.fors || []).map(forCode).filter(Boolean);
    if (fc.length && !fc.some(c => new RegExp('(^|[;,|]\\s*)' + c + '\\b').test(String(r.forc || '')))) return false;
    const src = f.sources; if (src && (src.issns.length || src.titles.length || src.families.length)) {
      const is = String(r.issn || '').toUpperCase(), jt = String(r.journal || '').trim(), jl = jt.toLowerCase();
      const hit = src.issns.some(x => is.includes(x)) || src.titles.some(t => jl === t.toLowerCase() || jl.includes(t.toLowerCase())) || src.families.some(k => FAMILIES[k] && FAMILIES[k].re.test(jt));
      if (!hit) return false;
    }
    if (f.jlist && !String(r.jlists || '').toLowerCase().split(/;\s*/).includes(String(f.jlist).toLowerCase().trim())) return false;
    if (f.publisher && !String(r.publisher || '').toLowerCase().includes(String(f.publisher).toLowerCase().trim())) return false;
    if (f.source && String(r.journal || '') !== f.source) return false;
    const low = v => String(v ?? '').toLowerCase(), has = (v, x) => low(v).includes(low(x).trim());
    const sd = (f.sdgs || []).map(n => SDG_NAME[parseInt(n, 10)]).filter(Boolean); if (sd.length && r.sdg !== undefined && !sd.some(n => has(r.sdg, n))) return false;
    const rs = f.researchers; if (resCount(rs) && rs.names.length && !rs.orcids.length && !rs.ids.length && r.authors !== undefined && !rs.names.some(n => has(r.authors, n.last))) return false;
    if (f.doctype && r.doctype !== undefined && docKey(r.doctype) !== f.doctype) return false;
    const any = (L, v) => { L = lines((L || []).join('\n')).filter(x => !/^grid\./i.test(x)); return !L.length || v === undefined || L.some(x => x.length === 2 && /^[a-z]{2}$/i.test(x) ? new RegExp('(^|[;,|]\\s*)' + x + '\\b', 'i').test(String(v)) : has(v, x)); };
    if (!any(f.orgs, r.orgs) || !any(f.countries, r.countries) || !any(f.funders, r.funders) || !any(f.fcountries, r.fcountries) || !any(f.mesh, r.mesh)) return false;
    if ((f.cats || []).length && r.catText !== undefined && !(f.cats || []).some(c => has(r.catText, c.value))) return false;
    const mc = parseInt(f.minCites, 10); if (isN(mc) && mc > 0 && !(isN(r.timesCited) && r.timesCited >= mc)) return false;
    const ma = parseFloat(f.minAlt); if (isN(ma) && ma > 0 && !(isN(r.altmetric) && r.altmetric >= ma)) return false;
    return true;
  }
  function refineRows(rows, f) { return (rows || []).filter(r => rowMatches(r, f)); }
  const hasFilter = f => !!f && !!(f.from || f.to || f.type || f.oa || (f.fors && f.fors.length) || f.jlist || f.publisher || f.source || resCount(f.researchers) || (f.sdgs && f.sdgs.length) || (f.cats && f.cats.length) || f.doctype || [f.orgs, f.countries, f.funders, f.fcountries, f.mesh].some(L => L && L.length) || +f.minCites > 0 || +f.minAlt > 0 || f.noRetracted || (f.sources && (f.sources.issns.length || f.sources.titles.length || f.sources.families.length)));
  function facetValues(rows) {
    const R = (rows || []).filter(r => r.status === 'ok'); const cnt = (get) => { const m = {}; R.forEach(r => get(r).forEach(v => { if (v) m[v] = (m[v] || 0) + 1; })); return Object.entries(m).sort((x, y) => y[1] - x[1] || String(x[0]).localeCompare(String(y[0]))); };
    const ys = R.map(r => r.year).filter(isN);
    return { years: ys.length ? [Math.min(...ys), Math.max(...ys)] : null, types: cnt(r => [typeKey(r.type)]), oa: cnt(r => [oaClass(r.openAccess)]), fors: cnt(r => String(r.forc || '').split(/;\s*/).map(x => x.trim())), sources: cnt(r => [String(r.journal || '').trim()]), sdgs: cnt(r => SDGS.filter(([, n]) => String(r.sdg || '').toLowerCase().includes(n.toLowerCase())).map(([k]) => String(k))) };
  }
  /* plain-language description of the filters, in the wording of the Dimensions web app's filter panel */
  function filterChecklist(f, forName) {
    const L = []; f = f || {}; const nm = c => (forName && forName(c)) || c;
    if (f.from || f.to) L.push(['Publication Year', `${f.from || 'any'} to ${f.to || 'any'}`]);
    if (f.type) L.push(['Publication Type', TYPES[f.type] || f.type]);
    if (f.oa) L.push(['Open Access', OA[f.oa] || f.oa]);
    (f.fors || []).forEach(c => L.push(['Fields of Research (ANZSRC 2020)', `${forCode(c)} ${nm(forCode(c))}`.trim()]));
    const s = f.sources; if (s) { s.issns.forEach(x => L.push(['Source Title (ISSN)', x])); s.titles.forEach(x => L.push(['Source Title', x])); s.families.forEach(k => L.push(['Source Title', `${FAMILIES[k].label}: titles beginning with "${FAMILIES[k].prefix}"`])); }
    if (f.jlist) L.push(['Journal list', f.jlist]); if (f.publisher) L.push(['Publisher', f.publisher]);
    const rs = f.researchers; if (resCount(rs)) { rs.names.forEach(n => L.push(['Researcher', [n.first, n.last].filter(Boolean).join(' ')])); rs.orcids.forEach(o => L.push(['Researcher (ORCID iD)', o])); rs.ids.forEach(i => L.push(['Researcher (Dimensions ID)', i])); }
    (f.sdgs || []).map(n => parseInt(n, 10)).filter(n => SDG_NAME[n]).forEach(n => L.push(['Sustainable Development Goals', `${n} ${SDG_NAME[n]}`]));
    (f.cats || []).forEach(c => CATS[c.scheme] && L.push([CATS[c.scheme][1], c.value]));
    if (f.doctype && DOCTYPES[f.doctype]) L.push(['Document Type', DOCTYPES[f.doctype]]);
    lines((f.orgs || []).join('\n')).forEach(x => L.push(['Research Organization', x])); lines((f.countries || []).join('\n')).forEach(x => L.push(['Country/Territory', x]));
    lines((f.funders || []).join('\n')).forEach(x => L.push(['Funder', x])); lines((f.fcountries || []).join('\n')).forEach(x => L.push(['Funder Country', x])); lines((f.mesh || []).join('\n')).forEach(x => L.push(['MeSH Terms', x]));
    if (+f.minCites > 0) L.push(['Times cited', `at least ${+f.minCites}`]); if (+f.minAlt > 0) L.push(['Altmetric Attention Score', `at least ${+f.minAlt}`]); if (f.noRetracted) L.push(['Retracted', 'excluded']);
    return L;
  }

  /* ---------- summary ---------- */
  function median(a) { const x = a.filter(isN).sort((p, q) => p - q); if (!x.length) return null; const m = x.length >> 1; return x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; }
  function mean(a) { const x = a.filter(isN); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : null; }
  function hIndex(c) { const x = c.filter(isN).sort((p, q) => q - p); let h = 0; while (h < x.length && x[h] >= h + 1) h++; return h; }
  const OUTSIDE = 'outside the filters', UNCHECKED = 'not checked against the filters';
  function summarise(rows) {
    const R = rows || []; const ok = R.filter(r => r.status === 'ok');
    const tc = ok.map(r => r.timesCited), f = ok.map(r => r.fcr).filter(isN), rc = ok.map(r => r.rcr).filter(isN);
    return {
      n: R.length, found: ok.length, notFound: R.filter(r => r.status === 'not found').length, outside: R.filter(r => r.status === OUTSIDE).length, unchecked: R.filter(r => r.status === UNCHECKED).length, failed: R.filter(r => r.status !== 'ok' && r.status !== 'not found' && r.status !== OUTSIDE && r.status !== UNCHECKED).length,
      totalCites: tc.filter(isN).reduce((s, v) => s + v, 0), medianCites: median(tc), meanCites: mean(tc), hIndex: hIndex(tc), uncited: tc.filter(v => v === 0).length,
      recentTotal: ok.map(r => r.recent).filter(isN).reduce((s, v) => s + v, 0),
      withFcr: f.length, medianFcr: median(f), meanFcr: mean(f), fcrAbove1: f.length ? 100 * f.filter(v => v > 1).length / f.length : null,
      withRcr: rc.length, medianRcr: median(rc), meanRcr: mean(rc)
    };
  }
  function byYear(rows) {
    const m = {}; (rows || []).filter(r => r.status === 'ok' && isN(r.year)).forEach(r => { const y = m[r.year] = m[r.year] || { year: r.year, outputs: 0, cites: 0, fcr: [] }; y.outputs++; if (isN(r.timesCited)) y.cites += r.timesCited; if (isN(r.fcr)) y.fcr.push(r.fcr); });
    return Object.values(m).sort((a, b) => a.year - b.year).map(y => ({ year: y.year, outputs: y.outputs, cites: y.cites, medianFcr: median(y.fcr) }));
  }
  const FCR_BANDS = [['0', v => v === 0], ['>0–1', v => v > 0 && v <= 1], ['>1–2', v => v > 1 && v <= 2], ['>2–5', v => v > 2 && v <= 5], ['>5–10', v => v > 5 && v <= 10], ['>10', v => v > 10]];
  function fcrBands(rows) { const f = (rows || []).filter(r => r.status === 'ok').map(r => r.fcr).filter(isN); return FCR_BANDS.map(([b, t]) => ({ band: b, outputs: f.filter(t).length })); }
  function exportRows(rows) {
    return (rows || []).map(r => ({ DOI: r.doi, PMID: r.pmid, PMCID: r.pmcid, 'Dimensions ID': r.dimId, Title: r.title, Year: r.year, 'Source title': r.journal, Type: r.type, Authors: r.authors,
      'Times cited (Dimensions)': r.timesCited, 'Recent citations (2 years)': r.recent, 'Field Citation Ratio (FCR)': r.fcr, 'Relative Citation Ratio (RCR)': r.rcr, 'Altmetric score (via Dimensions)': r.altmetric,
      'Open access': r.openAccess, 'Fields of Research (ANZSRC 2020)': r.forc || '', Publisher: r.publisher || '', ISSN: r.issn || '', 'Journal lists': r.jlists || '', 'Sustainable Development Goals': r.sdg || '', 'Document type': r.doctype ? (DOCTYPES[docKey(r.doctype)] || r.doctype) : '', Status: r.status, 'Retrieved via': r.via, 'Dimensions link': r.url, 'PubMed link': r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : '', ...altCols(r) }));
  }
  /* Altmetric Attention Score and all 23 source counts, when the record has been enriched */
  const ALTS = () => (typeof ALT_SOURCES !== 'undefined' ? ALT_SOURCES : root.ALT_SOURCES) || [];
  const ALTT = () => (typeof ALT_TOTALS !== 'undefined' ? ALT_TOTALS : root.ALT_TOTALS) || [];
  function altCols(r) {
    const a = r.alt, c = a && a.counts || {}, has = !!a && isN(a.score), o = { 'Altmetric Attention Score (altmetric.com)': has ? a.score : null, 'Altmetric status': r.altStatus || '' };
    for (const [k, , l] of ALTS()) o['Altmetric: ' + l] = has ? (c[k] ?? 0) : null;
    for (const [k, , l] of ALTT()) o['Altmetric: ' + l] = has ? (c[k] ?? 0) : null;
    o['Altmetric details page'] = has ? a.link || '' : '';
    return o;
  }

  /* ---------- Dimensions Analytics API client (through the user's relay) ---------- */
  const store = () => (typeof LS !== 'undefined' ? LS : (root.LS || { get: k => { try { return root.localStorage.getItem(k); } catch { return null; } } }));
  const conf = () => { const L = store(); return { key: L.get('sp_dimkey') || '', proxy: String(L.get('sp_dimproxy') || '').trim().replace(/\/+$/, '') }; };
  const dslReady = () => { const c = conf(); return !!c.proxy || !!c.key; };
  let tok = null, tokAt = 0, lastCall = 0;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function dslError(e, base) {
    if (e && e.dim) return e;
    const direct = base === DIM_APP; const msg = String(e && e.message || e);
    const err = new Error(/Failed to fetch|NetworkError|Load failed/i.test(msg)
      ? (direct ? 'The browser blocked the call: the Dimensions Analytics API does not allow requests from web pages (no CORS headers). Add a relay URL under Methods & settings (see proxy/README in the repository).' : 'The relay could not be reached. Check the relay URL under Methods & settings and that the relay is deployed.')
      : msg);
    err.dim = true; return err;
  }
  async function dimPost(base, path, body, headers, timeout = 60000) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeout);
    try {
      const r = await fetch(base + path, { method: 'POST', headers, body, signal: ac.signal, cache: 'no-store' });
      const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch { }
      if (!r.ok) { const e = new Error((j && (j.error || j.errors?.query?.header || j.message)) || `HTTP ${r.status}`); e.status = r.status; e.dim = true; throw e; }
      if (j === null) { const e = new Error('Non-JSON response from Dimensions'); e.dim = true; throw e; }
      return j;
    } catch (e) { if (e.name === 'AbortError') { const x = new Error('Timeout while waiting for Dimensions'); x.dim = true; throw x; } throw dslError(e, base); }
    finally { clearTimeout(t); }
  }
  async function dimToken(force) {
    const c = conf(); const base = c.proxy || DIM_APP;
    if (!force && tok && Date.now() - tokAt < 50 * 60 * 1000) return tok;
    const j = await dimPost(base, '/api/auth.json', JSON.stringify({ key: c.key }), { 'Content-Type': 'application/json' });
    if (!j.token) { const e = new Error('Dimensions did not return a token'); e.dim = true; throw e; }
    tok = j.token; tokAt = Date.now(); return tok;
  }
  async function dsl(query, { onWait } = {}) {
    const c = conf(); const base = c.proxy || DIM_APP;
    for (let i = 0; i < 4; i++) {
      const gap = 2100 - (Date.now() - lastCall); if (gap > 0) await sleep(gap); // Dimensions allows 30 requests per minute
      lastCall = Date.now();
      const t = await dimToken();
      try {
        const j = await dimPost(base, '/api/dsl/v2', query, { 'Content-Type': 'text/plain; charset=utf-8', Authorization: 'JWT ' + t });
        if (j.errors) { const m = j.errors.query?.details?.join(' ') || j.errors.query?.header || JSON.stringify(j.errors); const e = new Error('Query error: ' + m); e.dim = true; throw e; }
        return j;
      } catch (e) {
        if (e.status === 401 || e.status === 403) { tok = null; if (i === 0) { await dimToken(true); continue; } }
        if (e.status === 429 && i < 3) { onWait && onWait(); await sleep(15000 * (i + 1)); continue; }
        throw e;
      }
    }
    throw Object.assign(new Error('Dimensions did not answer after several attempts'), { dim: true });
  }
  async function dslPaged(build, cap, onPage, stopped) {
    const out = []; let total = null;
    for (let skip = 0; skip < cap; skip += 1000) {
      if (stopped && stopped()) break;
      const j = await dsl(build(Math.min(1000, cap - skip), skip));
      total = j._stats?.total_count ?? total; const p = j.publications || [];
      p.forEach(x => out.push(parseDslPub(x))); onPage && onPage(out.length, total);
      if (p.length < Math.min(1000, cap - skip) || (isN(total) && out.length >= total)) break;
    }
    return { rows: out, total };
  }

  async function dsTest() { tok = null; await dimToken(true); const j = await dsl('search publications for "bibliometrics" return publications[id] limit 1'); return j._stats?.total_count ?? null; }
  root.dsTest = dsTest; root.dsResetToken = () => { tok = null; tokAt = 0; };
  root.dimDsl = dsl; root.dimDslReady = dslReady;
  const API = { parseBadge, keylessSplit, badgeDetailsUrl, SDGS, SDG_NAME, CATS, DOCTYPES, docKey, parseResearchers, buildResearcherLookup, dslTerm, parseSources, buildWhere, buildFamilyQuery, familyJournals, FAMILIES, OA, forCode, oaClass, typeKey, rowMatches, refineRows, hasFilter, facetValues, filterChecklist, cleanPmid, extractPmids, extractDoisLocal, normOrcid, orcidOk, dslQuote, dslSearchTerm, yearFilter, buildKeywordQuery, buildResearcherQuery, buildPubsByResearchers, buildIdQuery, parseDslPub, parseMetrics, badgeUrl, metricsUrl, appSearchUrl, parseCSV, parseDimExport, summarise, byYear, fcrBands, exportRows, hIndex, median, PUB_FIELDS, INDEXES, TYPES, SORTS };
  root.DIMS = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  /* ================= page ================= */
  if (typeof document === 'undefined' || !document.getElementById || !document.getElementById('p-dsearch')) return;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const E = s => (typeof esc === 'function' ? esc(s) : String(s ?? ''));
  const F = (n, dp = 2) => (typeof fmt === 'function' ? fmt(n, dp) : (isN(n) ? String(n) : '–'));
  const T = (m) => (typeof toast === 'function' ? toast(m) : null);
  const S = { cats: [], mode: 'doi', rows: [], meta: null, stop: false, running: false, last: null, sort: { k: 'timesCited', dir: -1 } };
  root.dsState = S;

  const HINT = {
    doi: 'Paste one or more DOIs (one per line, or any text that contains DOIs). Values come from the Dimensions Metrics API; no key is needed.',
    pmid: 'Paste one or more PubMed IDs, for example 23903748, PMID: 23903748 or a PubMed link. Values come from the Dimensions Metrics API; no key is needed.',
    keyword: 'Phrases in double quotes, AND, OR, NOT and brackets are supported; terms side by side must all match. With your Dimensions API key and relay (Methods & settings) the Dimensions publication index is searched directly. Without them, candidate DOIs are listed from the DOI registration agency, a DOI is kept only when the keywords match its title (or title and abstract), and every value shown is then retrieved from Dimensions and Altmetric.'
  };
  const PH = { doi: '10.1038/nature12373\n10.1108/jd-12-2021-0241\n…', pmid: '23903748\nPMID: 31978945\nhttps://pubmed.ncbi.nlm.nih.gov/32015507/', keyword: '"institutional repositories" AND India' };

  function setMode(m) {
    S.mode = m; $$('[data-dsmode]').forEach(b => { const on = b.dataset.dsmode === m; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const list = m === 'doi' || m === 'pmid';
    $('#dsListWrap').classList.toggle('hidden', !list); $('#dsQWrap').classList.toggle('hidden', list);
    $('#dsKwOpts').classList.toggle('hidden', m !== 'keyword'); $('#dsYearOpts').classList.remove('hidden');
    ['#dsSort', '#dsCap'].forEach(x => $(x).closest('label').classList.toggle('hidden', list)); $('#dsListNote').classList.toggle('hidden', !list);
    if (!S.typeTouched) $('#dsType').value = list ? '' : 'article';
    $('#dsHint').textContent = HINT[m];
    if (list) { $('#dsList').placeholder = PH[m]; $('#dsListLbl').textContent = m === 'doi' ? 'DOIs' : 'PubMed IDs (PMID)'; countIds(); }
    else { $('#dsQ').placeholder = PH[m]; $('#dsQLbl').textContent = 'Keywords'; }
    access(); preview();
  }
  /* ---------- filters of the search form ---------- */
  const FOR = () => root.SP_FOR2020 || [];
  const forName = c => { const x = FOR().find(f => f[0] === c); return x ? x[1] : ''; };
  S.fors = [];
  function renderForChips() {
    $('#dsForChips').innerHTML = S.fors.map(c => `<span class="ds-chip">${E(c + ' ' + forName(c))}<button type="button" data-forx="${E(c)}" aria-label="Remove field ${E(c)}">&times;</button></span>`).join('');
    $$('[data-forx]').forEach(b => b.onclick = () => { S.fors = S.fors.filter(x => x !== b.dataset.forx); renderForChips(); });
    preview();
  }
  function addFor() {
    const v = $('#dsForIn').value.trim(); if (!v) return; let c = forCode(v);
    if (!c || !forName(c)) { const lo = v.toLowerCase(); const hit = FOR().find(f => f[1].toLowerCase() === lo) || FOR().find(f => f[1].toLowerCase().includes(lo)); c = hit ? hit[0] : ''; }
    if (!c || !forName(c)) return T('Choose a Field of Research from the ANZSRC 2020 list');
    if (!S.fors.includes(c)) S.fors.push(c); $('#dsForIn').value = ''; renderForChips();
  }
  const vlines = sel => lines($(sel) ? $(sel).value : '');
  function formFilters() {
    return { from: $('#dsFrom').value, to: $('#dsTo').value, type: $('#dsType').value, oa: $('#dsOa').value, fors: S.fors.slice(), sources: parseSources($('#dsSrc').value), jlist: $('#dsJl').value.trim(), publisher: $('#dsPub').value.trim(),
      researchers: parseResearchers($('#dsRes').value), sdgs: $$('[data-sdg]:checked').map(x => +x.dataset.sdg), cats: S.cats.slice(), doctype: $('#dsDoc').value,
      orgs: vlines('#dsOrg'), countries: vlines('#dsCty'), funders: vlines('#dsFun'), fcountries: vlines('#dsFcty'), mesh: vlines('#dsMesh'), minCites: $('#dsMinCit').value, minAlt: $('#dsMinAlt').value, noRetracted: $('#dsNoRetr').checked };
  }
  /* number of extra filters set, shown on the collapsed panel */
  function moreCount() { const f = formFilters(); const n = (resCount(f.researchers) ? 1 : 0) + (f.sdgs.length ? 1 : 0) + (f.cats.length ? 1 : 0) + (f.doctype ? 1 : 0) + [f.orgs, f.countries, f.funders, f.fcountries, f.mesh].filter(L => L.length).length + (+f.minCites > 0) + (+f.minAlt > 0) + (f.noRetracted ? 1 : 0); const el = $('#dsMoreN'); if (el) el.textContent = n ? `${n} set` : ''; return n; }
  function renderCatChips() { $('#dsCatChips').innerHTML = S.cats.map((c, i) => `<span class="ds-chip">${E(CATS[c.scheme][1] + ': ' + c.value)}<button type="button" data-catx="${i}" aria-label="Remove ${E(c.value)}">&times;</button></span>`).join(''); $$('[data-catx]').forEach(b => b.onclick = () => { S.cats.splice(+b.dataset.catx, 1); renderCatChips(); preview(); }); }
  function addCat() { const v = $('#dsCatIn').value.replace(/"/g, '').trim(), k = $('#dsCatScheme').value; if (!v || !CATS[k]) return; if (!S.cats.some(c => c.scheme === k && c.value.toLowerCase() === v.toLowerCase())) S.cats.push({ scheme: k, value: v }); $('#dsCatIn').value = ''; renderCatChips(); preview(); }
  /* researcher lines are matched to Dimensions researcher profiles; every match is listed with the results */
  async function resolveResearchers(o) {
    const r = o.researchers; o.rids = []; if (!resCount(r)) return [];
    const found = []; r.ids.forEach(id => found.push({ q: id, id, name: id }));
    for (const item of [...r.orcids.map(x => ({ orcid: x })), ...r.names]) {
      const lab = item.orcid || [item.first, item.last].filter(Boolean).join(' '); prog(0, 0, `Matching researcher ${lab} in Dimensions…`);
      const j = await dsl(buildResearcherLookup(item)); const L = j.researchers || [];
      if (!L.length) throw Object.assign(new Error(`Dimensions has no researcher profile matching "${lab}". Check the spelling, or enter the ORCID iD or the Dimensions researcher ID.`), { nomatch: true, dim: true });
      L.forEach(x => found.push({ q: lab, id: x.id, name: [x.first_name, x.last_name].filter(Boolean).join(' '), orcid: [].concat(x.orcid_id || []).join(', '), org: x.current_research_org?.name || '', pubs: x.total_publications }));
    }
    o.rids = [...new Set(found.map(x => x.id).filter(Boolean))]; return found;
  }
  function preview() {
    moreCount(); const el = $('#dsWhere'); if (!el) return; const f = formFilters(); let txt = '';
    try {
      if ((S.mode === 'doi' || S.mode === 'pmid') && !conf().proxy) { const k = keylessSplit(f); txt = !hasFilter(f) ? 'No filter set: every listed identifier is analysed.' : `Without a Dimensions API key: ${k.applied.length ? 'checked on each record (Dimensions badge details and Metrics API): ' + k.applied.map(([x, v]) => x + ' ' + v).join('; ') : 'none of these filters can be checked'}${k.unapplied.length ? '. Needs the API key and relay: ' + [...new Set(k.unapplied.map(([x]) => x))].join(', ') : ''}.`; el.textContent = txt; return; }
      if (S.mode === 'doi' || S.mode === 'pmid') { const w = buildWhere(f); txt = w ? `search publications where ${S.mode} in [the listed identifiers] and ${w} return publications[...]` : 'No filter set: every listed identifier is analysed.'; }
      else if (!conf().proxy) { const k = keylessSplit(f), src = f.sources || { issns: [] }, u = keylessSplit(Object.assign({}, f, { type: '', sources: Object.assign({}, src, { issns: [] }) })).unapplied; txt = `Without a Dimensions API key: DOIs whose ${$('#dsIndex').value === 'title_only' ? 'title' : 'title or abstract'} matches [${dslTerm($('#dsQ').value).replace(/\\(.)/g, '$1') || '…'}]${f.type ? ', type ' + f.type : ''}${src.issns && src.issns.length ? ', ISSN ' + src.issns.join(' or ') : ''}${k.applied.length ? '; checked on each Dimensions record: ' + k.applied.map(([x, v]) => x + ' ' + v).join('; ') : ''}${u.length ? '. Needs the API key and relay: ' + [...new Set(u.map(([x]) => x))].join(', ') : ''}. Every value from Dimensions and Altmetric.`; el.textContent = txt; if (!$('#dsFallback').classList.contains('hidden')) renderFallback(); return; }
      else txt = buildKeywordQuery(Object.assign({ q: $('#dsQ').value, index: $('#dsIndex').value, sort: $('#dsSort').value, limit: Math.min(1000, +$('#dsCap').value || 1000) }, f)).replace(/return publications\[[^\]]*\]/, 'return publications[...]');
      if (f.sources.families.length) txt += `  (${f.sources.families.map(k => FAMILIES[k].label).join(' and ')} resolved to Dimensions journal IDs when the search runs)`;
    } catch (e) { txt = e.message; }
    el.textContent = txt;
    if (!$('#dsFallback').classList.contains('hidden')) renderFallback();
  }
  let jlLoaded = false;
  async function loadJournalLists() {
    if (jlLoaded || !dslReady()) return; jlLoaded = true;
    try { const j = await dsl('search publications return journal_lists limit 200'); const L = (j.journal_lists || []).map(x => x.id || x.name || x).filter(x => typeof x === 'string'); if (L.length) $('#dsJlList').innerHTML = L.map(x => `<option value="${E(x)}">`).join(''); }
    catch (e) { jlLoaded = false; }
  }
  function idsFromInput() { const t = $('#dsList').value; return S.mode === 'pmid' ? extractPmids(t) : extractDoisAny(t); }
  function countIds() { const n = idsFromInput().length; $('#dsCount').textContent = n ? `${F(n)} ${S.mode === 'pmid' ? 'PMID' : 'DOI'}${n === 1 ? '' : 's'} recognised${n > MAX_IDS ? ' (the first 5,000 will be used)' : ''}` : ''; }
  function access() {
    const c = conf(); const list = S.mode === 'doi' || S.mode === 'pmid'; const el = $('#dsAccess');
    const a1 = '<span class="tag ok">Metrics API · free, no key</span>';
    const a2 = c.proxy ? `<span class="tag ok">Analytics API · relay ${E(c.proxy.replace(/^https?:\/\//, ''))}${c.key ? ' · key saved' : ' · key held by relay'}</span>` : (c.key ? '<span class="tag warn">Analytics API · key saved, no relay URL</span>' : '<span class="tag">Analytics API · not set up</span>');
    el.innerHTML = `${a1} ${a2} <button type="button" class="lnk" data-go="method" data-dsset="1">API access settings</button>`;
    $('#dsFallback').classList.toggle('hidden', list || !!c.proxy);
    if (!list) renderFallback();
  }
  function renderFallback() {
    const q = $('#dsQ').value.trim();
    const link = q ? appSearchUrl(q, $('#dsIndex').value === 'full_data' ? 'full_search' : 'text_search') : `${DIM_APP}/discover/publication`;
    const ck = filterChecklist(formFilters(), forName);
    $('#dsFbText').innerHTML = `Without a Dimensions API key and relay, <b>Search Dimensions</b> still works: candidate DOIs are listed from the DOI registration agency, only those whose title (or title and abstract) matches the keywords are kept, and every value shown is then retrieved for each DOI from the Dimensions Metrics API, the Dimensions badge record and Altmetric. Full-text and concept searching, the Dimensions publication total and most of the filters below need the Analytics API, which requires a personal key and a relay. For a search answered entirely by Dimensions:${ck.length ? `<span class="ds-fbl-h">In the Dimensions web app, tick these filters in the left-hand panel before exporting:</span><ul class="ds-fbl">${ck.map(([k, v]) => `<li><b>${E(k)}</b>: ${E(v)}</li>`).join('')}</ul><span class="ds-fbl-h">The same filters are applied again here to the imported export, so the records you analyse match them.</span>` : ''}`;
    $('#dsFbLink').href = link; $('#dsFbLink').textContent = 'Run this search in the Dimensions web app';
  }


  /* ---------- runs ---------- */
  function prog(done, total, label) {
    const pct = total ? Math.round(100 * done / total) : 0;
    $('#dsProg').innerHTML = `<div class="ds-prog"><div class="ds-bar"><span style="width:${pct}%"></span></div><span class="muted text-sm">${E(label || '')} ${total ? `${F(done)} of ${F(total)}` : F(done)}</span></div>`;
  }
  function busy(on) { S.running = on; $('#dsRun').disabled = on; $('#dsStop').classList.toggle('hidden', !on); }
  async function runIds(kind, ids) {
    ids = ids.slice(0, MAX_IDS); S.rows = []; S.meta = { mode: kind, query: `${ids.length} ${kind.toUpperCase()}s`, at: new Date().toISOString(), source: 'Dimensions Metrics API' };
    const c = conf(); const t0 = Date.now();
    const ff = formFilters(), fil = hasFilter(ff);
    if (c.proxy) { // richer records (title, journal, year) from the Analytics API, in blocks of 200 identifiers
      try {
        const got = {}, keep = new Set(); let W = '';
        for (let i = 0; i < ids.length && !S.stop; i += 200) {
          const blk = ids.slice(i, i + 200); const j = await dsl(buildIdQuery(kind, blk)); (j.publications || []).forEach(p => { const r = parseDslPub(p); const k = kind === 'pmid' ? r.pmid : r.doi; if (k) got[k.toLowerCase()] = r; });
          if (fil && i === 0) { /* the list's filters are applied in Dimensions itself; a failure here is reported, never ignored */
            try { const fam = await resolveFamilies(ff); const resv = await resolveResearchers(ff); W = buildWhere(ff); Object.assign(S.meta, { fam, resv, filters: filterChecklist(ff, forName), where: W }); }
            catch (e) { throw Object.assign(e, { filt: true }); }
          }
          if (W) { try { const j2 = await dsl(buildIdQuery(kind, blk, W, true)); (j2.publications || []).forEach(p => { const k = kind === 'pmid' ? p.pmid : p.doi; if (k) keep.add(String(k).toLowerCase()); }); } catch (e) { throw Object.assign(e, { filt: true }); } }
          prog(Math.min(i + 200, ids.length), ids.length, 'Dimensions Analytics API');
        }
        S.rows = ids.map(id => { const r = got[id.toLowerCase()]; if (!r) return emptyRow(kind, id, 'not found'); if (W && !keep.has(id.toLowerCase())) r.status = OUTSIDE; return r; });
        S.meta.source = 'Dimensions Analytics API (DSL v2)'; if (W) S.meta.dsl = buildIdQuery(kind, ['…'], W, true).replace('["…"]', '[the listed identifiers]'); S.meta.secs = (Date.now() - t0) / 1000; return;
      } catch (e) { if (e.filt) throw e; T('Analytics API unavailable (' + e.message + '); using the Metrics API'); }
    }
    const ks = keylessSplit(ff), kApplied = ks.applied.length > 0;
    if (fil) { S.meta.unapplied = filterChecklist(ks.rest, forName); if (kApplied) S.meta.kApplied = ks.applied; }
    const out = new Array(ids.length); let done = 0, next = 0;
    const one = async i => {
      const id = ids[i];
      try { const j = await (typeof getJSON === 'function' ? getJSON(metricsUrl(kind, id), {}, 20000, 3) : fetch(metricsUrl(kind, id)).then(r => { if (r.status === 404) throw Object.assign(new Error('Not indexed'), { code: 404 }); return r.json(); })); out[i] = parseMetrics(j, kind, id); }
      catch (e) { out[i] = emptyRow(kind, id, e.code === 404 ? 'not found' : ('failed: ' + e.message)); }
      done++; if (done % 5 === 0 || done === ids.length) prog(done, ids.length, 'Dimensions Metrics API');
    };
    const worker = async () => { while (next < ids.length && !S.stop) { const i = next++; await one(i); } };
    await Promise.all(Array.from({ length: 6 }, worker));
    S.rows = out.map((r, i) => r || emptyRow(kind, ids[i], 'stopped'));
    /* title, year and source title from the Dimensions badge details page: always for lists up to 1,000 identifiers, and for longer lists when a year, source or times-cited filter is set */
    if ((ids.length <= 1000 || kApplied) && !S.stop) {
      const todo = S.rows.map((r, i) => r.status === 'ok' ? i : -1).filter(i => i >= 0); let d2 = 0, n2 = 0, bad = 0;
      const one2 = async i => {
        const r = S.rows[i]; let b = null;
        for (let a = 0; a < 3 && !b; a++) { try { const res = await fetch(badgeDetailsUrl(kind, kind === 'pmid' ? r.pmid : r.doi)); if (res.ok) b = parseBadge(await res.text()); else if (res.status === 404) break; } catch (e) { /* retried */ } if (!b && a < 2) await new Promise(z => setTimeout(z, 600 * (a + 1))); }
        if (b) { Object.assign(r, { dimId: b.dimId || r.dimId, title: b.title || r.title, year: b.year ?? r.year, journal: b.journal || r.journal, authors: b.authors || r.authors, date: b.date || '' }); r.via = 'Dimensions Metrics API; Dimensions badge details'; }
        else { bad++; if (kApplied) r.status = UNCHECKED; }
        d2++; if (d2 % 5 === 0 || d2 === todo.length) prog(d2, todo.length, 'Dimensions badge details (title, year, source title)');
      };
      const w2 = async () => { while (n2 < todo.length && !S.stop) { await one2(todo[n2++]); } };
      await Promise.all(Array.from({ length: 6 }, w2));
      S.meta.source = 'Dimensions Metrics API; title, year and source title from Dimensions badge details'; S.meta.badgeMissing = bad;
      if (kApplied) S.rows.forEach(r => { if (r.status === 'ok' && !rowMatches(r, ks.ok)) r.status = OUTSIDE; });
    }
    S.meta.secs = (Date.now() - t0) / 1000;
  }
  const opts = () => Object.assign(formFilters(), { sort: $('#dsSort').value });
  async function resolveFamilies(o) {
    const out = [], res = [];
    for (const k of (o.sources && o.sources.families) || []) {
      prog(0, 0, `Resolving ${FAMILIES[k].label} in Dimensions…`);
      const j = await dsl(buildFamilyQuery(k)); const L = familyJournals(k, j.journal);
      if (!L.length) throw Object.assign(new Error(`Dimensions returned no journals whose titles begin with "${FAMILIES[k].prefix}"`), { nomatch: true, dim: true });
      res.push({ key: k, label: FAMILIES[k].label, journals: L }); L.forEach(x => out.push(x.id));
    }
    o.jids = out; return res;
  }
  async function runKeyword(q) {
    const cap = +$('#dsCap').value || 1000; const o = Object.assign(opts(), { index: $('#dsIndex').value });
    const fam = await resolveFamilies(o); const resv = await resolveResearchers(o);
    S.meta = { resv, mode: 'keyword', query: dslTerm(q), typed: q, index: o.index, at: new Date().toISOString(), source: 'Dimensions Analytics API (DSL v2)', dsl: buildKeywordQuery(Object.assign({ q }, o, { limit: Math.min(1000, cap) })), filters: filterChecklist(o, forName), fam };
    const t0 = Date.now();
    const r = await dslPaged((limit, skip) => buildKeywordQuery(Object.assign({ q }, o, { limit, skip })), cap, (n, tot) => prog(n, Math.min(cap, tot || cap), 'Dimensions publications'), () => S.stop);
    S.rows = r.rows; S.meta.total = r.total; S.meta.secs = (Date.now() - t0) / 1000;
  }
  /* keyword search without a key: candidate DOIs from the registration agency, matched on title (and abstract), then every value from Dimensions */
  async function runKeywordFree(q) {
    const L = root.SP_jlist; if (!L || !L.keywordWorks) throw new Error('The keyless keyword route is not available in this browser session; reload the page');
    const term = dslTerm(q); if (!term.trim()) throw new Error('Without a Dimensions API key, enter keywords (filters alone need the API key and relay)');
    const cap = Math.min(MAX_IDS, +$('#dsCap').value || 1000); const ff = formFilters(); const idx = $('#dsIndex').value; const t0 = Date.now();
    const from = /^\d{4}$/.test(String(ff.from).trim()) ? +ff.from : '', to = /^\d{4}$/.test(String(ff.to).trim()) ? +ff.to : '';
    prog(0, 0, 'Listing candidate DOIs…');
    const W = await L.keywordWorks(term, { cap, from, to, type: ff.type, issns: ff.sources.issns, fields: idx === 'title_only' ? 'title' : 'abstract', stop: () => S.stop, prog: (n, tot, k) => prog(n, tot, `Candidate records read (${F(k)} match the keywords):`) });
    if (!W.dois.length) { S.rows = []; S.meta = { mode: 'kwfree', query: term, typed: q, index: idx, at: new Date().toISOString(), source: L.NAME, scanned: W.scanned, matched: 0 }; return; }
    await runIds('doi', W.dois);
    const all = S.rows; const notIdx = all.filter(r => r.status === 'not found').length;
    /* a DOI kept on its registration-agency title alone must also match the title Dimensions holds: the two records occasionally differ */
    const tree = L.parseQuery(term); let diff = 0;
    S.rows = all.filter(r => { if (r.status === 'not found') return false; if (W.byAbstract && W.byAbstract[r.doi]) return true; if (r.title && !L.matches(tree, r.title)) { diff++; return false; } return true; });
    const ks = keylessSplit(ff); const rest = Object.assign({}, ks.rest, { type: W.typeApplied ? '' : ks.rest.type, sources: { issns: W.issnsApplied ? [] : ks.rest.sources.issns, titles: [], families: [] } });
    Object.assign(S.meta, { mode: 'kwfree', query: term, typed: q, index: idx, fields: W.fields, scanned: W.scanned, candTotal: W.total, fullScan: !!W.fullScan, matched: W.dois.length, notIndexed: notIdx, titleDiffers: diff, capped: W.capped, notApplied: idx === 'full_data' || idx === 'concepts' ? INDEXES[idx] : '',
      unapplied: hasFilter(rest) ? filterChecklist(rest, forName) : [], typeApplied: W.typeApplied ? ff.type : '',
      source: `Candidate DOIs: ${L.NAME}; kept when the keywords match the ${W.fields}; values: ${S.meta.source}`, secs: (Date.now() - t0) / 1000 });
    const k = $('#dsSort').value; if (k === 'times_cited') S.sort = { k: 'timesCited', dir: -1 }; else if (k === 'year') S.sort = { k: 'year', dir: -1 }; else if (k === 'altmetric') S.sort = { k: 'altAmScore', dir: -1 };
  }
  async function run() {
    if (S.running) return; const m = S.mode; S.stop = false;
    try {
      if (m === 'doi' || m === 'pmid') {
        const ids = idsFromInput(); if (!ids.length) return T(m === 'pmid' ? 'No PubMed IDs recognised' : 'No DOIs recognised');
        busy(true); S.last = { mode: m, input: $('#dsList').value }; await runIds(m, ids);
      } else {
        const q = $('#dsQ').value.trim(); if (!q && !hasFilter(formFilters())) return T('Enter keywords or choose at least one filter');
        if (!conf().proxy && !q) return T('Without a Dimensions API key, enter keywords (filters alone need the API key and relay)');
        busy(true); S.last = { mode: m, input: q };
        if (!conf().proxy) await runKeywordFree(q);
        else { try { await runKeyword(q); } catch (e) { if (!q || e.nomatch) throw e; T('Dimensions Analytics API unavailable (' + e.message + '); using the keyless keyword route'); await runKeywordFree(q); S.meta.dslFailed = e.message; } }
      }
      render(); altEnrich();
    } catch (e) {
      $('#dsProg').innerHTML = ''; $('#dsOut').innerHTML = `<div class="ds-err" role="alert"><b>Dimensions search failed.</b> ${E(e.message)}</div>`;
    } finally { busy(false); }
  }
  root.dsRerun = () => { if (!S.last) return T('Nothing to refresh yet: run a Dimensions search first'); setMode(S.last.mode); if (S.last.mode === 'doi' || S.last.mode === 'pmid') $('#dsList').value = S.last.input; else $('#dsQ').value = S.last.input; return run(); };
  root.dsReset = () => { altRun++; S.rows = []; S.base = []; S.view = null; S.refBar = {}; S.refForm = null; S.meta = null; S.last = null; $('#dsOut').innerHTML = ''; $('#dsProg').innerHTML = ''; $('#dsCount').textContent = ''; };
  root.dsOpen = (mode, value, auto = true) => {
    if (typeof go === 'function') go('dsearch'); setMode(mode);
    if (mode === 'doi' || mode === 'pmid') { $('#dsList').value = value; countIds(); } else { $('#dsQ').value = value; renderFallback(); }
    if (auto) run();
  };

  /* ---------- render ---------- */
  const COLS = [['doi', 'DOI'], ['pmid', 'PMID'], ['title', 'Title'], ['year', 'Year'], ['journal', 'Source title'], ['timesCited', 'Times cited'], ['recent', 'Recent citations'], ['fcr', 'FCR'], ['rcr', 'RCR'], ['altAmScore', 'Altmetric (altmetric.com)'], ['altmetric', 'Altmetric (Dimensions)'], ['status', 'Status']];
  function applyRefine() { let R = refineRows(refineRows(S.base, S.refForm), S.refBar); if (S.hideOut) R = R.filter(r => r.status !== OUTSIDE); S.rows = R; S.view = S.rows; }
  function refineBar() {
    const fv = facetValues(S.base), b = S.refBar || {}, M = S.meta || {};
    if (!S.base.some(r => r.title || isN(r.year) || r.type || r.journal || r.forc)) return `<div class="ds-refine" role="note"><span class="ds-refine-h">Refine these results</span><span class="muted text-sm">Not available for this list: the free Dimensions Metrics API returns citation indicators only, without year, type, field of research, source title or SDG. With your Dimensions API key and relay (<button type="button" class="lnk" data-go="method" data-dsset="1">API access settings</button>), the list is read from the Analytics API with these fields, and the search filters are applied in Dimensions.</span></div>`;
    const opt = (L, cur, lab = x => x) => L.map(([v, n]) => `<option value="${E(v)}"${v === cur ? ' selected' : ''}>${E(lab(v))} (${F(n)})</option>`).join('');
    const typeLab = v => TYPES[v] || v || 'not stated', oaLab = v => v === 'open' ? 'Open access (all)' : v === 'closed' ? 'Closed access' : 'not stated';
    const oaOpts = fv.oa.filter(([v]) => v).map(([v, n]) => [v === 'open' ? 'oa_all' : 'closed', n, v]);
    ['gold', 'hybrid', 'bronze', 'green'].forEach(k => { const n = S.base.filter(r => String(r.openAccess || '').toLowerCase().includes(k)).length; if (n) oaOpts.push([k, n, k]); });
    const dis = (L, what) => L.filter(([v]) => v).length ? '' : ` disabled title="${E(what)} not present in these records"`;
    const show = L => L.filter(([v]) => v).length > 0, hideIf = c => c ? '' : ' hidden';
    const formNote = S.refForm ? `<p class="ds-refnote">Search-form filters applied to this ${M.mode === 'import' ? 'import' : 'result'}: ${filterChecklist(S.refForm, forName).map(([k, v]) => `${E(k)} ${E(v)}`).join('; ')}. <button type="button" class="lnk" id="drFormOff">Show all ${F(S.base.length)} records</button></p>` : '';
    return `<div class="ds-refine" role="group" aria-label="Refine these results"><span class="ds-refine-h">Refine these results</span>
      <label><span class="sr-only">From year</span><input id="drFrom" type="number" class="field" placeholder="${fv.years ? fv.years[0] : 'from'}" value="${E(b.from || '')}"${fv.years ? '' : ' disabled title="Publication year not present in these records"'}></label>
      <label><span class="sr-only">To year</span><input id="drTo" type="number" class="field" placeholder="${fv.years ? fv.years[1] : 'to'}" value="${E(b.to || '')}"${fv.years ? '' : ' disabled'}></label>
      <label${hideIf(show(fv.types))}><span class="sr-only">Publication type</span><select id="drType" class="field"${dis(fv.types, 'Publication type')}><option value="">All types</option>${opt(fv.types.filter(([v]) => v), b.type, typeLab)}</select></label>
      <label${hideIf(oaOpts.length)}><span class="sr-only">Open access</span><select id="drOa" class="field"${oaOpts.length ? '' : ' disabled title="Open access status not present in these records"'}><option value="">Open and closed</option>${oaOpts.map(([v, n, l]) => `<option value="${v}"${v === b.oa ? ' selected' : ''}>${E(l === 'open' || l === 'closed' ? oaLab(l) : l[0].toUpperCase() + l.slice(1))} (${F(n)})</option>`).join('')}</select></label>
      <label${hideIf(show(fv.fors))}><span class="sr-only">Field of Research</span><select id="drFor" class="field"${dis(fv.fors, 'Field of Research')}><option value="">All fields of research</option>${opt(fv.fors.filter(([v]) => v).slice(0, 400), (b.fors || [])[0])}</select></label>
      <label${hideIf(show(fv.sources))}><span class="sr-only">Source title</span><select id="drSrc" class="field"${dis(fv.sources, 'Source title')}><option value="">All source titles</option>${opt(fv.sources.filter(([v]) => v).slice(0, 400), b.source)}</select></label>
      ${fv.sdgs.length ? `<label><span class="sr-only">Sustainable Development Goal</span><select id="drSdg" class="field"><option value="">All SDGs</option>${fv.sdgs.map(([v, n]) => `<option value="${E(v)}"${String((b.sdgs || [])[0] || '') === v ? ' selected' : ''}>SDG ${E(v)} ${E(SDG_NAME[v])} (${F(n)})</option>`).join('')}</select></label>` : ''}
      <button type="button" class="btn-o sm" id="drReset">Reset</button><span class="muted text-sm" id="drShown">${F(S.rows.length)} of ${F(S.base.length)} records</span></div>${formNote}${outNote()}`;
  }
  /* records outside the search filters are hidden from the table, charts and downloads unless the user asks to see them */
  function outNote() { const n = S.base.filter(r => r.status === OUTSIDE).length; if (!n) return ''; return `<p class="ds-refnote">${S.hideOut ? `${F(n)} listed record${n === 1 ? '' : 's'} outside the filters ${n === 1 ? 'is' : 'are'} hidden from the table, charts and downloads. <button type="button" class="lnk" id="drOutTog">Show ${n === 1 ? 'it' : 'them'}</button>` : `${F(n)} record${n === 1 ? '' : 's'} outside the filters ${n === 1 ? 'is' : 'are'} shown, marked "outside the filters", and left out of the indicators. <button type="button" class="lnk" id="drOutTog">Hide ${n === 1 ? 'it' : 'them'}</button>`}</p>`; }
  function bindRefine() {
    const ot = $('#drOutTog'); if (ot) ot.onclick = () => { S.hideOut = !S.hideOut; applyRefine(); render(); };
    if (!$('#drReset')) return;
    const upd = () => { S.refBar = { from: $('#drFrom').value, to: $('#drTo').value, type: $('#drType').value, oa: $('#drOa').value, fors: $('#drFor').value ? [$('#drFor').value] : [], source: $('#drSrc').value, sdgs: $('#drSdg') && $('#drSdg').value ? [+$('#drSdg').value] : [] }; applyRefine(); render(); };
    ['#drFrom', '#drTo'].forEach(s => { const el = $(s); if (el) el.onchange = upd; });
    ['#drType', '#drOa', '#drFor', '#drSrc', '#drSdg'].forEach(s => { const el = $(s); if (el) el.onchange = upd; });
    $('#drReset').onclick = () => { S.refBar = {}; applyRefine(); render(); };
    const fo = $('#drFormOff'); if (fo) fo.onclick = () => { S.refForm = null; applyRefine(); render(); };
  }
  function render() {
    if (S.rows !== S.view) { S.base = S.rows; S.refBar = {}; S.hideOut = S.base.some(r => r.status === OUTSIDE); S.refForm = S.pendingForm || null; S.pendingForm = null; applyRefine(); }
    $('#dsProg').innerHTML = ''; const R = S.rows, M = S.meta || {};
    if (!S.base.length) { $('#dsOut').innerHTML = M.mode === 'kwfree' ? `<div class="empty">No record matched [${E(M.query)}] in the ${E(M.fields || 'title and abstract')} of ${F(M.scanned || 0)} candidate records${M.notIndexed ? `, or the ${F(M.notIndexed)} that matched are not indexed in Dimensions` : ''}. Try fewer or broader terms, or a wider year range.</div>` : '<div class="empty">Dimensions returned no records for this search.</div>'; return; }
    if (!R.length) { $('#dsOut').innerHTML = `<section class="panel mt-4 ds-res">${refineBar()}<div class="empty">No record matches these refinements.</div></section>`; bindRefine(); return; }
    const s = summarise(R), sb = summarise(S.base); const rich = R.some(r => r.title);
    const what = M.mode === 'kwfree' ? `Keyword search [${E(M.query)}] without a Dimensions API key: ${F(M.matched)} DOIs matched the keywords in the ${E(M.fields)} of ${F(M.scanned)} ${M.fullScan ? ' records of the selected journal (all of them read)' : ' candidate records'}${M.capped ? ' (record limit reached)' : ''}; ${F(S.base.length)} found in Dimensions${M.notIndexed ? `, ${F(M.notIndexed)} not indexed and left out` : ''}${M.titleDiffers ? `, ${F(M.titleDiffers)} left out because the title in Dimensions differs and does not match` : ''}${M.typeApplied ? `; type ${E(M.typeApplied)}` : ''}${M.notApplied ? `. ${E(M.notApplied)} needs the Analytics API, so the title and abstract were searched` : ''}${M.dslFailed ? `. The Dimensions Analytics API request failed (${E(M.dslFailed)}), so this keyless route was used` : ''}` : M.mode === 'import' ? `Dimensions export ${E(M.query)}: ${F(S.base.length)} records read` : M.mode === 'keyword' ? `${M.query ? `Keyword search [${E(M.query)}] in ${E(INDEXES[M.index] || '')}${M.typed && M.typed.trim() !== M.query ? ' (cleaned from the text typed)' : ''}` : 'Filter search'}: ${F(M.total)} publications in Dimensions, ${F(S.base.length)} retrieved` : `${F(S.base.length)} ${M.mode === 'pmid' ? 'PubMed IDs' : 'DOIs'} checked: ${F(sb.found + (sb.outside || 0) + (sb.unchecked || 0))} found in Dimensions${sb.outside || sb.unchecked ? ` (${F(sb.found)} meet the filters${sb.outside ? `, ${F(sb.outside)} outside them` : ''}${sb.unchecked ? `, ${F(sb.unchecked)} not checked against the filters` : ''})` : ''}${sb.notFound ? `, ${F(sb.notFound)} not indexed` : ''}${sb.failed ? `, ${F(sb.failed)} failed` : ''}`;
    const years = byYear(R);
    $('#dsOut').innerHTML = `
      <section class="panel mt-4 ds-res">
        <div class="ds-head"><div><p class="ds-what">${what}</p><p class="muted text-xs">Source: ${E(M.source)} · retrieved ${E((M.at || '').replace('T', ' ').slice(0, 19))} UTC${isN(M.secs) ? ` · ${F(M.secs, 1)} s` : ''}</p></div>
        <div class="ds-act"><button type="button" class="btn-o" id="dsCsv">CSV</button><button type="button" class="btn-o" id="dsXlsx">Excel workbook</button>${R.some(r => r.doi) ? '<button type="button" class="btn-o" id="dsCopyDois">Copy DOIs</button>' : ''}${M.dsl ? '<button type="button" class="btn-o" id="dsCopyQ">Copy DSL query</button>' : ''}</div></div>
        ${M.kApplied && M.kApplied.length ? `<p class="ds-sub">Applied without a key: ${M.kApplied.map(([k, v]) => `${E(k)} ${E(v)}`).join('; ')} (year and source title read from the Dimensions badge details page of each record; times cited from the Dimensions Metrics API).</p>` : ''}${M.badgeMissing ? `<p class="ds-sub">${F(M.badgeMissing)} record${M.badgeMissing === 1 ? '' : 's'} had no readable Dimensions details page${M.kApplied && M.kApplied.length ? ' and could not be checked against the filters' : ''}.</p>` : ''}${M.unapplied && M.unapplied.length ? `<div class="ds-err" role="alert"><b>${M.kApplied && M.kApplied.length ? 'Some filters not applied.' : 'Filters not applied.'}</b> Without a Dimensions API key the list is read from the free Dimensions Metrics API and the Dimensions badge pages, which give citation indicators, title, year and source title only. ${M.unapplied.map(([k]) => E(k)).filter((v, i, a) => a.indexOf(v) === i).join(', ')} ${M.unapplied.length === 1 ? 'was' : 'were'} therefore not applied. To apply ${M.unapplied.length === 1 ? 'it' : 'them'}, save your Dimensions API key and relay under <button type="button" class="lnk" data-go="method" data-dsset="1">API access settings</button> and run the list again, or use Keywords search.</div>` : ''}
        ${M.filters && M.filters.length ? `<p class="ds-refnote">Filters sent to Dimensions: ${M.filters.map(([k, v]) => `${E(k)} ${E(v)}`).join('; ')}.</p>` : ''}
        ${(M.resv || []).length ? `<details class="ds-fam"><summary>Researcher filter: ${F(new Set(M.resv.map(x => x.id)).size)} Dimensions researcher profile${new Set(M.resv.map(x => x.id)).size === 1 ? '' : 's'} matched</summary><p class="text-xs">${M.resv.map(x => `${E(x.q)} → ${E(x.name || x.id)} (${E(x.id)}${x.orcid ? ', ORCID ' + E(x.orcid) : ''}${x.org ? ', ' + E(x.org) : ''}${isN(x.pubs) ? ', ' + F(x.pubs) + ' publications' : ''})`).join('; ')}. Names can match more than one profile; enter an ORCID iD or a Dimensions researcher ID for a single person.</p></details>` : ''}
        ${(M.fam || []).map(f => `<details class="ds-fam"><summary>${E(f.label)}: ${F(f.journals.length)} journals resolved in Dimensions</summary><p class="text-xs">${f.journals.map(j => `${E(j.title)} (${F(j.count)})`).join('; ')}</p></details>`).join('')}
        ${refineBar()}
        <div class="kpis">
          <div class="kpi"><div class="k">Records</div><div class="v">${F(s.found)}</div><div class="s">with Dimensions data</div></div>
          <div class="kpi"><div class="k">Times cited</div><div class="v">${F(s.totalCites)}</div><div class="s">median ${F(s.medianCites, 1)} · ${F(s.uncited)} uncited</div></div>
          <div class="kpi"><div class="k">Recent citations</div><div class="v">${F(s.recentTotal)}</div><div class="s">last two years</div></div>
          <div class="kpi"><div class="k">h-index of set</div><div class="v">${F(s.hIndex)}</div><div class="s">by Dimensions citations</div></div>
          <div class="kpi"><div class="k">Median FCR</div><div class="v">${F(s.medianFcr)}</div><div class="s">${s.fcrAbove1 === null ? 'no FCR values' : F(s.fcrAbove1, 1) + '% above field average'}</div></div>
          <div class="kpi"><div class="k">Mean RCR</div><div class="v">${F(s.meanRcr)}</div><div class="s">${F(s.withRcr)} with RCR (PubMed-indexed)</div></div>
        </div>
        <div class="grid2">${typeof figCard === 'function' ? (years.length > 1 ? figCard('ds-year', 'Outputs and citations by publication year', 'Bars: outputs; line: Dimensions times cited.', { h: 300 }) : '') + figCard('ds-fcr', 'Distribution of the Field Citation Ratio', 'An FCR of 1 equals the field and year average.', { h: 300 }) : ''}</div>
      </section>
      <section class="panel mt-4" style="padding:0"><div class="ds-tbar"><label class="sr-only" for="dsFilter">Filter rows</label><input id="dsFilter" class="field" placeholder="Filter by title, DOI, PMID or source" style="max-width:340px"><span class="muted text-sm" id="dsShown"></span><span class="muted text-xs" id="dsAltNote" aria-live="polite">${E(altNote())}</span></div>
      <div class="overflow-auto" style="max-height:640px" tabindex="0" role="region" aria-label="Dimensions results table"><table class="tbl" id="dsTbl"><thead><tr>${COLS.filter(([k]) => (k !== 'altAmScore' || S.rows.some(r => r.alt || r.altStatus)) && (k !== 'altmetric' || S.rows.some(r => isN(r.altmetric))) && (rich || !['title', 'year', 'journal'].includes(k))).map(([k, l]) => `<th><button type="button" class="ds-sort" data-k="${k}">${l}${S.sort.k === k ? (S.sort.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}<th>Links</th></tr></thead><tbody></tbody></table></div></section>`;
    fillTable(); bindRefine();
    $('#dsFilter').oninput = fillTable;
    $$('.ds-sort').forEach(b => b.onclick = () => { const k = b.dataset.k; S.sort = { k, dir: S.sort.k === k ? -S.sort.dir : (['title', 'journal', 'doi', 'status'].includes(k) ? 1 : -1) }; render(); });
    $('#dsCsv').onclick = () => dl(`dimensions_${M.mode}_${new Date().toISOString().slice(0, 10)}.csv`, 'csv');
    $('#dsXlsx').onclick = () => dl(`dimensions_${M.mode}_${new Date().toISOString().slice(0, 10)}.xlsx`, 'xlsx');
    if ($('#dsCopyDois')) $('#dsCopyDois').onclick = () => copyText(R.map(r => r.doi).filter(Boolean).join('\n'), 'DOIs copied');
    if ($('#dsCopyQ')) $('#dsCopyQ').onclick = () => copyText(M.dsl, 'DSL query copied');
    if (typeof registerFigure === 'function') {
      const P = typeof pal === 'function' ? pal() : ['#0072B2', '#E69F00'];
      if (years.length > 1) registerFigure('ds-year', { title: 'Outputs and citations by publication year', file: 'fig_dimensions_by_year', build: () => ({ type: 'bar', data: { labels: years.map(y => y.year), datasets: [{ type: 'bar', label: 'Outputs', data: years.map(y => y.outputs), backgroundColor: P[0], yAxisID: 'y' }, { type: 'line', label: 'Times cited', data: years.map(y => y.cites), borderColor: P[1], backgroundColor: P[1], yAxisID: 'y1', tension: 0 }] }, options: baseOpts({ scales: { x: axis('Publication year'), y: axis('Outputs', { beginAtZero: true }), y1: axis('Times cited (Dimensions)', { position: 'right', beginAtZero: true, grid: { display: false } }) } }) }), data: () => years });
      const fb = fcrBands(R); registerFigure('ds-fcr', { title: 'Distribution of the Field Citation Ratio', file: 'fig_dimensions_fcr', build: () => ({ type: 'bar', data: { labels: fb.map(b => b.band), datasets: [{ label: 'Outputs', data: fb.map(b => b.outputs), backgroundColor: P[0] }] }, options: baseOpts({ plugins: { legend: { display: false } }, scales: { x: axis('Field Citation Ratio'), y: axis('Outputs', { beginAtZero: true }) } }) }), data: () => fb });
    }
  }
  /* Altmetric data for every DOI in the result (the same score the Altmetric donut shows on the Dimensions record) */
  const altTip = a => a ? ALTS().filter(x => (a.counts[x[0]] || 0) > 0).map(x => x[2] + ': ' + a.counts[x[0]]).join('; ') || 'No source counts' : '';
  let altRun = 0;
  async function altEnrich() {
    if (typeof altBadge !== 'function' || !ALTS().length) return;
    const my = ++altRun, R = (S.base && S.base.length ? S.base : S.rows).filter(r => (r.doi || r.pmid) && r.status === 'ok' && !r.alt && !r.altStatus).slice(0, MAX_IDS); if (!R.length) return;
    R.forEach(r => { r.altStatus = 'pending'; }); let done = 0, last = 0;
    const tick = force => { if (my !== altRun) return; const n = Date.now(); if (force || n - last > 700) { last = n; if ($('#dsTbl')) { fillTable(); const el = $('#dsAltNote'); if (el) el.textContent = done < R.length ? `Adding Altmetric data: ${F(done)} of ${F(R.length)} records` : altNote(); } } };
    let i = 0; const worker = async () => { while (i < R.length && my === altRun) { const r = R[i++]; try { r.alt = await altBadge(r.doi || r.pmid, { timeout: 20000, kind: r.doi ? 'doi' : 'pmid' }); r.altStatus = 'Returned'; } catch (e) { r.alt = null; r.altStatus = /No Altmetric attention/.test(e.message) ? 'No Altmetric attention recorded' : e.message; } done++; tick(); } };
    await Promise.all(Array.from({ length: 6 }, worker)); if (my === altRun) render();
  }
  function altNote() {
    const R = S.rows.filter(r => r.altStatus && r.altStatus !== 'pending'); if (!R.length) return '';
    const g = R.filter(r => r.alt).length; return `Altmetric data: ${F(g)} of ${F(R.length)} records have recorded attention (all 23 Altmetric source counts are in the CSV and Excel downloads)${R.length - g ? `; ${F(R.length - g)} have none` : ''}.`;
  }
  function sorted() {
    const { k, dir } = S.sort; const f = ($('#dsFilter')?.value || '').trim().toLowerCase();
    let R = S.rows.filter(r => !f || [r.title, r.doi, r.pmid, r.journal, r.authors].some(x => String(x || '').toLowerCase().includes(f)));
    return R.slice().sort((a, b) => { const val = r => k === 'altAmScore' ? (r.alt ? r.alt.score : r.altStatus && r.altStatus !== 'pending' ? 0 : null) : r[k]; const x = val(a), y = val(b); if (x === y) return 0; if (x === null || x === '' || x === undefined) return 1; if (y === null || y === '' || y === undefined) return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir; });
  }
  function fillTable() {
    const R = sorted(); const rich = S.rows.some(r => r.title); const show = R.slice(0, 1000);
    const cell = (r, k) => {
      if (k === 'doi') return r.doi ? `<td class="mono ds-id">${typeof go === 'function' ? `<button class="lnk" data-prof="${E(r.doi)}" title="Open the full SoMeMetric profile (all sources)">${E(r.doi)}</button>` : E(r.doi)}</td>` : '<td class="muted">–</td>';
      if (k === 'pmid') return `<td class="mono">${r.pmid ? E(r.pmid) : '–'}</td>`;
      if (k === 'title') return `<td style="min-width:280px">${E(r.title)}${r.authors ? `<div class="muted text-xs">${E(r.authors)}</div>` : ''}</td>`;
      if (k === 'journal') return `<td><i>${E(r.journal)}</i></td>`;
      if (k === 'status') return `<td>${r.status === 'ok' ? '<span class="tag ok">found</span>' : r.status === 'not found' ? '<span class="tag warn">not indexed</span>' : r.status === OUTSIDE ? '<span class="tag warn">outside the filters</span>' : r.status === UNCHECKED ? '<span class="tag bad">not checked against the filters</span>' : `<span class="tag bad">${E(r.status)}</span>`}</td>`;
      if (k === 'year') return `<td>${r.year ?? '–'}</td>`;
      if (k === 'altAmScore') return r.alt ? `<td class="num"><a href="${E(r.alt.link)}" target="_blank" rel="noopener" title="${E(altTip(r.alt))}">${F(r.alt.score)}</a></td>` : `<td class="num muted" title="${E(r.altStatus || '')}">${r.altStatus === 'pending' ? '…' : r.altStatus ? '0' : '–'}</td>`;
      return `<td class="num">${F(r[k])}</td>`;
    };
    const links = r => [r.url ? `<a href="${E(r.url)}" target="_blank" rel="noopener">Dimensions</a>` : '', r.pmid ? `<a href="https://pubmed.ncbi.nlm.nih.gov/${E(r.pmid)}/" target="_blank" rel="noopener">PubMed</a>` : '', r.doi ? `<a href="https://doi.org/${E(r.doi)}" target="_blank" rel="noopener">DOI</a>` : ''].filter(Boolean).join(' · ');
    $('#dsTbl tbody').innerHTML = show.map(r => `<tr>${COLS.filter(([k]) => (k !== 'altAmScore' || S.rows.some(r => r.alt || r.altStatus)) && (k !== 'altmetric' || S.rows.some(r => isN(r.altmetric))) && (rich || !['title', 'year', 'journal'].includes(k))).map(([k]) => cell(r, k)).join('')}<td class="ds-links">${links(r)}</td></tr>`).join('');
    $$('#dsTbl [data-prof]').forEach(b => b.onclick = () => { if (typeof go !== 'function' || typeof runSingle !== 'function') return; go('profile'); const d = $('#doiInput'); if (d) d.value = b.dataset.prof; runSingle(b.dataset.prof); });
    $('#dsShown').textContent = `${F(R.length)} of ${F(S.rows.length)} rows${R.length > 1000 ? ' (first 1,000 shown; downloads contain all)' : ''}`;
  }
  function dl(name, kind) {
    const rows = exportRows(S.rows); const M = S.meta || {};
    if (kind === 'csv') return download(name, toCSVrows(rows), 'text/csv');
    if (!root.XLSX) return T('The Excel library has not loaded yet');
    const s = summarise(S.rows); const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows); ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, 'Dimensions_records');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([
      { Item: 'Search mode', Value: M.mode }, { Item: 'Query', Value: M.query }, { Item: 'Dimensions researcher', Value: M.researcher || '' }, { Item: 'DSL query (first page)', Value: M.dsl || '' }, { Item: 'Filters sent to Dimensions', Value: (M.filters || []).map(([k, v]) => k + ': ' + v).join('; ') }, { Item: 'Named source lists resolved', Value: (M.fam || []).map(f => `${f.label}: ${f.journals.map(j => j.title).join(', ')}`).join(' | ') }, { Item: 'Records before refinement', Value: (S.base || S.rows).length }, { Item: 'Refinement applied in SoMeMetric', Value: [...filterChecklist(S.refForm || {}, forName), ...filterChecklist(S.refBar || {}, forName), ...(S.refBar && S.refBar.source ? [['Source title', S.refBar.source]] : [])].map(([k, v]) => k + ': ' + v).join('; ') || 'none' }, { Item: 'Total in Dimensions', Value: M.total ?? '' },
      { Item: 'Records retrieved', Value: s.n }, { Item: 'Found in Dimensions', Value: s.found }, { Item: 'Not indexed', Value: s.notFound }, { Item: 'Not checked against the filters', Value: s.unchecked }, { Item: 'Failed', Value: s.failed }, { Item: 'Total times cited', Value: s.totalCites }, { Item: 'Median times cited', Value: s.medianCites },
      { Item: 'h-index of the set', Value: s.hIndex }, { Item: 'Recent citations (two years)', Value: s.recentTotal }, { Item: 'Median FCR', Value: s.medianFcr }, { Item: 'Mean FCR', Value: s.meanFcr }, { Item: 'Share with FCR > 1 (%)', Value: s.fcrAbove1 }, { Item: 'Mean RCR', Value: s.meanRcr },
      { Item: 'Source', Value: M.source }, { Item: 'Retrieved (UTC)', Value: M.at }, { Item: 'Licence', Value: 'Dimensions data are subject to the Dimensions terms (https://dimensions.ai/policies/terms/metrics/ and the Dimensions API terms).' }]), 'Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(byYear(S.rows).length ? byYear(S.rows) : [{ Note: 'No publication years (Metrics API records carry metrics only)' }]), 'By_year');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(fcrBands(S.rows)), 'FCR_distribution');
    XLSX.writeFile(wb, name);
  }

  /* ---------- wiring ---------- */
  $$('[data-dsmode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.dsmode)));
  $('#dsList').addEventListener('input', countIds);
  $('#dsQ').addEventListener('input', () => { if (!$('#dsFallback').classList.contains('hidden')) renderFallback(); });
  $('#dsIndex').addEventListener('change', renderFallback);
  $('#dsForList').innerHTML = FOR().map(([c, n]) => `<option value="${c} ${E(n)}">`).join('');
  $('#dsForAdd').onclick = addFor;
  $('#dsForIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addFor(); } });
  $('#dsForIn').addEventListener('change', () => { const v = $('#dsForIn').value; if (forCode(v) && forName(forCode(v))) addFor(); });
  ['#dsQ', '#dsFrom', '#dsTo', '#dsSrc', '#dsJl', '#dsPub'].forEach(x => $(x).addEventListener('input', preview));
  ['#dsType', '#dsOa', '#dsSort', '#dsCap', '#dsIndex'].forEach(x => $(x).addEventListener('change', preview));
  $('#dsType').addEventListener('change', () => { S.typeTouched = true; });
  $('#dsSdgs').innerHTML = SDGS.map(([n, nm]) => `<label class="ds-sdg-i"><input type="checkbox" data-sdg="${n}"><span><b>${n}</b> ${E(nm)}</span></label>`).join('');
  $('#dsCatScheme').innerHTML = Object.entries(CATS).map(([k, v]) => `<option value="${k}">${E(v[1])}</option>`).join('');
  $('#dsDoc').innerHTML = '<option value="">Any document type</option>' + Object.entries(DOCTYPES).map(([k, v]) => `<option value="${k}">${E(v)}</option>`).join('');
  $('#dsCatAdd').onclick = addCat; $('#dsCatIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } });
  ['#dsRes', '#dsOrg', '#dsCty', '#dsFun', '#dsFcty', '#dsMesh', '#dsMinCit', '#dsMinAlt'].forEach(x => $(x).addEventListener('input', preview));
  ['#dsDoc', '#dsNoRetr'].forEach(x => $(x).addEventListener('change', preview)); $('#dsSdgs').addEventListener('change', preview);
  $('#dsMoreClr').onclick = () => { ['#dsRes', '#dsOrg', '#dsCty', '#dsFun', '#dsFcty', '#dsMesh', '#dsMinCit', '#dsMinAlt', '#dsCatIn'].forEach(x => { $(x).value = ''; }); $('#dsDoc').value = ''; $('#dsNoRetr').checked = false; $$('[data-sdg]').forEach(x => { x.checked = false; }); S.cats = []; renderCatChips(); preview(); };
  $('#dsJl').addEventListener('focus', loadJournalLists);
  const addSrc = line => { const v = $('#dsSrc').value.split(/\n+/).map(x => x.trim()).filter(Boolean); line.split('\n').forEach(l => { if (!v.includes(l)) v.push(l); }); $('#dsSrc').value = v.join('\n'); preview(); };
  $$('[data-dssrc]').forEach(b => b.onclick = () => addSrc(b.dataset.dssrc));
  $('#dsSrcLis').onclick = () => { const L = root.SP_LIS_JOURNALS || []; addSrc(L.map(j => j.issn).filter(Boolean).join('\n')); T(`${L.length} LIS core journals added as ISSNs`); };
  $('#dsSrcClr').onclick = () => { $('#dsSrc').value = ''; preview(); };
  $('#dsForm').addEventListener('submit', e => { e.preventDefault(); run(); });
  $('#dsStop').onclick = () => { S.stop = true; T('Stopping after the current request…'); };
  $('#dsFile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; $('#dsList').value = await f.text(); countIds(); e.target.value = ''; });
  $('#dsImport').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return; e.target.value = '';
    const r = parseDimExport(await f.text()); if (!r.rows.length) return T(r.note);
    const ff = formFilters(); S.pendingForm = S.mode === 'keyword' && hasFilter(ff) ? ff : null;
    S.rows = r.rows; S.meta = { mode: 'import', query: f.name, at: new Date().toISOString(), source: 'Dimensions export (CSV) · ' + f.name, total: r.rows.length }; S.last = null; render(); altEnrich();
    T(S.refForm ? `${r.note}; ${S.rows.length} match the search-form filters` : r.note);
  });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-go="dsearch"]')) setTimeout(access, 0);
    const b = e.target.closest('[data-dsset]'); if (b && typeof go === 'function') { e.preventDefault(); go('method'); setTimeout(() => { const f = $('#setDimProxy'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } }, 60); }
  });
  root.dsAccess = access;
  setMode('doi');
})();
