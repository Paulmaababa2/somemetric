/* SoMeMetric: X (Twitter) audience by country and world region, world map, and the
   Altmetric Explorer-style extraction file.

   X demographics come from Altmetric's public details page (read through the relay together with
   "Attention Score in Context"; parsed by altDemoParse in core.js). Altmetric classifies the profiles of
   the X users who shared an output by country and by type (members of the public, scientists,
   practitioners, science communicators). Counts are Altmetric's; percentages are recalculated from the
   counts. World regions are the UN M49 regions and subregions given in Natural Earth (worldmap.js). */
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const W0 = () => G.SM_WORLD || { w: 1000, h: 487, names: {}, reg: {}, d: {} };
  const isN = v => typeof v === 'number' && isFinite(v);
  const r1 = v => Math.round(v * 10) / 10;
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const F = v => (typeof fmt === 'function' ? fmt(v) : isN(v) ? v.toLocaleString('en-GB') : '–');
  const UNREG = 'Region not assigned';
  const K = (...a) => (typeof kpi === 'function' ? kpi(...a) : '');
  /* Altmetric country labels that differ from Natural Earth names */
  const ALIAS = { 'united states': 'US', 'usa': 'US', 'russia': 'RU', 'russian federation': 'RU', 'south korea': 'KR', 'korea, republic of': 'KR', 'republic of korea': 'KR', 'north korea': 'KP', 'china': 'CN', 'taiwan': 'TW', 'hong kong': 'HK', 'czechia': 'CZ', 'czech republic': 'CZ', 'iran': 'IR', 'iran, islamic republic of': 'IR', 'viet nam': 'VN', 'vietnam': 'VN', 'türkiye': 'TR', 'turkey': 'TR', 'côte d\'ivoire': 'CI', 'ivory coast': 'CI', 'tanzania': 'TZ', 'tanzania, united republic of': 'TZ', 'syria': 'SY', 'laos': 'LA', 'bolivia': 'BO', 'venezuela': 'VE', 'moldova': 'MD', 'the netherlands': 'NL', 'uk': 'GB', 'great britain': 'GB', 'kosovo': 'XK', 'eswatini': 'SZ', 'swaziland': 'SZ', 'north macedonia': 'MK', 'macedonia': 'MK', 'palestine': 'PS', 'myanmar': 'MM', 'burma': 'MM', 'brunei': 'BN', 'cape verde': 'CV', 'cabo verde': 'CV', 'democratic republic of the congo': 'CD', 'congo, the democratic republic of the': 'CD', 'republic of the congo': 'CG', 'congo': 'CG', 'gambia': 'GM', 'the gambia': 'GM', 'bahamas': 'BS', 'the bahamas': 'BS', 'east timor': 'TL', 'timor-leste': 'TL' };
  function codeOf(label, code) {
    if (code && /^[A-Z]{2}$/.test(code)) return code;
    const l = String(label || '').trim().toLowerCase(); if (!l) return '';
    if (ALIAS[l]) return ALIAS[l];
    const N = W0().names; for (const k in N) if (String(N[k]).toLowerCase() === l) return k;
    return '';
  }
  function regionOf(code) { const r = W0().reg[code]; return r ? { region: r[0] || UNREG, subregion: r[1] || UNREG } : { region: UNREG, subregion: UNREG }; }
  /* ---------- country size: World Bank population and internet users (assets/population.js) ---------- */
  const PP = () => G.SM_POP || { p: {}, meta: {} };
  function sizeOf(code) { const r = PP().p[code]; return r ? { pop: r[0], popYear: r[1], netPct: r[2], netYear: r[3], net: r[4] } : null; }
  let _world = null;
  function worldRef() { if (_world && _world.n === Object.keys(PP().p).length) return _world; let pop = 0, net = 0; const reg = {}; for (const c in PP().p) { const z = sizeOf(c); const g = regionOf(c); const a = reg[g.region] = reg[g.region] || { pop: 0, net: 0, economies: 0 }; a.economies++; pop += z.pop; a.pop += z.pop; if (isN(z.net)) { net += z.net; a.net += z.net; } } _world = { pop, net, reg, n: Object.keys(PP().p).length }; return _world; }
  const r2 = v => Math.round(v * 100) / 100;
  const sig = v => !isN(v) ? null : v === 0 ? 0 : Math.abs(v) >= 100 ? Math.round(v) : +v.toPrecision(3);
  const SMALL = 5;
  /* one row per country with a known code: counts relative to population and internet users.
     Shares use the users or readers whose country is known (Altmetric's "Unknown" and "Other" are left out);
     the relative attention index is the share of known users divided by the country's share of the world's
     internet users (1 = in proportion; above 1 = more than the country's online population would predict). */
  function countrySize(countries) {
    const list = (countries || []).filter(c => isN(c.count) && c.count > 0); const known = list.reduce((a, c) => a + c.count, 0); const W = worldRef();
    const rows = list.map(c => {
      const z = c.code ? sizeOf(c.code) : null; const sh = known ? c.count / known * 100 : null;
      const popSh = z && W.pop ? z.pop / W.pop * 100 : null, netSh = z && isN(z.net) && W.net ? z.net / W.net * 100 : null;
      return { code: c.code || '', label: c.label, region: c.region || regionOf(c.code).region, subregion: c.subregion || regionOf(c.code).subregion, count: c.count, outputs: c.outputs, shareKnown: isN(sh) ? r2(sh) : null,
        pop: z ? z.pop : null, popYear: z ? z.popYear : null, perMPop: z && z.pop ? sig(c.count / z.pop * 1e6) : null,
        net: z && isN(z.net) ? z.net : null, netYear: z ? z.netYear : null, netPct: z ? z.netPct : null, perMNet: z && z.net ? sig(c.count / z.net * 1e6) : null,
        popShare: isN(popSh) ? +popSh.toPrecision(3) : null, netShare: isN(netSh) ? +netSh.toPrecision(3) : null,
        raiPop: isN(sh) && popSh ? sig(sh / popSh) : null, raiNet: isN(sh) && netSh ? sig(sh / netSh) : null, small: c.count < SMALL };
    });
    return { known, rows, concentration: concentration(list.map(c => c.count)), coverage: sizeCoverage(rows) };
  }
  /* share of the world's population and internet users living in countries with at least one user or reader */
  function sizeCoverage(rows) { const W = worldRef(); let p = 0, n = 0; rows.forEach(r => { if (isN(r.pop)) p += r.pop; if (isN(r.net)) n += r.net; }); return { popPct: W.pop ? r1(p / W.pop * 100) : null, netPct: W.net ? r1(n / W.net * 100) : null, noData: rows.filter(r => !isN(r.pop)).map(r => r.label) }; }
  /* Herfindahl-Hirschman index (0-10,000), effective number of countries (1/sum of squared shares), top-1 and top-3 shares, Gini coefficient */
  function concentration(counts) {
    const v = (counts || []).filter(x => isN(x) && x > 0).sort((a, b) => b - a); const T = v.reduce((a, x) => a + x, 0); if (!T) return null;
    const p = v.map(x => x / T); const hhi = p.reduce((a, x) => a + x * x, 0);
    const asc = v.slice().reverse(); const n = asc.length; const gini = n > 1 ? asc.reduce((a, x, i) => a + (2 * (i + 1) - n - 1) * x, 0) / (n * T) : 0;
    return { countries: n, hhi: Math.round(hhi * 10000), effective: r2(1 / hhi), top1: r1(p[0] * 100), top3: r1(p.slice(0, 3).reduce((a, x) => a + x, 0) * 100), gini: r2(gini) };
  }
  /* the same per UN M49 region, against each region's population and internet users (all World Bank economies in it) */
  function regionSize(countries) {
    const S = countrySize(countries); const W = worldRef(); const m = {};
    S.rows.forEach(r => { const a = m[r.region] = m[r.region] || { label: r.region, count: 0, countries: 0 }; a.count += r.count; a.countries++; });
    return Object.values(m).map(a => { const z = W.reg[a.label]; const sh = S.known ? a.count / S.known * 100 : null; const popSh = z && W.pop ? z.pop / W.pop * 100 : null, netSh = z && W.net ? z.net / W.net * 100 : null;
      return { ...a, shareKnown: isN(sh) ? r2(sh) : null, pop: z ? z.pop : null, net: z ? z.net : null, perMPop: z && z.pop ? sig(a.count / z.pop * 1e6) : null, perMNet: z && z.net ? sig(a.count / z.net * 1e6) : null, popShare: isN(popSh) ? +popSh.toPrecision(3) : null, netShare: isN(netSh) ? +netSh.toPrecision(3) : null, raiPop: isN(sh) && popSh ? sig(sh / popSh) : null, raiNet: isN(sh) && netSh ? sig(sh / netSh) : null };
    }).sort((a, b) => (a.label === UNREG) - (b.label === UNREG) || b.count - a.count);
  }
  /* Altmetric rounds "As %" to whole numbers and shows "<1%" below one per cent */
  const altPct = (n, tot) => !isN(n) || !tot ? '' : n > 0 && n / tot * 100 < 1 ? '<1%' : Math.round(n / tot * 100) + '%';
  const isUnknown = l => /^unknown$/i.test(String(l || '').trim());
  const isOther = l => /^other$/i.test(String(l || '').trim());

  /* one output: full country list with codes and regions, Altmetric's own table, unknown, regions, types */
  function xGeo(X) {
    if (!X) return null;
    const total = isN(X.total) ? X.total : null;
    const pct = n => isN(total) && total > 0 && isN(n) ? r1(n / total * 100) : null;
    const tab = (X.tables && X.tables.country) || [];
    const unknown = tab.filter(r => isUnknown(r.label)).reduce((a, r) => a + (r.count || 0), 0);
    let full = (X.countries || []).map(r => ({ code: codeOf(r.label, r.code), label: r.label, count: r.count }));
    const fromTable = !full.length;
    if (fromTable) full = tab.filter(r => !isUnknown(r.label) && !isOther(r.label)).map(r => ({ code: codeOf(r.label, ''), label: r.label, count: r.count }));
    full = full.filter(r => isN(r.count) && r.count > 0).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    full.forEach(r => { const g = regionOf(r.code); r.region = g.region; r.subregion = g.subregion; r.pct = pct(r.count); });
    const known = full.reduce((a, r) => a + r.count, 0);
    const other = fromTable ? tab.filter(r => isOther(r.label)).reduce((a, r) => a + (r.count || 0), 0) : 0;
    const agg = key => { const m = {}; full.forEach(r => { m[r[key]] = (m[r[key]] || 0) + r.count; }); return Object.entries(m).map(([k, n]) => ({ label: k, count: n, pct: pct(n) })).sort((a, b) => (a.label === UNREG) - (b.label === UNREG) || b.count - a.count); };
    const types = ((X.tables && X.tables.type) || []).map(r => ({ label: r.label, count: r.count, pct: pct(r.count), shown: r.shown || '', meta: !!r.meta }));
    return { total, known, unknown, other, fromTable, countries: full, table: tab.map(r => ({ label: r.label, count: r.count, pct: pct(r.count), shown: r.shown || '', meta: !!r.meta || isUnknown(r.label) || isOther(r.label) })), regions: agg('region'), subregions: agg('subregion'), types };
  }

  /* many outputs: X users summed per country, region and type (a user who shared several outputs is counted once per output) */
  function xAggregate(results, key = 'x') {
    const acc = {}, ty = {}; let total = 0, unknown = 0, other = 0, outputs = 0;
    for (const r of results || []) {
      const g = xGeo(r?.src?.altctx?.demo?.[key]); if (!g) continue; outputs++;
      total += g.total || 0; unknown += g.unknown; other += g.other;
      g.countries.forEach(c => { const k = c.code || c.label; const a = acc[k] = acc[k] || { code: c.code, label: c.label, region: c.region, subregion: c.subregion, count: 0, outputs: 0 }; a.count += c.count; a.outputs++; });
      g.types.forEach(t => { const a = ty[t.label] = ty[t.label] || { label: t.label, count: 0, outputs: 0, meta: t.meta }; a.count += t.count; a.outputs++; });
    }
    const pct = n => total > 0 ? r1(n / total * 100) : null;
    const countries = Object.values(acc).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)); countries.forEach(c => { c.pct = pct(c.count); });
    const agg = key => { const m = {}; countries.forEach(r => { m[r[key]] = (m[r[key]] || 0) + r.count; }); return Object.entries(m).map(([k, n]) => ({ label: k, count: n, pct: pct(n) })).sort((a, b) => (a.label === UNREG) - (b.label === UNREG) || b.count - a.count); };
    const types = Object.values(ty).sort((a, b) => (isUnknown(a.label) - isUnknown(b.label)) || b.count - a.count); types.forEach(t => { t.pct = pct(t.count); });
    return { outputs, total, unknown, other, known: countries.reduce((a, c) => a + c.count, 0), countries, regions: agg('region'), subregions: agg('subregion'), types };
  }

  /* export rows */
  function xCountryRows(results) {
    const out = [];
    for (const r of results || []) {
      const g = xGeo(r?.src?.altctx?.demo?.x); if (!g) continue; const t = r.m?.title || '';
      g.countries.forEach(c => out.push({ DOI: r.doi, Title: t, Country: c.label, 'ISO 3166-1 alpha-2': c.code || '', 'UN region': c.region, 'UN subregion': c.subregion, 'X users': c.count, 'As % of X users profiled': c.pct, 'X users profiled': g.total, 'Country source': g.fromTable ? "Altmetric's top-country table" : "Altmetric's full country list" }));
      if (g.other) out.push({ DOI: r.doi, Title: t, Country: 'Other (grouped by Altmetric)', 'ISO 3166-1 alpha-2': '', 'UN region': '', 'UN subregion': '', 'X users': g.other, 'As % of X users profiled': g.total ? r1(g.other / g.total * 100) : null, 'X users profiled': g.total, 'Country source': "Altmetric's top-country table" });
      out.push({ DOI: r.doi, Title: t, Country: 'Unknown', 'ISO 3166-1 alpha-2': '', 'UN region': '', 'UN subregion': '', 'X users': g.unknown, 'As % of X users profiled': g.total ? r1(g.unknown / g.total * 100) : null, 'X users profiled': g.total, 'Country source': 'Altmetric (no location in profile)' });
    }
    return out;
  }
  function xRegionRows(results) {
    const out = [];
    for (const r of results || []) {
      const g = xGeo(r?.src?.altctx?.demo?.x); if (!g) continue;
      g.subregions.forEach(s => { const reg = (g.countries.find(c => c.subregion === s.label) || {}).region || UNREG; out.push({ DOI: r.doi, Title: r.m?.title || '', 'UN region': reg, 'UN subregion': s.label, 'X users': s.count, 'As % of X users profiled': s.pct, 'X users profiled': g.total }); });
    }
    const A = xAggregate(results);
    A.subregions.forEach(s => { const reg = (A.countries.find(c => c.subregion === s.label) || {}).region || UNREG; out.push({ DOI: 'All outputs', Title: `${A.outputs} outputs with X demographics`, 'UN region': reg, 'UN subregion': s.label, 'X users': s.count, 'As % of X users profiled': s.pct, 'X users profiled': A.total }); });
    return out.sort((a, b) => (a.DOI === 'All outputs') - (b.DOI === 'All outputs') || String(a.DOI).localeCompare(String(b.DOI)) || a['UN region'].localeCompare(b['UN region']) || b['X users'] - a['X users']);
  }
  function xTypeRows(results) {
    const out = [];
    for (const r of results || []) { const g = xGeo(r?.src?.altctx?.demo?.x); if (!g) continue; g.types.forEach(t => out.push({ DOI: r.doi, Title: r.m?.title || '', 'Type of X user': t.label, 'X users': t.count, 'As % of X users profiled': t.pct, 'Altmetric shows': t.shown, 'X users profiled': g.total })); }
    return out;
  }

  /* ---------- choropleth (canvas; the same code draws the screen figure and the PNG export) ---------- */
  const RAMP = { col: ['#deebf7', '#c6dbef', '#9ecae1', '#6baed6', '#3182bd', '#08519c'], grey: ['#e6e6e6', '#c7c7c7', '#a3a3a3', '#7a7a7a', '#525252', '#262626'] };
  function mapClasses(max) {
    if (!isN(max) || max < 1) return [];
    if (max <= 6) return Array.from({ length: max }, (_, i) => [i + 1, i + 1]);
    const e = [1]; for (let k = 1; k <= 6; k++) { const v = Math.round(Math.exp(Math.log(max) * k / 6)); if (v > e[e.length - 1]) e.push(v); }
    if (e[e.length - 1] !== max) e[e.length - 1] = max;
    const c = []; let lo = 1; for (let i = 1; i < e.length; i++) { c.push([lo, e[i]]); lo = e[i] + 1; }
    return c;
  }
  const _paths = {};
  function path2d(code) { if (typeof Path2D === 'undefined') return null; if (!_paths[code]) { const d = W0().d[code]; _paths[code] = d ? new Path2D(d) : null; } return _paths[code]; }
  function drawWorldMap(canvas, counts, scale = 1, Wf, Hf, opt = {}) {
    const box = canvas.parentElement; const W = Wf || (box && box.clientWidth) || 760; const H = Hf || (box && box.clientHeight) || Math.round(W * 0.56);
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale); canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const x = canvas.getContext('2d'); if (!x) return null;
    x.setTransform(scale, 0, 0, scale, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const world = W0(); const legendH = 40, titleH = opt.title ? 24 : 0;
    const s = Math.min(W / world.w, (H - legendH - titleH) / world.h); const ox = (W - world.w * s) / 2, oy = titleH;
    const font = typeof FIG_FONT !== 'undefined' ? FIG_FONT : 'Arial, sans-serif';
    if (opt.title) { x.fillStyle = '#111827'; x.font = `700 14px ${font}`; x.textAlign = 'left'; x.fillText(opt.title, 6, 16); }
    const vals = Object.values(counts || {}).filter(v => v > 0); const max = vals.length ? Math.max(...vals) : 0;
    const cls = opt.classes || mapClasses(max); const lf = opt.fmt || F; const ramp = (typeof cfg !== 'undefined' && cfg.palette === 'grey') ? RAMP.grey : RAMP.col;
    const colOf = v => { if (!(v > 0)) return '#f3f4f6'; let i = cls.findIndex(c => v <= c[1]); if (i < 0) i = cls.length - 1; const k = cls.length <= 1 ? ramp.length - 1 : Math.round(i * (ramp.length - 1) / (cls.length - 1)); return ramp[Math.max(0, k)]; };
    const M = [s * scale, 0, 0, s * scale, ox * scale, oy * scale];
    x.setTransform(...M); x.lineWidth = 0.6 / s; x.strokeStyle = '#9ca3af';
    for (const code in world.d) { const p = path2d(code); if (!p) continue; x.fillStyle = colOf(counts[code]); x.fill(p); x.stroke(p); }
    x.setTransform(scale, 0, 0, scale, 0, 0);
    /* legend */
    const ly = H - legendH + 10; x.font = `11px ${font}`; x.textAlign = 'left'; x.textBaseline = 'middle';
    let lx = 6; x.fillStyle = '#f3f4f6'; x.fillRect(lx, ly, 14, 12); x.strokeStyle = '#9ca3af'; x.lineWidth = 0.6; x.strokeRect(lx, ly, 14, 12); x.fillStyle = '#374151'; x.fillText('None or unknown', lx + 18, ly + 6); lx += 18 + x.measureText('None or unknown').width + 14;
    cls.forEach((c, i) => { const lab = c[0] === c[1] ? lf(c[0]) : `${lf(c[0])}–${lf(c[1])}`; x.fillStyle = colOf(c[1]); x.fillRect(lx, ly, 14, 12); x.strokeStyle = '#9ca3af'; x.strokeRect(lx, ly, 14, 12); x.fillStyle = '#374151'; x.fillText(lab, lx + 18, ly + 6); lx += 18 + x.measureText(lab).width + 12; });
    const un = opt.legend || 'X users per country';
    x.fillStyle = '#6b7280'; x.fillText(opt.classes ? un : (cls.length > 6 || max > 6) ? un + ' (class limits on a logarithmic scale)' : un, 6, ly + 24);
    x.textBaseline = 'alphabetic';
    canvas._map = { s, ox, oy, scale };
    return canvas._map;
  }
  function hitCountry(canvas, px, py) {
    const g = canvas._map; if (!g) return ''; const x = canvas.getContext('2d'); const world = W0();
    x.save(); x.setTransform(g.s * g.scale, 0, 0, g.s * g.scale, g.ox * g.scale, g.oy * g.scale);
    let hit = ''; for (const code in world.d) { const p = path2d(code); if (p && x.isPointInPath(p, px * g.scale, py * g.scale)) { hit = code; break; } }
    x.restore(); return hit;
  }
  function bindTip(canvas, counts, total) {
    if (!canvas || canvas._tipBound) return; canvas._tipBound = true;
    const fig = canvas.closest('figure') || canvas.parentElement; let tip = fig.querySelector('.xmap-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'xmap-tip'; tip.setAttribute('role', 'status'); tip.setAttribute('aria-live', 'polite'); canvas.parentElement.style.position = 'relative'; canvas.parentElement.appendChild(tip); }
    const show = e => {
      const b = canvas.getBoundingClientRect(); const px = e.clientX - b.left, py = e.clientY - b.top; const c = hitCountry(canvas, px, py);
      if (!c) { tip.style.display = 'none'; return; }
      const n = canvas._counts[c] || 0; const nm = W0().names[c] || c; const u = canvas._unit || ['X user', 'X users'];
      tip.textContent = canvas._rate ? `${nm}: ${n ? canvas._rate(c, n) : 'none recorded'}` : `${nm}: ${n ? F(n) + ' ' + (n === 1 ? u[0] : u[1]) + (canvas._total ? ` (${r1(n / canvas._total * 100)}%)` : '') : 'none recorded'}`;
      tip.style.display = 'block'; tip.style.left = Math.min(px + 12, b.width - 200) + 'px'; tip.style.top = Math.max(py - 30, 0) + 'px';
    };
    canvas.addEventListener('mousemove', show); canvas.addEventListener('click', show); canvas.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
  }
  function countsOf(countries) { const o = {}; (countries || []).forEach(c => { if (c.code) o[c.code] = (o[c.code] || 0) + c.count; }); return o; }
  function mountMap(id, countries, total, file, title, o = {}) {
    const counts = countsOf(countries); const unit = o.unit || ['X user', 'X users']; const col = unit[1].toLowerCase().replace(/\W+/g, '_');
    if (typeof registerFigure !== 'function') return;
    registerFigure(id, { title, file, wIn: 7, hIn: 4.2, custom: (cv, scale, Wd, Hd) => { cv._counts = counts; cv._total = total; cv._unit = unit; drawWorldMap(cv, counts, scale, Wd, Hd, Object.assign({ legend: o.legend || unit[1] + ' per country' }, Wd ? { title } : {})); if (!Wd) bindTip(cv, counts, total); },
      data: () => (countries || []).map(c => ({ country: c.label, iso2: c.code || '', un_region: c.region, un_subregion: c.subregion, [col]: c.count, percent_of_profiled: c.pct })) });
  }
  /* class limits for rates (per million): sextiles of the positive values, rounded to three significant figures */
  function rateClasses(vals) {
    const v = [...new Set((vals || []).filter(x => isN(x) && x > 0))].sort((a, b) => a - b); if (!v.length) return [];
    if (v.length <= 6) return v.map((x, i) => [i ? v[i - 1] : x, x]).map((c, i) => i ? [c[0], c[1]] : [c[1], c[1]]);
    const q = k => v[Math.min(v.length - 1, Math.ceil(k / 6 * v.length) - 1)]; const e = []; for (let k = 1; k <= 6; k++) { const b = q(k); if (!e.length || b > e[e.length - 1]) e.push(b); }
    e[e.length - 1] = v[v.length - 1]; return e.map((b, i) => [i ? e[i - 1] : v[0], b]);
  }
  const rateFmt = v => !isN(v) ? '–' : v >= 100 ? Math.round(v).toLocaleString('en-GB') : String(+v.toPrecision(2));
  function mountRateMap(id, S, file, title, unit) {
    if (typeof registerFigure !== 'function') return; const counts = {}; S.rows.forEach(r => { if (r.code && isN(r.perMNet)) counts[r.code] = r.perMNet; });
    const cls = rateClasses(Object.values(counts)); const by = {}; S.rows.forEach(r => { by[r.code] = r; });
    const tipf = (c, v) => { const r = by[c]; return `${rateFmt(v)} ${unit} per million internet users (${F(r.count)} of ${F(r.net)} internet users, ${r.netYear}); relative attention index ${F(r.raiNet)}`; };
    registerFigure(id, { title, file, wIn: 7, hIn: 4.2, custom: (cv, scale, Wd, Hd) => { cv._counts = counts; cv._rate = tipf; drawWorldMap(cv, counts, scale, Wd, Hd, Object.assign({ classes: cls, fmt: rateFmt, legend: `${unit[0].toUpperCase() + unit.slice(1)} per million internet users (class limits: sextiles)` }, Wd ? { title } : {})); if (!Wd) bindTip(cv, counts, 0); },
      data: () => S.rows.map(sizeExport) });
  }
  const sizeExport = r => ({ country: r.label, iso2: r.code, un_region: r.region, count: r.count, share_of_known_pct: r.shareKnown, population: r.pop, population_year: r.popYear, per_million_population: r.perMPop, internet_users: r.net, internet_year: r.netYear, per_million_internet_users: r.perMNet, share_of_world_internet_users_pct: r.netShare, relative_attention_index_internet: r.raiNet, relative_attention_index_population: r.raiPop, small_count: r.small ? 'yes' : '' });

  /* ---------- HTML blocks (existing components: .tbl data-file, figCard, h4.lbl, .kpis) ---------- */
  function tbl(id, file, head, rows, total, opt = {}) {
    if (!rows || !rows.length) return '<p class="muted text-sm mt-2">None recorded.</p>';
    return `<div class="overflow-x-auto mt-2"><table class="tbl" id="${id}" data-file="${E(file)}"><thead><tr><th>${E(head)}</th>${opt.code ? '<th>Code</th><th>UN region</th>' : ''}<th class="num">Count</th><th class="num">As % of ${F(total)}</th>${opt.shown ? '<th class="num">Altmetric shows</th>' : ''}${opt.outputs ? '<th class="num">Outputs</th>' : ''}</tr></thead><tbody>${rows.map(r => `<tr${r.meta ? ' class="muted"' : ''}><td>${r.meta ? E(r.label) : '<b>' + E(r.label) + '</b>'}</td>${opt.code ? `<td class="mono">${E(r.code || '')}</td><td>${E(r.region || '')}</td>` : ''}<td class="num">${F(r.count)}</td><td class="num">${isN(r.pct) ? (r.count > 0 && r.pct < 0.1 ? '&lt;0.1' : F(r.pct)) : '–'}</td>${opt.shown ? `<td class="num muted">${E(r.shown || '')}</td>` : ''}${opt.outputs ? `<td class="num">${F(r.outputs)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }
  /* ---------- country size analysis block (single output or set) ---------- */
  const NUM = v => isN(v) ? F(v) : '<span class="muted">n/a</span>';
  function sizeTbl(id, file, rows, unit, opt = {}) {
    if (!rows.length) return '<p class="muted text-sm mt-2">No country is known.</p>';
    return `<div class="overflow-x-auto mt-2"><table class="tbl" id="${id}" data-file="${E(file)}"><thead><tr><th>${opt.region ? 'UN region' : 'Country'}</th>${opt.region ? '<th class="num">Countries</th>' : '<th>Code</th>'}<th class="num">${E(unit)}</th><th class="num">% of known</th><th class="num">Population${opt.region ? '' : ' (year)'}</th><th class="num">Per million people</th><th class="num">Internet users${opt.region ? '' : ' (year)'}</th><th class="num">Per million internet users</th><th class="num">% of world internet users</th><th class="num" title="Share of known ${E(unit)} divided by share of the world's internet users; 1 = in proportion">Relative attention index</th></tr></thead><tbody>${rows.map(r => `<tr${r.small ? ' class="muted"' : ''}><td><b>${E(r.label)}</b>${r.small ? ' <span class="muted text-xs">(fewer than 5)</span>' : ''}</td>${opt.region ? `<td class="num">${F(r.countries)}</td>` : `<td class="mono">${E(r.code)}</td>`}<td class="num">${F(r.count)}</td><td class="num">${NUM(r.shareKnown)}</td><td class="num">${NUM(r.pop)}${!opt.region && r.popYear ? ` <span class="muted text-xs">${r.popYear}</span>` : ''}</td><td class="num">${isN(r.perMPop) ? rateFmt(r.perMPop) : NUM(null)}</td><td class="num">${NUM(r.net)}${!opt.region && r.netYear ? ` <span class="muted text-xs">${r.netYear}</span>` : ''}</td><td class="num">${isN(r.perMNet) ? rateFmt(r.perMNet) : NUM(null)}</td><td class="num">${NUM(r.netShare)}</td><td class="num"><b>${NUM(r.raiNet)}</b></td></tr>`).join('')}</tbody></table></div>`;
  }
  /* pre: id prefix (x, mdl, xSet, mdlSet); unit: plural noun shown in tables */
  function sizeBlock(g, pre, f, unit, total) {
    const S = countrySize(g.countries); if (!S.known) return `<div class="mt-6" id="${pre}Size"><h4 class="lbl">Country size analysis</h4><p class="muted text-sm mt-1">No ${E(unit)} have a known country, so nothing can be set against population or internet use.</p></div>`;
    const R = regionSize(g.countries); const C = S.concentration || {}; const over = S.rows.filter(r => isN(r.raiNet) && r.count >= SMALL).sort((a, b) => b.raiNet - a.raiNet)[0];
    const fig = typeof figCard === 'function' ? figCard(pre + 'MapRate', `${unit[0].toUpperCase() + unit.slice(1)} per million internet users`, `The same countries scaled by their online population (World Bank WDI, latest year per country). Dark = more ${E(unit)} than the size of the country's online population would predict. Hover or tap a country for the rate and the relative attention index.`, { h: 380 }) : '';
    const top = S.rows.length > 15;
    return `<div class="mt-6" id="${pre}Size"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h4 class="lbl">Country size analysis: ${E(unit)} set against population and internet users</h4><button class="btn-o sm" id="${pre}SizeXlsx">Country size analysis (Excel)</button></div>
      <p class="text-sm mt-1">Raw counts favour large countries. Below, the ${F(S.known)} ${E(unit)} with a known country${isN(total) && total ? ` (${F(r1(S.known / total * 100))}% of ${F(total)})` : ''} are set against each country's population and internet users (World Bank, World Development Indicators). A relative attention index of 1 means a country's share of the ${E(unit)} equals its share of the world's internet users; 2 means twice that share.</p>
      <div class="kpis mt-3">${K('Effective number of countries', F(C.effective), `1 / Σ share²; ${F(C.countries)} countries`)}${K('Concentration (HHI)', F(C.hhi), '0 to 10,000; above 2,500 = highly concentrated')}${K('Top 3 countries', isN(C.top3) ? F(C.top3) + '%' : '–', 'of known ' + E(unit))}${K('Gini coefficient', F(C.gini), '0 = even across countries')}${K('World internet users reached', isN(S.coverage.netPct) ? F(S.coverage.netPct) + '%' : '–', 'live in a country with at least one')}${K('Most over-represented', over ? F(over.raiNet) + '×' : '–', over ? `${E(over.label)} (5 or more ${E(unit)})` : 'no country with 5 or more')}</div>
      <div class="mt-3">${fig}</div>
      <h4 class="lbl mt-4">By country${top ? ` (top 15 of ${F(S.rows.length)}; full list in the Excel file and below)` : ''}</h4>${sizeTbl(pre + 'SizeTbl', `${pre === 'x' || pre === 'xSet' ? 'x' : 'mendeley'}_country_size_${f}`, S.rows.slice(0, 15), unit)}
      ${top ? `<details class="mt-2"><summary class="lbl" style="cursor:pointer">Show all ${F(S.rows.length)} countries</summary>${sizeTbl(pre + 'SizeAll', `${pre === 'x' || pre === 'xSet' ? 'x' : 'mendeley'}_country_size_all_${f}`, S.rows, unit)}</details>` : ''}
      <h4 class="lbl mt-4">By world region (UN M49)</h4>${sizeTbl(pre + 'SizeReg', `${pre === 'x' || pre === 'xSet' ? 'x' : 'mendeley'}_region_size_${f}`, R, unit, { region: true })}
      <p class="muted text-xs mt-2">Population: SP.POP.TOTL; internet users: SP.POP.TOTL × IT.NET.USER.ZS / 100 in the year of the internet figure (World Bank WDI, last updated ${E(PP().meta.wdi_last_updated || '')}, CC BY 4.0). Rows with fewer than 5 ${E(unit)} are greyed: their rates are unstable. ${S.coverage.noData.length ? `No World Bank figures for ${E(S.coverage.noData.join(', '))}, so rates are shown as n/a.` : ''} Altmetric infers country from the free-text location in public profiles; "Unknown" is left out of all shares on this panel.</p></div>`;
  }
  function sizeMount(g, pre, f, unit, file) {
    const S = countrySize(g.countries); if (!S.known) return;
    if (document.getElementById(pre + 'MapRate')) mountRateMap(pre + 'MapRate', S, `fig_${file}_per_million_internet_users_${f}`, `${unit[0].toUpperCase() + unit.slice(1)} per million internet users`, unit);
    const b = document.getElementById(pre + 'SizeXlsx'); if (b) b.onclick = () => sizeWorkbook([{ label: unit, g, S }], `somemetric_${file}_country_size_${f}_${typeof stamp === 'function' ? stamp() : ''}.xlsx`);
  }
  /* Excel: country and region tables, concentration and the method, for one or more platforms */
  function sizeSheetRows(S) { return S.rows.map(r => ({ Country: r.label, 'ISO 3166-1 alpha-2': r.code, 'UN region': r.region, 'UN subregion': r.subregion, Count: r.count, 'As % of known country': r.shareKnown, Population: r.pop, 'Population year': r.popYear, 'Per million population': r.perMPop, 'Internet users (% of population)': r.netPct, 'Internet users': r.net, 'Internet year': r.netYear, 'Per million internet users': r.perMNet, '% of world population': r.popShare, '% of world internet users': r.netShare, 'Relative attention index (internet users)': r.raiNet, 'Relative attention index (population)': r.raiPop, 'Fewer than 5': r.small ? 'yes' : '' })); }
  function regionSheetRows(R) { return R.map(r => ({ 'UN region': r.label, Countries: r.countries, Count: r.count, 'As % of known country': r.shareKnown, Population: r.pop, 'Per million population': r.perMPop, 'Internet users': r.net, 'Per million internet users': r.perMNet, '% of world population': r.popShare, '% of world internet users': r.netShare, 'Relative attention index (internet users)': r.raiNet, 'Relative attention index (population)': r.raiPop })); }
  function sizeNotes() { const M = PP().meta || {}; return [
    ['Counts', "Altmetric's demographics (X users profiled; Mendeley readers). Percentages are recalculated from Altmetric's counts."],
    ['Known country', 'Only users or readers whose country Altmetric could identify; Unknown and Other are excluded from shares, rates and indices.'],
    ['Population', `World Bank WDI ${M.indicators?.population || 'SP.POP.TOTL'}; latest non-missing year 2015-2025 per economy.`],
    ['Internet users', `World Bank WDI ${M.indicators?.internet || 'IT.NET.USER.ZS'}; internet users = population in that year × percentage / 100.`],
    ['Per million', 'Count ÷ population (or internet users) × 1,000,000, three significant figures.'],
    ['Relative attention index', "(country's % of known count) ÷ (country's % of world internet users; world = sum over all World Bank economies). Also given against population. A location quotient: 1 = in proportion."],
    ['Concentration', 'HHI = Σ (share × 100)², 0 to 10,000; effective number of countries = 1 / Σ share²; Gini coefficient over countries with at least one.'],
    ['Small counts', 'Countries with fewer than 5 are flagged; their rates and indices are unstable.'],
    ['Not covered', 'Economies the World Bank does not report (for example Taiwan and some territories) have no rate.'],
    ['World Bank data', `${M.source || 'World Bank WDI'}, last updated ${M.wdi_last_updated || ''}, retrieved ${M.retrieved || ''}; ${M.economies || ''} economies (${M.with_internet || ''} with internet data); licence ${M.licence || 'CC BY 4.0'}; ${M.api || ''}`]].map(([Item, Note]) => ({ Item, Note })); }
  function sizeWorkbookWith(parts, name, byOutput) { sizeWorkbook(parts, name, byOutput); }
  function sizeWorkbook(parts, name, byOutput) {
    if (!G.XLSX) { if (typeof toast === 'function') toast('Excel library is still loading; try again in a moment'); return; }
    const wb = XLSX.utils.book_new(); const add = (rows, n) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No records' }]); if (rows.length) ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, n.slice(0, 31)); };
    const sum = [];
    parts.forEach(({ label, g, S }) => { const C = S.concentration || {}; const tag = /reader/i.test(label) ? 'Mendeley' : 'X'; sum.push({ Platform: tag, 'Profiled or readers': g.total, 'Known country': S.known, 'Unknown': g.unknown, 'Other (grouped)': g.other, Countries: C.countries, 'Effective number of countries': C.effective, HHI: C.hhi, 'Top country %': C.top1, 'Top 3 %': C.top3, Gini: C.gini, '% of world internet users reached': S.coverage.netPct, '% of world population reached': S.coverage.popPct });
      add(sizeSheetRows(S), `${tag}_country_size`); add(regionSheetRows(regionSize(g.countries)), `${tag}_region_size`); });
    if (byOutput && byOutput.length) add(byOutput, 'By_output');
    add(sum, 'Summary'); add(sizeNotes(), 'Method'); wb.SheetNames = ['Summary'].concat(wb.SheetNames.filter(n => n !== 'Summary')); XLSX.writeFile(wb, name);
  }
  /* long rows for the full workbook and bulk ZIP: every output, both platforms, plus the set totals */
  function sizeRows(results) {
    const out = []; const push = (doi, title, plat, g) => { if (!g || !g.known) return; const S = countrySize(g.countries); sizeSheetRows(S).forEach(x => out.push({ DOI: doi, Title: title, Platform: plat, 'Total profiled or readers': g.total, 'Known country (all countries)': S.known, ...x })); };
    for (const r of results || []) { const D = r?.src?.altctx?.demo; if (!D) continue; push(r.doi, r.m?.title || '', 'X', xGeo(D.x)); push(r.doi, r.m?.title || '', 'Mendeley', xGeo(D.mendeley)); }
    const n = out.length && (results || []).length > 1; if (n) for (const [k, plat] of [['x', 'X'], ['mendeley', 'Mendeley']]) { const A = xAggregate(results, k); if (A.outputs) push('All outputs', `${A.outputs} outputs with ${plat} demographics`, plat, A); }
    return out;
  }
  /* Mendeley: the same layout as Altmetric (map, geographical breakdown) plus the country size analysis */
  function mdlDemoBlock(M, doi) {
    const g = xGeo(M); if (!g) return ''; const f = String(doi).replace(/\W+/g, '_');
    const fig = typeof figCard === 'function' ? figCard('mdlMap1', 'Mendeley readers by country', g.known ? `Choropleth of the ${F(g.known)} Mendeley readers with a known country (${g.total ? r1(g.known / g.total * 100) : '–'}% of ${F(g.total)}). Hover or tap a country for its count.` : `None of the ${F(g.total)} Mendeley readers has a known country, so every country is shown as none or unknown, as on Altmetric.`, { h: 380 }) : '';
    return `<div class="mt-6" id="mdlDemo"><h4 class="lbl">Mendeley demographics</h4>
      <p class="text-sm mt-1">The data shown below were compiled from readership statistics for <b>${F(g.total)}</b> Mendeley readers of this research output.</p>
      <div class="mt-3">${fig}</div>
      <div class="grid2"><div><h4 class="lbl mt-3">Geographical breakdown (as Altmetric shows it)</h4>${tbl('mdlGeoAlt', 'mendeley_geography_altmetric_' + f, 'Country', g.table, g.total, { shown: true })}</div>
        <div><h4 class="lbl mt-3">Mendeley readers by world region (UN M49)</h4>${tbl('mdlRegTbl', 'mendeley_regions_' + f, 'Region', g.regions, g.total)}</div></div>
      ${g.countries.length ? `<details class="mt-4"${g.countries.length <= 12 ? ' open' : ''}><summary class="lbl" style="cursor:pointer">Mendeley readers by country (full list, ${F(g.countries.length)} countries)</summary>${tbl('mdlGeoTbl', 'mendeley_countries_' + f, 'Country', g.countries.concat(extra(g, g.total)), g.total, { code: true })}</details>` : ''}
      ${sizeBlock(g, 'mdl', f, 'Mendeley readers', g.total)}</div>`;
  }
  function mdlDemoMount(doi, demo) { const g = xGeo(demo?.mendeley); if (!g || !document.getElementById('mdlMap1')) return; const f = String(doi).replace(/\W+/g, '_'); mountMap('mdlMap1', g.countries, g.total, 'fig_mendeley_readers_by_country_' + f, 'Mendeley readers by country', { unit: ['Mendeley reader', 'Mendeley readers'] }); sizeMount(g, 'mdl', f, 'Mendeley readers', 'mendeley'); }
  const extra = (g, tot) => [g.other ? { label: 'Other (grouped by Altmetric)', count: g.other, pct: tot ? r1(g.other / tot * 100) : null, meta: true } : null, { label: 'Unknown', count: g.unknown, pct: tot ? r1(g.unknown / tot * 100) : null, meta: true }].filter(Boolean);
  function xDemoBlock(X, doi) {
    const g = xGeo(X); if (!g) return ''; const f = String(doi).replace(/\W+/g, '_');
    const top = g.countries[0]; const pub = g.types.find(t => /members of the public/i.test(t.label));
    const fig = typeof figCard === 'function' ? figCard('xMap1', 'X users by country', `Choropleth of the ${F(g.known)} X users with a known country (${g.total ? r1(g.known / g.total * 100) : '–'}% of ${F(g.total)} profiled). Hover or tap a country for its count. Boundaries: Natural Earth (public domain), India point of view.`, { h: 380 }) : '';
    return `<div class="mt-6" id="xDemo"><h4 class="lbl">X demographics</h4>
      <p class="text-sm mt-1">The data shown below were collected from the profiles of <b>${F(g.total)}</b> X users who shared this research output.</p>
      <div class="kpis mt-3">${K('X users profiled', F(g.total), 'Altmetric demographics')}${K('Countries', F(g.countries.length), 'with at least one X user')}${K('Leading country', top ? F(top.pct) + '%' : '–', top ? `${top.label} · ${F(top.count)} users` : 'no country recorded')}${K('Known country', g.total ? F(r1(g.known / g.total * 100)) + '%' : '–', `${F(g.unknown)} unknown`)}${K('Leading region', g.regions[0] ? F(g.regions[0].pct) + '%' : '–', g.regions[0] ? `${g.regions[0].label} (UN M49)` : '')}${K('Members of the public', pub ? F(pub.pct) + '%' : '–', 'of X users')}</div>
      <div class="mt-3">${fig}</div>
      <div class="grid2">
        <div><h4 class="lbl mt-3">Geographical breakdown (as Altmetric shows it)</h4>${tbl('xGeoAlt', 'x_geography_altmetric_' + f, 'Country', g.table, g.total, { shown: true })}
          <h4 class="lbl mt-4">Demographic breakdown</h4>${tbl('xTypeTbl', 'x_types_' + f, 'Type', g.types, g.total, { shown: true })}</div>
        <div><h4 class="lbl mt-3">X users by world region (UN M49)</h4>${tbl('xRegTbl', 'x_regions_' + f, 'Region', g.regions, g.total)}
          <h4 class="lbl mt-4">X users by subregion</h4>${tbl('xSubTbl', 'x_subregions_' + f, 'Subregion', g.subregions, g.total)}</div>
      </div>
      ${g.countries.length > 12 ? `<details class="mt-4" id="xGeoAll"><summary class="lbl" style="cursor:pointer">X users by country: show all ${F(g.countries.length)} countries</summary>${tbl('xGeoTbl', 'x_countries_' + f, 'Country', g.countries.concat(extra(g, g.total)), g.total, { code: true })}</details>` : `<h4 class="lbl mt-4">X users by country (full list, ${F(g.countries.length)} countries)</h4>${tbl('xGeoTbl', 'x_countries_' + f, 'Country', g.countries.concat(extra(g, g.total)), g.total, { code: true })}`}
      ${g.fromTable ? '<p class="muted text-xs mt-2">Altmetric gave only its top-country table for this output, so smaller countries are inside "Other".</p>' : ''}
      ${sizeBlock(g, 'x', f, 'X users', g.total)}</div>`;
  }
  function xDemoMount(doi, demo) { const g = xGeo(demo?.x); if (g && document.getElementById('xMap1')) { const f = String(doi).replace(/\W+/g, '_'); mountMap('xMap1', g.countries, g.total, 'fig_x_users_by_country_' + f, 'X users by country'); sizeMount(g, 'x', f, 'X users', 'x'); } if (typeof mdlDemoMount === 'function') mdlDemoMount(doi, demo); }
  function xSetBlock(results) {
    const A = xAggregate(results); if (!A.outputs) return '';
    const fig = typeof figCard === 'function' ? figCard('xMapSet', 'X users by country, all outputs', `Summed over the ${F(A.outputs)} outputs with X demographics (${F(A.total)} profiled X users; a user who shared several outputs is counted once per output). Hover or tap a country for its count.`, { h: 380 }) : '';
    return `<div class="mt-6" id="xSet"><div class="flex justify-between items-baseline gap-3 flex-wrap"><h4 class="lbl">X users by country and region across the set</h4><button class="btn-o sm" id="xSetXlsx">X demographics (Excel)</button></div>
      <div class="mt-3">${fig}</div>
      <div class="grid2">
        <div><h4 class="lbl mt-3">Countries (top 20)</h4>${tbl('xSetGeo', 'set_x_countries', 'Country', A.countries.slice(0, 20).concat(extra(A, A.total)), A.total, { code: true, outputs: true })}</div>
        <div><h4 class="lbl mt-3">World regions (UN M49)</h4>${tbl('xSetReg', 'set_x_regions', 'Region', A.regions, A.total)}<h4 class="lbl mt-4">Type of X user</h4>${tbl('xSetType', 'set_x_types_all', 'Type', A.types, A.total, { outputs: true })}</div>
      </div>${sizeBlock(A, 'xSet', 'set', 'X users', A.total)}${mdlSetBlock(results)}</div>`;
  }
  function mdlSetBlock(results) {
    const A = xAggregate(results, 'mendeley'); if (!A.outputs) return '';
    const fig = typeof figCard === 'function' ? figCard('mdlMapSet', 'Mendeley readers by country, all outputs', `Summed over the ${F(A.outputs)} outputs with Mendeley demographics (${F(A.total)} readers; ${F(A.known)} with a known country).`, { h: 380 }) : '';
    return `<div class="mt-6" id="mdlSet"><h4 class="lbl">Mendeley readers by country across the set</h4><div class="mt-3">${fig}</div>${sizeBlock(A, 'mdlSet', 'set', 'Mendeley readers', A.total)}</div>`;
  }
  function xSetMount(results) {
    const A = xAggregate(results); if (!A.outputs || !document.getElementById('xMapSet')) return;
    mountMap('xMapSet', A.countries, A.total, 'fig_x_users_by_country_set', 'X users by country, all outputs'); sizeMount(A, 'xSet', 'set', 'X users', 'x');
    const B = xAggregate(results, 'mendeley'); if (B.outputs && document.getElementById('mdlMapSet')) { mountMap('mdlMapSet', B.countries, B.total, 'fig_mendeley_readers_by_country_set', 'Mendeley readers by country, all outputs', { unit: ['Mendeley reader', 'Mendeley readers'] }); sizeMount(B, 'mdlSet', 'set', 'Mendeley readers', 'mendeley'); }
    const b = document.getElementById('xSetXlsx'); if (b) b.onclick = () => xDemoWorkbook(results, `somemetric_x_demographics_${typeof stamp === 'function' ? stamp() : 'set'}.xlsx`);
  }
  function xDemoWorkbook(results, name) {
    if (!G.XLSX) { if (typeof toast === 'function') toast('Excel library is still loading; try again in a moment'); return; }
    const wb = XLSX.utils.book_new(); const A = xAggregate(results);
    const add = (rows, n) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No records' }]); if (rows.length) ws['!autofilter'] = { ref: ws['!ref'] }; XLSX.utils.book_append_sheet(wb, ws, n); };
    add(A.countries.map(c => ({ Country: c.label, 'ISO 3166-1 alpha-2': c.code || '', 'UN region': c.region, 'UN subregion': c.subregion, 'X users': c.count, 'As % of X users profiled': c.pct, Outputs: c.outputs })).concat([{ Country: 'Unknown', 'X users': A.unknown, 'As % of X users profiled': A.total ? r1(A.unknown / A.total * 100) : null }]), 'Set_countries');
    add(A.regions.map(r => ({ 'UN region': r.label, 'X users': r.count, 'As % of X users profiled': r.pct })), 'Set_regions');
    add(A.types.map(t => ({ 'Type of X user': t.label, 'X users': t.count, 'As % of X users profiled': t.pct, Outputs: t.outputs })), 'Set_types');
    add(xCountryRows(results), 'X_countries'); add(xRegionRows(results), 'X_regions'); add(xTypeRows(results), 'X_types');
    const SA = countrySize(A.countries); if (SA.known) { add(sizeSheetRows(SA), 'Set_country_size'); add(regionSheetRows(regionSize(A.countries)), 'Set_region_size'); }
    const SZ = sizeRows(results); if (SZ.length) { add(SZ, 'Country_size_by_output'); add(sizeNotes(), 'Country_size_method'); }
    XLSX.writeFile(wb, name);
  }

  /* ---------- Altmetric Explorer-style extraction file ---------- */
  const NA = 'Not available';
  const instNames = () => String((typeof LS !== 'undefined' && LS.get('sp_inst')) || '').split(/\s*;\s*/).map(s => s.trim()).filter(Boolean);
  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  function authorsAtInst(authors, names) {
    if (!names.length) return '';
    const withAff = (authors || []).filter(a => a.aff); if (!withAff.length) return '';
    const N = names.map(norm).filter(Boolean);
    const hit = withAff.filter(a => { const af = ' ' + norm(a.aff) + ' '; return N.some(n => af.includes(' ' + n + ' ')); });
    return hit.length ? hit.map(a => a.name).join('; ') : '';
  }
  const OT = { 'journal-article': 'Article', 'book-chapter': 'Chapter', 'book': 'Book', 'edited-book': 'Book', 'monograph': 'Book', 'proceedings-article': 'Conference paper', 'posted-content': 'Preprint', 'dataset': 'Dataset', 'report': 'Report', 'dissertation': 'Thesis', 'peer-review': 'Peer review', 'reference-entry': 'Chapter' };
  /* v4.7: an Altmetric Explorer export supplied by the user (their own licensed data), keyed by DOI */
  const SUB_COLS = ['Departments', 'OA Status', 'OA Type', 'Subjects (FoR)', 'Sustainable Development Goals', 'Affiliations (GRID)', 'National Clinical Trial ID', 'PubMedCentral ID', 'ADS Bibcode', 'RePEc ID', 'SSRN', 'URN'];
  const XALIAS = { 'PubMedCentral ID': ['PMC ID'], 'Clinical guidelines mentions': ['Clinical guideline mentions'] };
  const curImport = () => (G.SP && G.SP.explorerImport) || null;
  const doiKey = d => String(d || '').trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/^doi:\s*/, '');
  function explorerImport(aoa, name) {
    if (!Array.isArray(aoa)) return null;
    let hi = -1; for (let i = 0; i < Math.min(aoa.length, 15); i++) { const r = (aoa[i] || []).map(x => String(x ?? '').trim()); if (r.includes('DOI') && r.includes('Altmetric Attention Score')) { hi = i; break; } }
    if (hi < 0) return null;
    const H = aoa[hi].map(x => String(x ?? '').trim()), di = H.indexOf('DOI'), map = {};
    for (const row of aoa.slice(hi + 1)) { const k = doiKey(row && row[di]); if (!k || !/^10\./.test(k)) continue; const o = {}; H.forEach((h, j) => { if (h) o[h] = row[j] === undefined ? '' : row[j]; }); map[k] = o; }
    const n = Object.keys(map).length; if (!n) return null;
    return { name: name || 'Explorer export', at: new Date().toISOString(), n, columns: H.filter(Boolean), map };
  }
  const impRow = r => { const I = curImport(); return I ? I.map[doiKey(r.doi)] || null : null; };
  const impVal = (r, h) => { const o = impRow(r); if (!o) return ''; let v = o[h]; if ((v === undefined || v === null || v === '') && XALIAS[h]) for (const a of XALIAS[h]) if (o[a] !== undefined && o[a] !== null && o[a] !== '') { v = o[a]; break; } return v === undefined || v === null ? '' : typeof v === 'string' ? v.trim() : v; };
  const sub = (h, own) => (m, r) => { const v = impVal(r, h); return v !== '' ? v : own ? own(m, r) : ''; };
  const isoDate = s => String(s || '').trim();
  const xlDate = s => { const t = String(s || ''); const k = t.match(/^(\d{4})-(\d{2})-(\d{2})$/); return k ? new Date(+k[1], +k[2] - 1, +k[3]) : t; };
  /* v4.7: Dimensions publication date and publication ID from the public Dimensions badge page (the date an Explorer export carries) */
  function parseDimBadge(html, doi) {
    const t = String(html || '').replace(/\\"/g, '"'); const k = t.indexOf('"publication":{"id":"pub.'); if (k < 0) return null;
    const seg = t.slice(k, k + 4000), id = (seg.match(/"id":"(pub\.\d+)"/) || [])[1] || '', dd = (seg.match(/"doi":"([^"]+)"/) || [])[1] || '';
    if (doi && dd && doiKey(dd) !== doiKey(doi)) return null;
    const date = (seg.match(/"publicationDate":"(\d{4}-\d{2}-\d{2}|\d{4}-\d{2}|\d{4})"/) || [])[1] || '', pmid = (seg.match(/"pmid":"(\d+)"/) || [])[1] || '';
    return id ? { id, date, pmid } : null;
  }
  async function dimBadgeFetch(results, onProgress) {
    const todo = (results || []).filter(r => r && r.m && r.doi && r.dimBadge === undefined); let done = 0, i = 0;
    const one = async r => { try { const res = await fetch('https://badge.dimensions.ai/details/doi/' + encodeURI(r.doi)); r.dimBadge = res.ok ? parseDimBadge(await res.text(), r.doi) : null; } catch (e) { r.dimBadge = null; } done++; if (onProgress) onProgress(done, todo.length); };
    await Promise.all(Array.from({ length: Math.min(6, todo.length) }, async () => { while (i < todo.length) await one(todo[i++]); }));
    return todo.length;
  }
  const pubDate = (m, r) => (r.dimBadge && r.dimBadge.date) || m.date || '';
  const pubDateSrc = (m, r) => (r.dimBadge && r.dimBadge.date) || m.date ? (m.dateSrc || 'Dimensions') : '';
  /* the 52 columns of an Altmetric Explorer research-outputs export, with Explorer's headings and in Explorer's order */
  const exId = (m, ...k) => { for (const x of k) { const v = m[x]; if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) return Array.isArray(v) ? v.join('; ') : v; } return ''; };
  const EXPLORER_COLS = [
    ['Altmetric Attention Score', m => isN(m.altRaw) ? m.altRaw : m.altmetric], ['Title', m => m.title], ['Journal/Collection Title', m => m.journal], ['Journal ISSNs', sub('Journal ISSNs', m => m.issn || '')],
    ['Authors at my Institution', (m, r) => { const v = impVal(r, 'Authors at my Institution'); return v !== '' ? v : authorsAtInst(m.authors, instNames()); }], ['Departments', sub('Departments')], ['Output Type', sub('Output Type', m => OT[m.type] || m.type || '')],
    ['OA Status', sub('OA Status')], ['OA Type', sub('OA Type')], ['Subjects (FoR)', sub('Subjects (FoR)')], ['Sustainable Development Goals', sub('Sustainable Development Goals')], ['Affiliations (GRID)', sub('Affiliations (GRID)')],
    ['Funders', sub('Funders', m => (m.funders || []).map(f => f.name).filter(Boolean).join('; '))], ['Grants', sub('Grants', m => (m.funders || []).map(f => f.award).filter(Boolean).join('; '))],
    ['Publication Date', (m, r) => isoDate(pubDate(m, r))], ['DOI', (m, r) => r.doi], ['ISBN', sub('ISBN', m => m.isbn || (m.altIsbns || []).join(', '))], ['National Clinical Trial ID', sub('National Clinical Trial ID', m => m.nct || '')], ['URI', (m, r) => m.uri || impVal(r, 'URI')],
    ['PubMed ID', (m, r) => m.pmid || (r.dimBadge && r.dimBadge.pmid) || impVal(r, 'PubMed ID')], ['PubMedCentral ID', sub('PubMedCentral ID', m => m.pmc || '')],
    ['Handle.net IDs', sub('Handle.net IDs', m => (m.altHandles || []).join('; '))], ['ADS Bibcode', sub('ADS Bibcode', m => exId(m, 'ads'))], ['arXiv ID', sub('arXiv ID', m => m.arxiv || '')],
    ['RePEc ID', sub('RePEc ID', m => exId(m, 'repec'))], ['SSRN', sub('SSRN', m => exId(m, 'ssrn'))], ['URN', sub('URN', m => exId(m, 'urn'))],
    ['News mentions', m => m.altNews], ['Blog mentions', m => m.altBlogs], ['Policy mentions', m => m.altPolicy], ['Patent mentions', m => m.altPatents], ['X mentions', m => m.altX],
    ['Peer review mentions', m => m.altPeer], ['Weibo mentions', m => m.altWeibo], ['Facebook mentions', m => m.altFb], ['Wikipedia mentions', m => m.altWiki], ['Google+ mentions', m => m.altGplus],
    ['LinkedIn mentions', m => m.altLinkedin], ['Reddit mentions', m => m.altReddit], ['Pinterest mentions', m => m.altPinterest], ['F1000 mentions', m => m.altHighlights], ['Q&A mentions', m => m.altQna],
    ['Video mentions', m => m.altYoutube], ['Clinical guidelines mentions', m => m.altGuidelines], ['Bluesky mentions', m => m.altBluesky], ['Podcast mentions', m => m.altPodcasts], ['Syllabi mentions', m => m.altSyllabi],
    ['Number of Mendeley readers', m => m.altMendeley], ['Number of Dimensions citations', m => m.dimensions],
    ['Details Page URL', m => m.altId ? 'https://www.altmetric.com/details/' + m.altId : (m.altUrl || '')], ['Badge URL', m => m.altId ? `https://api.altmetric.com/v1/donut/${m.altId}_240.png` : (m.altBadge || '')], ['Publisher Names', sub('Publisher Names', m => m.publisher || '')]
  ];
  /* SoMeMetric additions: kept out of the Explorer sheet (so it matches an Explorer export exactly) and given on their own sheet, keyed by DOI */
  const EXTRA_COLS = [['DOI', (m, r) => r.doi], ['Altmetric Attention Score (unrounded)', m => isN(m.altRaw) ? m.altRaw : m.altmetric], ['Altmetric Attention Score (rounded, as on altmetric.com)', m => m.altmetric],
    ['Dimensions publication ID', (m, r) => (r.dimBadge && r.dimBadge.id) || ''], ['Publication Date source', pubDateSrc], ['X users profiled (Altmetric demographics)', m => m.xUsers], ['Leading country of X users', m => m.xTopCountry || ''], ['Retrieved (UTC)', (m, r) => r.fetchedAt || '']];
  const N_EXPLORER = 52;
  const IMPORT_COLS = [['Attention Score in your Explorer file', (m, r) => { const v = impVal(r, 'Altmetric Attention Score'); return v === '' || !isFinite(+v) ? null : +v; }],
    ['Change in score since your Explorer file', (m, r) => { const v = impVal(r, 'Altmetric Attention Score'); return v === '' || !isFinite(+v) || !isN(m.altmetric) ? null : m.altmetric - +v; }],
    ['Subscription-only fields from', (m, r) => impRow(r) ? 'Your Explorer export: ' + curImport().name : 'Not available from open sources']];
  const EXPLORER_NOTES = [
    ['Layout', 'The Explorer_format sheet has exactly the 52 columns of an Altmetric Explorer research-outputs export, with the same headings and in the same order, one row per DOI, so it can be stacked with or compared against an Explorer file. The Excel sheet ends, after one empty row, with a "Total, all N DOIs" row that adds the Attention Score, every mentions column, Mendeley readers and Dimensions citations; the CSV has no total row. SoMeMetric additions (unrounded and rounded score side by side, Dimensions publication ID, date source, X users, retrieval time) are on the Explorer_additions sheet, keyed by DOI.'],
    ['Data types', 'The Attention Score, every mentions column, Mendeley readers and Dimensions citations are numbers; Publication Date is a real Excel date in the Excel file (shown in the short date format of your computer, as in an Explorer Excel export) and ISO text (yyyy-mm-dd) in the CSV.'],
    ['Attention Score and counts', 'Altmetric Attention Score as published by Altmetric, unrounded (the exact value in the Altmetric record, e.g. 199.75; altmetric.com shows it rounded up to 200, which is given on the Explorer_additions sheet; an Explorer export itself carries the rounded value), and counts from the public Altmetric badge data (or your own Altmetric API key). The badge reports the number of distinct accounts or sources per source type (cited_by_*_count). Explorer\'s "mentions" columns count posts, so a source in which one account posted several times is higher in Explorer (for example X and Bluesky). Report which of the two was used.'],
    ['Zero and blank', 'For an output with an Altmetric record, a source with no attention is 0, as in Explorer. A blank mention count means Altmetric holds no record for the output (no attention recorded), not zero.'],
    ['Mendeley readers', 'readers.mendeley in the Altmetric record.'],
    ['Dimensions citations', 'times_cited from the free Dimensions Metrics API.'],
    ['Publication Date', 'The Dimensions publication date, read from the public Dimensions badge page for each DOI (the date an Explorer export carries). When Dimensions has no record the date is left blank (DataCite for DataCite DOIs); the Publication Date source column states which.'],
    ['Bibliographic fields', 'Title, journal and authors from the public Dimensions record of each DOI (DataCite for DataCite DOIs). The open Dimensions record carries no ISSN, output type, funders, grant numbers, ISBN or publisher, so these columns are blank unless your own Altmetric API key or an imported Explorer export supplies them. PubMed ID, arXiv ID, Handle.net IDs and URI from the Altmetric record (PubMed ID from Dimensions when Altmetric has none). Dimensions publication ID from the Dimensions badge page.'],
    ['Authors at my Institution', 'Taken from your Explorer export when one was imported. The open Dimensions record gives author names without affiliations, so without an Explorer export this column is left blank, as Explorer leaves it blank when no author at your institution is listed. When affiliations are available and your institution is set under Methods & settings, matching authors are listed.'],
    ['Subscription-only columns', 'Departments, OA Status, OA Type, Subjects (FoR), Sustainable Development Goals, Affiliations (GRID), National Clinical Trial ID, PubMedCentral ID, ADS Bibcode, RePEc ID, SSRN and URN are produced by Dimensions and Altmetric subscription data and are not offered by the free Altmetric and Dimensions sources. They are left blank, as Explorer leaves empty fields blank, and are never estimated. To fill them, upload your own Altmetric Explorer export (CSV or Excel) on the Bulk DOI analysis page: the values are carried over unchanged from your file for matching DOIs, while the Attention Score, mentions, Mendeley readers and Dimensions citations are refreshed live.'],
    ['Imported Explorer file', 'When an Explorer export was imported, three columns are added on the Explorer_additions sheet: the score in your file, the change since then, and the source of the subscription-only fields for each row. Columns from older Explorer files headed "PMC ID" or "Clinical guideline mentions" are read as PubMedCentral ID and Clinical guidelines mentions.']
  ];
  const NUMH = h => /mentions$|^Number of Mendeley|^Number of Dimensions|^Altmetric Attention Score|^X users profiled/.test(h);
  function colRows(results, cols, dates) {
    return (results || []).filter(r => r && r.m).map(r => { const m = r.m, has = isN(m.altmetric); const o = {};
      for (const [h, f] of cols) { let v = f(m, r); if (/mentions$|^Number of Mendeley/.test(h)) v = has && v !== null && v !== '' && isN(+v) ? +v : null; else if (NUMH(h)) v = v !== null && v !== '' && isN(+v) ? +v : null; else if (h === 'PubMed ID' && /^\d+$/.test(String(v))) v = +v; if (h === 'Publication Date' && dates) v = xlDate(v); o[h] = Array.isArray(v) ? v.join('; ') : (v ?? null); }
      return o; });
  }
  /* exactly the 52 Explorer columns */
  function explorerRows(results, opt) { return colRows(results, EXPLORER_COLS, !!(opt && opt.dates)); }
  /* SoMeMetric additions per DOI (and, when an Explorer file was imported, the comparison with it) */
  function explorerExtraRows(results) { return colRows(results, curImport() ? EXTRA_COLS.concat(IMPORT_COLS) : EXTRA_COLS, false); }
  /* total across all DOIs: counts are added, text columns are left empty */
  function explorerTotalRow(rows) {
    const o = Object.fromEntries(EXPLORER_COLS.map(c => [c[0], null])); o.Title = `Total, all ${rows.length} DOIs`;
    for (const [h] of EXPLORER_COLS) if (/mentions$|^Number of Mendeley|^Number of Dimensions|^Altmetric Attention Score$/.test(h)) { const n = rows.map(x => x[h]).filter(isN); o[h] = n.length ? +n.reduce((a, b) => a + b, 0).toFixed(h === 'Altmetric Attention Score' ? 10 : 6) : null; }
    return o;
  }
  function explorerNotesRows() { const I = curImport(); return EXPLORER_NOTES.map(([Item, Note]) => ({ Item, Note })).concat(I ? [{ Item: 'Explorer file used', Note: `${I.name}: ${I.n} outputs, imported ${I.at.slice(0, 16).replace('T', ' ')} UTC` }] : []); }
  /* Excel sheet with Explorer-like widths, a filter on the header row and real dates */
  function explorerSheet(results, opt) {
    const rows = explorerRows(results, { dates: true }); const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Note: 'No records' }], { dateNF: 'm/d/yy' });
    if (!rows.length) return ws;
    ws['!autofilter'] = { ref: ws['!ref'] };
    if (!(opt && opt.noTotal)) XLSX.utils.sheet_add_json(ws, [explorerTotalRow(rows)], { origin: rows.length + 2, skipHeader: true, header: EXPLORER_COLS.map(c => c[0]) });
    const W = { 'Title': 60, 'Journal/Collection Title': 30, 'Journal ISSNs': 20, 'Authors at my Institution': 30, 'Subjects (FoR)': 30, 'Sustainable Development Goals': 30, 'Affiliations (GRID)': 40, 'Funders': 35, 'Grants': 25, 'DOI': 30, 'Details Page URL': 45, 'Badge URL': 45, 'Publisher Names': 25, 'Publication Date': 12 };
    ws['!cols'] = EXPLORER_COLS.map(c => c[0]).map(h => ({ wch: W[h] || (/mentions$/.test(h) ? 10 : Math.min(Math.max(h.length, 10), 24)) }));
    return ws;
  }
  /* Explorer-style workbook: the Explorer sheet, the additions and the notes */
  function explorerBook(results, wb) {
    XLSX.utils.book_append_sheet(wb, explorerSheet(results), 'Explorer_format');
    const ex = explorerExtraRows(results); if (ex.length) { const w2 = XLSX.utils.json_to_sheet(ex); w2['!cols'] = Object.keys(ex[0]).map(h => ({ wch: Math.min(Math.max(h.length, 12), 40) })); XLSX.utils.book_append_sheet(wb, w2, 'Explorer_additions'); }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(explorerNotesRows()), 'Explorer_format_notes');
    return wb;
  }

  const api = { sizeOf, worldRef, countrySize, regionSize, concentration, rateClasses, rateFmt, altPct, sizeRows, sizeSheetRows, regionSheetRows, sizeNotes, sizeWorkbook, sizeWorkbookWith, sizeBlock, mdlDemoBlock, mdlDemoMount, mdlSetBlock, hitCountry, xGeo, xAggregate, xCountryRows, xRegionRows, xTypeRows, mapClasses, codeOf, regionOf, drawWorldMap, xDemoBlock, xDemoMount, xSetBlock, xSetMount, xDemoWorkbook, explorerRows, explorerExtraRows, explorerTotalRow, explorerBook, explorerNotesRows, explorerSheet, EXTRA_COLS, explorerImport, parseDimBadge, dimBadgeFetch, authorsAtInst, EXPLORER_COLS, N_EXPLORER, SUB_COLS, UNREG };
  Object.assign(G, api); G.SMX = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
