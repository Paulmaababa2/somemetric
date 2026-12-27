"""Reference values for the 4.9.9 lab methods (SciPy / statsmodels / NumPy).
Run: OPENBLAS_NUM_THREADS=1 python3 tests/build_lab_fixtures2.py"""
import json, numpy as np
from scipy import stats
import statsmodels.api as sm
rng = np.random.default_rng(20261225)
out = {}
cases = {'normal_40': rng.normal(10, 2, 40), 'lognorm_120': rng.lognormal(1, 1, 120), 'small_5': np.array([2.1, 3.4, 1.9, 5.6, 4.0]),
         'small_9': rng.poisson(4, 9).astype(float) + rng.uniform(0, .1, 9), 'n3': np.array([1.0, 2.0, 4.0]), 'counts_300': rng.negative_binomial(2, .1, 300).astype(float)}
out['norm'] = []
for k, x in cases.items():
    w, p = stats.shapiro(x); d = {'name': k, 'x': x.tolist(), 'W': float(w), 'p': float(p)}
    if len(x) >= 8:
        zs, ps = stats.skewtest(x); zk, pk = stats.kurtosistest(x); K, pK = stats.normaltest(x)
        d.update(z_skew=float(zs), p_skew=float(ps), z_kurt=float(zk), p_kurt=float(pk), K2=float(K), pK=float(pK), skew=float(stats.skew(x)), kurt=float(stats.kurtosis(x)))
    out['norm'].append(d)
# partial correlation
n = 80; z1 = rng.normal(size=n); z2 = rng.normal(size=n); x = .6 * z1 + rng.normal(size=n); y = .5 * z1 - .3 * z2 + .3 * x + rng.normal(size=n)
out['pcor'] = []
for meth in ['pearson', 'spearman']:
    for Z in [[z1], [z1, z2]]:
        X_, Y_, ZZ = (x, y, Z) if meth == 'pearson' else (stats.rankdata(x), stats.rankdata(y), [stats.rankdata(v) for v in Z])
        m = sm.OLS(Y_, sm.add_constant(np.column_stack([X_] + ZZ))).fit(); t = m.tvalues[1]; df = m.df_resid
        out['pcor'].append({'method': meth, 'x': x.tolist(), 'y': y.tolist(), 'Z': [v.tolist() for v in Z], 'r': float(t / np.sqrt(t * t + df)), 'p': float(m.pvalues[1]), 'df': float(df)})
# logistic
n = 250; a = rng.normal(size=n); b = rng.poisson(3, n).astype(float); eta = -0.5 + 0.8 * a + 0.25 * b; yy = (rng.uniform(size=n) < 1 / (1 + np.exp(-eta))).astype(float)
m = sm.Logit(yy, sm.add_constant(np.column_stack([a, np.log1p(b)]))).fit(disp=0)
from sklearn.metrics import roc_auc_score
p = m.predict(); out['logit'] = {'y': yy.tolist(), 'X': np.column_stack([a, np.log1p(b)]).tolist(), 'b': m.params.tolist(), 'se': m.bse.tolist(), 'p': m.pvalues.tolist(), 'll': float(m.llf), 'll0': float(m.llnull), 'lr': float(m.llr), 'p_lr': float(m.llr_pvalue), 'mcfadden': float(m.prsquared), 'aic': float(m.aic), 'bic': float(m.bic), 'auc': float(roc_auc_score(yy, p)), 'ci': np.exp(m.conf_int()).tolist()}
# PCA
n = 150; f1 = rng.normal(size=n); f2 = rng.normal(size=n)
V = np.column_stack([f1 + .5 * rng.normal(size=n), f1 + .6 * rng.normal(size=n), f1 + .7 * rng.normal(size=n), f2 + .5 * rng.normal(size=n), f2 + .6 * rng.normal(size=n), .3 * f1 + f2 + .8 * rng.normal(size=n)])
R = np.corrcoef(V, rowvar=False); ev, vec = np.linalg.eigh(R); o = np.argsort(ev)[::-1]; ev = ev[o]; vec = vec[:, o]
mk = int((ev > 1).sum()); L = vec[:, :mk] * np.sqrt(ev[:mk])
def sf(L):
    L = L.copy()
    for c in range(L.shape[1]):
        if L[:, c].sum() < 0: L[:, c] *= -1
    return L
L = sf(L)
def varimax(x, eps=1e-5):
    p, nc = x.shape; sc = np.sqrt((x ** 2).sum(1)); x = x / sc[:, None]; T = np.eye(nc); d = 0
    for i in range(1000):
        z = x @ T; B = x.T @ (z ** 3 - z @ np.diag((z ** 2).sum(0)) / p); u, s, vt = np.linalg.svd(B); T = u @ vt; dp = d; d = s.sum()
        if d < dp * (1 + eps): break
    return (x @ T) * sc[:, None]
Lr = sf(varimax(L)); Ri = np.linalg.inv(R); A = -Ri / np.sqrt(np.outer(np.diag(Ri), np.diag(Ri))); np.fill_diagonal(A, 0); R0 = R.copy(); np.fill_diagonal(R0, 0)
kmo = (R0 ** 2).sum() / ((R0 ** 2).sum() + (A ** 2).sum()); kv = (R0 ** 2).sum(0) / ((R0 ** 2).sum(0) + (A ** 2).sum(0)); pp = V.shape[1]
chi = -(n - 1 - (2 * pp + 5) / 6) * np.log(np.linalg.det(R)); bdf = pp * (pp - 1) / 2
out['pca'] = {'cols': V.T.tolist(), 'eigen': ev.tolist(), 'm': mk, 'loadings': L.tolist(), 'rotated': Lr.tolist(), 'kmo': float(kmo), 'kmoVar': kv.tolist(), 'chi2': float(chi), 'df': bdf, 'p': float(stats.chi2.sf(chi, bdf))}
import scipy, statsmodels
out['versions'] = {'numpy': np.__version__, 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__}
json.dump(out, open('tests/fixtures/lab_reference2.json' if __import__('os').path.isdir('tests') else 'fixtures/lab_reference2.json', 'w'))
print('ok', out['versions'], out['pca']['m'])
