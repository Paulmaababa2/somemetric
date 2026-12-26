"""Builds tests/fixtures/lab_reference.json: reference values for the Analysis lab methods added in 4.9.3.
Count regression: statsmodels NegativeBinomial (NB2) and GLM Poisson. Sen's slope: scipy.stats.theilslopes.
Wilson interval: statsmodels proportion_confint. Gini, top shares and the Mann-Kendall S statistic: independent
Python implementations written from the textbook definitions. Holm correction: statsmodels multipletests.
Run: python tests/build_lab_fixtures.py   (set OPENBLAS_NUM_THREADS=1 on busy machines)."""
import json, os, warnings, numpy as np
from scipy import stats
import statsmodels.api as sm
from statsmodels.stats.proportion import proportion_confint
from statsmodels.stats.multitest import multipletests
warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures')
rng = np.random.default_rng(20261224)
L = lambda a: [float(v) for v in a]
cases, checks = [], []
def add(cid, q, path, v, tol):
    if v is None or not np.isfinite(v): return
    checks.append(dict(case=cid, quantity=q, path=path, expected=float(v), tol=tol))

# ---------- count regression ----------
def nb_data(n, p, alpha, zeros=False, big=False):
    X = np.column_stack([np.log1p(np.round(rng.lognormal(1.5, 1.0, n))) if i == 0 else rng.normal(size=n) for i in range(p)])
    b = np.concatenate([[0.8 if not big else 3.0], rng.uniform(-.5, .6, p)])
    mu = np.exp(np.column_stack([np.ones(n), X]) @ b)
    lam = rng.gamma(1 / alpha, alpha * mu) if alpha > 0 else mu
    y = rng.poisson(lam)
    if zeros: y[rng.random(n) < .35] = 0
    return y, X
for k in range(30):
    n = int(rng.integers(60, 500)); p = int(rng.integers(1, 4)); a = float(rng.uniform(.2, 2.5))
    y, X = nb_data(n, p, a, zeros=(k % 5 == 0), big=(k % 7 == 3))
    if k % 4 == 1:   # a categorical predictor coded as dummies, as the lab does
        g = rng.integers(0, 3, n); X = np.column_stack([X, (g == 1).astype(float), (g == 2).astype(float)])
    cid = f'nb{k}'; names = [f'x{i+1}' for i in range(X.shape[1])]
    cases.append(dict(id=cid, kind='nb', y=L(y), X=[L(r) for r in X], names=names))
    Xc = sm.add_constant(X, has_constant='add')
    m = sm.NegativeBinomial(y, Xc, loglike_method='nb2')
    po = sm.GLM(y, Xc, family=sm.families.Poisson()).fit()
    r = m.fit(method='newton', maxiter=300, disp=0)
    if not (np.isfinite(r.llf) and r.mle_retvals.get('converged', True)):   # retry from the Poisson estimates
        r = m.fit(start_params=np.append(po.params, 0.5), method='newton', maxiter=300, disp=0)
    if not np.isfinite(r.llf): r = m.fit(start_params=np.append(po.params, 0.5), method='bfgs', maxiter=5000, disp=0)
    assert np.isfinite(r.llf), cid
    for i in range(Xc.shape[1]):
        add(cid, f'b[{i}]', f'coef.{i}.b', r.params[i], 2e-5); add(cid, f'se[{i}]', f'coef.{i}.se', r.bse[i], 2e-4)
    add(cid, 'alpha', 'alpha', r.params[-1], 5e-5); add(cid, 'se(alpha)', 'alpha_se', r.bse[-1], 5e-4)
    add(cid, 'log-likelihood', 'll', r.llf, 1e-7); add(cid, 'll (null)', 'll_null', r.llnull, 1e-6)
    add(cid, 'AIC', 'aic', r.aic, 1e-7); add(cid, 'BIC', 'bic', r.bic, 1e-7); add(cid, 'McFadden R2', 'pseudo_r2', r.prsquared, 1e-5)
    add(cid, 'LR chi2 (model)', 'lr_model', r.llr, 1e-4)
    LR = max(0, 2 * (r.llf - po.llf)); add(cid, 'LR chi2 (alpha = 0)', 'lr_alpha', LR, 1e-4)
    add(cid, 'Poisson ll', 'poisson.ll', po.llf, 1e-7); add(cid, 'Poisson dispersion', 'poisson.dispersion', po.pearson_chi2 / po.df_resid, 1e-6)
