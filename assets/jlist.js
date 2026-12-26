/* SoMeMetric: the article list of a journal by ISSN when no Dimensions API key is set.
   Only DOIs (with title and year, to leave out front matter) are read from the Crossref REST API, the DOI registration agency.
   No citation, reference or attention value is taken from it: every indicator of every article comes from Dimensions and Altmetric. */
(function (root) {
  'use strict';
  const HOST = 'api.crossref.org', BASE = 'https://' + HOST;
  const NAME = 'Crossref (DOI registration agency; DOI list only)';
  const WHOLE = 2000;
  /* Crossref's public pool allows 5 requests a second with one at a time: requests are queued one by one, and HTTP 429 is retried with back-off */
  if (typeof LIMITS !== 'undefined') LIMITS[HOST] = { c: 1, gap: 350 };
  /* items registered as journal articles that are not research content (journal front matter and notices) */
  const FRONT_EXACT = /^(editorial board|editorial boards?|issue information|cover image|cover|covers|front cover|back cover|inside front cover|inside back cover|table of contents|contents|front matter|back matter|masthead|acknowledg(e)?ments?|acknowledg(e)?ments? to (the )?reviewers|reviewers|list of reviewers|thank you to (our )?reviewers|publisher'?s note|index|subject index|author index|ifc|ibc|obc|call for papers|announcements?|instructions (for|to) authors|issue editorial masthead|information for authors|editorial team)$/;
  const FRONT_START = /^(editorial boards?|issue information|cover images?|front matter|back matter|table of contents|masthead|publisher'?s note)\s*([-\u2013:\/,;(|]|(and|&) (aims|scope|publication)|$)/;
  const clean = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().replace(/[\s.:;,\-\u2013]+$/, '').toLowerCase();
  const isFront = t => { const c = clean(t); return !c || FRONT_EXACT.test(c) || FRONT_START.test(c); };
  const get = (path, timeout = 30000) => getJSON(BASE + path, {}, timeout, 6);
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
  root.SP_jlist = { NAME, journal, years, works, search, isFront };
})(typeof window !== 'undefined' ? window : globalThis);
