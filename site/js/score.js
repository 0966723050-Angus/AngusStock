/* 技術分析綜合評分(+10~-10):11 項指標各依多空定義給原始分數,再以回測(隔日、單調校準)的分數表換算,依權重加總。
 * 回測:Stock/backtest/backtest.py H=1,全樣本擬合;權重為「最佳權重與等權各半」。
 * 指標參數固定(不受圖上 ⚙ 設定影響):MACD 19/39/9、KD 9/3/3、J 同 KD、RSI 9/14(30/70)、乖離率 MA10 ±7%。 */
(function (root) {
  "use strict";
  const sma = (a, n) => { const o = Array(a.length).fill(null); let s = 0; a.forEach((x, i) => { s += x; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; }); return o; };
  const ema = (a, n) => { const k = 2 / (n + 1), o = []; a.forEach((x, i) => o.push(i ? o[i - 1] + k * (x - o[i - 1]) : x)); return o; };
  function kd(h, l, c, n) {
    let K = 50, D = 50; const k = [], d = [];
    for (let i = 0; i < c.length; i++) {
      if (i >= n - 1) {
        const hh = Math.max(...h.slice(i - n + 1, i + 1)), ll = Math.min(...l.slice(i - n + 1, i + 1));
        const rsv = hh > ll ? ((c[i] - ll) / (hh - ll)) * 100 : 50;
        K = (K * 2) / 3 + rsv / 3; D = (D * 2) / 3 + K / 3;
      }
      k.push(K); d.push(D);
    }
    return { k, d };
  }
  function rsi(c, n) {
    const o = Array(c.length).fill(null); let g = 0, ls = 0;
    for (let i = 1; i < c.length; i++) {
      const ch = c[i] - c[i - 1], u = Math.max(ch, 0), dn = Math.max(-ch, 0);
      if (i <= n) { g += u / n; ls += dn / n; } else { g = (g * (n - 1) + u) / n; ls = (ls * (n - 1) + dn) / n; }
      if (i >= n) o[i] = g + ls ? (100 * g) / (g + ls) : 50;
    }
    return o;
  }
  function sarUp(h, l, c) {
    const n = c.length, up = Array(n).fill(null), step = 0.02, mx = 0.2;
    let isUp = c[1] >= c[0], af = step, ep = isUp ? Math.max(h[0], h[1]) : Math.min(l[0], l[1]);
    let s = isUp ? Math.min(l[0], l[1]) : Math.max(h[0], h[1]);
    for (let i = 2; i < n; i++) {
      s = s + af * (ep - s);
      if (isUp) {
        s = Math.min(s, l[i - 1], l[i - 2]);
        if (l[i] < s) { isUp = false; s = ep; ep = l[i]; af = step; } else if (h[i] > ep) { ep = h[i]; af = Math.min(af + step, mx); }
      } else {
        s = Math.max(s, h[i - 1], h[i - 2]);
        if (h[i] > s) { isUp = true; s = ep; ep = h[i]; af = step; } else if (l[i] < ep) { ep = l[i]; af = Math.min(af + step, mx); }
      }
      up[i] = isUp;
    }
    return up;
  }

  // 原始分數 -> 校準分數(隔日、單調校準);權重 = 最佳權重與等權各半
  const NAMES = ["MA排列", "布林", "SAR", "MACD", "KD", "J", "RSI", "乖離率", "成交量", "DMA/AMA", "E-Ray"];
  const WEIGHT = [0.74, 1.46, 0.5, 0.98, 0.5, 1.93, 1.46, 1.93, 0.5, 0.5, 0.5];
  const CAL = [
    { "-10": -7.2, "-6": -2.8, "-3": -2.8, "0": -2.8, "3": 0.9, "6": 0.9, "10": 10 },
    { "-10": -1.6, "-6": -1.3, "-3": -1.3, "0": -1.2, "3": -1.3, "6": 0.7, "10": 10 },
    { "-10": -4.5, "-6": -1.5, "-3": -1.6, "3": 1.1, "6": 1.1, "10": 10 },
    { "-10": -3.4, "-6": -3.5, "-3": -1.2, "3": -1.2, "6": -1.2, "10": 10 },
    { "-10": -6.2, "-6": -4.3, "-3": -4.6, "0": -4.5, "3": 7.1, "6": 10, "10": 6.8 },
    { "-10": -10, "-6": -4.6, "-3": -3, "0": 2.9, "3": 3, "6": 2.5, "10": 2.6 },
    { "-10": -10, "-6": -4.5, "-3": 0.3, "0": 0.3, "3": 0.2, "6": 5, "10": 4.2 },
    { "-10": 10, "-6": 0.7, "-3": -1.8, "0": -1.8, "3": -1.8, "6": -1.8, "10": -1.7 }, // 乖離率:過熱反而偏多(回測結果,與原定義相反)
    { "-10": -5.4, "-6": -2.7, "-3": -2.8, "0": -2.4, "3": 1.2, "6": 2.3, "10": 10 },
    { "-10": -2.4, "-6": -2.4, "-3": -2.5, "0": -1.5, "3": -2.5, "6": -2.4, "10": 10 },
    { "-10": -5.8, "-6": -5.4, "-3": -5.0, "0": -5.7, "3": -5.2, "6": 1.2, "10": 10 },
  ];
  const MIN_BARS = 61; // 與回測相同:第 60 根(含)之後才計分

  // 回傳最後一根的各指標原始分數;資料不足回傳 null
  function states(h, l, c, v) {
    const n = c.length, i = n - 1;
    if (n < MIN_BARS) return null;
    const out = [];
    // 1 MA 排列
    { const ms = [5, 10, 20, 50].map((k) => sma(c, k)), m = ms.map((x) => x[i]), p = ms.map((x) => x[i - 1]);
      const up = m.map((x, k) => x > p[k]), dn = m.map((x, k) => x < p[k]);
      const bull = m[0] > m[1] && m[1] > m[2] && m[2] > m[3], bear = m[0] < m[1] && m[1] < m[2] && m[2] < m[3];
      const gx = m[0] > m[2] && p[0] <= p[2], dx = m[0] < m[2] && p[0] >= p[2];
      out.push(bull && up.every(Boolean) ? 10 : bear && dn.every(Boolean) ? -10 : bull || gx ? 6 : bear || dx ? -6
        : (Math.max(...m) - Math.min(...m)) / (m.reduce((a, b) => a + b, 0) / 4) < 0.01 ? 0
        : c[i] > m[2] && up[2] ? 3 : c[i] < m[2] && dn[2] ? -3 : 0); }
    // 2 布林
    { const mid = sma(c, 20), m = mid[i], w = c.slice(i - 19, i + 1), sd = Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / 20);
      if (sd === 0) out.push(0);
      else { const up = m + 2 * sd, lo = m - 2 * sd, pb = (c[i] - lo) / (up - lo), mu = m > mid[i - 1], md = m < mid[i - 1];
        out.push(c[i] > up ? (mu ? 10 : 6) : c[i] < lo ? (md ? -10 : -6) : Math.abs(pb - 0.5) < 0.05 ? 0 : pb >= 0.8 ? 6 : pb > 0.5 ? 3 : pb >= 0.2 ? -3 : -6); } }
    // 3 SAR(翻向當日 ±10、1~5 根 ±6、之後 ±3)
    { const up = sarUp(h, l, c); let run = 0;
      for (let k = 3; k <= i; k++) run = up[k] !== up[k - 1] ? 1 : run + 1;
      const sg = up[i] ? 1 : -1; out.push(up[i] !== up[i - 1] ? 10 * sg : run <= 5 ? 6 * sg : 3 * sg); }
    // 4 MACD 19/39/9
    { const e1 = ema(c, 19), e2 = ema(c, 39), dif = e1.map((x, k) => x - e2[k]), sg = ema(dif, 9), hs = dif[i] - sg[i], hp = dif[i - 1] - sg[i - 1];
      out.push(hs === 0 ? 0 : dif[i] > 0 && hs > 0 ? (hs > hp ? 10 : 6) : dif[i] < 0 && hs > 0 ? 3 : dif[i] > 0 && hs < 0 ? -3 : hs < hp ? -10 : -6); }
    // 5 KD、6 J(9 日)
    const { k, d } = kd(h, l, c, 9);
    { const gx = k[i] > d[i] && k[i - 1] <= d[i - 1], dx = k[i] < d[i] && k[i - 1] >= d[i - 1];
      out.push(gx ? (Math.max(k[i], d[i]) < 20 ? 10 : 6) : dx ? (Math.min(k[i], d[i]) > 80 ? -10 : -6) : Math.abs(k[i] - d[i]) < 2 ? 0
        : k[i] > d[i] && k[i] > k[i - 1] && d[i] > d[i - 1] ? 3 : k[i] < d[i] && k[i] < k[i - 1] && d[i] < d[i - 1] ? -3 : 0); }
    { const a = 3 * k[i - 1] - 2 * d[i - 1], b = 3 * k[i] - 2 * d[i];
      out.push(a < 0 && b >= 0 ? 10 : a > 100 && b <= 100 ? -10 : b < 0 && b > a ? 6 : b > 100 && b < a ? -6 : b >= 0 && b <= 100 && b > a ? 3 : b >= 0 && b <= 100 && b < a ? -3 : 0); }
    // 7 RSI 9/14
    { const r1 = rsi(c, 9), r2 = rsi(c, 14), a = r1[i - 1], b = r1[i];
      const gx = b > r2[i] && a <= r2[i - 1], dx = b < r2[i] && a >= r2[i - 1];
      out.push(a < 30 && b >= 30 ? 10 : a > 70 && b <= 70 ? -10 : gx && b >= 50 && b < 70 ? 6 : dx && b > 30 && b <= 50 ? -6 : Math.abs(b - r2[i]) < 1 ? 0
        : b > r2[i] && b >= 30 && b < 50 ? 3 : b < r2[i] && b >= 50 && b < 70 ? -3 : 0); }
    // 8 乖離率 MA10、範圍 ±7%
    { const x = ((c[i] - sma(c, 10)[i]) / sma(c, 10)[i]) * 100 / 7;
      out.push(x < -1 ? 10 : x < -0.5 ? 6 : x < -0.25 ? 3 : x <= 0.25 ? 0 : x <= 0.5 ? -3 : x <= 1 ? -6 : -10); }
    // 9 成交量
    { const vm = sma(v, 5)[i], ch = c[i] - c[i - 1];
      out.push(ch === 0 || !vm ? 0 : (ch > 0 ? 1 : -1) * (v[i] > 1.5 * vm ? 10 : v[i] > vm ? 6 : 3)); }
    // 10 DMA/AMA(SMA20 後移 5 根;AMA = 收盤 − DMA;AMA 5 日平均)
    { const m20 = sma(c, 20), ama = (j) => c[j] - m20[j - 5], a5 = (j) => [0, 1, 2, 3, 4].reduce((s, q) => s + ama(j - q), 0) / 5;
      const a = ama(i), b = a5(i), ru = a > ama(i - 1) && b > a5(i - 1), rd = a < ama(i - 1) && b < a5(i - 1);
      out.push(Math.abs(a) < 0.001 * c[i] ? 0 : a > 0 && a > b ? (ru ? 10 : 6) : a < 0 && a > b ? 3 : a > 0 && a < b ? -3 : a < 0 && a < b ? (rd ? -10 : -6) : 0); }
    // 11 E-Ray(EMA13,高低價與 EMA 的差)
    { const e = ema(c, 13), bu = h[i] - e[i], br = l[i] - e[i], bup = h[i - 1] - e[i - 1], brp = l[i - 1] - e[i - 1];
      const up = e[i] > e[i - 1] * 1.001, dn = e[i] < e[i - 1] * 0.999, flat = !up && !dn;
      out.push(bu > 0 && br > 0 && up ? 10 : bu < 0 && br < 0 && dn ? -10 : up && br < 0 && br > brp ? 6 : dn && bu > 0 && bu < bup ? -6
        : flat && bu > 0 && br < 0 && br > brp ? 3 : flat && bu > 0 && br < 0 && bu < bup ? -3 : 0); }
    return out;
  }

  // ---- 使用者設定(勾選使用的指標與權重):localStorage "angus.ta.score" = { on: {指標: bool}, w: {指標: 權重} }
  const KEY = "angus.ta.score";
  function loadCfg() {
    let v = {};
    try { v = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { /* ignore */ }
    return {
      on: NAMES.map((n) => !v.on || v.on[n] !== false),
      w: NAMES.map((n, i) => (v.w && Number.isFinite(+v.w[n]) && +v.w[n] >= 0 ? +v.w[n] : WEIGHT[i])),
    };
  }
  function saveCfg(cfg) {
    const v = { on: {}, w: {} };
    NAMES.forEach((n, i) => { v.on[n] = cfg.on[i]; v.w[n] = cfg.w[i]; });
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* ignore */ }
  }
  const label = (t) => (t == null ? "—" : t >= 6 ? "強多" : t >= 2 ? "偏多" : t > -2 ? "中性" : t > -6 ? "偏空" : "強空");

  // st: 11 項原始分數;回傳 { items: [{ name, state, score, w, on }], total }(未勾選或權重全為 0 時 total 為 null)
  function fromStates(st, cfg) {
    if (!st || st.length !== NAMES.length || st.some((x) => x == null || Number.isNaN(x))) return null;
    cfg = cfg || loadCfg();
    const items = st.map((s, q) => ({ name: NAMES[q], state: s, score: CAL[q][String(s)] ?? 0, w: cfg.w[q], on: cfg.on[q] }));
    const use = items.filter((x) => x.on), sw = use.reduce((a, x) => a + x.w, 0);
    return { items, total: sw > 0 ? use.reduce((a, x) => a + x.score * x.w, 0) / sw : null };
  }
  // rows: [日期, 開, 高, 低, 收, 量, ...];資料不足回傳 null
  function compute(rows, cfg) {
    return fromStates(states(rows.map((r) => r[2]), rows.map((r) => r[3]), rows.map((r) => r[4]), rows.map((r) => r[5] || 0)), cfg);
  }

  // 設定畫面:勾選指標、調整權重;儲存後呼叫 onSave
  function openSettings(onSave) {
    const cfg = loadCfg(), el = document.createElement("div");
    el.className = "sheet";
    el.innerHTML = `
      <header class="sheet-head">
        <button type="button" class="sheet-btn" data-act="cancel">取消</button>
        <h2>綜合評分設定</h2>
        <button type="button" class="sheet-btn strong" data-act="save">儲存</button>
      </header>
      <div class="sheet-body"><form class="lg-form ts-form" autocomplete="off">
        <p class="muted small">勾選要納入綜合評分的指標，並設定權重（0～10，可用小數）。總分 ＝ 各指標分數依權重加權平均，只計算有勾選的指標。</p>
        ${NAMES.map((n, i) => `<div class="ts-row"><label class="ts-on"><input type="checkbox" name="on${i}" ${cfg.on[i] ? "checked" : ""}> ${n}</label>
          <label class="ts-w">權重 <input name="w${i}" type="number" inputmode="decimal" step="0.1" min="0" max="10" value="${cfg.w[i]}"></label></div>`).join("")}
        <button type="button" class="btn-ghost" data-act="reset">恢復預設（回測建議權重、全部勾選）</button>
      </form></div>`;
    document.body.appendChild(el);
    document.body.classList.add("no-scroll");
    const close = () => { el.remove(); if (!document.querySelector(".sheet")) document.body.classList.remove("no-scroll"); };
    el.addEventListener("click", (ev) => {
      const a = ev.target.closest("[data-act]")?.dataset.act;
      if (a === "cancel") close();
      if (a === "reset") NAMES.forEach((n, i) => { el.querySelector(`[name=on${i}]`).checked = true; el.querySelector(`[name=w${i}]`).value = WEIGHT[i]; });
      if (a === "save") {
        const next = { on: [], w: [] };
        for (let i = 0; i < NAMES.length; i++) {
          const w = Number(el.querySelector(`[name=w${i}]`).value);
          if (!Number.isFinite(w) || w < 0 || w > 10) { App.toast(`「${NAMES[i]}」權重請輸入 0～10 的數字`); return; }
          next.on.push(el.querySelector(`[name=on${i}]`).checked); next.w.push(w);
        }
        if (!next.on.some((x, i) => x && next.w[i] > 0)) { App.toast("至少要勾選一項權重大於 0 的指標"); return; }
        saveCfg(next);
        close();
        if (onSave) onSave();
      }
    });
  }

  const api = { compute, fromStates, states, loadCfg, saveCfg, openSettings, label, NAMES, WEIGHT, CAL, MIN_BARS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TAScore = api;
})(typeof window !== "undefined" ? window : globalThis);
