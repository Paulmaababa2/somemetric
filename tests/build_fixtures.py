"""Builds the reference fixtures for tests/run_tests.js.
Reference values come from SciPy and statsmodels (statistics) and from independent
Python implementations (identifier check digits). Run: python tests/build_fixtures.py
Requires numpy, scipy, statsmodels, pandas."""
import json, os, string, numpy as np
from scipy import stats
import statsmodels.api as sm
from statsmodels.stats.outliers_influence import variance_inflation_factor as vif
HERE = os.path.dirname(os.path.abspath(__file__)); FX = os.path.join(HERE, 'fixtures')
rng = np.random.default_rng(20261222)
L = lambda a: [None if (v is None or (isinstance(v, float) and np.isnan(v))) else float(v) for v in a]
A = lambda a: np.array([np.nan if v is None else v for v in a], float)

# ---------- statistics cases ----------
base = json.load(open(os.path.join(FX, 'seed_cases.json')))  # cases built from real SoMeMetric author and journal exports
cases = list(base)
def lognorm(n, s=1.0): return np.round(rng.lognormal(1, s, n))
for k in range(30):                      # correlation
    n = int(rng.integers(8, 300)); x = lognorm(n); y = np.round(x * rng.lognormal(0, rng.uniform(.3, 1.5), n))
    if k % 3 == 0: x[rng.integers(0, n, n // 10)] = np.nan
    cases.append(dict(id=f'r_corr{k}', kind='corr', x=L(x), y=L(y)))
for k in range(25):                      # two groups
    n1, n2 = int(rng.integers(5, 150)), int(rng.integers(5, 150))
    cases.append(dict(id=f'r_two{k}', kind='two', a=L(lognorm(n1)), b=L(lognorm(n2) + rng.integers(0, 3))))
for k in range(20):                      # descriptives
    n = int(rng.integers(5, 500)); cases.append(dict(id=f'r_desc{k}', kind='desc', x=L(rng.gamma(rng.uniform(.5, 3), 4, n).round(2))))
for k in range(20):                      # k groups
    g = int(rng.integers(3, 6)); cases.append(dict(id=f'r_kw{k}', kind='kw', groups=[dict(name=string.ascii_uppercase[i], x=L(rng.poisson(rng.uniform(1, 8), int(rng.integers(6, 80))))) for i in range(g)]))
for k in range(25):                      # contingency tables
    r, c = (2, 2) if k < 12 else (int(rng.integers(2, 5)), int(rng.integers(2, 5)))
    t = rng.integers(1, 40, (r, c)); cases.append(dict(id=f'r_chi{k}', kind='chi', tab=t.tolist()))
for k in range(20):                      # regression
    n = int(rng.integers(30, 400)); p = int(rng.integers(1, 5)); X = rng.normal(size=(n, p)); X[:, 0] = X[:, 0] * 2 + 1
    y = 1 + X @ rng.normal(size=p) + rng.normal(scale=1 + abs(X[:, 0]), size=n)
    cases.append(dict(id=f'r_ols{k}', kind='ols', y=L(y), X=[L(rw) for rw in X], names=[f'x{i+1}' for i in range(p)]))

checks = []
def add(cid, q, path, v, tol=1e-6):
    if v is None or (isinstance(v, float) and np.isnan(v)): return
    checks.append(dict(case=cid, quantity=q, path=path, expected=float(v), tol=tol))
for c in cases:
    i = c['id']
    if c['kind'] == 'corr':
        x, y = A(c['x']), A(c['y']); m = ~np.isnan(x) & ~np.isnan(y)
        s = stats.spearmanr(x[m], y[m]); pr = stats.pearsonr(x[m], y[m]); ci = pr.confidence_interval()
        add(i, 'Spearman rho', 's.r', s.statistic); add(i, 'Spearman p', 's.p', s.pvalue, 1e-5)
        add(i, 'Pearson r', 'p.r', pr.statistic); add(i, 'Pearson p', 'p.p', pr.pvalue, 1e-5)
        add(i, 'Pearson CI low', 'p.ci_low', ci.low, 1e-5); add(i, 'Pearson CI high', 'p.ci_high', ci.high, 1e-5)
    elif c['kind'] == 'two':
        a, b = A(c['a']), A(c['b']); a = a[~np.isnan(a)]; b = b[~np.isnan(b)]
        u = stats.mannwhitneyu(a, b, alternative='two-sided', method='asymptotic', use_continuity=True)
        add(i, 'Mann-Whitney U', 'mw.U', u.statistic); add(i, 'Mann-Whitney p', 'mw.p', u.pvalue, 1e-5)
        if min(len(a), len(b)) > 1:
            t = stats.ttest_ind(a, b, equal_var=False); ci = t.confidence_interval()
            add(i, 'Welch t', 'w.t', t.statistic); add(i, 'Welch p', 'w.p', t.pvalue, 1e-5); add(i, 'Welch CI low', 'w.ci_low', ci.low, 1e-5); add(i, 'Welch CI high', 'w.ci_high', ci.high, 1e-5)
    elif c['kind'] == 'desc':
        x = A(c['x']); x = x[~np.isnan(x)]; ci = stats.t.interval(.95, len(x) - 1, loc=x.mean(), scale=stats.sem(x))
        for q, pth, v in [('mean', 'mean', x.mean()), ('SD', 'sd', x.std(ddof=1)), ('median', 'median', np.median(x)), ('Q1', 'q1', np.percentile(x, 25)), ('Q3', 'q3', np.percentile(x, 75)),
                          ('skewness G1', 'skewness', stats.skew(x, bias=False)), ('excess kurtosis G2', 'kurtosis', stats.kurtosis(x, bias=False))]: add(i, q, pth, v)
        add(i, 'mean 95% CI low', 'ci_low', ci[0], 1e-5); add(i, 'mean 95% CI high', 'ci_high', ci[1], 1e-5)
    elif c['kind'] == 'kw':
        gs = [A(g['x']) for g in c['groups']]; gs = [g[~np.isnan(g)] for g in gs]; gs = [g for g in gs if len(g)]
        if len(gs) >= 2 and len(np.unique(np.concatenate(gs))) > 1:
            k = stats.kruskal(*gs); add(i, 'Kruskal-Wallis H', 'H', k.statistic); add(i, 'Kruskal-Wallis p', 'p', k.pvalue, 1e-5)
    elif c['kind'] == 'chi':
        t = np.array(c['tab'])
        if t.shape[0] > 1 and t.shape[1] > 1:
            ch = stats.chi2_contingency(t, correction=False); add(i, 'chi-square', 'chi2', ch.statistic); add(i, 'chi-square p', 'p', ch.pvalue, 1e-5)
            add(i, "Cramer's V", 'cramer_v', stats.contingency.association(t, method='cramer'))
            if t.shape == (2, 2):
                y = stats.chi2_contingency(t, correction=True); f = stats.fisher_exact(t)
                add(i, 'chi-square Yates', 'chi2_yates', y.statistic); add(i, 'Fisher exact p', 'p_fisher', f.pvalue, 1e-5)
    elif c['kind'] == 'ols':
        y = A(c['y']); X = np.array([[np.nan if v is None else v for v in rw] for rw in c['X']]); m = ~np.isnan(y) & ~np.isnan(X).any(1)
        Xc = sm.add_constant(X[m]); f0 = sm.OLS(y[m], Xc).fit(); f3 = sm.OLS(y[m], Xc).fit(cov_type='HC3')
        add(i, 'R2', 'classic.R2', f0.rsquared); add(i, 'adj R2', 'classic.adjR2', f0.rsquared_adj); add(i, 'F', 'classic.F', f0.fvalue); add(i, 'F p', 'classic.pF', f0.f_pvalue, 1e-5)
        for j in range(len(f0.params)):
            add(i, f'b[{j}]', f'classic.coef.{j}.b', f0.params[j]); add(i, f'SE[{j}]', f'classic.coef.{j}.se', f0.bse[j]); add(i, f'p[{j}]', f'classic.coef.{j}.p', f0.pvalues[j], 1e-5)
            add(i, f'HC3 SE[{j}]', f'hc3.coef.{j}.se', f3.bse[j], 1e-5)
        if Xc.shape[1] > 2:
            for j in range(1, Xc.shape[1]): add(i, f'VIF[{j}]', f'classic.coef.{j}.vif', vif(Xc, j), 1e-5)
json.dump(dict(cases=cases, checks=checks), open(os.path.join(FX, 'stats_reference.json'), 'w'))

# ---------- identifiers (independent implementations) ----------
def orcid_cd(b15):
    t = 0
    for ch in b15: t = (t + int(ch)) * 2
    r = (12 - t % 11) % 11; return 'X' if r == 10 else str(r)
def issn_cd(b7):
    t = sum(int(ch) * (8 - k) for k, ch in enumerate(b7)); r = (11 - t % 11) % 11; return 'X' if r == 10 else str(r)
ids = []
for k in range(150):
    b = ''.join(str(d) for d in rng.integers(0, 10, 15)); good = b + orcid_cd(b); bad = b + ('0' if orcid_cd(b) != '0' else '1')
    f = lambda s: '-'.join(s[i:i + 4] for i in range(0, 16, 4))
    ids += [dict(kind='orcid', input=f(good), expected=True), dict(kind='orcid', input=f(bad), expected=False)]
for k in range(150):
    b = ''.join(str(d) for d in rng.integers(0, 10, 7)); good = b + issn_cd(b); bad = b + ('0' if issn_cd(b) != '0' else '1')
    ids += [dict(kind='issn', input=good[:4] + '-' + good[4:], expected=True), dict(kind='issn', input=bad[:4] + '-' + bad[4:], expected=False)]
json.dump(ids, open(os.path.join(FX, 'identifiers.json'), 'w'))
print('cases', len(cases), 'statistical checks', len(checks), 'identifier checks', len(ids))