for k in range(12):
    n = int(rng.integers(40, 400)); p = int(rng.integers(1, 4)); y, X = nb_data(n, p, 0)
    cid = f'pois{k}'; cases.append(dict(id=cid, kind='pois', y=L(y), X=[L(r) for r in X], names=[f'x{i+1}' for i in range(p)]))
    Xc = sm.add_constant(X, has_constant='add'); po = sm.GLM(y, Xc, family=sm.families.Poisson()).fit()
    po0 = sm.GLM(y, np.ones((n, 1)), family=sm.families.Poisson()).fit()
    for i in range(Xc.shape[1]):
        add(cid, f'b[{i}]', f'coef.{i}.b', po.params[i], 1e-7); add(cid, f'se[{i}]', f'coef.{i}.se', po.bse[i], 1e-6)
    add(cid, 'log-likelihood', 'll', po.llf, 1e-8); add(cid, 'll (null)', 'll_null', po0.llf, 1e-8); add(cid, 'AIC', 'aic', po.aic, 1e-8)
    add(cid, 'dispersion', 'dispersion', po.pearson_chi2 / po.df_resid, 1e-7)

# ---------- Mann-Kendall and Sen's slope ----------
def mk_ref(t, y):
    n = len(y); S = sum(np.sign(y[j] - y[i]) * np.sign(t[j] - t[i]) for i in range(n - 1) for j in range(i + 1, n))
    _, c = np.unique(y, return_counts=True); varS = (n * (n - 1) * (2 * n + 5) - sum(k * (k - 1) * (2 * k + 5) for k in c)) / 18
    z = 0 if S == 0 else (S - np.sign(S)) / np.sqrt(varS); return S, varS, z, 2 * stats.norm.sf(abs(z)), S / (n * (n - 1) / 2)
for k in range(30):
    n = int(rng.integers(5, 30)); t = np.arange(2000, 2000 + n).astype(float)
    y = np.round(rng.uniform(-1, 1) * (t - 2000) + rng.normal(0, rng.uniform(.5, 4), n), 0 if k % 3 == 0 else 2)
    if k % 5 == 0: t = np.delete(t, rng.integers(0, n)); y = y[:len(t)]
    cid = f'mk{k}'; cases.append(dict(id=cid, kind='mk', t=L(t), y=L(y)))
    S, varS, z, p, tau = mk_ref(t, y)
    add(cid, 'S', 'S', S, 1e-12); add(cid, 'Var(S)', 'varS', varS, 1e-10); add(cid, 'z', 'z', z, 1e-10); add(cid, 'p', 'p', p, 1e-9); add(cid, 'tau', 'tau', tau, 1e-12)
    ts = stats.theilslopes(y, t, 0.95, method='separate')
    add(cid, "Sen's slope", 'slope', ts.slope, 1e-10); add(cid, 'intercept', 'intercept', ts.intercept, 1e-8)
    add(cid, 'slope CI low', 'slope_ci_low', ts.low_slope, 1e-10); add(cid, 'slope CI high', 'slope_ci_high', ts.high_slope, 1e-10)

# ---------- Wilson ----------
for k in range(30):
    n = int(rng.integers(1, 2000)); x = int(rng.integers(0, n + 1)) if k % 6 else (0 if k % 12 == 0 else n)
    cid = f'wil{k}'; cases.append(dict(id=cid, kind='wilson', k=x, n=n))
    lo, hi = proportion_confint(x, n, alpha=.05, method='wilson'); add(cid, 'low', 'low', lo, 1e-10); add(cid, 'high', 'high', hi, 1e-10)

