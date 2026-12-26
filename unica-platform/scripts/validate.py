"""Recalculates the main figures from the raw prices, with NumPy, SciPy and scikit-learn instead of the site's code.

    pip install numpy scipy scikit-learn
    npm run validate

Writes tests/validation.json, which `npm test` compares with the TypeScript engine. Wherever a second formula exists it
is used here: numerical derivatives, explicit inverses, integrals, a different solver. The portfolio is typed in again
from the report, so a slip in src/data would show up as a difference.
"""
import datetime as dt, json, math, pathlib
import numpy as np
from scipy import integrate, optimize, stats
from sklearn.covariance import LedoitWolf

ROOT = pathlib.Path(__file__).resolve().parent.parent
E, B, C = 'Equity', 'Bond', 'Commodity'
#        id               weight pillar       class dollar group
BOOK = [('unicredit',      6,   'real',      E, 0, 'fin'), ('allianz',   6,   'real',      E, 0, 'fin'), ('enel',        6,   'real', E, 0, ''),
        ('siemens-energy', 3.5, 'real',      E, 0, ''),    ('leonardo',  3.5, 'real',      E, 0, ''),    ('schneider',   3,   'real', E, 0, ''),
        ('rheinmetall',    1,   'real',      E, 0, ''),    ('gold',      8,   'defensive', C, 0, 'gold'), ('berkshire',  4,   'defensive', E, 1, ''),
        ('totalenergies',  4,   'defensive', E, 0, 'oil'), ('exxonmobil', 2.5, 'defensive', E, 1, 'oil'), ('eli-lilly',  2,   'defensive', E, 1, ''),
        ('silver',         2,   'defensive', C, 1, ''),    ('copper',    2,   'defensive', C, 1, 'copper'), ('alphabet', 6,   'ai', E, 1, ''),
        ('microsoft',      4.5, 'ai',        E, 1, ''),    ('tsmc',      3.5, 'ai',        E, 1, ''),    ('asml',        2.5, 'ai', E, 0, ''),
        ('thales',         6,   'pqs',       E, 0, ''),    ('crowdstrike', 3, 'pqs',       E, 1, ''),    ('palo-alto',   3,   'pqs', E, 1, ''),
        ('cloudflare',     3,   'pqs',       E, 1, ''),    ('eur-govt-1-3', 7, 'income',   B, 0, 'govt'), ('eur-ilb',    8,   'income', B, 0, 'linkers')]
#         view      basket                                   against shares  return confidence
VIEWS = [('govt',    lambda x: x[5] == 'govt',    False, .026, .90), ('linkers', lambda x: x[5] == 'linkers', False, .035, .55),
         ('gold',    lambda x: x[5] == 'gold',    False, .10,  .45), ('copper',  lambda x: x[5] == 'copper',  False, .05,  .40),
         ('ai',      lambda x: x[2] == 'ai',      False, .10,  .45), ('pqs',     lambda x: x[2] == 'pqs',     True,  .04,  .50),
         ('energy',  lambda x: x[5] == 'oil',     True, -.04,  .45), ('fin',     lambda x: x[5] == 'fin',     True,  .02,  .40)]
CRISES = {'covid': ('2020-01-31', '2020-05-29'), 'rates': ('2021-12-31', '2022-12-30'), 'banks': ('2023-01-27', '2023-05-26'), 'tariffs': ('2025-01-31', '2025-06-27'), 'aicorr': ('2026-10-02', '2026-12-18')}
RF, RF_PAST, TARGET, TAU, COST, YEAR = .025, .015, .083, .05, .001, 52

