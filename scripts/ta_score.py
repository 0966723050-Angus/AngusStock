"""技術分析綜合評分:各指標「原始分數」(+10~-10,最後一根 K 棒)。
與 site/js/score.js 的 states() 完全相同的算法(兩邊需同步修改);分數校準表與權重只放在 score.js,資料庫只存原始分數。
指標參數固定:MACD 19/39/9、KD 9、J 同 KD、RSI 9/14(30/70)、乖離率 MA10 ±7%。"""
import math

MIN_BARS = 61
NAMES = ["MA排列", "布林", "SAR", "MACD", "KD", "J", "RSI", "乖離率", "成交量", "DMA/AMA", "E-Ray"]


def sma(a, n):
    out, s = [None] * len(a), 0.0
    for i, x in enumerate(a):
        s += x
        if i >= n:
            s -= a[i - n]
        if i >= n - 1:
            out[i] = s / n
    return out


def ema(a, n):
    k, out = 2 / (n + 1), []
    for i, x in enumerate(a):
        out.append(x if i == 0 else out[-1] + k * (x - out[-1]))
    return out


def kd(h, l, c, n):
    K = D = 50.0
    ks, ds = [], []
    for i in range(len(c)):
        if i >= n - 1:
            hh, ll = max(h[i - n + 1:i + 1]), min(l[i - n + 1:i + 1])
            rsv = (c[i] - ll) / (hh - ll) * 100 if hh > ll else 50.0
            K = K * 2 / 3 + rsv / 3
            D = D * 2 / 3 + K / 3
        ks.append(K); ds.append(D)
    return ks, ds


def rsi(c, n):
    out, g, ls = [None] * len(c), 0.0, 0.0
    for i in range(1, len(c)):
        ch = c[i] - c[i - 1]
        u, dn = max(ch, 0), max(-ch, 0)
        if i <= n:
            g += u / n; ls += dn / n
        else:
            g = (g * (n - 1) + u) / n; ls = (ls * (n - 1) + dn) / n
        if i >= n:
            out[i] = 100 * g / (g + ls) if g + ls else 50.0
    return out


def sar_up(h, l, c, step=0.02, mx=0.2):
    n = len(c)
    up = [None] * n
    is_up = c[1] >= c[0]
    af = step
    ep = max(h[0], h[1]) if is_up else min(l[0], l[1])
    s = min(l[0], l[1]) if is_up else max(h[0], h[1])
    for i in range(2, n):
        s = s + af * (ep - s)
        if is_up:
            s = min(s, l[i - 1], l[i - 2])
            if l[i] < s:
                is_up = False; s = ep; ep = l[i]; af = step
            elif h[i] > ep:
                ep = h[i]; af = min(af + step, mx)
        else:
            s = max(s, h[i - 1], h[i - 2])
            if h[i] > s:
                is_up = True; s = ep; ep = h[i]; af = step
            elif l[i] < ep:
                ep = l[i]; af = min(af + step, mx)
        up[i] = is_up
    return up