# ---------- Gini and shares ----------
for k in range(20):
    n = int(rng.integers(5, 800)); x = np.round(rng.lognormal(rng.uniform(0, 3), rng.uniform(.5, 2.2), n))
    if k % 4 == 0: x[rng.random(n) < .4] = 0
    cid = f'ineq{k}'; cases.append(dict(id=cid, kind='ineq', x=L(x)))
    G = np.abs(x[:, None] - x[None, :]).sum() / (2 * n * n * x.mean()); add(cid, 'Gini', 'gini', G, 1e-10); add(cid, 'Gini corrected', 'gini_corrected', G * n / (n - 1), 1e-10)
    s = np.sort(x)[::-1]
    for q, key in [(.01, 'top1'), (.10, 'top10'), (.20, 'top20')]: add(cid, key, key, s[:max(1, int(np.ceil(q * n - 1e-9)))].sum() / x.sum(), 1e-12)
    add(cid, 'bottom50', 'bottom50', np.sort(x)[:n // 2].sum() / x.sum(), 1e-12); add(cid, 'zeros %', 'zeros_pct', (x == 0).mean() * 100, 1e-12)

# ---------- correlation matrix with Holm ----------
for k in range(8):
    n = int(rng.integers(20, 300)); m = int(rng.integers(3, 7)); base = rng.lognormal(1, 1, n)
    cols = [np.round(base * rng.lognormal(0, rng.uniform(.2, 2), n)) for _ in range(m)]
    cid = f'cmat{k}'; cases.append(dict(id=cid, kind='cmat', cols=[L(c) for c in cols]))
    ps, rs = [], []
    for i in range(m):
        for j in range(i + 1, m): r, p = stats.spearmanr(cols[i], cols[j]); rs.append(r); ps.append(p)
    adj = multipletests(ps, method='holm')[1]
    for q in range(len(ps)): add(cid, f'pair {q} rho', f'pairs.{q}.r', rs[q], 1e-10); add(cid, f'pair {q} p (Holm)', f'pairs.{q}.p_holm', adj[q], 1e-7)

# ---------- bibliometric distributions (independent implementations from the published definitions) ----------
def h_index(c): c = sorted(c, reverse=True); return sum(1 for i, v in enumerate(c) if v >= i + 1)
def g_index(c):
    c = sorted(c, reverse=True); cs = np.cumsum(c); g = 0
    for i in range(len(c)):
        if cs[i] >= (i + 1) ** 2: g = i + 1
    return g
for k in range(20):
    c = list(np.round(rng.lognormal(rng.uniform(0, 3), rng.uniform(.5, 2), int(rng.integers(1, 300)))))
    cid = f'h{k}'; cases.append(dict(id=cid, kind='h', x=L(c))); add(cid, 'h-index', 'h', h_index(c), 0); add(cid, 'g-index', 'g', g_index(c), 0)
for k in range(15):
    m = int(rng.integers(3, 120)); n = np.maximum(1, np.round(rng.pareto(rng.uniform(.6, 1.6), m) * 3)).astype(int)
    names = [f'J{i:03d}' for i in range(m)]; cid = f'brad{k}'; cases.append(dict(id=cid, kind='brad', items=[dict(name=a, n=int(b)) for a, b in zip(names, n)]))
    order = sorted(zip(names, n), key=lambda t: (-t[1], t[0])); N = n.sum(); cum = 0; z = []
    for a, b in order: z.append(1 if cum < N / 3 else 2 if cum < 2 * N / 3 else 3); cum += b
    zs = [z.count(i) for i in (1, 2, 3)]
    for i in range(3): add(cid, f'zone {i+1} sources', f'zones.{i}.sources', zs[i], 0)
    if zs[0] and zs[1]: add(cid, 'k1', 'k1', zs[1] / zs[0], 1e-12)
    if zs[1] and zs[2]: add(cid, 'k2', 'k2', zs[2] / zs[1], 1e-12)
for k in range(20):
    A = int(rng.integers(30, 2000)); ex = rng.uniform(1.6, 3.2); xs = np.arange(1, 60)
    pr = xs ** -ex; pr /= pr.sum(); prod = rng.choice(xs, size=A, p=pr)
    cid = f'lotka{k}'; cases.append(dict(id=cid, kind='lotka', prod=[int(v) for v in prod]))
    vals, cnt = np.unique(prod, return_counts=True)
    if len(vals) < 3: continue
    X, Y = np.log10(vals), np.log10(cnt); M = len(vals)
    nn = -(M * (X * Y).sum() - X.sum() * Y.sum()) / (M * (X * X).sum() - X.sum() ** 2)
    add(cid, 'Lotka n', 'n', nn, 1e-10)
    if nn > 1:
        P = 20; C = 1 / (sum(1 / x ** nn for x in range(1, P)) + 1 / ((nn - 1) * P ** (nn - 1)) + 1 / (2 * P ** nn) + nn / (24 * (P - 1) ** (nn + 1)))
        add(cid, 'Lotka C', 'C', C, 1e-10)
        obs = np.array([np.sum(prod == x) for x in range(1, vals.max() + 1)]) / A
        exp = np.array([C / x ** nn for x in range(1, vals.max() + 1)])
        add(cid, 'K-S D', 'D', np.max(np.abs(np.cumsum(obs) - np.cumsum(exp))), 1e-10)
    add(cid, 'critical value', 'crit01', 1.63 / np.sqrt(A), 1e-12)
for k in range(15):
    t = np.maximum(1, rng.poisson(rng.uniform(.5, 5), int(rng.integers(2, 500)))).astype(int)
    cid = f'collab{k}'; cases.append(dict(id=cid, kind='collab', teams=[int(v) for v in t])); N = len(t)
    CC = 1 - np.sum(1 / t) / N
    add(cid, 'CI', 'CI', t.mean(), 1e-12); add(cid, 'DC', 'DC', np.mean(t > 1), 1e-12); add(cid, 'CC', 'CC', CC, 1e-12); add(cid, 'MCC', 'MCC', N / (N - 1) * CC, 1e-12)

import scipy, statsmodels
json.dump(dict(generated_with=dict(numpy=np.__version__, scipy=scipy.__version__, statsmodels=statsmodels.__version__), cases=cases, checks=checks), open(os.path.join(FX, 'lab_reference.json'), 'w'))
print(len(cases), 'cases', len(checks), 'checks')