ids = [x[0] for x in BOOK]; w = np.array([x[1] for x in BOOK]) / 100; N = len(ids)
assert abs(w.sum() - 1) < 1e-12
market = json.loads((ROOT / 'src/data/market.json').read_text()); days = market['dates']
P = np.array([[np.nan if v is None else v for v in market['series'][i]] for i in ids + ['benchmark']])
full = ~np.isnan(P).any(axis=0); dates = np.array(days)[full]; X = P[:, full]
assert np.all(np.diff([dt.date.fromisoformat(d).toordinal() for d in dates]) == 7), 'weeks are not consecutive'
R = X[:, 1:] / X[:, :-1] - 1; bench, R = R[-1], R[:-1]; T = R.shape[1]
out = {'asOf': market['asOf'], 'ids': ids, 'weeks': T}

# Covariance: half Ledoit-Wolf on standardised returns, half exponentially weighted.
S = np.cov(R); sd = np.sqrt(np.diag(S)); lw = LedoitWolf().fit(((R - R.mean(1, keepdims=True)) / sd[:, None]).T)
c = lw.covariance_; d = np.sqrt(np.diag(c)); LW = c / np.outer(d, d) * np.outer(sd, sd)
decay = .97 ** np.arange(T - 1, -1, -1); decay /= decay.sum(); D = R - R.mean(1, keepdims=True)
cov = YEAR * (LW + (D * decay) @ D.T) / 2; vols = np.sqrt(np.diag(cov)); corr = cov / np.outer(vols, vols)
out['covariance'] = {'shrinkage': lw.shrinkage_, 'vols': vols.tolist(), 'firstRow': cov[0].tolist(), 'minEigen': float(np.linalg.eigvalsh(corr)[0]), 'meanCorr': float(corr[np.triu_indices(N, 1)].mean())}

# Portfolio: the marginal contribution is the slope of the volatility, measured by moving each weight.
sig = lambda x: math.sqrt(x @ cov @ x); vol = sig(w); mu = RF + (TARGET - RF) * cov @ w / vol**2; h = 1e-6
marg = np.array([(sig(w + h * e) - sig(w - h * e)) / (2 * h) for e in np.eye(N)])
out['portfolio'] = {'ret': float(w @ mu), 'vol': vol, 'marginal': marg.tolist(), 'share': (w * marg / vol).tolist(), 'sharpe': (TARGET - RF) / vol, 'effective': float(1 / (w**2).sum()), 'sumOfRisks': float(w @ vols)}

# VaR and CVaR by integrating the tail.
def tail(m, s, conf, kind):
    f, q, k = (stats.norm.pdf, stats.norm.ppf(1 - conf), 1) if kind == 'normal' else (lambda x: stats.t.pdf(x, 5), stats.t.ppf(1 - conf, 5), math.sqrt(3 / 5))
    es = integrate.quad(lambda x: x * f(x), -np.inf, q)[0] / (1 - conf)
    return {'var': max(0, -(m + s * k * q)), 'cvar': max(0, -(m + s * k * es))}
out['parametric'] = [{'tail': k, 'conf': int(cf * 100), 'years': 1 / 52, **tail(TARGET / 52, vol / math.sqrt(52), cf, k)} for k in ('normal', 't5') for cf in (.95, .99)]

# A year of independent weeks, compounded: characteristic function of the weekly logarithm by quadrature, then Gil-Pelaez.
# The site convolves the weeks with a Fourier transform on a grid instead.
def year_cdf(m, s, kind, weeks=52):
    wm, ws = (1 + m) ** (1 / 52) - 1, s / math.sqrt(52); law = stats.norm() if kind == 'normal' else stats.t(5, scale=math.sqrt(3 / 5))
    u = np.linspace(-1.2, 1.2, 60001); du = u[1] - u[0]; f = law.pdf((np.exp(u) - 1 - wm) / ws) * np.exp(u) / ws * du; f /= f.sum()
    t = np.arange(.05, 160, .1); phi = np.array([(f * np.exp(1j * x * u)).sum() for x in t]) ** weeks
    return lambda x: .5 - (np.exp(-1j * np.outer(np.atleast_1d(x), t)) * phi / t).imag.sum(1) * .1 / math.pi
