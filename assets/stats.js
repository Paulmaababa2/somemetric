/* SoMeMetric statistics engine (pure functions, no DOM).
   Validated against SciPy and statsmodels; see the validation workbook in the release notes. */
(function (root) {
  'use strict';
  const isN = v => typeof v === 'number' && Number.isFinite(v);
  const clean = a => a.filter(isN);

  /* ---------- special functions ---------- */
  const LG = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; let a = 0.99999999999980993; const t = x + 7.5;
    for (let i = 0; i < 8; i++) a += LG[i] / (x + i + 1);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function betacf(a, b, x) {
    const FPMIN = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= 500; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-16) break;
    }
    return h;
  }
  function ibeta(x, a, b) { // regularised incomplete beta I_x(a,b)
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function gammaP(a, x) { // regularised lower incomplete gamma
    if (x <= 0) return 0;
    if (x < a + 1) { let ap = a, s = 1 / a, d = s; for (let n = 0; n < 1000; n++) { ap++; d *= x / ap; s += d; if (Math.abs(d) < Math.abs(s) * 1e-16) break; } return s * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
    return 1 - gammaQcf(a, x);
  }
  function gammaQcf(a, x) {
    const FPMIN = 1e-300; let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
    for (let i = 1; i < 1000; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN; c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  const gammaQ = (a, x) => x <= 0 ? 1 : (x < a + 1 ? 1 - gammaP(a, x) : gammaQcf(a, x));
  const normSf2 = z => gammaQ(0.5, z * z / 2);                 // two-sided normal p = erfc(|z|/sqrt2)
  const tP2 = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5); // two-sided t p
  const fP = (F, d1, d2) => F <= 0 ? 1 : ibeta(d2 / (d2 + d1 * F), d2 / 2, d1 / 2);
  const chi2P = (x, k) => gammaQ(k / 2, x / 2);
  function tCrit(df, alpha = 0.05) { let lo = 0, hi = 1000; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (tP2(m, df) > alpha) lo = m; else hi = m; } return (lo + hi) / 2; }
  function normInv(p) { let lo = -40, hi = 40; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; const c = m < 0 ? normSf2(m) / 2 : 1 - normSf2(m) / 2; if (c < p) lo = m; else hi = m; } return (lo + hi) / 2; }

  /* ---------- helpers ---------- */
  const sum = a => a.reduce((s, v) => s + v, 0);
  const mean = a => a.length ? sum(a) / a.length : null;
  const variance = a => { if (a.length < 2) return null; const m = mean(a); return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1); };
  const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y); if (!s.length) return null; const p = (s.length - 1) * q, b = Math.floor(p); return s[b + 1] !== undefined ? s[b] + (p - b) * (s[b + 1] - s[b]) : s[b]; };
  function rankData(v) {
    const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]); const r = Array(v.length); const ties = []; let i = 0;
    while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg; if (j > i) ties.push(j - i + 1); i = j + 1; }
    return { r, ties };
  }
  function holm(ps) { const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]); const m = ps.length; const adj = Array(m); let run = 0; o.forEach(([p, i], k) => { run = Math.max(run, Math.min(1, (m - k) * p)); adj[i] = run; }); return adj; }
  function pairs(x, y) { const a = [], b = []; x.forEach((v, i) => { if (isN(v) && isN(y[i])) { a.push(v); b.push(y[i]); } }); return [a, b]; }

  /* ---------- descriptive ---------- */
  function describe(raw) {
    const x = clean(raw); const n = x.length; const miss = raw.length - n;
    if (!n) return { n: 0, missing: miss };
    const m = mean(x), v = variance(x), s = v === null ? null : Math.sqrt(v);
    let skew = null, kurt = null;
    if (n > 2 && s > 0) { const m2 = x.reduce((a, t) => a + (t - m) ** 2, 0) / n, m3 = x.reduce((a, t) => a + (t - m) ** 3, 0) / n; skew = Math.sqrt(n * (n - 1)) / (n - 2) * m3 / m2 ** 1.5; }
    if (n > 3 && s > 0) { const m2 = x.reduce((a, t) => a + (t - m) ** 2, 0) / n, m4 = x.reduce((a, t) => a + (t - m) ** 4, 0) / n; kurt = ((n + 1) * (m4 / m2 ** 2 - 3) + 6) * (n - 1) / ((n - 2) * (n - 3)); }
    const se = s === null ? null : s / Math.sqrt(n); const tc = n > 1 ? tCrit(n - 1) : null;
    return { n, missing: miss, mean: m, sd: s, se, ci_low: se === null ? null : m - tc * se, ci_high: se === null ? null : m + tc * se, median: quantile(x, .5), q1: quantile(x, .25), q3: quantile(x, .75), iqr: quantile(x, .75) - quantile(x, .25), min: Math.min(...x), max: Math.max(...x), skewness: skew, kurtosis: kurt, zeros_pct: x.filter(t => t === 0).length / n * 100, sum: sum(x) };
  }

  /* ---------- correlation ---------- */
  function pearsonR(a, b) { const n = a.length; const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; } return saa && sbb ? sab / Math.sqrt(saa * sbb) : null; }
  function corrTest(x, y, method = 'spearman') {
    let [a, b] = pairs(x, y); const n = a.length; if (n < 4) return { n, r: null, method };
    if (method === 'spearman') { a = rankData(a).r; b = rankData(b).r; }
    const r = pearsonR(a, b); if (r === null) return { n, r: null, method };
    const df = n - 2; const t = Math.abs(r) >= 1 ? Infinity : r * Math.sqrt(df / (1 - r * r)); const p = Math.abs(r) >= 1 ? 0 : tP2(t, df);
    const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, r))); const se = (method === 'spearman' ? Math.sqrt(1.06) : 1) / Math.sqrt(n - 3); const zc = 1.959963984540054;
    return { method, n, r, t, df, p, ci_low: Math.tanh(z - zc * se), ci_high: Math.tanh(z + zc * se), r2: r * r };
  }

  /* ---------- two groups ---------- */
  function mannWhitney(x1, x2) {
    const a = clean(x1), b = clean(x2); const n1 = a.length, n2 = b.length; if (n1 < 2 || n2 < 2) return { n1, n2, U: null };
    const { r, ties } = rankData(a.concat(b)); const R1 = sum(r.slice(0, n1)); const U1 = R1 - n1 * (n1 + 1) / 2; const U2 = n1 * n2 - U1; const N = n1 + n2;
    const mu = n1 * n2 / 2; const tieTerm = sum(ties.map(t => t ** 3 - t)); const sigma = Math.sqrt(n1 * n2 / 12 * ((N + 1) - tieTerm / (N * (N - 1))));
    const U = Math.max(U1, U2); const z = sigma > 0 ? (U - mu - 0.5) / sigma : 0; const p = sigma > 0 ? Math.min(1, normSf2(z)) : 1;
    const zSigned = sigma > 0 ? (U1 - mu) / sigma : 0;
    return { n1, n2, U: U1, U2, z: zSigned, p, r_rb: 2 * U1 / (n1 * n2) - 1, r: Math.abs(zSigned) / Math.sqrt(N), median1: quantile(a, .5), median2: quantile(b, .5), meanRank1: R1 / n1, meanRank2: (sum(r) - R1) / n2 };
  }
  function welch(x1, x2) {
    const a = clean(x1), b = clean(x2); const n1 = a.length, n2 = b.length; if (n1 < 2 || n2 < 2) return { n1, n2, t: null };
    const m1 = mean(a), m2 = mean(b), v1 = variance(a), v2 = variance(b); const se = Math.sqrt(v1 / n1 + v2 / n2); if (!se) return { n1, n2, t: null };
    const t = (m1 - m2) / se; const df = (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1)); const tc = tCrit(df);
    const sp = Math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2)); const d = sp ? (m1 - m2) / sp : null; const J = 1 - 3 / (4 * (n1 + n2) - 9);
    return { n1, n2, mean1: m1, mean2: m2, diff: m1 - m2, t, df, p: tP2(t, df), ci_low: m1 - m2 - tc * se, ci_high: m1 - m2 + tc * se, cohen_d: d, hedges_g: d === null ? null : d * J };
  }

  /* ---------- k groups ---------- */
  function kruskal(groups) {
    const gs = groups.map(g => ({ name: g.name, x: clean(g.x) })).filter(g => g.x.length > 0); const k = gs.length; if (k < 2) return { k, H: null };
    const all = gs.flatMap(g => g.x); const N = all.length; const { r, ties } = rankData(all); let off = 0;
    gs.forEach(g => { g.n = g.x.length; g.R = sum(r.slice(off, off + g.n)); g.meanRank = g.R / g.n; g.median = quantile(g.x, .5); off += g.n; });
    let H = 12 / (N * (N + 1)) * sum(gs.map(g => g.R ** 2 / g.n)) - 3 * (N + 1); const C = 1 - sum(ties.map(t => t ** 3 - t)) / (N ** 3 - N); if (C > 0) H /= C;
    const df = k - 1; const p = chi2P(H, df); const eps2 = H / (N - 1);
    const s2 = N * (N + 1) / 12 - sum(ties.map(t => t ** 3 - t)) / (12 * (N - 1)); const post = [];
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) { const z = (gs[i].meanRank - gs[j].meanRank) / Math.sqrt(s2 * (1 / gs[i].n + 1 / gs[j].n)); post.push({ a: gs[i].name, b: gs[j].name, z, p: normSf2(z) }); }
    const adj = holm(post.map(q => q.p)); post.forEach((q, i) => q.p_holm = adj[i]);
    return { k, N, H, df, p, epsilon2: eps2, groups: gs.map(({ x, ...g }) => g), posthoc: post };
  }

  /* ---------- association ---------- */
  function lfact(n) { return lgamma(n + 1); }
  function fisher2x2(a, b, c, d) {
    const r1 = a + b, r2 = c + d, c1 = a + c, N = a + b + c + d; const lp = x => lfact(r1) + lfact(r2) + lfact(c1) + lfact(N - c1) - lfact(N) - lfact(x) - lfact(r1 - x) - lfact(c1 - x) - lfact(r2 - c1 + x);
    const p0 = lp(a); let p = 0; for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) { const v = lp(x); if (v <= p0 + 1e-7) p += Math.exp(v); }
    return Math.min(1, p);
  }
  function chiSquare(rowsLab, colsLab, tab) {
    const R = tab.length, C = tab[0].length; const rs = tab.map(r => sum(r)), cs = tab[0].map((_, j) => sum(tab.map(r => r[j]))); const N = sum(rs);
    if (R < 2 || C < 2 || !N) return { chi2: null };
    let chi = 0, yates = 0, minE = Infinity, low = 0; const E = tab.map((r, i) => r.map((o, j) => { const e = rs[i] * cs[j] / N; minE = Math.min(minE, e); if (e < 5) low++; chi += e ? (o - e) ** 2 / e : 0; yates += e ? Math.max(0, Math.abs(o - e) - 0.5) ** 2 / e : 0; return e; }));
    const df = (R - 1) * (C - 1); const V = Math.sqrt(chi / (N * Math.min(R - 1, C - 1)));
    const out = { rows: rowsLab, cols: colsLab, table: tab, expected: E, N, chi2: chi, df, p: chi2P(chi, df), cramer_v: V, min_expected: minE, low_expected_pct: low / (R * C) * 100 };
    if (R === 2 && C === 2) { out.chi2_yates = yates; out.p_yates = chi2P(yates, 1); out.p_fisher = fisher2x2(tab[0][0], tab[0][1], tab[1][0], tab[1][1]); const [[a, b], [c, d]] = tab; out.odds_ratio = (b * c) ? (a * d) / (b * c) : null; }
    return out;
  }

  /* ---------- OLS regression ---------- */
  function inv(M) {
    const n = M.length; const A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
    for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-12) return null; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; } }
    return A.map(r => r.slice(n));
  }
  function olsCore(y, X) {
    const n = y.length, k = X[0].length; const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => { let s = 0; for (let t = 0; t < n; t++) s += X[t][i] * X[t][j]; return s; }));
    const XtXi = inv(XtX); if (!XtXi) return null; const Xty = Array.from({ length: k }, (_, i) => { let s = 0; for (let t = 0; t < n; t++) s += X[t][i] * y[t]; return s; });
    const b = XtXi.map(r => sum(r.map((v, j) => v * Xty[j]))); const fit = X.map(r => sum(r.map((v, j) => v * b[j]))); const e = y.map((v, i) => v - fit[i]);
    return { b, XtXi, fit, e };
  }
  function ols(y0, X0, names, { robust = true } = {}) {
    const rows = []; y0.forEach((v, i) => { if (isN(v) && X0[i].every(isN)) rows.push(i); });
    const y = rows.map(i => y0[i]), X = rows.map(i => [1, ...X0[i]]); const n = y.length, k = X[0]?.length || 1; if (n <= k + 1) return { n, error: 'Too few complete cases for the number of predictors.' };
    const core = olsCore(y, X); if (!core) return { n, error: 'Predictors are perfectly collinear; remove one of them.' };
    const { b, XtXi, fit, e } = core; const dfr = n - k; const sse = sum(e.map(v => v * v)); const my = mean(y); const sst = sum(y.map(v => (v - my) ** 2)); const s2 = sse / dfr;
    const R2 = sst ? 1 - sse / sst : null; const adj = R2 === null ? null : 1 - (1 - R2) * (n - 1) / dfr; const F = k > 1 && sse > 0 ? ((sst - sse) / (k - 1)) / s2 : null;
    let cov = XtXi.map(r => r.map(v => v * s2));
    if (robust) { // HC3
      const h = X.map(r => { const a = XtXi.map(q => sum(q.map((v, j) => v * r[j]))); return sum(a.map((v, j) => v * r[j])); });
      const meat = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => { let s = 0; for (let t = 0; t < n; t++) s += X[t][i] * X[t][j] * (e[t] / (1 - h[t])) ** 2; return s; }));
      const mult = (A, B) => A.map(r => B[0].map((_, j) => sum(r.map((v, q) => v * B[q][j])))); cov = mult(mult(XtXi, meat), XtXi);
    }
    const tc = tCrit(dfr); const nm = ['(Intercept)', ...names];
    const coef = b.map((v, i) => { const se = Math.sqrt(cov[i][i]); const t = v / se; return { term: nm[i], b: v, se, t, p: tP2(t, dfr), ci_low: v - tc * se, ci_high: v + tc * se }; });
    const vif = names.map((_, j) => { if (names.length < 2) return null; const yj = X.map(r => r[j + 1]); const Xj = X.map(r => r.filter((_, q) => q !== j + 1)); const c = olsCore(yj, Xj); if (!c) return Infinity; const mj = mean(yj); const st = sum(yj.map(v => (v - mj) ** 2)); const se2 = sum(c.e.map(v => v * v)); return st ? 1 / (se2 / st) : null; });
    coef.slice(1).forEach((c, j) => c.vif = vif[j]);
    return { n, k: k - 1, df_resid: dfr, R2, adjR2: adj, F, pF: F === null ? null : fP(F, k - 1, dfr), rmse: Math.sqrt(s2), robust, coef, fitted: fit, resid: e };
  }

  /* ---------- v4.10: inequality, proportions, trend and count regression ---------- */
  function digamma(x) { let r = 0; while (x < 10) { r -= 1 / x; x += 1; } const f = 1 / (x * x); return r + Math.log(x) - 0.5 / x - f * (1 / 12 - f * (1 / 120 - f * (1 / 252 - f * (1 / 240 - f / 132)))); }
  function trigamma(x) { let r = 0; while (x < 10) { r += 1 / (x * x); x += 1; } const f = 1 / (x * x); return r + 1 / x + f / 2 + (1 / x) * f * (1 / 6 - f * (1 / 30 - f * (1 / 42 - f / 30))); }
  function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  /* Gini coefficient of non-negative values (mean-difference form, as in Allison 1978): G = sum_i (2i - n - 1) x_(i) / (n * sum x) */
  function gini(raw) { const x = clean(raw).filter(v => v >= 0).sort((a, b) => a - b); const n = x.length; const s = sum(x); if (n < 2 || !(s > 0)) return null; let w = 0; for (let i = 0; i < n; i++) w += (2 * (i + 1) - n - 1) * x[i]; return w / (n * s); }
  /* Lorenz curve: cumulative share of records (ascending) against cumulative share of the total */
  function lorenz(raw, maxPts = 201) { const x = clean(raw).filter(v => v >= 0).sort((a, b) => a - b); const n = x.length, s = sum(x); if (!n || !(s > 0)) return []; const pts = [{ p: 0, L: 0 }]; let c = 0; const step = Math.max(1, Math.floor(n / (maxPts - 1))); for (let i = 0; i < n; i++) { c += x[i]; if ((i + 1) % step === 0 || i === n - 1) pts.push({ p: (i + 1) / n, L: c / s }); } return pts; }
  /* share of the total held by the top q fraction of records (top ceil(q n) records) */
  function topShare(raw, q) { const x = clean(raw).filter(v => v >= 0).sort((a, b) => b - a); const n = x.length, s = sum(x); if (!n || !(s > 0)) return null; const k = Math.max(1, Math.ceil(q * n - 1e-9)); return sum(x.slice(0, k)) / s; }
  function inequality(raw, { boot = 1000, seed = 20261224 } = {}) {
    const x = clean(raw).filter(v => v >= 0); const n = x.length; const G = gini(x); if (G === null) return { n, gini: null };
    const r = mulberry32(seed); const bs = []; for (let b = 0; b < boot; b++) { const s = new Array(n); for (let i = 0; i < n; i++) s[i] = x[Math.floor(r() * n)]; const g = gini(s); if (g !== null) bs.push(g); }
    const bottom50 = (() => { const a = [...x].sort((p, q) => p - q); const k = Math.floor(n / 2); return sum(a.slice(0, k)) / sum(a); })();
    return { n, total: sum(x), mean: mean(x), median: quantile(x, .5), gini: G, gini_corrected: G * n / (n - 1), gini_ci_low: quantile(bs, .025), gini_ci_high: quantile(bs, .975), boot: bs.length,
      top1: topShare(x, .01), top10: topShare(x, .10), top20: topShare(x, .20), bottom50, zeros_pct: x.filter(v => v === 0).length / n * 100, lorenz: lorenz(x) };
  }
  /* Wilson score interval for a proportion */
  function wilson(k, n, z = 1.959963984540054) { if (!(n > 0)) return { k, n, p: null, low: null, high: null }; const p = k / n, z2 = z * z, d = 1 + z2 / n; const c = (p + z2 / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / d; return { k, n, p, low: Math.max(0, c - h), high: Math.min(1, c + h) }; }
  /* Mann-Kendall trend test (ties in y, continuity correction) with Sen's slope and its confidence interval (Sen 1968, as scipy.stats.theilslopes) */
  const roundHalfEven = v => { const f = Math.floor(v), d = v - f; if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1; return Math.round(v); };
  function tieCounts(a) { const c = {}; a.forEach(v => { c[v] = (c[v] || 0) + 1; }); return Object.values(c).filter(t => t > 1); }
  function mannKendall(t0, y0) {
    const [t, y] = pairs(t0, y0); const n = y.length; if (n < 3) return { n, S: null };
    let S = 0; for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) { const dy = y[j] - y[i], dt = t[j] - t[i]; S += Math.sign(dy) * Math.sign(dt || 0); }
    const tie = (a) => sum(tieCounts(a).map(k => k * (k - 1) * (2 * k + 5)));
    const varS = (n * (n - 1) * (2 * n + 5) - tie(y)) / 18; const z = varS > 0 ? (S > 0 ? (S - 1) / Math.sqrt(varS) : S < 0 ? (S + 1) / Math.sqrt(varS) : 0) : 0;
    const p = varS > 0 ? Math.min(1, normSf2(z)) : 1; const tau = S / (n * (n - 1) / 2);
    const slopes = []; for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) { const dt = t[j] - t[i]; if (dt !== 0) slopes.push((y[j] - y[i]) / dt); }
    slopes.sort((a, b) => a - b); const N = slopes.length; const slope = N ? quantile(slopes, .5) : null;
    const sig = Math.sqrt((n * (n - 1) * (2 * n + 5) - tie(t) - tie(y)) / 18); const zc = 1.959963984540054;
    const Ru = Math.min(roundHalfEven((N + zc * sig) / 2), N - 1), Rl = Math.max(roundHalfEven((N - zc * sig) / 2) - 1, 0);
    const intercept = slope === null ? null : quantile(y, .5) - slope * quantile(t, .5);
    return { n, S, varS, z, p, tau, slope, slope_ci_low: N ? slopes[Rl] : null, slope_ci_high: N ? slopes[Ru] : null, intercept, pairs: N };
  }
  /* Poisson and negative binomial (NB2) regression by maximum likelihood */
  function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function poissonFit(y, X) {
    const n = y.length, k = X[0].length; let b = Array(k).fill(0); b[0] = Math.log(Math.max(mean(y), 1e-8)); let ll0 = -Infinity, conv = false;
    for (let it = 0; it < 200; it++) {
      const eta = X.map(r => dot(r, b)), mu = eta.map(Math.exp); const A = Array.from({ length: k }, () => Array(k).fill(0)), g = Array(k).fill(0);
      for (let t = 0; t < n; t++) { const w = mu[t], z = eta[t] + (y[t] - mu[t]) / mu[t]; for (let i = 0; i < k; i++) { g[i] += X[t][i] * w * z; for (let j = 0; j < k; j++) A[i][j] += X[t][i] * w * X[t][j]; } }
      const Ai = inv(A); if (!Ai) return null; b = Ai.map(r => dot(r, g));
      const ll = sum(y.map((v, t) => { const m = Math.exp(dot(X[t], b)); return v * Math.log(m) - m - lgamma(v + 1); }));
      if (Math.abs(ll - ll0) < 1e-11 * Math.max(1, Math.abs(ll))) { ll0 = ll; conv = true; break; } ll0 = ll;
    }
    const mu = X.map(r => Math.exp(dot(r, b))); const I = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => { let s = 0; for (let t = 0; t < n; t++) s += X[t][i] * mu[t] * X[t][j]; return s; }));
    const V = inv(I); return { b, ll: ll0, cov: V, mu, converged: conv };
  }
  function nbLL(y, X, b, a) { const r = 1 / a; let s = 0; for (let t = 0; t < y.length; t++) { const m = Math.exp(dot(X[t], b)); s += lgamma(y[t] + r) - lgamma(r) - lgamma(y[t] + 1) + r * Math.log(r / (r + m)) + y[t] * Math.log(m / (r + m)); } return s; }
  function nbDerivs(y, X, b, a) {
    const n = y.length, k = X[0].length, r = 1 / a; const g = Array(k + 1).fill(0); const H = Array.from({ length: k + 1 }, () => Array(k + 1).fill(0));
    for (let t = 0; t < n; t++) {
      const m = Math.exp(dot(X[t], b)), yt = y[t], q = 1 + a * m, x = X[t];
      for (let i = 0; i < k; i++) { g[i] += x[i] * (yt - m) / q; const hb = -m * (1 + a * yt) / (q * q); for (let j = 0; j < k; j++) H[i][j] += hb * x[i] * x[j]; H[i][k] += -x[i] * m * (yt - m) / (q * q); }
      const T = digamma(r) - digamma(yt + r) + Math.log(q);
      g[k] += T / (a * a) + (yt - m) / (a * q);
      const dT = -r * r * trigamma(r) + r * r * trigamma(yt + r) + m / q;
      H[k][k] += -2 / (a * a * a) * T + dT / (a * a) - (yt - m) * (1 + 2 * a * m) / ((a + a * a * m) ** 2);
    }
    for (let i = 0; i < k; i++) H[k][i] = H[i][k];
    return { g, H };
  }
  function nbFit(y, X, start) {
    const k = X[0].length; let b = start ? [...start.b] : Array(k).fill(0); if (!start) b[0] = Math.log(Math.max(mean(y), 1e-8));
    const mu0 = X.map(r => Math.exp(dot(r, b))); let a = Math.max(0.05, sum(y.map((v, t) => ((v - mu0[t]) ** 2 - v) / (mu0[t] ** 2))) / y.length);
    let la = Math.log(a), ll = nbLL(y, X, b, a), conv = false, it = 0;
    for (; it < 300; it++) {
      const { g, H } = nbDerivs(y, X, b, a);
      /* Newton step in (beta, log alpha) */
      const G = [...g.slice(0, k), a * g[k]]; const HH = H.map(r => [...r]); for (let i = 0; i < k; i++) { HH[i][k] = a * H[i][k]; HH[k][i] = HH[i][k]; } HH[k][k] = a * a * H[k][k] + a * g[k];
      const Hi = inv(HH); let step = Hi ? Hi.map(rw => -dot(rw, G)) : G.map(v => v * 1e-3);
      if (dot(step, G) <= 0) step = G.map(v => v * 1e-3 / Math.max(1, Math.sqrt(dot(G, G)))); /* not an ascent direction: gradient step */
      let s = 1, ok = false;
      for (let h = 0; h < 60; h++) { const nb = b.map((v, i) => v + s * step[i]), nla = Math.max(-30, Math.min(30, la + s * step[k])); const nll = nbLL(y, X, nb, Math.exp(nla)); if (Number.isFinite(nll) && nll >= ll - 1e-12) { const d = nll - ll; b = nb; la = nla; a = Math.exp(la); ll = nll; ok = true; if (Math.max(...step.map(Math.abs)) * s < 1e-10 || Math.abs(d) < 1e-13 * Math.max(1, Math.abs(ll))) conv = true; break; } s /= 2; }
      if (!ok || conv) { conv = conv || Math.sqrt(dot(G, G)) < 1e-6; break; }
    }
    const { g, H } = nbDerivs(y, X, b, a); const V0 = inv(H.map(r => r.map(v => -v)));
    return { b, alpha: a, ll, cov: V0, converged: conv && !!V0, iterations: it, grad: Math.sqrt(dot(g, g)) };
  }
  function countReg(y0, X0, names, { model = 'nb' } = {}) {
    const rows = []; y0.forEach((v, i) => { if (isN(v) && X0[i].every(isN)) rows.push(i); });
    const y = rows.map(i => y0[i]), X = rows.map(i => [1, ...X0[i]]); const n = y.length, k = X[0] ? X[0].length : 1;
    if (y.some(v => v < 0 || !Number.isInteger(v))) return { n, error: 'The outcome must be a count (whole numbers of zero or more).' };
    if (n <= k + 2) return { n, error: 'Too few complete cases for the number of predictors.' };
    if (!y.some(v => v > 0)) return { n, error: 'The outcome is zero for every record.' };
    const nm = ['(Intercept)', ...names]; const zc = 1.959963984540054;
    const P = poissonFit(y, X); if (!P) return { n, error: 'Predictors are perfectly collinear; remove one of them.' };
    const P0 = poissonFit(y, X.map(() => [1]));
    const tab = (b, V) => b.map((v, i) => { const se = V ? Math.sqrt(V[i][i]) : NaN; const z = v / se; return { term: nm[i], b: v, se, z, p: normSf2(z), ci_low: v - zc * se, ci_high: v + zc * se, irr: Math.exp(v), irr_low: Math.exp(v - zc * se), irr_high: Math.exp(v + zc * se) }; });
    const mean_y = mean(y), var_y = variance(y); const pearsonChi2 = sum(y.map((v, t) => (v - P.mu[t]) ** 2 / P.mu[t])); const dispersion = pearsonChi2 / (n - k);
    const pois = { coef: tab(P.b, P.cov), ll: P.ll, ll_null: P0 ? P0.ll : null, aic: -2 * P.ll + 2 * k, bic: -2 * P.ll + Math.log(n) * k, pseudo_r2: P0 ? 1 - P.ll / P0.ll : null, dispersion, converged: P.converged };
    if (model === 'poisson') return { n, k: k - 1, model: 'poisson', mean_y, var_y, ...pois, poisson: pois };
    const N = nbFit(y, X, P); if (!N.cov) return { n, error: 'The negative binomial model did not converge; try fewer predictors or a log(x + 1) transformation of count predictors.' };
    const N0 = nbFit(y, X.map(() => [1]), null);
    const se_a = Math.sqrt(N.cov[k][k]); const LR = Math.max(0, 2 * (N.ll - P.ll));
    return { n, k: k - 1, model: 'nb', mean_y, var_y, coef: tab(N.b, N.cov), alpha: N.alpha, alpha_se: se_a, alpha_ci_low: Math.max(0, N.alpha - zc * se_a), alpha_ci_high: N.alpha + zc * se_a,
      ll: N.ll, ll_null: N0 ? N0.ll : null, aic: -2 * N.ll + 2 * (k + 1), bic: -2 * N.ll + Math.log(n) * (k + 1), pseudo_r2: N0 ? 1 - N.ll / N0.ll : null,
      lr_alpha: LR, p_lr_alpha: 0.5 * chi2P(LR, 1), lr_model: N0 ? 2 * (N.ll - N0.ll) : null, p_lr_model: N0 ? chi2P(2 * (N.ll - N0.ll), k - 1) : null, converged: N.converged, iterations: N.iterations, poisson: pois };
  }
  /* Spearman (or Pearson) correlation matrix with Holm-adjusted p-values */
  function corrMatrix(cols, method = 'spearman') {
    const m = cols.length; const M = Array.from({ length: m }, () => Array(m).fill(null)); const list = [];
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { if (i === j) { M[i][j] = { r: 1, n: clean(cols[i]).length, p: 0 }; continue; } if (j < i) continue; const c = corrTest(cols[i], cols[j], method); M[i][j] = M[j][i] = c; if (c.r !== null) list.push([i, j, c]); }
    const adj = holm(list.map(x => x[2].p)); list.forEach(([i, j, c], q) => { c.p_holm = adj[q]; });
    return { M, pairs: list.map(([i, j, c]) => ({ i, j, ...c })) };
  }

  /* ---------- bibliometric distributions (4.9.4) ---------- */
  /* h-index of a set of citation counts: largest h with h values of at least h */
  function hIndex(raw) { const x = clean(raw).sort((a, b) => b - a); let h = 0; while (h < x.length && x[h] >= h + 1) h++; return h; }
  /* g-index (Egghe 2006), limited to the number of records */
  function gIndex(raw) { const x = clean(raw).sort((a, b) => b - a); let s = 0, g = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (s >= (i + 1) * (i + 1)) g = i + 1; } return g; }
  /* Bradford zones: sources ranked by records; a source belongs to the zone in which its first record falls (three zones of about N/3 records) */
  function bradford(items) {
    const L = items.filter(d => d.n > 0).sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name))); const N = sum(L.map(d => d.n)); if (!L.length) return { N: 0, sources: [], zones: [] };
    let cum = 0; const src = L.map((d, i) => { const before = cum; cum += d.n; const zone = before < N / 3 ? 1 : before < 2 * N / 3 ? 2 : 3; return { name: d.name, n: d.n, rank: i + 1, cum, cumPct: cum / N * 100, zone }; });
    const zones = [1, 2, 3].map(z => { const s = src.filter(d => d.zone === z); return { zone: z, sources: s.length, records: sum(s.map(d => d.n)) }; });
    const k = [zones[1].sources && zones[0].sources ? zones[1].sources / zones[0].sources : null, zones[2].sources && zones[1].sources ? zones[2].sources / zones[1].sources : null];
    const kk = k.filter(v => v !== null); return { N, sources: src, zones, k1: k[0], k2: k[1], multiplier: kk.length ? mean(kk) : null };
  }
  /* Lotka's law, Pao (1985): exponent by least squares on log10(x) and log10(authors), constant C with P = 20, Kolmogorov–Smirnov test (critical value 1.63 / sqrt(total authors) at the .01 level) */
  function lotka(prod) {
    const p = prod.filter(v => Number.isInteger(v) && v > 0); const A = p.length; if (!A) return { authors: 0 };
    const f = {}; p.forEach(v => { f[v] = (f[v] || 0) + 1; }); const xs = Object.keys(f).map(Number).sort((a, b) => a - b);
    const rows = xs.map(x => ({ x, authors: f[x], pct: f[x] / A * 100 }));
    if (xs.length < 3) return { authors: A, rows, n: null, note: 'Fewer than three productivity levels; Lotka\'s exponent cannot be estimated.' };
    const X = xs.map(x => Math.log10(x)), Y = xs.map(x => Math.log10(f[x])), M = xs.length; const sx = sum(X), sy = sum(Y), sxy = sum(X.map((v, i) => v * Y[i])), sxx = sum(X.map(v => v * v));
    const n = -(M * sxy - sx * sy) / (M * sxx - sx * sx);
    const Pc = 20; let C = null;
    if (n > 1) { let s = 0; for (let x = 1; x < Pc; x++) s += 1 / Math.pow(x, n); s += 1 / ((n - 1) * Math.pow(Pc, n - 1)) + 1 / (2 * Math.pow(Pc, n)) + n / (24 * Math.pow(Pc - 1, n + 1)); C = 1 / s; }
    const C2 = 6 / (Math.PI * Math.PI); let co = 0, ce = 0, ce2 = 0, D = 0, D2 = 0; const xmax = xs[xs.length - 1];
    const out = []; for (let x = 1; x <= xmax; x++) { const o = (f[x] || 0) / A; co += o; const e = C ? C / Math.pow(x, n) : null; if (e !== null) { ce += e; D = Math.max(D, Math.abs(co - ce)); } const e2 = C2 / (x * x); ce2 += e2; D2 = Math.max(D2, Math.abs(co - ce2)); if (f[x]) out.push({ x, authors: f[x], observed: o, expected: e, expected_classic: e2 }); }
    const crit = 1.63 / Math.sqrt(A);
    return { authors: A, rows: out, n, C, D: C ? D : null, D_classic: D2, crit01: crit, fits: C ? D <= crit : null, fits_classic: D2 <= crit, levels: M };
  }
  /* collaboration indices from the number of authors per record: CI (Lawani 1980), DC (Subramanyam 1983), CC (Ajiferuke et al. 1988), MCC (Savanur and Srikanth 2010) */
  function collaboration(teams) {
    const t = teams.filter(v => Number.isInteger(v) && v > 0); const N = t.length; if (!N) return { N: 0 };
    const single = t.filter(v => v === 1).length; const s1 = sum(t.map(v => 1 / v)); const CC = 1 - s1 / N;
    return { N, single, multi: N - single, CI: mean(t), DC: (N - single) / N, CC, MCC: N > 1 ? N / (N - 1) * CC : null, median: quantile(t, .5), max: Math.max(...t) };
  }
  /* ---------- normality: Shapiro-Wilk (Royston 1995, AS R94, as in SciPy) and D'Agostino-Pearson ---------- */
  function poly(cc, x) { let r = cc[0]; if (cc.length > 1) { let p = x * cc[cc.length - 1]; for (let j = cc.length - 2; j >= 1; j--) p = (p + cc[j]) * x; r += p; } return r; }
  function shapiroWilk(raw) {
    const x = clean(raw).sort((a, b) => a - b); const n = x.length;
    if (n < 3) return { n, error: 'At least three values are needed.' };
    if (n > 5000) return { n, error: 'Shapiro-Wilk is defined for 3 to 5000 values.' };
    const range = x[n - 1] - x[0]; if (range < 1e-19) return { n, error: 'All values are identical.' };
    const nn2 = Math.floor(n / 2); const a = Array(nn2).fill(0);
    const c1 = [0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056], c2 = [0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633];
    if (n === 3) a[0] = Math.SQRT1_2;
    else {
      const m = []; let summ2 = 0; for (let i = 1; i <= nn2; i++) { const v = normInv((i - 0.375) / (n + 0.25)); m.push(v); summ2 += v * v; }
      summ2 *= 2; const ss = Math.sqrt(summ2), rsn = 1 / Math.sqrt(n); const a1 = poly(c1, rsn) - m[0] / ss; let i1, fac;
      if (n > 5) { i1 = 3; const a2 = -m[1] / ss + poly(c2, rsn); fac = Math.sqrt((summ2 - 2 * m[0] ** 2 - 2 * m[1] ** 2) / (1 - 2 * a1 ** 2 - 2 * a2 ** 2)); a[1] = a2; }
      else { i1 = 2; fac = Math.sqrt((summ2 - 2 * m[0] ** 2) / (1 - 2 * a1 ** 2)); }
      a[0] = a1; for (let i = i1; i <= nn2; i++) a[i - 1] = -m[i - 1] / fac;
    }
    const mx = mean(x); let ssq = 0; x.forEach(v => { ssq += ((v - mx) / range) ** 2; });
    let num = 0; for (let i = 0; i < nn2; i++) num += a[i] * (x[n - 1 - i] - x[i]) / range;
    let W = num * num / ssq; if (W > 1) W = 1;
    let p;
    if (n === 3) { p = 6 / Math.PI * (Math.asin(Math.sqrt(W)) - Math.PI / 3); p = Math.max(0, Math.min(1, p)); }
    else {
      let y = Math.log(1 - W); const lx = Math.log(n); let mu, s;
      if (n <= 11) { const g = -2.273 + 0.459 * n; if (y >= g) return { n, W, p: 1e-99 }; y = -Math.log(g - y); mu = poly([0.544, -0.39978, 0.025054, -6.714e-4], n); s = Math.exp(poly([1.3822, -0.77857, 0.062767, -0.0020322], n)); }
      else { mu = poly([-1.5861, -0.31082, -0.083751, 0.0038915], lx); s = Math.exp(poly([-0.4803, -0.082676, 0.0030302], lx)); }
      const z = (y - mu) / s; p = z > 0 ? normSf2(z) / 2 : 1 - normSf2(z) / 2;
    }
    return { n, W, p };
  }
  function moments(x) { const n = x.length, m = mean(x); let m2 = 0, m3 = 0, m4 = 0; x.forEach(v => { const d = v - m; m2 += d * d; m3 += d ** 3; m4 += d ** 4; }); m2 /= n; m3 /= n; m4 /= n; return { n, m2, m3, m4, g1: m3 / Math.pow(m2, 1.5), b2: m4 / (m2 * m2) }; }
  function dagostino(raw) {
    const x = clean(raw); const n = x.length; if (n < 8) return { n, error: 'At least eight values are needed for the D\'Agostino-Pearson test.' };
    const M = moments(x); if (!(M.m2 > 0)) return { n, error: 'All values are identical.' };
    let y = M.g1 * Math.sqrt((n + 1) * (n + 3) / (6 * (n - 2)));
    const beta2 = 3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3) / ((n - 2) * (n + 5) * (n + 7) * (n + 9));
    const W2 = -1 + Math.sqrt(2 * (beta2 - 1)); const delta = 1 / Math.sqrt(0.5 * Math.log(W2)); const alpha = Math.sqrt(2 / (W2 - 1));
    if (y === 0) y = 1; const zs = delta * Math.log(y / alpha + Math.sqrt((y / alpha) ** 2 + 1));
    const E = 3 * (n - 1) / (n + 1); const vb = 24 * n * (n - 2) * (n - 3) / ((n + 1) ** 2 * (n + 3) * (n + 5)); const xk = (M.b2 - E) / Math.sqrt(vb);
    const sb1 = 6 * (n * n - 5 * n + 2) / ((n + 7) * (n + 9)) * Math.sqrt(6 * (n + 3) * (n + 5) / (n * (n - 2) * (n - 3)));
    const A = 6 + 8 / sb1 * (2 / sb1 + Math.sqrt(1 + 4 / (sb1 * sb1))); const t1 = 1 - 2 / (9 * A); const den = 1 + xk * Math.sqrt(2 / (A - 4));
    const t2 = den === 0 ? NaN : Math.sign(den) * Math.cbrt((1 - 2 / A) / Math.abs(den)); const zk = (t1 - t2) / Math.sqrt(2 / (9 * A));
    const K2 = zs * zs + zk * zk;
    return { n, skew: M.g1, kurt_excess: M.b2 - 3, z_skew: zs, p_skew: normSf2(zs), z_kurt: zk, p_kurt: normSf2(zk), K2, p: Math.exp(-K2 / 2) };
  }
  /* normal Q-Q coordinates with Blom plotting positions (i - 3/8)/(n + 1/4) */
  function qqPoints(raw) { const x = clean(raw).sort((a, b) => a - b); const n = x.length; const m = mean(x), s = Math.sqrt(variance(x) || 0); return x.map((v, i) => ({ q: normInv((i + 1 - 0.375) / (n + 0.25)), v, line: m + s * normInv((i + 1 - 0.375) / (n + 0.25)) })); }

  /* ---------- partial correlation (residual method; Spearman uses ranks) ---------- */
  function partialCorr(x0, y0, Z0, method = 'pearson') {
    const k = Z0.length; const idx = []; x0.forEach((v, i) => { if (isN(v) && isN(y0[i]) && Z0.every(z => isN(z[i]))) idx.push(i); });
    const n = idx.length; if (n < k + 4) return { n, error: 'Too few complete cases for the number of control variables.' };
    let x = idx.map(i => x0[i]), y = idx.map(i => y0[i]), Z = Z0.map(z => idx.map(i => z[i]));
    if (method === 'spearman') { x = rankData(x).r; y = rankData(y).r; Z = Z.map(z => rankData(z).r); }
    const X = idx.map((_, t) => [1, ...Z.map(z => z[t])]); const cx = olsCore(x, X), cy = olsCore(y, X);
    if (!cx || !cy) return { n, error: 'Control variables are perfectly collinear.' };
    const r = pearsonR(cx.e, cy.e); const r0 = pearsonR(x, y); if (r === null) return { n, error: 'A residual series is constant.' };
    const df = n - 2 - k; const t = r * Math.sqrt(df / Math.max(1e-300, 1 - r * r)); const p = tP2(t, df);
    const zf = Math.atanh(Math.max(-0.9999999, Math.min(0.9999999, r))), se = 1 / Math.sqrt(n - 3 - k);
    return { n, k, method, r, r_zero: r0, df, t, p, ci_low: Math.tanh(zf - 1.959963984540054 * se), ci_high: Math.tanh(zf + 1.959963984540054 * se), ex: cx.e, ey: cy.e };
  }

  /* ---------- binary logistic regression (IRLS, maximum likelihood) ---------- */
  function aucOf(y, p) { const pos = [], neg = []; y.forEach((v, i) => (v ? pos : neg).push(p[i])); if (!pos.length || !neg.length) return null; const r = rankData([...pos, ...neg]).r; const rs = sum(r.slice(0, pos.length)); return (rs - pos.length * (pos.length + 1) / 2) / (pos.length * neg.length); }
  function rocPoints(y, p) { const o = p.map((v, i) => [v, y[i]]).sort((a, b) => b[0] - a[0]); const P = y.filter(Boolean).length, N = y.length - P; const pts = [{ fpr: 0, tpr: 0 }]; let tp = 0, fp = 0; for (let i = 0; i < o.length; i++) { if (o[i][1]) tp++; else fp++; if (i === o.length - 1 || o[i + 1][0] !== o[i][0]) pts.push({ fpr: N ? fp / N : 0, tpr: P ? tp / P : 0, thr: o[i][0] }); } return pts; }
  function logit(y0, X0, names) {
    const rows = []; y0.forEach((v, i) => { if ((v === 0 || v === 1) && X0[i].every(isN)) rows.push(i); });
    const y = rows.map(i => y0[i]), X = rows.map(i => [1, ...X0[i]]); const n = y.length, k = X[0]?.length || 1;
    const ev = sum(y); if (n <= k + 1) return { n, error: 'Too few complete cases for the number of predictors.' };
    if (ev === 0 || ev === n) return { n, error: 'The outcome has only one level among complete cases.' };
    let b = Array(k).fill(0); b[0] = Math.log(ev / (n - ev)); let ll = -Infinity, XtWXi = null, it = 0, conv = false, sep = false;
    const llOf = bb => { let s = 0; for (let t = 0; t < n; t++) { const e = dot(X[t], bb); s += y[t] * e - (e > 0 ? e + Math.log1p(Math.exp(-e)) : Math.log1p(Math.exp(e))); } return s; };
    ll = llOf(b);
    for (it = 1; it <= 100; it++) {
      const H = Array.from({ length: k }, () => Array(k).fill(0)), g = Array(k).fill(0);
      for (let t = 0; t < n; t++) { const pr = 1 / (1 + Math.exp(-dot(X[t], b))); const w = pr * (1 - pr); for (let i = 0; i < k; i++) { g[i] += X[t][i] * (y[t] - pr); for (let j = 0; j < k; j++) H[i][j] += X[t][i] * X[t][j] * w; } }
      XtWXi = inv(H); if (!XtWXi) return { n, error: 'The information matrix is singular (collinear predictors or complete separation).' };
      const step = XtWXi.map(r => sum(r.map((v, j) => v * g[j]))); let h = 1, nb, nll;
      for (let s = 0; s < 30; s++) { nb = b.map((v, i) => v + h * step[i]); nll = llOf(nb); if (nll >= ll - 1e-12) break; h /= 2; }
      const d = Math.abs(nll - ll); b = nb; const old = ll; ll = nll; if (d < 1e-10 * (Math.abs(old) + 1e-10) || d < 1e-12) { conv = true; break; }
    }
    { const H = Array.from({ length: k }, () => Array(k).fill(0)); for (let t = 0; t < n; t++) { const pr = 1 / (1 + Math.exp(-dot(X[t], b))); const w = pr * (1 - pr); for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) H[i][j] += X[t][i] * X[t][j] * w; } XtWXi = inv(H) || XtWXi; }
    const p = X.map(r => 1 / (1 + Math.exp(-dot(r, b)))); if (p.some(v => v < 1e-8 || v > 1 - 1e-8) || b.some(v => Math.abs(v) > 15)) sep = true;
    const p0 = ev / n; const ll0 = ev * Math.log(p0) + (n - ev) * Math.log(1 - p0); const lr = 2 * (ll - ll0); const df = k - 1;
    const z196 = 1.959963984540054; const nm = ['(Intercept)', ...names];
    const coef = b.map((v, i) => { const se = Math.sqrt(XtWXi[i][i]); const z = v / se; return { term: nm[i], b: v, se, z, p: normSf2(z), or: Math.exp(v), or_low: Math.exp(v - z196 * se), or_high: Math.exp(v + z196 * se) }; });
    const cs = 1 - Math.exp(-lr / n); const nag = cs / (1 - Math.exp(2 * ll0 / n));
    const acc = sum(p.map((v, i) => ((v >= 0.5 ? 1 : 0) === y[i] ? 1 : 0))) / n;
    return { n, events: ev, k: df, coef, ll, ll0, lr, df, p_lr: chi2P(lr, df), mcfadden: 1 - ll / ll0, coxsnell: cs, nagelkerke: nag, aic: -2 * ll + 2 * k, bic: -2 * ll + Math.log(n) * k, auc: aucOf(y, p), accuracy: acc, iterations: it, converged: conv, separation: sep, epv: Math.min(ev, n - ev) / Math.max(1, df), roc: rocPoints(y, p) };
  }

  /* ---------- principal component analysis on the correlation matrix ---------- */
  function jacobiEigen(S) {
    const n = S.length; const A = S.map(r => [...r]); const V = A.map((_, i) => A.map((__, j) => i === j ? 1 : 0));
    for (let sweep = 0; sweep < 100; sweep++) {
      let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2; if (off < 1e-26) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue; const th = (A[q][q] - A[p][p]) / (2 * A[p][q]); const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)); const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
        for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
      }
    }
    const ord = A.map((r, i) => [r[i], i]).sort((a, b) => b[0] - a[0]);
    return { values: ord.map(o => o[0]), vectors: ord.map(o => V.map(r => r[o[1]])) }; // vectors[c] = column c
  }
  const mmul = (A, B) => A.map(r => B[0].map((_, j) => { let s = 0; for (let q = 0; q < r.length; q++) s += r[q] * B[q][j]; return s; }));
  const tr = A => A[0].map((_, j) => A.map(r => r[j]));
  function signFix(L) { const m = L[0].length; for (let c = 0; c < m; c++) { let s = 0; L.forEach(r => { s += r[c]; }); if (s < 0) L.forEach(r => { r[c] = -r[c]; }); } return L; }
  function varimax(L0, eps = 1e-5) { // R stats::varimax with Kaiser normalisation
    const p = L0.length, m = L0[0].length; if (m < 2) return { L: L0.map(r => [...r]), T: [[1]] };
    const sc = L0.map(r => Math.sqrt(sum(r.map(v => v * v)))); const x = L0.map((r, i) => r.map(v => v / sc[i]));
    let T = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (__, j) => i === j ? 1 : 0)); let d = 0;
    for (let it = 0; it < 1000; it++) {
      const z = mmul(x, T); const cs = Array(m).fill(0); z.forEach(r => r.forEach((v, j) => { cs[j] += v * v; }));
      const z3 = z.map(r => r.map((v, j) => v ** 3 - v * cs[j] / p)); const B = mmul(tr(x), z3);
      const E = jacobiEigen(mmul(tr(B), B)); const lam = E.values.map(v => Math.max(v, 1e-300));
      const Vm = tr(E.vectors); const Dm = lam.map((v, i) => lam.map((_, j) => i === j ? 1 / Math.sqrt(v) : 0)); const inv2 = mmul(mmul(Vm, Dm), tr(Vm));
      T = mmul(B, inv2); const dp = d; d = sum(lam.map(Math.sqrt)); if (d < dp * (1 + eps)) break;
    }
    const L = mmul(x, T).map((r, i) => r.map(v => v * sc[i])); return { L, T };
  }
  function pca(cols0, { nComp = null, rotate = true } = {}) {
    const p = cols0.length; const idx = []; cols0[0].forEach((_, i) => { if (cols0.every(c => isN(c[i]))) idx.push(i); });
    const n = idx.length; if (p < 2) return { error: 'At least two variables are needed.' }; if (n < p + 2) return { n, error: 'Too few complete cases for the number of variables.' };
    const cols = cols0.map(c => idx.map(i => c[i])); if (cols.some(c => !(variance(c) > 0))) return { n, error: 'A variable is constant among complete cases.' };
    const R = cols.map(a => cols.map(b => pearsonR(a, b))); R.forEach((r, i) => { r[i] = 1; });
    const E = jacobiEigen(R); const values = E.values.map(v => Math.max(v, 0)); const tot = sum(values);
    const kaiser = values.filter(v => v > 1).length; let m = nComp || Math.max(1, kaiser); m = Math.min(m, p);
    let L = Array.from({ length: p }, (_, i) => Array.from({ length: m }, (__, c) => E.vectors[c][i] * Math.sqrt(values[c]))); L = signFix(L);
    let Lr = null; if (rotate && m > 1) Lr = signFix(varimax(L).L);
    const comm = L.map(r => sum(r.map(v => v * v)));
    const Ri = inv(R); let kmo = null, kmoVar = null, bart = null;
    if (Ri) {
      const A = R.map((r, i) => r.map((_, j) => -Ri[i][j] / Math.sqrt(Ri[i][i] * Ri[j][j]))); let sr = 0, sa = 0; kmoVar = [];
      for (let i = 0; i < p; i++) { let ri = 0, ai = 0; for (let j = 0; j < p; j++) if (i !== j) { ri += R[i][j] ** 2; ai += A[i][j] ** 2; } sr += ri; sa += ai; kmoVar.push(ri / (ri + ai)); }
      kmo = sr / (sr + sa);
    }
    const ldet = sum(E.values.map(v => Math.log(Math.max(v, 1e-300)))); const chi = -(n - 1 - (2 * p + 5) / 6) * ldet; const bdf = p * (p - 1) / 2;
    bart = { chi2: chi, df: bdf, p: chi2P(chi, bdf) };
    let cum = 0; const eig = values.map((v, i) => { cum += v / tot * 100; return { comp: i + 1, eigen: v, pct: v / tot * 100, cum }; });
    return { n, p, m, R, eig, kaiser, loadings: L, rotated: Lr, communality: comm, kmo, kmoVar, bartlett: bart, logdet: ldet };
  }
  const fmtP = p => !isN(p) ? 'n/a' : p < .001 ? '< .001' : '= ' + p.toFixed(3).replace(/^0/, '');
  const api = { lgamma, ibeta, gammaP, gammaQ, normSf2, tP2, fP, chi2P, tCrit, normInv, rankData, holm, describe, corrTest, mannWhitney, welch, kruskal, chiSquare, fisher2x2, ols, quantile, fmtP, digamma, trigamma, mulberry32, gini, lorenz, topShare, inequality, wilson, mannKendall, poissonFit, nbFit, countReg, corrMatrix, hIndex, gIndex, bradford, lotka, collaboration, shapiroWilk, dagostino, qqPoints, partialCorr, logit, rocPoints, aucOf, jacobiEigen, varimax, pca };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ST = api;
})(typeof window !== 'undefined' ? window : globalThis);