def states(h, l, c, v):
    """回傳 11 項原始分數(整數);資料不足 None"""
    n = len(c)
    if n < MIN_BARS:
        return None
    i = n - 1
    out = []
    # 1 MA 排列
    ms = [sma(c, k) for k in (5, 10, 20, 50)]
    m = [x[i] for x in ms]; p = [x[i - 1] for x in ms]
    up = [m[k] > p[k] for k in range(4)]; dn = [m[k] < p[k] for k in range(4)]
    bull = m[0] > m[1] > m[2] > m[3]; bear = m[0] < m[1] < m[2] < m[3]
    gx = m[0] > m[2] and p[0] <= p[2]; dx = m[0] < m[2] and p[0] >= p[2]
    if bull and all(up): sc = 10
    elif bear and all(dn): sc = -10
    elif bull or gx: sc = 6
    elif bear or dx: sc = -6
    elif (max(m) - min(m)) / (sum(m) / 4) < 0.01: sc = 0
    elif c[i] > m[2] and up[2]: sc = 3
    elif c[i] < m[2] and dn[2]: sc = -3
    else: sc = 0
    out.append(sc)
    # 2 布林
    mid = sma(c, 20); mm = mid[i]
    sd = math.sqrt(sum((x - mm) ** 2 for x in c[i - 19:i + 1]) / 20)
    if sd == 0:
        out.append(0)
    else:
        ub, lb = mm + 2 * sd, mm - 2 * sd; pb = (c[i] - lb) / (ub - lb); mu = mm > mid[i - 1]; md = mm < mid[i - 1]
        if c[i] > ub: sc = 10 if mu else 6
        elif c[i] < lb: sc = -10 if md else -6
        elif abs(pb - 0.5) < 0.05: sc = 0
        elif pb >= 0.8: sc = 6
        elif pb > 0.5: sc = 3
        elif pb >= 0.2: sc = -3
        else: sc = -6
        out.append(sc)
    # 3 SAR
    su = sar_up(h, l, c); run = 0
    for k in range(3, n):
        run = 1 if su[k] != su[k - 1] else run + 1
    sg = 1 if su[i] else -1
    out.append(10 * sg if su[i] != su[i - 1] else 6 * sg if run <= 5 else 3 * sg)
    # 4 MACD 19/39/9
    e1, e2 = ema(c, 19), ema(c, 39); dif = [a - b for a, b in zip(e1, e2)]; sig = ema(dif, 9)
    hs, hp = dif[i] - sig[i], dif[i - 1] - sig[i - 1]
    if hs == 0: sc = 0
    elif dif[i] > 0 and hs > 0: sc = 10 if hs > hp else 6
    elif dif[i] < 0 and hs > 0: sc = 3
    elif dif[i] > 0 and hs < 0: sc = -3
    else: sc = -10 if hs < hp else -6
    out.append(sc)
    # 5 KD、6 J(9 日)
    k, d = kd(h, l, c, 9)
    gx = k[i] > d[i] and k[i - 1] <= d[i - 1]; dx = k[i] < d[i] and k[i - 1] >= d[i - 1]
    if gx: sc = 10 if max(k[i], d[i]) < 20 else 6
    elif dx: sc = -10 if min(k[i], d[i]) > 80 else -6
    elif abs(k[i] - d[i]) < 2: sc = 0
    elif k[i] > d[i] and k[i] > k[i - 1] and d[i] > d[i - 1]: sc = 3
    elif k[i] < d[i] and k[i] < k[i - 1] and d[i] < d[i - 1]: sc = -3
    else: sc = 0
    out.append(sc)
    a, b = 3 * k[i - 1] - 2 * d[i - 1], 3 * k[i] - 2 * d[i]
    if a < 0 <= b: sc = 10
    elif a > 100 >= b: sc = -10
    elif b < 0 and b > a: sc = 6
    elif b > 100 and b < a: sc = -6
    elif 0 <= b <= 100 and b > a: sc = 3
    elif 0 <= b <= 100 and b < a: sc = -3
    else: sc = 0
    out.append(sc)
    # 7 RSI 9/14
    r1, r2 = rsi(c, 9), rsi(c, 14); a, b = r1[i - 1], r1[i]
    gx = b > r2[i] and a <= r2[i - 1]; dx = b < r2[i] and a >= r2[i - 1]
    if a < 30 <= b: sc = 10
    elif a > 70 >= b: sc = -10
    elif gx and 50 <= b < 70: sc = 6
    elif dx and 30 < b <= 50: sc = -6
    elif abs(b - r2[i]) < 1: sc = 0
    elif b > r2[i] and 30 <= b < 50: sc = 3
    elif b < r2[i] and 50 <= b < 70: sc = -3
    else: sc = 0
    out.append(sc)
    # 8 乖離率 MA10、±7%
    m10 = sma(c, 10)[i]; x = (c[i] - m10) / m10 * 100 / 7
    out.append(10 if x < -1 else 6 if x < -0.5 else 3 if x < -0.25 else 0 if x <= 0.25 else -3 if x <= 0.5 else -6 if x <= 1 else -10)
    # 9 成交量
    vm = sma(v, 5)[i]; ch = c[i] - c[i - 1]
    out.append(0 if ch == 0 or not vm else (1 if ch > 0 else -1) * (10 if v[i] > 1.5 * vm else 6 if v[i] > vm else 3))
    # 10 DMA/AMA
    m20 = sma(c, 20)
    ama = lambda j: c[j] - m20[j - 5]  # noqa: E731
    a5 = lambda j: sum(ama(j - q) for q in range(5)) / 5  # noqa: E731
    a, b = ama(i), a5(i); ru = a > ama(i - 1) and b > a5(i - 1); rd = a < ama(i - 1) and b < a5(i - 1)
    if abs(a) < 0.001 * c[i]: sc = 0
    elif a > 0 and a > b: sc = 10 if ru else 6
    elif a < 0 and a > b: sc = 3
    elif a > 0 and a < b: sc = -3
    elif a < 0 and a < b: sc = -10 if rd else -6
    else: sc = 0
    out.append(sc)
    # 11 E-Ray(EMA13)
    e = ema(c, 13); bu, br, bup, brp = h[i] - e[i], l[i] - e[i], h[i - 1] - e[i - 1], l[i - 1] - e[i - 1]
    upt, dnt = e[i] > e[i - 1] * 1.001, e[i] < e[i - 1] * 0.999; flat = not upt and not dnt
    if bu > 0 and br > 0 and upt: sc = 10
    elif bu < 0 and br < 0 and dnt: sc = -10
    elif upt and br < 0 and br > brp: sc = 6
    elif dnt and bu > 0 and bu < bup: sc = -6
    elif flat and bu > 0 and br < 0 and br > brp: sc = 3
    elif flat and bu > 0 and br < 0 and bu < bup: sc = -3
    else: sc = 0
    out.append(sc)
    return out