def year_loss(F, cf):
    a = 1 - cf; q = math.exp(optimize.brentq(lambda x: F(x)[0] - a, -1.5, .1, xtol=1e-12)) - 1; r = np.linspace(-.9, q, 4001)
    return {'var': -q, 'cvar': -(q - np.trapezoid(F(np.log1p(r)), r) / a)}
YEARS = {k: year_cdf(TARGET, vol, k) for k in ('normal', 't5')}; ANNUAL = (1 + TARGET) * math.sqrt((1 + vol ** 2 / 52 / (1 + TARGET) ** (2 / 52)) ** 52 - 1); crisis = lambda r: stats.t.cdf((r - TARGET) / (ANNUAL * math.sqrt(3 / 5)), 5)
# A single Student-t would allow losing more than everything: a portfolio without debt stops at -100%.
def floored(cf): q = TARGET + ANNUAL * math.sqrt(3 / 5) * stats.t.ppf(1 - cf, 5); return {'var': -q, 'cvar': -(q - integrate.quad(crisis, -1, q)[0] / (1 - cf))}
out['yearly'] = [{'tail': k, 'conf': int(cf * 100), **(year_loss(YEARS[k], cf) if k in YEARS else floored(cf))} for k in ('normal', 't5', 'crisis') for cf in (.95, .99)]
out['rare'] = [{'tail': k, 'loss': l, 'prob': float(YEARS[k](math.log(1 - l))[0]) if k in YEARS else float(crisis(-l))} for k in ('normal', 't5', 'crisis') for l in (.1, .2, .3, .4)]

# History.
def replayed(every, cost):
    hold, path = w.copy(), [1.0]
    for k in range(T):
        hold = hold * (1 + R[:, k]); v = hold.sum()
        if every and (k + 1) % every == 0: v -= np.abs(hold - w * v).sum() * cost; hold = w * v
        path.append(v)
    return np.array(path)
def describe(path):
    r = path[1:] / path[:-1] - 1; s = r.std(ddof=1) * math.sqrt(YEAR); down = math.sqrt(np.mean(np.minimum(0, r - RF_PAST / YEAR) ** 2) * YEAR); extra = r.mean() * YEAR - RF_PAST
    q = {n: float(np.quantile(r, 1 - n / 100)) for n in (95, 99)}
    return {'end': float(path[-1]), 'annual': float(path[-1] ** (YEAR / T) - 1), 'vol': float(s), 'sharpe': float(extra / s), 'sortino': float(extra / down), 'maxDD': float((path / np.maximum.accumulate(path) - 1).min()), **{f'var{n}': -q[n] for n in q}, **{f'cvar{n}': float(-r[r <= q[n]].mean()) for n in q}}
def falls(path):
    found, k = [], 0
    while k < len(path) - 1:
        back = next((j for j in range(k + 1, len(path)) if path[j] >= path[k]), None)
        if back != k + 1:
            low = k + int(np.argmin(path[k:back])); found.append({'from': str(dates[k]), 'low': str(dates[low]), 'to': None if back is None else str(dates[back]), 'depth': float(path[low] / path[k] - 1)})
        if back is None: break
        k = back
    return sorted(found, key=lambda x: x['depth'])[:5]
path = replayed(13, COST); r = path[1:] / path[:-1] - 1; line = stats.linregress(bench, r); gap = r - bench; te = gap.std(ddof=1) * math.sqrt(YEAR)
out['history'] = {**describe(path), 'beta': line.slope, 'correlation': line.rvalue, 'trackingError': te, 'information': gap.mean() * YEAR / te, 'episodes': falls(path)}
out['world'] = describe(np.concatenate([[1], np.cumprod(1 + bench)]))
out['betas'] = [stats.linregress(bench, x).slope for x in R]

