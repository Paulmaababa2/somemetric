/* SoMeMetric: the article list of a journal by ISSN when no Dimensions API key is set.
   Only DOIs (with title and year, to leave out front matter) are read from the Crossref REST API, the DOI registration agency.
   Without a key it also lists candidate DOIs for a keyword search in Dimensions search (kept only when the keywords match the title or abstract).
   No citation, reference or attention value is taken from it: every indicator of every article comes from Dimensions and Altmetric. */
(function (root) {
  'use strict';
  const HOST = 'api.crossref.org', BASE = 'https://' + HOST;
  const NAME = 'Crossref (DOI registration agency; DOI list only)';
  const WHOLE = 2000;
  /* Crossref's public pool allows 5 requests a second with one at a time: requests are queued one by one, and HTTP 429 is retried with back-off */
  if (typeof LIMITS !== 'undefined') LIMITS[HOST] = { c: 1, gap: 400 };
  /* items registered as journal articles that are not research content (journal front matter and notices) */
  const FRONT_EXACT = /^(editorial board|editorial boards?|issue information|cover image|cover|covers|front cover|back cover|inside front cover|inside back cover|table of contents|contents|front matter|back matter|masthead|acknowledg(e)?ments?|acknowledg(e)?ments? to (the )?reviewers|reviewers|list of reviewers|thank you to (our )?reviewers|publisher'?s note|index|subject index|author index|ifc|ibc|obc|call for papers|announcements?|instructions (for|to) authors|issue editorial masthead|information for authors|editorial team)$/;
  const FRONT_START = /^(editorial boards?|issue information|cover images?|front matter|back matter|table of contents|masthead|publisher'?s note)\s*([-\u2013:\/,;(|]|(and|&) (aims|scope|publication)|$)/;
  const clean = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().replace(/[\s.:;,\-\u2013]+$/, '').toLowerCase();
  const isFront = t => { const c = clean(t); return !c || FRONT_EXACT.test(c) || FRONT_START.test(c); };
  /* the contact address places requests in the agency's polite pool (3 list requests a second instead of 1);
     without it, throttled replies arrive without CORS headers and the browser reports them as network errors */
  const MAILTO = 'spaul.academic@gmail.com';
  const get = (path, timeout = 30000) => getJSON(BASE + path + (path.includes('?') ? '&' : '?') + 'mailto=' + encodeURIComponent(MAILTO), {}, timeout, 6);
  const yearOf = it => { const p = (it.published || it.issued || {})['date-parts']; return p && p[0] && p[0][0] ? +p[0][0] : null; };
  const unent = s => (typeof deEnt === 'function' ? deEnt(String(s || '')) : String(s || ''));

  /* journal record: title, publisher and ISSNs */
  async function journal(issn) {
    try { const m = (await get(`/journals/${encodeURIComponent(issn)}`)).message || {}; return { title: unent(m.title || ''), publisher: unent(m.publisher || ''), issns: [].concat(m.ISSN || []) }; }
    catch (e) { if (e.code === 404) return null; throw e; }
  }
  /* journal articles per publication year (one request, facet on the publication year) */
  async function years(issn, from, to) {
    const f = ['type:journal-article']; if (from) f.push('from-pub-date:' + from); if (to) f.push('until-pub-date:' + to);
    const m = (await get(`/journals/${encodeURIComponent(issn)}/works?filter=${f.join(',')}&rows=0&facet=published:*`)).message || {};
    const v = (m.facets && m.facets.published && m.facets.published.values) || {};
    return { total: +m['total-results'] || 0, byYear: Object.entries(v).map(([y, n]) => [+y, +n]).filter(x => x[0] > 0).sort((a, b) => a[0] - b[0]) };
  }
  /* DOIs of up to `want` research articles of one publication year, earliest registered first (a cursor cannot be combined with a publication-date sort), front matter left out */
  async function yearWorks(issn, y, want, onPage, stop) {
    const out = [], skipped = []; let cursor = '*';
    while (out.length < want && !(stop && stop())) {
      const rows = Math.min(1000, Math.max(20, want - out.length + 20));
      const m = (await get(`/journals/${encodeURIComponent(issn)}/works?filter=type:journal-article,from-pub-date:${y}-01-01,until-pub-date:${y}-12-31&select=DOI,title,published,issued&sort=created&order=asc&rows=${rows}&cursor=${encodeURIComponent(cursor)}`, 45000)).message || {};
      const it = m.items || [];
      for (const x of it) {
        if (!x.DOI) continue; const doi = String(x.DOI).toLowerCase(); const t = (x.title || [''])[0];
        if (isFront(t)) { skipped.push({ doi, title: unent(t) || '(no title)' }); continue; }
        if (out.length < want) out.push(doi);
      }
      onPage && onPage(out.length);
      if (!it.length || !m['next-cursor'] || it.length < rows) break; cursor = m['next-cursor'];
    }
    return { dois: out, skipped };
  }
  /* the article list of a journal for a window: an equal share per year when the window holds more than `cap`, as on the Dimensions route */
  async function works(issn, from, to, cap, prog, stop) {
    const Y = await years(issn, from, to); const perYear = {};
    for (let y = from; y <= to; y++) perYear[y] = 0; Y.byYear.forEach(([y, n]) => { if (y >= from && y <= to) perYear[y] = n; });
    const ys = Object.keys(perYear).map(Number); const quota = Math.ceil(cap / Math.max(1, ys.length)); const dois = [], skipped = [];
    const inWin = ys.reduce((a, y) => a + perYear[y], 0);
    /* a window holding WHOLE items or fewer is read in one or two pages of 1,000 and split by year here (fewer, slower requests to the registration agency); same order and quota as the per-year route */
    if (inWin && inWin <= WHOLE) {
      const take = {}; ys.forEach(y => { take[y] = []; }); let cursor = '*', seen = 0;
      while (!(stop && stop())) {
        const m = (await get(`/journals/${encodeURIComponent(issn)}/works?filter=type:journal-article,from-pub-date:${from}-01-01,until-pub-date:${to}-12-31&select=DOI,title,published,issued&sort=created&order=asc&rows=1000&cursor=${encodeURIComponent(cursor)}`, 60000)).message || {};
        const it = m.items || []; seen += it.length;
        for (const x of it) {
          if (!x.DOI) continue; const doi = String(x.DOI).toLowerCase(); const t = (x.title || [''])[0]; const y = yearOf(x);
          if (isFront(t)) { skipped.push({ doi, title: unent(t) || '(no title)' }); continue; }
          if (take[y] && take[y].length < quota) take[y].push(doi);
        }
        prog && prog(`${from}\u2013${to}`, Math.min(seen, inWin), inWin);
        if (!it.length || !m['next-cursor'] || it.length < 1000) break; cursor = m['next-cursor'];
      }
      ys.forEach(y => dois.push(...take[y]));
      return { dois: [...new Set(dois)].slice(0, cap), perYear, skipped };
    }
    for (const y of ys) {
      if (stop && stop()) break; const want = Math.min(quota, perYear[y]); if (!want) continue;
      const r = await yearWorks(issn, y, want, n => prog && prog(y, n, perYear[y]), stop);
      dois.push(...r.dois); skipped.push(...r.skipped);
    }
    return { dois: [...new Set(dois)].slice(0, cap), perYear, skipped };
  }
  /* journals whose title matches the query */
  async function search(q) {
    const m = (await get(`/journals?query=${encodeURIComponent(q)}&rows=20`)).message || {};
    return (m.items || []).filter(x => (x.ISSN || []).length).map(x => ({ title: unent(x.title || ''), publisher: unent(x.publisher || ''), issn: x.ISSN[0] }));
  }

  /* ---------- keyword search without a Dimensions key ----------
     Candidate DOIs come from the registration agency's bibliographic search; a DOI is kept only when the keywords match its title
     (or its title and abstract). Every value shown for a kept DOI is then retrieved from Dimensions and Altmetric. */
  const TYPES = { article: 'journal-article', chapter: 'book-chapter', proceeding: 'proceedings-article', preprint: 'posted-content', monograph: 'monograph', book: 'book' };
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/gi, ' ').toLowerCase();
  /* light plural stemmer so that "library" also matches "libraries" and "repository" matches "repositories" */
  function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }
  const words = s => (fold(s).match(/[a-z0-9]+/g) || []);
  /* query grammar: "exact phrase", AND, OR, NOT (upper case), brackets, a trailing * for prefixes; terms side by side combine with AND */
  function parseQuery(q) {
    const T = []; const re = /\s*(?:"([^"]*)"|(\()|(\))|([^\s()"]+))/g; let m;
    const src = String(q || '').replace(/[\u201c\u201d\u201e]/g, '"');
    while ((m = re.exec(src))) {
      if (m[1] !== undefined) T.push({ t: 'term', w: words(m[1]), pre: false, raw: m[1] });
      else if (m[2]) T.push({ t: '(' }); else if (m[3]) T.push({ t: ')' });
      else if (/^(AND|OR|NOT)$/.test(m[4])) T.push({ t: m[4] });
      else { const pre = /\*$/.test(m[4]); const w = words(m[4]); if (w.length) T.push({ t: 'term', w, pre, raw: m[4] }); }
    }
    let i = 0; const peek = () => T[i], eat = () => T[i++];
    function prim() {
      const k = peek(); if (!k) return null;
      if (k.t === '(') { eat(); const e = orE(); if (peek() && peek().t === ')') eat(); return e; }
      if (k.t === 'NOT') { eat(); const e = prim(); return e ? { op: 'not', a: e } : null; }
      if (k.t === 'term') { eat(); return { op: 'term', w: k.w, pre: k.pre, raw: k.raw }; }
      eat(); return prim();
    }
    function andE() { let a = prim(); while (peek() && peek().t !== 'OR' && peek().t !== ')') { if (peek().t === 'AND') eat(); const b = prim(); if (!b) break; a = a ? { op: 'and', a, b } : b; } return a; }
    function orE() { let a = andE(); while (peek() && peek().t === 'OR') { eat(); const b = andE(); a = a && b ? { op: 'or', a, b } : (a || b); } return a; }
    return orE();
  }
  function positives(n, neg, out) {
    if (!n) return out; if (n.op === 'term') { if (!neg) out.push(n.w.join(' ')); }
    else if (n.op === 'not') positives(n.a, !neg, out); else { positives(n.a, neg, out); positives(n.b, neg, out); }
    return out;
  }
  function hasPhrase(doc, w, pre) {
    const n = w.length; if (!n) return false; const sw = w.map(stem);
    for (let i = 0; i + n <= doc.length; i++) {
      let ok = true;
      for (let j = 0; j < n && ok; j++) { const d = doc[i + j]; ok = (pre && j === n - 1) ? d.raw.startsWith(w[j]) : d.st === sw[j]; }
      if (ok) return true;
    }
    return false;
  }
  function evalQ(n, doc) {
    if (!n) return false;
    if (n.op === 'term') return hasPhrase(doc, n.w, n.pre);
    if (n.op === 'not') return !evalQ(n.a, doc);
    if (n.op === 'and') return evalQ(n.a, doc) && evalQ(n.b, doc);
    return evalQ(n.a, doc) || evalQ(n.b, doc);
  }
  const docOf = text => words(text).map(raw => ({ raw, st: stem(raw) }));
  /* true when the keywords match the text (title, or title and abstract) */
  function matches(q, text) { return evalQ(typeof q === 'string' ? parseQuery(q) : q, docOf(text)); }
  async function keywordWorks(q, o = {}) {
    const tree = parseQuery(q); const pos = positives(tree, false, []);
    if (!tree || !pos.length) throw new Error('Enter at least one keyword that is not negated with NOT');
    const cap = Math.max(1, +o.cap || 1000); const scanMax = Math.min(10000, Math.max(2000, cap * 4));
    const f = []; if (o.from) f.push('from-pub-date:' + o.from); if (o.to) f.push('until-pub-date:' + o.to);
    const ty = o.type && TYPES[o.type]; if (ty) f.push('type:' + ty);
    (o.issns || []).forEach(x => f.push('issn:' + x));
    const useAbs = o.fields !== 'title';
    const out = [], seen = new Set(), byAbstract = {}; let scanned = 0, total = null, withAbs = 0, pages = 0;
    const take = it => { let hit = 0;
      for (const x of it) {
        if (!x.DOI) continue; const doi = String(x.DOI).toLowerCase(); if (seen.has(doi)) continue;
        const t = (x.title || []).join(' '); if (isFront(t)) continue;
        const a = x.abstract || ''; if (a) withAbs++;
        if (evalQ(tree, docOf(useAbs ? t + ' . ' + a : t))) { seen.add(doi); hit++; if (out.length < cap) { out.push(doi); if (useAbs && a && !evalQ(tree, docOf(t))) byAbstract[doi] = true; } }
      } return hit; };
    /* the agency's keyword index covers titles but not abstracts, so when a journal is named and its records fit
       within the scan limit, every record of the journal is read and matched here (complete for that journal) */
    if ((o.issns || []).length) {
      const fl = f.length ? '&filter=' + f.join(',') : '';
      const n = +((await get(`/works?rows=0${fl}`, 60000)).message || {})['total-results'] || 0;
      if (n <= 10000) {
        let cur = '*'; total = n;
        while (scanned < n && !(o.stop && o.stop())) {
          const m = (await get(`/works?${fl.slice(1)}&select=DOI,title,abstract,type&rows=1000&cursor=${encodeURIComponent(cur)}`, 60000)).message || {};
          const it = m.items || []; if (!it.length) break; scanned += it.length; take(it); cur = m['next-cursor'];
          o.prog && o.prog(scanned, n, out.length); if (!cur) break;
        }
        return { dois: out, byAbstract, scanned, total, withAbstract: withAbs, terms: pos, fields: useAbs ? 'title and abstract' : 'title', typeApplied: !!ty, issnsApplied: true, fullScan: true, capped: out.length >= cap };
      }
    }
    while (out.length < cap && scanned < scanMax && !(o.stop && o.stop())) {
      const rows = Math.min(1000, scanMax - scanned);
      const m = (await get(`/works?query.bibliographic=${encodeURIComponent(pos.join(' '))}${f.length ? '&filter=' + f.join(',') : ''}&select=DOI,title,abstract,type&sort=score&order=desc&rows=${rows}&offset=${scanned}`, 60000)).message || {};
      const it = m.items || []; if (total === null) total = +m['total-results'] || 0; scanned += it.length; pages++;
      const hit = take(it);
      o.prog && o.prog(scanned, Math.min(scanMax, total || scanMax), out.length);
      /* results are ranked by relevance (a cursor would drop the ranking, so offsets are used; the agency allows up to 10,000): stop when a later page no longer holds any match */
      if (!it.length || it.length < rows || (pages > 1 && !hit)) break;
    }
    return { dois: out, byAbstract, scanned, total, withAbstract: withAbs, terms: pos, fields: useAbs ? 'title and abstract' : 'title', typeApplied: !!ty, issnsApplied: (o.issns || []).length > 0, capped: out.length >= cap };
  }
  root.SP_jlist = { NAME, journal, years, works, search, isFront, keywordWorks, parseQuery, matches, stem };
})(typeof window !== 'undefined' ? window : globalThis);
