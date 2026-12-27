/* SoMeMetric · research identifiers: Scopus Author ID and Scopus Organization (Affiliation) ID.
   - Scopus: Elsevier's Author Retrieval, Affiliation Retrieval and Scopus Search APIs (api.elsevier.com), which
     accept browser calls. Without a key Elsevier returns only the identifier and the Scopus profile link. Counts,
     h-index and document lists need an Elsevier API key AND an institutional Scopus entitlement (subscribing
     network, or an institution token issued by Elsevier).
   - Keyless routes: the public ORCID record that lists the Scopus Author ID, and ROR and Wikidata for organisations.
   - A Scopus export (CSV, RIS or BibTeX) is read in the browser; only records with a DOI can be analysed. */
(function () {
  'use strict';
  const ELS = 'https://api.elsevier.com/content';
  const g = (o, ...p) => p.reduce((a, k) => (a == null ? undefined : a[k]), o);
  const num = v => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? null : n; };
  const one = v => (Array.isArray(v) ? v[0] : v);
  const arr = v => (v == null ? [] : Array.isArray(v) ? v : [v]);

  /* ---------- identifiers ---------- */
  function scopusAuthorId(s) {
    s = String(s || '').trim(); const m = s.match(/authorId=(\d{5,15})/i) || s.match(/^(?:AUTHOR_ID:|9-s2\.0-)?(\d{5,15})$/i);
    return m ? m[1] : '';
  }
  function scopusAffilId(s) {
    s = String(s || '').trim(); const m = s.match(/afid=(\d{5,12})/i) || s.match(/^(?:AFFILIATION_ID:|10-s2\.0-)?(\d{5,12})$/i);
    return m ? m[1] : '';
  }
  /* ---------- Elsevier parsers ---------- */
  const elsLink = (links, rel) => { const l = arr(links).find(x => x && x['@rel'] === rel); return l ? l['@href'] : ''; };
  function parseScopusAuthor(j) {
    const r = one(g(j, 'author-retrieval-response')) || {}; const c = r.coredata || {};
    const id = String(c['dc:identifier'] || '').replace(/^AUTHOR_ID:/, '');
    const pn = r['preferred-name'] || g(r, 'author-profile', 'preferred-name') || {};
    const aff = one(g(r, 'affiliation-current', 'affiliation')) || r['affiliation-current'] || {};
    const ip = g(aff, 'ip-doc') || {};
    const name = [pn['given-name'], pn.surname].filter(Boolean).join(' ') || pn['indexed-name'] || '';
    return {
      id, eid: c.eid || '', orcid: c.orcid || '', name,
      documents: num(c['document-count']), citedBy: num(c['cited-by-count']), citations: num(c['citation-count'] ?? c['citations-count']),
      h: num(r['h-index']), coauthors: num(r['coauthor-count']),
      affiliation: aff['affiliation-name'] || ip['afdispname'] || g(ip, 'preferred-name', '$') || '',
      city: aff['affiliation-city'] || g(ip, 'address', 'city') || '', country: aff['affiliation-country'] || g(ip, 'address', 'country') || '',
      afid: aff['affiliation-id'] || aff['@affiliation-id'] || ip['@id'] || '',
      url: elsLink(c.link, 'scopus-author') || (id ? `https://www.scopus.com/authid/detail.uri?authorId=${id}` : '')
    };
  }
  function parseScopusAffil(j) {
    const r = one(g(j, 'affiliation-retrieval-response')) || {}; const c = r.coredata || {};
    const id = String(c['dc:identifier'] || '').replace(/^AFFILIATION_ID:/, '');
    return {
      id, eid: c.eid || '', name: r['affiliation-name'] || '', city: r.city || '', country: r.country || '', address: r.address || '',
      variants: [...new Set(arr(r['name-variant']).map(v => typeof v === 'string' ? v : (v && (v['$'] || v.name)) || '').map(v => String(v).trim()).filter(Boolean))],
      authors: num(r['author-count'] ?? c['author-count']), documents: num(r['document-count'] ?? c['document-count']),
      url: elsLink(c.link, 'scopus-affiliation') || (id ? `https://www.scopus.com/affil/profile.uri?afid=${id}` : '')
    };
  }
  function parseScopusSearch(j) {
    const s = g(j, 'search-results') || {}; const total = num(s['opensearch:totalResults']) || 0;
    const rows = arr(s.entry).filter(e => e && !e.error && (e['dc:identifier'] || e.eid)).map(e => ({
      scopusId: String(e['dc:identifier'] || '').replace(/^SCOPUS_ID:/, ''), eid: e.eid || '', title: e['dc:title'] || '',
      source: e['prism:publicationName'] || '', issn: e['prism:issn'] || e['prism:eIssn'] || '', year: String(e['prism:coverDate'] || '').slice(0, 4),
      doi: (e['prism:doi'] || '').toLowerCase(), type: e.subtypeDescription || '', citedBy: num(e['citedby-count']),
      firstAuthor: e['dc:creator'] || '', oa: e.openaccessFlag === true || e.openaccessFlag === 'true' || e.openaccess === '1' ? 'Yes' : (e.openaccessFlag === false || e.openaccessFlag === 'false' || e.openaccess === '0' ? 'No' : ''),
      url: elsLink(e.link, 'scopus')
    }));
    return { total, rows };
  }
  function elsError(status, body) {
    let msg = ''; try { const j = typeof body === 'string' ? JSON.parse(body) : body; msg = g(j, 'service-error', 'status', 'statusText') || g(j, 'error-response', 'error-message') || ''; } catch { }
    if (status === 401) return `Elsevier rejected the API key (${msg || 'invalid or missing key'}). Check the key under Methods & settings.`;
    if (status === 403) return `The key is valid, but this network has no Scopus entitlement for this request (${msg || 'not entitled'}). Use the key from your institution's network or VPN, or add the institution token Elsevier issued to your library.`;
    if (status === 429) return 'Elsevier rate limit or weekly quota reached for this key; try again later.';
    if (status === 404) return 'Scopus has no record for this identifier.';
    return `Elsevier returned HTTP ${status}${msg ? ': ' + msg : ''}.`;
  }

  /* ---------- exported files (Scopus or any reference manager) ---------- */
  const clean = s => String(s || '').replace(/[{}]/g, '').replace(/\\&/g, '&').replace(/\s+/g, ' ').trim();
  function parseBib(text) {
    const out = []; const re = /@(\w+)\s*\{\s*([^,\s{}]*)\s*,/g; let m; const starts = [];
    while ((m = re.exec(text))) starts.push({ i: m.index, type: m[1].toLowerCase(), body: re.lastIndex });
    starts.forEach((s, k) => {
      if (/^(comment|preamble|string)$/.test(s.type)) return;
      const chunk = text.slice(s.body, k + 1 < starts.length ? starts[k + 1].i : text.length); const f = {};
      const fr = /(\w[\w-]*)\s*=\s*/g; let x;
      while ((x = fr.exec(chunk))) {
        let i = fr.lastIndex, v = '';
        if (chunk[i] === '{') { let d = 0; for (; i < chunk.length; i++) { const ch = chunk[i]; if (ch === '{') d++; else if (ch === '}') { d--; if (d === 0) { i++; break; } } v += ch; } v = v.slice(1); }
        else if (chunk[i] === '"') { i++; while (i < chunk.length && chunk[i] !== '"') v += chunk[i++]; i++; }
        else { while (i < chunk.length && /[\w.-]/.test(chunk[i])) v += chunk[i++]; }
        f[x[1].toLowerCase()] = v; fr.lastIndex = i;
      }
      out.push({ title: clean(f.title), year: (String(f.year || '').match(/\d{4}/) || [''])[0], source: clean(f.journal || f.booktitle || f.publisher || ''), authors: clean(f.author || '').split(/\s+and\s+/i).filter(Boolean).join('; '), doi: typeof cleanDoi === 'function' ? cleanDoi(f.doi || '') : String(f.doi || '').toLowerCase(), cites: null });
    });
    return out.filter(r => r.title || r.doi);
  }
  function parseRis(text) {
    const out = []; let cur = null;
    String(text).split(/\r?\n/).forEach(l => {
      const m = l.match(/^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/); if (!m) return; const [, tag, val] = m;
      if (tag === 'TY') { cur = { title: '', year: '', source: '', authors: [], doi: '', cites: null }; return; }
      if (!cur) return;
      if (tag === 'ER') { out.push({ ...cur, authors: cur.authors.join('; ') }); cur = null; return; }
      if ((tag === 'TI' || tag === 'T1') && !cur.title) cur.title = clean(val);
      else if ((tag === 'PY' || tag === 'Y1' || tag === 'DA') && !cur.year) cur.year = (val.match(/\d{4}/) || [''])[0];
      else if ((tag === 'JO' || tag === 'JF' || tag === 'T2' || tag === 'BT') && !cur.source) cur.source = clean(val);
      else if (tag === 'AU' || tag === 'A1') cur.authors.push(clean(val));
      else if (tag === 'DO' && !cur.doi) cur.doi = typeof cleanDoi === 'function' ? cleanDoi(val) : val.trim().toLowerCase();
      else if (tag === 'N1' && cur.cites == null) { const c = val.match(/Cited By(?: \(since \d{4}\))?:\s*(\d+)/i); if (c) cur.cites = +c[1]; }
    });
    return out.filter(r => r.title || r.doi);
  }
  function parseCsvRecords(text) {
    const rows = typeof parseCSVtext === 'function' ? parseCSVtext(String(text).replace(/^\ufeff/, '')) : [];
    if (rows.length < 2) return [];
    const h = rows[0].map(x => x.trim().toLowerCase());
    const col = (...names) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
    const ti = col('title', 'article title', 'document title', 'publication title', 'ti'), yi = col('year', 'publication year', 'pubyear', 'py');
    const si = col('publication', 'source title', 'journal', 'source', 'journal title', 'so'), ai = col('authors', 'author', 'author names', 'author full names', 'au');
    const di = col('doi', 'digital object identifier', 'di'), ci = col('cites', 'cited by', 'citations', 'times cited', 'tc');
    if (ti < 0 && di < 0) return [];
    return rows.slice(1).map(r => ({
      title: ti >= 0 ? clean(r[ti]) : '', year: yi >= 0 ? (String(r[yi] || '').match(/\d{4}/) || [''])[0] : '', source: si >= 0 ? clean(r[si]) : '',
      authors: ai >= 0 ? clean(r[ai]) : '', doi: di >= 0 ? (typeof cleanDoi === 'function' ? cleanDoi(r[di] || '') : String(r[di] || '').toLowerCase()) : '',
      cites: ci >= 0 ? num(String(r[ci] || '').replace(/[^\d]/g, '')) : null
    })).filter(r => r.title || r.doi);
  }
  function parseExport(name, text) {
    if (/\.bib$/i.test(name) || /^\s*@\w+\s*\{/m.test(text)) return { format: 'BibTeX', rows: parseBib(text) };
    if (/\.(ris|enw)$/i.test(name) || /^TY {2}- /m.test(text)) return { format: 'RIS', rows: parseRis(text) };
    return { format: 'CSV', rows: parseCsvRecords(text) };
  }
  /* title similarity: Dice coefficient on word bigrams of the normalised titles (1 = identical) */
  const normT = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/<[^>]+>/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  function titleSim(a, b) {
    a = normT(a); b = normT(b); if (!a || !b) return 0; if (a === b) return 1;
    const bg = s => { const w = s.split(' '); if (w.length < 2) return [s]; const o = []; for (let i = 0; i < w.length - 1; i++) o.push(w[i] + ' ' + w[i + 1]); return o; };
    const A = bg(a), B = bg(b); const m = new Map(); A.forEach(x => m.set(x, (m.get(x) || 0) + 1)); let inter = 0;
    B.forEach(x => { const c = m.get(x); if (c) { inter++; m.set(x, c - 1); } });
    return (2 * inter) / (A.length + B.length);
  }
  function hFrom(counts) { const c = counts.filter(x => Number.isFinite(x)).sort((a, b) => b - a); let h = 0; while (h < c.length && c[h] >= h + 1) h++; return h; }


  /* text pasted into the box: a structured export, or else DOIs, or else one title per line */
  function parsePasted(text) {
    text = String(text || '').trim(); if (!text) return { format: '', rows: [] };
    const P = parseExport('pasted.txt', text); if (P.rows.length) return P;
    const d = typeof extractDois === 'function' ? extractDois(text) : (text.match(/10\.\d{4,9}\/[^\s"<>,;]+/g) || []).map(x => x.toLowerCase());
    if (d.length) return { format: 'DOI list', rows: [...new Set(d)].map(doi => ({ title: '', year: '', source: '', authors: '', doi, cites: null })) };
    const t = text.split(/\r?\n/).map(x => clean(x)).filter(x => x.split(' ').length >= 4);
    return { format: 'Titles', rows: t.map(title => ({ title, year: '', source: '', authors: '', doi: '', cites: null })) };
  }
  /* ORCID public API: researchers who list a Scopus Author ID on their record */
  const EXT_TYPES = { sau: 'Scopus Author ID' };
  function parseOrcidSearch(j) { return arr(j && j['expanded-result']).map(r => ({ orcid: r['orcid-id'], name: r['credit-name'] || [r['given-names'], r['family-names']].filter(Boolean).join(' '), institutions: arr(r['institution-name']) })); }
  /* exact check: the record must hold this identifier, of this type (the search itself is a word match) */
  function orcidHasExt(j, kind, value) {
    const t = EXT_TYPES[kind].toLowerCase(), v = String(value).trim().toLowerCase();
    return arr(j && j['external-identifier']).some(x => String(x['external-id-type'] || '').toLowerCase() === t && String(x['external-id-value'] || '').trim().toLowerCase() === v);
  }
  function parseOrcidWorks(j) {
    return arr(j && j.group).map(gp => {
      const w = arr(gp['work-summary'])[0] || {};
      const ids = arr(g(gp, 'external-ids', 'external-id')).concat(arr(g(w, 'external-ids', 'external-id')));
      const d = ids.find(x => String(x['external-id-type']).toLowerCase() === 'doi' && x['external-id-relationship'] !== 'part-of');
      const doi = d ? (typeof cleanDoi === 'function' ? cleanDoi(g(d, 'external-id-normalized', 'value') || d['external-id-value']) : String(d['external-id-value']).toLowerCase()) : '';
      return { title: clean(g(w, 'title', 'title', 'value') || ''), year: String(g(w, 'publication-date', 'year', 'value') || ''), source: clean(g(w, 'journal-title', 'value') || ''), type: String(w.type || '').replace(/-/g, ' '), doi, authors: '', cites: null, url: doi ? '' : (g(w, 'url', 'value') || '') };
    }).filter(r => r.title || r.doi);
  }

  /* ---------- v4.8: organisation crosswalk (Scopus Organization ID -> ROR, GRID, ISNI, Wikidata) ---------- */
  function rorId(s) { const m = String(s || '').trim().match(/(?:^|ror\.org\/)(0[a-z0-9]{6}\d{2})$/i); return m ? m[1].toLowerCase() : ''; }
  const LATIN = v => !/[^\u0000-\u024f\u1e00-\u1eff\s.,&'()\-–/]/.test(v);
  function parseRor(o) {
    if (!o || !o.id) return null;
    const names = Array.isArray(o.names) ? o.names : [];
    const disp = (names.find(n => (n.types || []).includes('ror_display')) || names[0] || {}).value || '';
    const loc = ((o.locations || [])[0] || {}).geonames_details || {};
    const ext = t => { const e = (o.external_ids || []).find(x => x.type === t); return e ? (e.preferred ? [e.preferred] : e.all || []) : []; };
    const variants = names.filter(n => n.value !== disp).map(n => ({ name: n.value, type: (n.types || []).filter(t => t !== 'ror_display').join(', ') || 'name', lang: n.lang || '' }));
    return { ror: String(o.id).replace(/^https?:\/\/ror\.org\//, ''), rorUrl: o.id, name: disp, variants, city: loc.name || '', region: loc.country_subdivision_name || '', country: loc.country_name || '', countryCode: loc.country_code || '',
      types: o.types || [], status: o.status || '', established: o.established || null, website: ((o.links || []).find(l => l.type === 'website') || {}).value || '', domains: o.domains || [],
      grid: ext('grid')[0] || '', isni: ext('isni'), fundref: ext('fundref'), wikidata: ext('wikidata'), modified: (o.admin && o.admin.last_modified && o.admin.last_modified.date) || '' };
  }
  function parseRorAffil(j) { return ((j && j.items) || []).map(x => ({ chosen: !!x.chosen, score: +x.score || 0, matching: x.matching_type || '', org: parseRor(x.organization) })).filter(x => x.org); }
  function rorPick(list) { const c = list.find(x => x.chosen); return c ? c.org : null; }
  /* names used to match affiliations for "Authors at my Institution": Latin-script names only */
  function rorMatchNames(org, scopusName, scopusVariants) { return [...new Set([scopusName, ...(scopusVariants || []), org && org.name, ...((org && org.variants) || []).filter(v => LATIN(v.name) && (v.type !== 'acronym' || v.name.length >= 4)).map(v => v.name)].filter(Boolean).map(x => String(x).trim()))]; }
  function parseWdSearch(j) { return (((j && j.query) || {}).search || []).map(x => x.title).filter(t => /^Q\d+$/.test(t)); }
  function parseWdClaim(j, prop) { const c = ((j && j.claims) || {})[prop] || []; return c.map(x => x && x.mainsnak && x.mainsnak.datavalue && x.mainsnak.datavalue.value).filter(v => typeof v === 'string'); }
  function parseOrcidPeople(j) { return { total: +(j && j['num-found']) || 0, rows: ((j && j['expanded-result']) || []).map(x => ({ orcid: x['orcid-id'], name: [x['given-names'], x['family-names']].filter(Boolean).join(' '), institutions: x['institution-name'] || [] })) }; }
  const API = { scopusAuthorId, scopusAffilId, parseScopusAuthor, parseScopusAffil, parseScopusSearch, elsError, parseBib, parseRis, parseCsvRecords, parseExport, titleSim, hFrom, parsePasted, parseOrcidSearch, orcidHasExt, parseOrcidWorks, rorId, parseRor, parseRorAffil, rorPick, rorMatchNames, parseWdSearch, parseWdClaim, parseOrcidPeople };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof window !== 'undefined') window.SMID = API;
  if (typeof document === 'undefined' || !document.getElementById || !document.getElementById('p-ids')) return;

  /* ---------- page ---------- */
  const $i = s => document.querySelector(s);
  const E = s => (typeof esc === 'function' ? esc(s) : String(s ?? ''));
  const F = v => (v == null ? '–' : (typeof fmt === 'function' ? fmt(v) : String(v)));
  const keys = () => ({ els: (LS.get('sp_elskey') || '').trim(), inst: (LS.get('sp_elsinst') || '').trim(), relay: typeof relayBase === 'function' ? relayBase() : '' });
  const MODES = {
    sau: { lbl: 'Scopus Author ID', ph: 'e.g. 7004212771 or a Scopus author profile URL', run: 'Retrieve', src: 'Scopus', hint: 'Enter the number in the Scopus author profile address (authorId=…). With no key, SoMeMetric finds the researcher whose public ORCID record lists this Scopus Author ID (an exact match is required) and collects the works with a DOI for Dimensions and Altmetric. Scopus\'s own counts and h-index need an Elsevier key with a Scopus entitlement. A CSV or RIS export from Scopus can also be imported below.' },
    saf: { lbl: 'Scopus Organization ID', ph: 'e.g. 60032730, a Scopus affiliation URL, a ROR ID or an organisation name', run: 'Retrieve', src: 'Scopus', hint: 'Enter the number in the Scopus affiliation profile address (afid=…). Without a key, the identifier is confirmed with Scopus and traced through Wikidata or, if you add the organisation name shown on Scopus, through ROR: name variants, city, country, ROR, GRID, ISNI and Wikidata, and the researchers on ORCID. Scopus\'s own variants and full document list need an Elsevier key with a Scopus entitlement, or a Scopus CSV export imported below.' }
  };
  const ST = { mode: 'sau', stop: false, rows: [], dois: [], kind: '', files: [] };
  function setMode(m) {
    ST.mode = m; const M = MODES[m];
    document.querySelectorAll('[data-idmode]').forEach(b => { const on = b.dataset.idmode === m; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $i('#idQLbl').textContent = M.lbl;
    $i('#idQ').placeholder = M.ph; $i('#idHint').textContent = M.hint; $i('#idRun').textContent = M.run;
    $i('#idOrgWrap')?.classList.toggle('hidden', m !== 'saf'); $i('#idFileWrap').classList.remove('hidden'); $i('#idImpLbl').textContent = `Or import an export from ${M.src}`;
    $i('#idProg').innerHTML = '';
  }
  const prog = h => { $i('#idProg').innerHTML = h; };
  const note = (t, cls = 'hint') => /err/.test(cls) ? `<div class="ds-err" role="alert">${t}</div>` : `<p class="hint mt-3">${t}</p>`;

  async function elsGet(path, params = {}) {
    const k = keys(); const u = new URL(ELS + path); Object.entries(params).forEach(([a, b]) => b !== '' && b != null && u.searchParams.set(a, b));
    const h = { Accept: 'application/json' }; if (k.els) h['X-ELS-APIKey'] = k.els; if (k.els && k.inst) h['X-ELS-Insttoken'] = k.inst;
    const r = await throttled('api.elsevier.com', () => fetch(u.toString(), { headers: h, ...((typeof SP !== 'undefined' && SP.fresh) ? { cache: 'no-store' } : {}) }));
    const body = await r.text(); if (!r.ok) { const e = new Error(elsError(r.status, body)); e.code = r.status; throw e; }
    return JSON.parse(body);
  }
  async function scopusDocs(query, cap, from, to) {
    let q = query; const f = parseInt(from, 10), t = parseInt(to, 10);
    if (f) q += ` AND PUBYEAR > ${f - 1}`; if (t) q += ` AND PUBYEAR < ${t + 1}`;
    const fields = 'dc:identifier,eid,dc:title,prism:publicationName,prism:issn,prism:eIssn,prism:coverDate,prism:doi,citedby-count,subtypeDescription,dc:creator,openaccessFlag,link';
    const rows = []; let total = 0;
    for (let start = 0; start < cap; start += 25) {
      if (ST.stop) break;
      const j = await elsGet('/search/scopus', { query: q, start, count: Math.min(25, cap - start), field: fields, sort: '-citedby-count' });
      const p = parseScopusSearch(j); total = p.total; rows.push(...p.rows);
      prog(`<p class="muted text-sm">Scopus documents: ${F(rows.length)} of ${F(Math.min(total, cap))} retrieved…</p>`);
      if (!p.rows.length || rows.length >= total) break;
    }
    return { total, rows };
  }
  const profileCard = (title, items, link, linkTxt) => `<section class="panel mt-4"><div class="flex flex-wrap items-center gap-3"><h2 class="h2">${E(title)}</h2>${link ? `<a class="btn-o sm ml-auto" href="${E(link)}" target="_blank" rel="noopener">${E(linkTxt)}</a>` : ''}</div><div class="kpis mt-3">${items.join('')}</div></section>`;
  function docTable(rows, kind, file) {
    const sc = kind === 'scopus', oc = kind === 'orcid';
    const head = sc ? ['#', 'Title', 'Source', 'Year', 'DOI', 'Document type', 'Cited by (Scopus)', 'Open access', 'Scopus ID']
        : oc ? ['#', 'Title', 'Source', 'Year', 'DOI', 'Work type']
        : ['#', 'Title', 'Source', 'Year', 'DOI', 'DOI status', 'Cites (in file)', 'Authors'];
    const body = rows.map((r, i) => {
      const d = r.doi ? `<a href="https://doi.org/${E(r.doi)}" target="_blank" rel="noopener" class="mono">${E(r.doi)}</a>` : '<span class="muted">–</span>';
      const t = r.url ? `<a href="${E(r.url)}" target="_blank" rel="noopener">${E(r.title || '(untitled)')}</a>` : E(r.title || '(untitled)');
      const cells = sc ? [t, E(r.source), E(r.year), d, E(r.type), `<span class="num">${F(r.citedBy)}</span>`, E(r.oa), `<span class="mono">${E(r.scopusId)}</span>`]
          : oc ? [t, E(r.source), E(r.year), d, E(r.type)]
          : [t, E(r.source), E(r.year), d, E(r.status || ''), F(r.cites), E(r.authors)];
      return `<tr><td class="num">${i + 1}</td>${cells.map((c, k) => `<td${sc && k === 5 ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`;
    }).join('');
    return `<div class="overflow-x-auto mt-3"><table class="tbl" id="idTbl" data-file="${E(file)}"><thead><tr>${head.map((h, i) => `<th${i === 0 || (sc && i === 6) ? ' class="num"' : ''}>${E(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function sendBar(rows, src) {
    ST.dois = [...new Set(rows.map(r => r.doi).filter(Boolean))];
    const nod = rows.length - rows.filter(r => r.doi).length;
    return `<div class="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t"><button type="button" class="btn" id="idSend" ${ST.dois.length ? '' : 'disabled'}>Analyse ${F(ST.dois.length)} DOIs with Dimensions and Altmetric</button><span class="muted text-sm">${E(src)} supplies the list and its own counts; Dimensions and Altmetric indicators are then retrieved live for each DOI.${nod ? ` ${F(nod)} record(s) without a DOI cannot be analysed.` : ''}</span></div>`;
  }

  async function runScopus(kind) {
    const raw = $i('#idQ').value; const id = kind === 'sau' ? scopusAuthorId(raw) : scopusAffilId(raw);
    if (kind === 'saf' && (!id || $i('#idOrgName')?.value.trim())) { const nm = ($i('#idOrgName')?.value || '').trim(); const rr = rorId(nm) || rorId(raw); if (!id && (rr || (nm || raw).trim().length > 2)) { await runOrg({ ror: rr, name: rr ? '' : (nm || raw.trim()) }); return; } if (id && !keys().els) { await runOrg({ id, ror: rorId(nm), name: rorId(nm) ? '' : nm }); return; } }
    if (!id) { prog(note(kind === 'sau' ? 'Enter a numeric Scopus Author ID (5 to 15 digits) or a Scopus author profile URL.' : 'Enter a numeric Scopus Organization ID or a Scopus affiliation profile URL.', 'hint err')); return; }
    const k = keys(); const out = $i('#idOut'); const cap = +$i('#idCap').value || 200; const from = $i('#idFrom').value, to = $i('#idTo').value;
    const path = kind === 'sau' ? `/author/author_id/${id}` : `/affiliation/affiliation_id/${id}`;
    prog('<p class="muted text-sm">Contacting Scopus…</p>');
    let P;
    try {
      if (!k.els && kind === 'sau') { await runOrcidBridge('sau', id); return; }
      if (!k.els && kind === 'saf') { await runOrg({ id }); return; }
      if (!k.els) {
        const j = await elsGet(path); P = kind === 'sau' ? parseScopusAuthor(j) : parseScopusAffil(j);
        out.innerHTML = profileCard(kind === 'sau' ? `Scopus author ${id}` : `Scopus organisation ${id}`, [
          kpi(kind === 'sau' ? 'Scopus Author ID' : 'Scopus Organization ID', `<span class="mono">${E(P.id || id)}</span>`, 'confirmed by Elsevier'),
          kpi('Electronic ID (EID)', `<span class="mono">${E(P.eid || '–')}</span>`, 'Scopus record identifier')
        ], P.url, 'Open the Scopus profile') + `<section class="panel caveat-box mt-4"><h3 class="h3">Counts need an Elsevier key and a Scopus entitlement</h3><p class="text-sm mt-2">Elsevier returns only the identifier and the profile link to anonymous requests. Enter an Elsevier API key (free from dev.elsevier.com) under <button type="button" class="lnk" data-go="method" id="idToSet">Methods &amp; settings</button> and run the request from your institution's network or VPN, or add the institution token Elsevier issued to your library. A key on its own does not open Scopus data.</p></section>`;
        rebind(); prog(''); ST.rows = [P]; return;
      }
      let profNote = '';
      const j1 = await elsGet(path, { view: kind === 'sau' ? 'METRICS' : 'STANDARD' }).catch(async e => {
        if (e.code !== 401 && e.code !== 403) throw e;
        try { return await elsGet(path, { view: 'LIGHT' }); } catch (e2) { if (e2.code === 401 || e2.code === 403) { profNote = e2.message; return null; } throw e2; }
      });
      P = kind === 'sau' ? parseScopusAuthor(j1 || {}) : parseScopusAffil(j1 || {});
      if (!j1) { P.id = id; P.url = kind === 'sau' ? `https://www.scopus.com/authid/detail.uri?authorId=${id}` : `https://www.scopus.com/affil/profile.uri?afid=${id}`; }
      if (kind === 'sau' && j1) { try { const j2 = await elsGet(path, { view: 'LIGHT' }); const L = parseScopusAuthor(j2); ['name', 'affiliation', 'city', 'country', 'orcid', 'eid', 'url'].forEach(f => { if (!P[f] && L[f]) P[f] = L[f]; }); } catch { } }
      const D = await scopusDocs(kind === 'sau' ? `AU-ID(${id})` : `AF-ID(${id})`, cap, from, to);
      ST.rows = D.rows; ST.kind = 'scopus';
      const cites = D.rows.map(r => r.citedBy).filter(v => v != null); const sum = cites.reduce((a, b) => a + b, 0);
      const items = kind === 'sau' ? [
        kpi('Documents (Scopus)', F(P.documents), 'author profile'), kpi('Citations (Scopus)', F(P.citations), 'author profile'), kpi('Citing documents', F(P.citedBy), 'author profile'),
        kpi('h-index (Scopus)', F(P.h), 'as published by Scopus'), kpi('Co-authors', F(P.coauthors), 'author profile'),
        kpi('h-index of listed records', F(hFrom(cites)), `${F(D.rows.length)} records retrieved`)]
        : [kpi('Documents (Scopus)', F(P.documents ?? D.total), 'organisation profile'), kpi('Authors (Scopus)', F(P.authors), 'organisation profile'),
          kpi('Records retrieved', F(D.rows.length), `of ${F(D.total)} matching`), kpi('Citations of listed records', F(sum), 'Scopus cited-by counts'), kpi('h-index of listed records', F(hFrom(cites)), 'computed from the list')];
      const title = kind === 'sau' ? (P.name || `Scopus author ${id}`) + (P.affiliation ? ` · ${P.affiliation}` : '') : (P.name || `Scopus organisation ${id}`) + (P.city || P.country ? ` · ${[P.city, P.country].filter(Boolean).join(', ')}` : '');
      const orgRec = kind === 'saf' ? `<section class="panel mt-4"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Organisation record (Scopus)</h3>${P.variants && P.variants.length ? '<button class="btn-o sm" id="idUseInst">Use these names for "Authors at my Institution"</button>' : ''}</div><div class="overflow-x-auto mt-2"><table class="tbl" id="idOrgTbl" data-file="scopus_organisation_${E(id)}"><thead><tr><th>Organisation name</th><th>Name variants</th><th>City</th><th>Country</th><th>Organisation ID</th></tr></thead><tbody><tr><td><b>${E(P.name || 'Not given in this view')}</b></td><td>${P.variants && P.variants.length ? P.variants.map(E).join('<br>') : '<span class="muted">Not given in this view</span>'}</td><td>${E(P.city || '')}</td><td>${E(P.country || '')}</td><td class="mono">${E(id)}</td></tr></tbody></table></div></section>` : '';
      out.innerHTML = profileCard(title, items, P.url, 'Open the Scopus profile') + (profNote ? note(`The ${kind === 'sau' ? 'author' : 'organisation'} profile was not returned for this key (${E(profNote)}), so its counts are blank; the documents below come from Scopus Search.`) : '') + orgRec +
        `<section class="panel mt-4"><h3 class="h3">Documents in Scopus</h3><p class="muted text-sm mt-1">Sorted by Scopus cited-by count${from || to ? `, publication years ${E(from || 'any')} to ${E(to || 'any')}` : ''}. ${D.total > D.rows.length ? `Showing the first ${F(D.rows.length)} of ${F(D.total)}; raise the maximum to retrieve more.` : ''}</p>${D.rows.length ? docTable(D.rows, 'scopus', `scopus_${kind === 'sau' ? 'author' : 'organisation'}_${id}`) : note('No documents were returned.')}${sendBar(D.rows, 'Scopus')}</section>`;
      if ($i('#idUseInst')) $i('#idUseInst').onclick = () => { const v = [P.name].concat(P.variants || []).filter(Boolean); const uniq = [...new Set(v)]; LS.set('sp_inst', uniq.join('; ')); const si2 = $i('#setInst'); if (si2) si2.value = uniq.join('; '); if (typeof toast === 'function') toast('Institution names saved for the Explorer-style file'); };
      rebind(); prog(`<p class="muted text-sm">Retrieved from Scopus on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.</p>`);
      if (kind === 'saf' && P.name) await runOrg({ id, eid: P.eid, url: P.url, scopusName: P.name, scopusVariants: P.variants, scopusCity: P.city, scopusCountry: P.country, append: true });
    } catch (e) {
      const msg = E(e.message === 'Failed to fetch' ? 'Scopus could not be reached from this browser (network or blocked request).' : e.message);
      if (kind === 'sau') { await runOrcidBridge('sau', id, `Scopus did not answer this request (${msg}), so the researcher was looked up through ORCID instead.`); return; }
      if (kind === 'saf') { await runOrg({ id, why: `Scopus did not answer this request (${msg}), so the organisation was traced through open registers instead.` }); return; }
      prog(note(msg, 'hint err'));
    }
  }
  /* keyless organisation route: Scopus Organization ID (confirmed by Elsevier) -> ROR (through Wikidata, or the name shown on Scopus) -> name variants, city, country, GRID, ISNI, Wikidata; researchers on ORCID */
  async function runOrg(o) {
    const out = $i('#idOut'); const from = parseInt($i('#idFrom').value, 10), to = parseInt($i('#idTo').value, 10); const cap = +$i('#idCap').value || 200;
    const id = o.id || '', H = { headers: { Accept: 'application/json' } }; let eid = o.eid || '', url = o.url || (id ? `https://www.scopus.com/affil/profile.uri?afid=${id}` : ''), confirmed = !!o.eid;
    if (id && !o.append) { prog('<p class="muted text-sm">Confirming the Organization ID with Scopus…</p>'); try { const P0 = parseScopusAffil(await elsGet(`/affiliation/affiliation_id/${id}`)); if (P0.id === id) { confirmed = true; eid = P0.eid; url = P0.url || url; } } catch (e) { if (e.code === 404 && !o.name && !o.ror) { out.innerHTML = ''; prog(note(`Scopus has no organisation with the ID ${E(id)}. Check the number in the address of the Scopus affiliation page (afid=…), or enter the organisation name instead.`, 'hint err')); return; } } }
    let org = null, via = '', cands = [];
    try {
      if (o.ror) { prog('<p class="muted text-sm">Reading the ROR record…</p>'); org = parseRor(await getJSON(`https://api.ror.org/v2/organizations/${o.ror}`, H, 20000, 2)); via = 'ROR ID as entered'; }
      if (!org && id) {
        prog('<p class="muted text-sm">Looking for this Scopus Organization ID in Wikidata (property P1155)…</p>');
        try { const q = parseWdSearch(await getJSON(`https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent('haswbstatement:P1155=' + id)}&format=json&origin=*`, {}, 20000, 2));
          if (q.length === 1) { const r = parseWdClaim(await getJSON(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${q[0]}&property=P6782&format=json&origin=*`, {}, 20000, 2), 'P6782')[0]; if (r) { org = parseRor(await getJSON(`https://api.ror.org/v2/organizations/${r}`, H, 20000, 2)); via = `Wikidata ${q[0]} lists Scopus affiliation ID ${id} (P1155) and ROR ${r} (P6782)`; } } } catch { }
      }
      const nm = o.scopusName || o.name || '';
      if (!org && nm) { prog('<p class="muted text-sm">Matching the organisation name in ROR…</p>'); const L = parseRorAffil(await getJSON(`https://api.ror.org/v2/organizations?affiliation=${encodeURIComponent(nm)}`, H, 20000, 2)); org = rorPick(L); if (org) via = `Linked through the organisation name ${o.scopusName ? 'given by Scopus' : 'you entered'}: ROR affiliation matching chose this record for "${nm}"`; else cands = L.slice(0, 6); }
    } catch (e) { prog(note('ROR could not be reached from this browser; try again in a moment.', 'hint err')); return; }
    const idK = [kpi('Scopus Organization ID', `<span class="mono">${E(id || '–')}</span>`, id ? (confirmed ? 'confirmed by Elsevier' : 'as entered') : 'not entered'), kpi('Scopus EID', `<span class="mono">${E(eid || '–')}</span>`, 'Scopus record identifier')];
    if (!org) {
      const cand = cands.length ? `<section class="panel mt-4"><h3 class="h3">Possible organisations in ROR</h3><p class="muted text-sm mt-1">ROR did not choose a single record for this name. Pick the one that matches the Scopus page (city and country).</p><div class="overflow-x-auto mt-2"><table class="tbl" id="idOrgCand" data-file="ror_candidates"><thead><tr><th>Organisation</th><th>City</th><th>Country</th><th>ROR ID</th><th class="num">Match score</th><th></th></tr></thead><tbody>${cands.map(c => `<tr><td><b>${E(c.org.name)}</b></td><td>${E(c.org.city)}</td><td>${E(c.org.country)}</td><td class="mono">${E(c.org.ror)}</td><td class="num">${c.score.toFixed(2)}</td><td><button type="button" class="btn-o sm" data-orgror="${E(c.org.ror)}">Use this organisation</button></td></tr>`).join('')}</tbody></table></div></section>` : '';
      if (o.append) { out.insertAdjacentHTML('beforeend', cand); bindOrg(id); return; }
      out.innerHTML = profileCard(id ? `Scopus organisation ${id}` : 'Organisation', idK, url, 'Open the Scopus profile') + (cand || `<section class="panel caveat-box mt-4"><h3 class="h3">Enter the organisation name shown on Scopus</h3><p class="text-sm mt-2">${o.why ? E(o.why) + ' ' : ''}Scopus gives the organisation name, name variants, city and country only to requests with an Elsevier key and a Scopus entitlement, and no open register links this Organization ID to an organisation. Open the Scopus profile, copy the organisation name (for example, Indian Institute of Technology Delhi) into <b>Organisation name</b> above and press Retrieve. SoMeMetric then traces the organisation in ROR (name variants, city, country, GRID, ISNI, Wikidata) and lists its researchers on ORCID.</p></section>`);
      bindOrg(id); prog(''); $i('#idOrgName')?.focus(); return;
    }
    prog('<p class="muted text-sm">Counting researchers on ORCID…</p>');
    const rq = encodeURIComponent(`ror-org-id:"https://ror.org/${org.ror}"` + (org.grid ? ` OR grid-org-id:"${org.grid}"` : ''));
    const ppl = await getJSON(`https://pub.orcid.org/v3.0/expanded-search/?q=${rq}&rows=${Math.min(cap, 200)}`, H, 30000, 2).then(parseOrcidPeople).catch(() => null);
    if (!o.append) { ST.rows = []; ST.kind = 'orcid'; } ST.org = org;
    const names = rorMatchNames(org, o.scopusName, o.scopusVariants);
    const loc = [org.city, org.country].filter(Boolean).join(', ');
    const head = profileCard(`${org.name}${loc ? ' · ' + loc : ''}`, idK.concat([
      kpi('ROR ID', `<a class="mono" href="${E(org.rorUrl)}" target="_blank" rel="noopener">${E(org.ror)}</a>`, org.status || ''), kpi('GRID ID', `<span class="mono">${E(org.grid || '–')}</span>`, 'as used for Dimensions affiliations'),
      kpi('Researchers on ORCID', ppl ? F(ppl.total) : '–', 'public records naming this organisation')]), url || org.rorUrl, url ? 'Open the Scopus profile' : 'Open the ROR record');
    const vLat = org.variants.filter(v => LATIN(v.name)), vOth = org.variants.filter(v => !LATIN(v.name));
    const vlist = vLat.map(v => `<div class="muted">${E(v.name)}${v.type !== 'label' || v.lang ? ` <span class="text-xs">(${E([v.type, v.lang].filter(Boolean).join(', '))})</span>` : ''}</div>`).join('') + (vOth.length ? `<details class="text-sm mt-1"><summary class="muted">Names in ${F(vOth.length)} other scripts</summary>${vOth.map(v => `<div class="muted">${E(v.name)} <span class="text-xs">(${E(v.lang || v.type)})</span></div>`).join('')}</details>` : '');
    const sv = (o.scopusVariants || []).filter(Boolean);
    const rec = `<section class="panel mt-4"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h3 class="h3">Organisation record</h3><button class="btn-o sm" id="idUseInst2" type="button">Use these names for "Authors at my Institution"</button></div><p class="muted text-sm mt-1">Laid out as on the Scopus affiliation page. ${E(via)}.${o.append ? '' : ' Name variants are those registered in ROR; the Scopus variants (for example, with a comma) need an Elsevier key, but SoMeMetric ignores punctuation and capitals when it matches affiliations, so "Indian Institute of Technology, Delhi" and "IIT DELHI" are matched by the ROR names.'}</p>
      <div class="overflow-x-auto mt-2"><table class="tbl" id="idOrgTbl" data-file="organisation_${E(id || org.ror)}"><thead><tr><th>Organization Name</th><th>City</th><th>Country</th><th>Organization ID</th></tr></thead><tbody><tr><td><b>${E(o.scopusName || org.name)}</b>${sv.map(v => `<div class="muted">${E(v)} <span class="text-xs">(Scopus)</span></div>`).join('')}${o.scopusName && o.scopusName !== org.name ? `<div class="muted">${E(org.name)} <span class="text-xs">(ROR)</span></div>` : ''}${vlist}</td><td>${E(o.scopusCity || org.city)}</td><td>${E(o.scopusCountry || org.country)}</td><td class="mono">${E(id || '–')}</td></tr></tbody></table></div>
      <h4 class="lbl mt-4">Identifier crosswalk</h4><div class="overflow-x-auto mt-1"><table class="tbl" id="idOrgX" data-file="organisation_identifiers_${E(id || org.ror)}"><thead><tr><th>Identifier</th><th>Value</th><th>Source</th></tr></thead><tbody>${[
        ['Scopus Organization ID', id, id ? (confirmed ? 'Elsevier (identifier confirmed)' : 'as entered') : ''], ['Scopus EID', eid, eid ? 'Elsevier' : ''], ['ROR ID', org.rorUrl, 'ROR'], ['GRID ID', org.grid, 'ROR (GRID identifiers are used in Dimensions and in the Explorer "Affiliations (GRID)" column)'], ['ISNI', org.isni.join('; '), 'ROR'], ['Wikidata', org.wikidata.join('; '), 'ROR'],
        ['Website', org.website, 'ROR'], ['Region', org.region, 'ROR (GeoNames)'], ['Type', org.types.join(', '), 'ROR'], ['Established', org.established || '', 'ROR'], ['ROR record last modified', org.modified, 'ROR'], ['How the Scopus ID was linked', via, '']
      ].filter(r => r[1]).map(r => `<tr><td>${E(r[0])}</td><td class="mono">${/^https?:/.test(r[1]) ? `<a href="${E(r[1])}" target="_blank" rel="noopener">${E(r[1])}</a>` : E(r[1])}</td><td>${E(r[2])}</td></tr>`).join('')}</tbody></table></div></section>`;
    const pp = ppl && ppl.rows.length ? `<section class="panel mt-4"><div class="flex flex-wrap items-baseline justify-between gap-3"><h3 class="h3">Researchers on ORCID</h3><a class="btn-o sm" href="https://orcid.org/orcid-search/search?searchQuery=${encodeURIComponent('ror-org-id:"https://ror.org/' + org.ror + '"')}" target="_blank" rel="noopener">Open the search on ORCID</a></div><p class="muted text-sm mt-1">${F(ppl.total)} public ORCID records name this organisation in an employment, education or other affiliation (current or past). The first ${F(ppl.rows.length)} are listed; open an iD for a full author analysis.</p><div class="overflow-x-auto mt-2"><table class="tbl" id="idOrgPpl" data-file="orcid_researchers_${E(org.ror)}"><thead><tr><th class="num">#</th><th>Name</th><th>ORCID iD</th><th>Affiliations on the record</th><th></th></tr></thead><tbody>${ppl.rows.map((r, i) => `<tr><td class="num">${i + 1}</td><td>${E(r.name)}</td><td class="mono"><a href="https://orcid.org/${E(r.orcid)}" target="_blank" rel="noopener">${E(r.orcid)}</a></td><td>${E(r.institutions.slice(0, 4).join('; '))}</td><td><button type="button" class="btn-o sm" data-idau="${E(r.orcid)}">Author analysis</button></td></tr>`).join('')}</tbody></table></div></section>` : '';
    const ww = `<section class="panel mt-4"><h3 class="h3">Documents of this organisation</h3><p class="muted text-sm mt-2">The document list of an organisation comes from Scopus. With an Elsevier key and a Scopus entitlement it is retrieved here; otherwise export the documents from the Scopus affiliation page (Export &gt; CSV, including the DOI) and import the file above. The GRID ID shown can also be used in Dimensions search.</p></section>`;
    if (o.append) out.insertAdjacentHTML('beforeend', rec + pp); else out.innerHTML = head + rec + pp + ww;
    $i('#idUseInst2').onclick = () => { LS.set('sp_inst', names.join('; ')); const si2 = $i('#setInst'); if (si2) si2.value = names.join('; '); if (typeof toast === 'function') toast(`${names.length} organisation names saved for "Authors at my Institution"`); };
    bindOrg(id); rebind(); prog(`<p class="muted text-sm">Traced on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC from ${id ? 'Elsevier (identifier), ' : ''}${/Wikidata/.test(via) ? 'Wikidata, ' : ''}ROR and ORCID.</p>`);
  }
  function bindOrg(id) { document.querySelectorAll('[data-orgror]').forEach(b => { b.onclick = () => { $i('#idOrgName').value = 'https://ror.org/' + b.dataset.orgror; if (id) $i('#idQ').value = id; $i('#idForm').requestSubmit(); }; }); }
  /* keyless route: ORCID record that lists the identifier -> works with DOI -> Dimensions and Altmetric */
  async function runOrcidBridge(kind, id, why) {
    const out = $i('#idOut'); const from = parseInt($i('#idFrom').value, 10), to = parseInt($i('#idTo').value, 10); const cap = +$i('#idCap').value || 200;
    const lab = EXT_TYPES[kind]; const H = { headers: { Accept: 'application/json' } };
    let inScopus = '';
    if (kind === 'sau') { prog(`<p class="muted text-sm">Checking ${E(lab)} ${E(id)} with Scopus…</p>`); try { if (parseScopusAuthor(await elsGet(`/author/author_id/${id}`)).id === id) inScopus = 'yes'; } catch (e) { if (e.code === 404) inScopus = 'no'; } }
    prog(`<p class="muted text-sm">Looking for the ORCID record that lists ${E(lab)} ${E(id)}…</p>`);
    let cands = [];
    try { cands = parseOrcidSearch(await getJSON(`https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(`external-id-reference:"${id}"`)}&rows=20`, H, 25000, 2)); }
    catch (e) { prog(note('ORCID could not be reached from this browser; try again in a moment.', 'hint err')); return; }
    const hits = [];
    for (const c of cands.slice(0, 20)) { if (ST.stop) break; try { if (orcidHasExt(await getJSON(`https://pub.orcid.org/v3.0/${c.orcid}/external-identifiers`, H, 20000, 2), kind, id)) hits.push(c); } catch { } }
    const ext = `https://www.scopus.com/authid/detail.uri?authorId=${id}`;
    /* many researchers never add their Scopus Author ID to ORCID; Wikidata often links the two (P1153 and P496) */
    if (!hits.length && kind === 'sau' && !ST.stop) {
      prog(`<p class="muted text-sm">No ORCID record lists ${E(id)}; checking Wikidata for a link to an ORCID iD…</p>`);
      try {
        const qs = parseWdSearch(await getJSON(`https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent('haswbstatement:P1153=' + id)}&format=json&origin=*`, {}, 20000, 2)).slice(0, 3);
        for (const q of qs) {
          const oids = parseWdClaim(await getJSON(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${q}&property=P496&format=json&origin=*`, {}, 20000, 2), 'P496').filter(x => /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(x));
          for (const o of oids.slice(0, 3)) {
            const pr = parseOrcidSearch(await getJSON(`https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent('orcid:' + o)}&rows=1`, H, 20000, 2))[0];
            if (pr && !hits.some(h => h.orcid === pr.orcid)) hits.push(Object.assign(pr, { via: q }));
          }
        }
      } catch { }
    }
    if (!hits.length && inScopus === 'no') { out.innerHTML = ''; prog(note(`Scopus has no author profile with the ID ${E(id)}, and no ORCID or Wikidata record lists it. Check the number in the address of the Scopus author page (authorId=…); profiles that Scopus has merged keep only the surviving ID.`, 'hint err')); return; }
    if (!hits.length) {
      out.innerHTML = profileCard(`${lab} ${id}`, [kpi(lab, `<span class="mono">${E(id)}</span>`, 'as entered'), kpi('ORCID records checked', F(cands.length), 'word matches, verified one by one'), kpi('Exact matches', '0', kind === 'sau' ? 'not linked on ORCID or Wikidata' : 'identifier not linked on ORCID')], ext, 'Open the Scopus profile') +
        `<section class="panel caveat-box mt-4"><h3 class="h3">No public ORCID record lists this ${E(lab)}</h3><p class="text-sm mt-2">${why ? E(why) + ' ' : ''}The researcher has not linked this identifier to a public ORCID record${kind === 'sau' ? ' and Wikidata does not connect it to an ORCID iD' : ''}, so the works cannot be collected without an Elsevier key. Open the profile, export the documents (Scopus: Export &gt; CSV, including the DOI) and import the file below, or analyse the researcher by ORCID iD on the Author page.</p></section>`;
      rebind(); prog(''); return;
    }
    const sections = [];
    ST.rows = []; ST.kind = 'orcid'; let allRows = [];
    for (const h of hits.slice(0, 3)) {
      prog(`<p class="muted text-sm">Reading the works on ORCID record ${E(h.orcid)}…</p>`);
      let rows = [];
      try { rows = parseOrcidWorks(await getJSON(`https://pub.orcid.org/v3.0/${h.orcid}/works`, H, 30000, 2)); } catch { prog(note('The works on the ORCID record could not be read; try again.', 'hint err')); return; }
      const all = rows.length;
      const inWin = rows.filter(r => { const y = parseInt(r.year, 10); return (!from || (y && y >= from)) && (!to || (y && y <= to)); });
      rows = inWin.slice(0, cap);
      allRows = allRows.concat(rows);
      const yrs = inWin.map(r => parseInt(r.year, 10)).filter(Boolean); const nDoi = inWin.filter(r => r.doi).length;
      const viaWd = h.via ? `linked through Wikidata ${h.via}` : '';
      sections.push(profileCard(h.name || h.orcid, [kpi(lab, `<span class="mono">${E(id)}</span>`, (inScopus === 'yes' ? 'confirmed by Elsevier · ' : inScopus === 'no' ? 'no longer in Scopus · ' : '') + (viaWd ? 'Wikidata P1153' : 'listed on the ORCID record')), kpi('ORCID iD', `<a class="mono" href="https://orcid.org/${E(h.orcid)}" target="_blank" rel="noopener">${E(h.orcid)}</a>`, viaWd || 'exact identifier match'),
        kpi('Works on the record', F(all), 'public ORCID works'), kpi('Works with a DOI', F(nDoi), from || to ? `publication years ${from || 'any'}–${to || 'any'}` : 'can be analysed'), kpi('Publication years', yrs.length ? `${Math.min(...yrs)}–${Math.max(...yrs)}` : '–', from || to ? 'within the selected years' : 'from the record')], ext, 'Open the Scopus profile') +
        (inScopus === 'no' ? note(`Scopus no longer has a profile with the ID ${E(id)}; this usually means Scopus merged it into another profile. The ${h.via ? 'Wikidata item' : 'ORCID record'} still lists the old ID. The works below come from ORCID and are not affected.`) : '') +
        (h.institutions.length ? `<p class="hint mt-2">Affiliations on the ORCID record: ${E(h.institutions.slice(0, 6).join('; '))}</p>` : '') +
        `<section class="panel mt-4"><div class="flex flex-wrap items-baseline justify-between gap-3"><h3 class="h3">Works collected from the ORCID record</h3><button type="button" class="btn-o sm" data-idau="${E(h.orcid)}">Full author analysis (ORCID iD)</button></div><p class="muted text-sm mt-1">${why ? E(why) + ' ' : ''}The list comes from the researcher's public ORCID record, ${h.via ? `which Wikidata ${E(h.via)} links to this ${E(lab)} (the ORCID record itself does not list it)` : `which names this ${E(lab)}`}${inWin.length > rows.length ? `. The first ${F(rows.length)} of ${F(inWin.length)} works are listed; raise the maximum to collect more` : ''}; every indicator is then retrieved from Dimensions and Altmetric. Works the researcher has not added to ORCID are not included.</p>${rows.length ? docTable(rows, 'orcid', `scopus_author_${id}_orcid_works`) : note('No works in the selected years.')}</section>`);
    }
    out.innerHTML = sections.join('') + (hits.length > 3 ? note(`${F(hits.length)} ORCID records list this identifier; the first three are shown.`) : '') + `<section class="panel mt-4">${sendBar(allRows, 'ORCID')}</section>`;
    ST.rows = allRows; rebind();
    prog(`<p class="muted text-sm">Retrieved from the ORCID public API on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC.</p>`);
  }
  async function readInputs() {
    const files = ST.files && ST.files.length ? ST.files : [...($i('#idFile').files || [])]; const parts = [];
    for (const f of files.slice(0, 20)) parts.push({ name: f.name, ...parseExport(f.name, await f.text()) });
    const pt = $i('#idPaste') ? $i('#idPaste').value : ''; if (pt.trim()) parts.push({ name: 'pasted text', ...parsePasted(pt) });
    return parts;
  }
  const hasInputs = () => !!((ST.files && ST.files.length) || ($i('#idFile').files || []).length || ($i('#idPaste') && $i('#idPaste').value.trim()));
  async function runImport() {
    const m = ST.mode; const src = MODES[m].src;
    const parts = await readInputs();
    const head = '';
    if (!parts.length) { $i('#idOut').innerHTML = head + `<section class="panel caveat-box mt-4"><h3 class="h3">Import the list exported from ${src}</h3><p class="text-sm mt-2">${E(MODES[m].hint)}</p></section>`; rebind(); prog(''); return; }
    const empty = parts.filter(x => !x.rows.length).map(x => x.name);
    const seen = new Set(); const merged = [];
    parts.forEach(x => x.rows.forEach(r => { const key = r.doi ? 'd:' + r.doi : 't:' + normT(r.title); if (!seen.has(key)) { seen.add(key); merged.push(r); } }));
    const P = { rows: merged, format: [...new Set(parts.filter(x => x.rows.length).map(x => x.format))].join(', '), dupes: parts.reduce((a, x) => a + x.rows.length, 0) - merged.length };
    const fname = parts.map(x => x.name).join(', ');
    if (!P.rows.length) { prog(note(`No records were found in ${E(fname)}. Use a BibTeX, RIS or CSV export with a title or DOI column, or paste DOIs or titles.`, 'hint err')); return; }
    const rows = P.rows.slice(0, MAX_RUN); rows.forEach(r => { r.status = r.doi ? 'DOI in file' : ''; });
    ST.stop = false;
    rows.forEach(r => { if (!r.status) r.status = 'No DOI'; });
    ST.rows = rows; ST.kind = m;
    $i('#idOut').innerHTML = head + profileCard(`${src} · ${fname}`, [kpi('Records read', F(P.rows.length), P.format + (P.dupes ? ` · ${F(P.dupes)} duplicate(s) merged` : '')), kpi('DOIs in file', F(rows.filter(r => r.status === 'DOI in file').length), 'as exported'),
      kpi('Without a DOI', F(rows.filter(r => !r.doi).length), 'cannot be analysed'),
      kpi('Cites in file', rows.some(r => r.cites != null) ? F(rows.reduce((a, r) => a + (r.cites || 0), 0)) : '–', rows.some(r => r.cites != null) ? `as exported from ${src}` : 'no citation column')], '', '') +
      `<section class="panel mt-4"><h3 class="h3">Records read from the file</h3><p class="muted text-sm mt-1">Read in this browser only; the file is not uploaded anywhere. Records without a DOI are listed but cannot be analysed.</p>${docTable(rows, 'file', 'scopus_import')}${sendBar(rows, src)}</section>`;
    rebind(); prog(empty.length ? note(`Nothing could be read from: ${E(empty.join(', '))}.`) : '');
  }
  function rebind() {
    const s = $i('#idSend'); if (s) s.onclick = () => { if (!ST.dois.length) return; const box = $i('#batchInput'); if (box) box.value = ST.dois.join('\n'); if (typeof countDois === 'function') countDois(); go('batch'); runBatch(ST.dois.slice(0, MAX_RUN)); };
    document.querySelectorAll('[data-idau]').forEach(b => { b.onclick = () => { const o = b.dataset.idau; go('author'); document.querySelector('[data-aumode="orcid"]')?.click(); $i('#auQ').value = o; if (typeof runAuthor === 'function') runAuthor(o); }; });
    const t = $i('#idToSet'); if (t) t.onclick = e => { e.preventDefault(); go('method'); setTimeout(() => $i('#setElsKey')?.scrollIntoView({ block: 'center' }), 60); };
  }
  document.querySelectorAll('[data-idmode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.idmode)));
  $i('#idForm').addEventListener('submit', async e => {
    e.preventDefault(); ST.stop = false; $i('#idRun').disabled = true; $i('#idStop').classList.remove('hidden'); $i('#idOut').innerHTML = '';
    try { if (hasInputs()) await runImport(); else await runScopus(ST.mode); }
    finally { $i('#idRun').disabled = false; $i('#idStop').classList.add('hidden'); }
  });
  $i('#idStop').onclick = () => { ST.stop = true; };
  const showFiles = fl => { $i('#idFileName').textContent = fl.length ? fl.map(f => `${f.name} (${F(Math.round(f.size / 1024) || 1)} KB)`).join(', ') : ''; $i('#idClearIn')?.classList.toggle('hidden', !fl.length && !$i('#idPaste').value.trim()); };
  $i('#idFile').addEventListener('change', e => { ST.files = [...e.target.files]; showFiles(ST.files); });
  const dz = $i('#idDrop');
  if (dz) {
    ['dragenter', 'dragover'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach(t => dz.addEventListener(t, e => { e.preventDefault(); dz.classList.remove('is-over'); }));
    dz.addEventListener('drop', e => { const fl = [...(e.dataTransfer?.files || [])]; if (fl.length) { ST.files = fl; showFiles(fl); } });
  }
  $i('#idPaste')?.addEventListener('input', () => $i('#idClearIn')?.classList.toggle('hidden', !(ST.files || []).length && !$i('#idPaste').value.trim()));
  $i('#idClearIn')?.addEventListener('click', () => { ST.files = []; $i('#idFile').value = ''; $i('#idPaste').value = ''; showFiles([]); });
  /* settings */
  const sk = $i('#setElsKey'), si = $i('#setElsInst');
  const sin = $i('#setInst');
  if (sk) { sk.value = LS.get('sp_elskey') || ''; si.value = LS.get('sp_elsinst') || ''; if (sin) sin.value = LS.get('sp_inst') || ''; }
  const saveIds = () => { if (!sk) return; LS.set('sp_elskey', sk.value.trim()); LS.set('sp_elsinst', si.value.trim()); if (sin) LS.set('sp_inst', sin.value.trim()); };
  $i('#setSave')?.addEventListener('click', saveIds);
  $i('#setElsTest')?.addEventListener('click', async () => {
    saveIds(); const m = $i('#setElsMsg'); m.textContent = 'Testing…';
    if (!keys().els) { m.textContent = 'Enter an Elsevier API key first.'; return; }
    try { const j = await elsGet('/search/scopus', { query: 'AU-ID(7004212771)', count: 1, field: 'dc:identifier' }); m.textContent = `Scopus answered: key accepted and entitled (${F(parseScopusSearch(j).total)} documents for the test author).`; }
    catch (e) { m.textContent = e.message; }
  });
  setMode('sau');
})();