# Black-Litterman in precision form, with every inverse written out; weights from SciPy's SLSQP.
shares = np.array([x[1] if x[3] == E else 0 for x in BOOK]); shares = shares / shares.sum()
def row(f, relative): a = np.array([x[1] if f(x) else 0 for x in BOOK]); return a / a.sum() - (shares if relative else 0)
V = np.array([row(f, rel) for _, f, rel, _, _ in VIEWS]); q = np.array([x[3] for x in VIEWS]); conf = np.array([x[4] for x in VIEWS]); spread = np.einsum('ij,jk,ik->i', V, cov, V)
def blend(prior, q, conf, tau):
    on = conf > 0; W = np.linalg.inv(np.diag((1 - conf[on]) / conf[on] * TAU * spread[on])); A = np.linalg.inv(tau * cov); M = np.linalg.inv(A + V[on].T @ W @ V[on])
    return M @ (A @ prior + V[on].T @ W @ q[on]), M
A = np.linalg.inv(TAU * cov); W = np.linalg.inv(np.diag((1 - conf) / conf * TAU * spread)); M = np.linalg.inv(A + V.T @ W @ V)
prior = np.linalg.solve(M @ A, mu - M @ V.T @ W @ q); lam = (TARGET - RF) / vol**2
q2, conf2 = q.copy(), conf.copy(); q2[2], conf2[2], conf2[5] = .20, .80, 0  # gold at 20% with 80% confidence, no post-quantum view
post2, M2 = blend(prior, q2, conf2, .1)
def best(m, cv):
    rules = [{'type': 'eq', 'fun': lambda x: x.sum() - 1, 'jac': lambda x: np.ones(N)}]
    def band(mask, lo, hi): a = np.array(mask, float); rules.extend([{'type': 'ineq', 'fun': lambda x: a @ x - lo, 'jac': lambda x: a}, {'type': 'ineq', 'fun': lambda x: hi - a @ x, 'jac': lambda x: -a}])
    for k, lo, hi in ((E, .65, .75), (B, .10, .15), (C, .06, .12)): band([x[3] == k for x in BOOK], lo, hi)
    for k in ('ai', 'pqs'): band([x[2] == k for x in BOOK], 0, .18)
    return optimize.minimize(lambda x: lam / 2 * x @ cv @ x - m @ x, w, jac=lambda x: lam * cv @ x - m, bounds=[(0, .06 if x[3] == E else 1) for x in BOOK], constraints=rules, method='SLSQP', options={'maxiter': 800, 'ftol': 1e-15}).x
out['blackLitterman'] = {'prior': prior.tolist(), 'published': blend(prior, q, conf, TAU)[0].tolist(), 'aversion': lam, 'changed': post2.tolist(), 'changedWeights': best(post2, cov).tolist(), 'uncertainVol': math.sqrt(w @ (cov + M) @ w), 'uncertainFirstRow': (cov + M2)[0].tolist(), 'uncertainWeights': best(post2, cov + M2).tolist()}

# Real crises, by trying every pair of weeks.
out['crises'] = {}
for name, (a, z) in CRISES.items():
    k = [i for i, x in enumerate(days) if a <= x <= z]; world = P[-1]
    fall, i, j = min((world[j] / world[i] - 1, i, j) for i in k for j in k if j > i)
    listed = ~np.isnan(P[:N, i]); v0 = np.where(listed, w, 0); v0 = v0 / v0.sum(); stop = min(len(days) - 1, j + 26); g = lambda a, b: np.where(listed, P[:N, b] / np.where(listed, P[:N, a], 1), 1)
    val = v0 * g(i, j); loss = val.sum(); traded = np.abs(val - v0 * loss).sum() / loss
    own = min((((v0b := np.where(ok, w, 0) / w[ok].sum()) * np.where(ok, P[:N, b] / np.where(ok, P[:N, a_], 1), 0)).sum() - 1, days[a_], days[b]) for a_ in k for b in k if b > a_ for ok in [~np.isnan(P[:N, a_])])
    out['crises'][name] = {'ownLoss': float(own[0]), 'ownStart': own[1], 'ownEnd': own[2], 'start': days[i], 'end': days[j], 'bench': fall, 'loss': loss - 1, 'hold': float((v0 * g(i, stop)).sum() - 1), 'rebalanced': float(loss * (1 - traded * COST) * (v0 * g(j, stop)).sum() - 1), 'traded': traded}

# Correlations in calm and turbulent weeks, and what they would be if only the size of the market's moves had changed.
past = np.array([bench[t - 13:t].std(ddof=1) if t >= 13 else np.nan for t in range(T)]); known = np.sort(past[13:]); cut = known[int(.75 * (len(known) - 1))]
sx = np.array([np.cov(x, bench)[0, 1] for x in R]); vb = bench.var(ddof=1); up = np.triu_indices(N, 1); out['regimes'] = {}
for name, mask in (('calm', past <= cut), ('turbulent', past > cut)):
    k = bench[mask].var(ddof=1) / vb; same = S - (1 - k) * np.outer(sx, sx) / vb; e = np.sqrt(np.diag(same))
    out['regimes'][name] = {'weeks': int(mask.sum()), 'mean': float(np.corrcoef(R[:, mask])[up].mean()), 'unchanged': float((same / np.outer(e, e))[up].mean())}

# Shape of the weekly returns, and a year with a put on the portfolio.
wk = w @ R; out['shape'] = {'skew': float(stats.skew((wk - wk.mean()) / 1)), 'excess': float(stats.kurtosis(wk)), 'worst': float(wk.min())}
# All the weeks on file: before its listing the late holding is left out and the others are scaled up.
Rl = P[:, 1:] / P[:, :-1] - 1; ok = ~np.isnan(Rl[:N]); from_ = int(np.argmax(ok.sum(0) >= N - 1)); lw_ = np.nansum(np.where(ok, w[:, None] * Rl[:N], 0), 0) / (ok * w[:, None]).sum(0); lw_ = lw_[from_:]
out['long'] = {'skew': float(stats.skew(lw_, bias=True) * ((len(lw_) - 1) / len(lw_)) ** 1.5), 'weeks': len(lw_), 'start': days[from_], 'worst': float(lw_.min()), 'excess': float((stats.kurtosis(lw_) + 3) * ((len(lw_) - 1) / len(lw_)) ** 2 - 3)}
n = T / (T - 1); out['shape']['skew'] /= n**1.5; out['shape']['excess'] = (out['shape']['excess'] + 3) / n**2 - 3  # the site standardises with the n − 1 deviation
def put(K, v): return integrate.quad(lambda z: max(0, K - math.exp(RF - v * v / 2 + v * z)) * stats.norm.pdf(z), -12, 12, points=[(math.log(K) - RF + v * v / 2) / v], limit=400)[0] * math.exp(-RF)
out['put'] = [{'strike': K, 'vol': v, 'price': put(K, v)} for K, v in ((.8, .22), (1, .3), (.6, .5), (.95, .1))]
lx = np.linspace(-1.5, 1.5, 6001); grid = np.expm1(np.interp((np.arange(400000) + .5) / 400000, np.maximum.accumulate(YEARS['t5'](lx)), lx)); out['hedged'] = []
for cover, K, v in ((0, .8, .22), (1, .8, .22), (2, .9, .3), (3, .7, .3)):
    y = np.sort((1 - cover * put(K, v)) * (1 + grid) + cover * np.maximum(0, K - 1 - grid) - 1); out['hedged'].append({'cover': cover, 'strike': K, 'vol': v, 'mean': float(y.mean()), 'cvar95': float(y[:20000].mean()), 'cvar99': float(y[:4000].mean())})
# Expected value of the simulation without costs: quarters are independent, so it has a closed form.
out['simulatedMean'] = {str(y): float((w @ (1 + mu) ** .25) ** (4 * y)) for y in (1, 3)}

target = ROOT / 'tests/validation.json'; target.write_text(json.dumps(out, indent=1, default=float) + '\n')
print(f'{target.relative_to(ROOT)}: {T} weeks to {out["asOf"]}, volatility {vol:.4%}, realised Sharpe {out["history"]["sharpe"]:.3f}')
