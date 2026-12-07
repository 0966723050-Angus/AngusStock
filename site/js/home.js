/* 首頁：大盤指數、三大法人買賣超統計、法人買賣超排行、融資融券統計 */
(function () {
  "use strict";

  const charts = [];
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const fmt = (v, d = 2) => (v == null || isNaN(v) ? "--" : Number(v).toLocaleString("zh-TW", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const sgn = (v, d = 2) => (v == null ? "--" : (v > 0 ? "+" : "") + fmt(v, d));
  const cls = (v) => (v > 0 ? "up" : v < 0 ? "down" : "");
  const md = (iso) => (iso ? `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}` : "");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function disposeCharts() {
    while (charts.length) charts.pop().dispose();
  }
  function mkChart(el) {
    const c = echarts.init(el, null, { renderer: "canvas" });
    charts.push(c);
    return c;
  }
  const baseText = () => ({ color: css("--muted"), fontSize: 11 });
  const tooltipStyle = () => ({
    backgroundColor: css("--surface"), borderColor: css("--border"),
    textStyle: { color: css("--text"), fontSize: 12 }, confine: true,
  });

  // ------------------------------------------------------------ 指數卡
  function indexCard(title, d) {
    if (!d) return `<article class="card"><div class="card-head"><h3>${title}</h3></div><div class="empty">尚無資料</div></article>`;
    const b = d.breadth || {};
    const chg = d.chg || [null, null];
    const rel = (a) => (a ? `<small class="${cls(a[0])}">${sgn(a[0])} / ${sgn(a[1])}%</small>` : "");
    return `
    <article class="card" data-card="${title}">
      <div class="card-head idx-open" role="button" tabindex="0" data-idx="${title}" title="點選查看近半年日 K 線">
        <h3>${title} ${md(d.date)}</h3><span class="idx-k-link">日K線 ›</span>
      </div>
      <div class="card-body">
        <div class="quote idx-open" role="button" tabindex="0" data-idx="${title}">
          <span class="price ${cls(chg[0])}">${fmt(d.close)}</span>
          <span class="chg ${cls(chg[0])}">${chg[0] > 0 ? "▲" : chg[0] < 0 ? "▼" : ""} ${sgn(chg[0])} (${sgn(chg[1])}%)</span>
        </div>
        <div class="chart tall" data-chart="${title}"></div>
        <dl class="kv">
          <div><dt>最高</dt><dd class="v">${fmt(d.high)} ${rel(d.high_chg)}</dd></div>
          <div><dt>最低</dt><dd class="v">${fmt(d.low)} ${rel(d.low_chg)}</dd></div>
          <div><dt>開盤</dt><dd class="v">${fmt(d.open)}</dd></div>
          ${(() => { const j = judgeLine(d.series); return j ? `<div><dt>走勢判斷線</dt><dd class="v ${cls(d.close - j.price)}">${fmt(j.price)} <small class="muted">${j.time}・${fmt(j.val, 2)} ${d.unit || "億"}</small></dd></div>` : ""; })()}
          <div><dt>連續漲跌</dt><dd class="v ${/漲/.test(d.streak) ? "up" : /跌/.test(d.streak) ? "down" : ""}">${d.streak || "--"}</dd></div>
          <div><dt>成交金額</dt><dd class="v">${fmt(d.value)} 億元</dd></div>
          <div><dt>成交張數</dt><dd class="v">${fmt(d.volume, 0)} 張</dd></div>
          <div><dt>成交筆數</dt><dd class="v">${fmt(d.count, 0)} 筆</dd></div>
        </dl>
        <div class="breadth" aria-label="漲跌家數">
          <div class="lu"><span class="h">漲停</span><span class="n up">${b.limit_up ?? "--"}</span></div>
          <div class="ld"><span class="h">跌停</span><span class="n down">${b.limit_down ?? "--"}</span></div>
          <div><span class="h up">上漲</span><span class="n up">${b.up ?? "--"}</span></div>
          <div><span class="h">平盤</span><span class="n">${b.flat ?? "--"}</span></div>
          <div><span class="h down">下跌</span><span class="n down">${b.down ?? "--"}</span></div>
        </div>
      </div>
    </article>`;
  }

  // 走勢判斷線：09:04～13:23 之間成交金額最高的那一分鐘的指數（每次更新資料都重新計算）
  function judgeLine(series) {
    let best = null;
    for (const r of series || []) {
      if (!r || r[0] < "09:04" || r[0] > "13:23" || r[1] == null || r[2] == null) continue;
      if (!best || r[2] > best[2]) best = r;
    }
    return best ? { time: best[0], price: best[1], val: best[2] } : null;
  }

  // #rrggbb／rgb() 顏色加透明度
  function withAlpha(c, a) {
    c = String(c).trim();
    let m = /^#([0-9a-f]{6})$/i.exec(c), r, g, b;
    if (m) { const n = parseInt(m[1], 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
    else if ((m = /^#([0-9a-f]{3})$/i.exec(c))) { [r, g, b] = [...m[1]].map((x) => parseInt(x + x, 16)); }
    else if ((m = /rgba?\(([^)]+)\)/.exec(c))) { [r, g, b] = m[1].split(",").map((x) => parseFloat(x)); }
    else return c;
    return `rgba(${r},${g},${b},${a})`;
  }
  function drawIndexChart(el, d) {
    if (!el) return;
    if (!d.series || !d.series.length) {
      el.outerHTML = '<div class="empty">盤中走勢資料尚未提供</div>';
      return;
    }
    // 完整交易時段 09:01~13:30 作為 X 軸
    const times = [];
    for (let m = 9 * 60 + 1; m <= 13 * 60 + 30; m++) times.push(String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"));
    const map = new Map(d.series.map((r) => [r[0], r]));
    const price = times.map((t) => (map.has(t) ? map.get(t)[1] : null));
    const vol = times.map((t) => (map.has(t) ? map.get(t)[2] : null));
    const prev = d.prev;
    const jl = judgeLine(d.series);
    const vals = price.filter((v) => v != null).concat(prev != null ? [prev] : [], jl ? [jl.price] : []);
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.08 || 1;
    const up = css("--up"), down = css("--down");
    const unit = d.unit || "張";
    // 走勢線與面積：高於昨收為紅、低於昨收為綠（以線的範圍內昨收所在位置分段上色），面積填到昨收線
    const pv = price.filter((v) => v != null), pHi = Math.max(...pv), pLo = Math.min(...pv);
    const split = prev == null ? null : Math.max(0, Math.min(1, pHi === pLo ? (pHi >= prev ? 1 : 0) : (pHi - prev) / (pHi - pLo)));
    const grad = (a) => ({ type: "linear", x: 0, y: 0, x2: 0, y2: 1, global: false,
      colorStops: [{ offset: 0, color: up }, { offset: split, color: up }, { offset: split, color: down }, { offset: 1, color: down }].map((s2) => ({ ...s2, color: a ? withAlpha(s2.color, a) : s2.color })) });
    const c = mkChart(el);
    c.setOption({
      animation: false,
      grid: [
        { left: 8, right: 56, top: 12, height: "58%" },
        { left: 8, right: 56, top: "74%", bottom: 22 },
      ],
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      tooltip: {
        trigger: "axis", ...tooltipStyle(),
        axisPointer: { type: "line", lineStyle: { color: css("--muted"), type: "dashed" } },
        formatter: (ps) => {
          const i = ps[0].dataIndex;
          if (price[i] == null) return times[i];
          const diff = prev != null ? price[i] - prev : null;
          return `<b>${times[i]}</b><br>指數 <b>${fmt(price[i])}</b> <span style="color:${diff >= 0 ? up : down}">${sgn(diff)}</span><br>`
            + `成交${unit === "億" ? "額" : "量"} ${fmt(vol[i], unit === "億" ? 2 : 0)} ${unit}`;
        },
      },
      xAxis: [
        { type: "category", data: times, gridIndex: 0, boundaryGap: false, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: css("--border") } } },
        {
          type: "category", data: times, gridIndex: 1, boundaryGap: false,
          axisLabel: { ...baseText(), interval: (i, v) => /:00$/.test(v), formatter: (v) => v },
          axisTick: { show: false }, axisLine: { lineStyle: { color: css("--border") } },
        },
      ],
      yAxis: [
        { type: "value", gridIndex: 0, position: "right", min: +(lo - pad).toFixed(2), max: +(hi + pad).toFixed(2), scale: true, splitNumber: 4,
          // 昨收標籤放在右側刻度上：與昨收太接近的刻度數字隱藏，避免重疊
          axisLabel: { ...baseText(), formatter: (v) => (prev != null && Math.abs(v - prev) < (hi - lo + 2 * pad) / 4 * 0.4 ? "" : fmt(v, v > 1000 ? 0 : 1)) },
          splitLine: { lineStyle: { color: css("--grid") } } },
        { type: "value", gridIndex: 1, position: "right", splitNumber: 2, name: unit, nameTextStyle: baseText(), nameGap: 4,
          axisLabel: { ...baseText(), formatter: (v) => (v >= 10000 ? v / 10000 + "萬" : v) }, splitLine: { lineStyle: { color: css("--grid") } } },
      ],
      series: [
        {
          name: "指數", type: "line", data: price, xAxisIndex: 0, yAxisIndex: 0, showSymbol: false, connectNulls: false,
          lineStyle: { width: 2, color: split == null ? css("--line") : grad() }, itemStyle: { color: css("--line") },
          markLine: prev != null || jl ? {
            silent: true, symbol: "none", animation: false,
            data: [
              ...(prev != null ? [{ yAxis: prev, label: { show: true, position: "end", formatter: "昨收" + String.fromCharCode(10) + fmt(prev), color: css("--prevline"), fontSize: 10, lineHeight: 12, align: "left",
                  backgroundColor: css("--surface"), padding: [1, 2] },
                lineStyle: { color: css("--prevline"), type: "dashed", width: 1 } }] : []),
              ...(jl ? [{ yAxis: jl.price, label: { show: true, position: "insideEndTop", formatter: `判斷線 ${fmt(jl.price)}（${jl.time}）`, color: "#c99700", fontSize: 10, fontWeight: 600 },
                lineStyle: { color: "#f5b800", type: "solid", width: 1.5 } }] : []),
            ],
          } : undefined,
        },
        // 面積：以堆疊方式填滿走勢線與昨收線之間（高於昨收紅、低於昨收綠）
        ...(prev == null ? [] : [
          ["aU0", "a", price.map((v) => (v == null ? null : Math.min(v, prev))), null],
          ["aU", "a", price.map((v) => (v == null ? null : Math.max(v - prev, 0))), withAlpha(up, 0.14)],
          ["aD0", "b", price.map((v) => (v == null ? null : Math.min(v, prev))), null],
          ["aD", "b", price.map((v) => (v == null ? null : Math.max(prev - v, 0))), withAlpha(down, 0.14)],
        ].map(([name, stack, data, color]) => ({
          name, type: "line", stack, data, xAxisIndex: 0, yAxisIndex: 0, showSymbol: false, silent: true, z: 1, tooltip: { show: false },
          lineStyle: { width: 0, opacity: 0 }, areaStyle: color ? { color } : { opacity: 0 }, emphasis: { disabled: true },
        }))),
        {
          name: "成交", type: "bar", data: vol, xAxisIndex: 1, yAxisIndex: 1, barWidth: "70%",
          itemStyle: { color: (p) => { const i = p.dataIndex; const a = price[i], b = i > 0 ? price[i - 1] ?? prev : prev; return a != null && b != null && a < b ? down : up; } },
        },
      ],
    });
  }

  // ------------------------------------------------------------ 三大法人
  function instCard(label, mkt, d) {
    if (!d) return `<article class="card"><div class="card-head"><h3>${label}</h3></div><div class="empty">尚無資料</div></article>`;
    const last = d.series[d.series.length - 1] || [];
    const rows = d.rows.map((r) => `
      <tr>
        <td class="c">${r.name}</td>
        <td class="num">${fmt(r.buy)}</td>
        <td class="num">${fmt(r.sell)}</td>
        <td class="num ${cls(r.net)}">${sgn(r.net)}</td>
        <td class="c ${/買$/.test(r.streak) ? "up" : /賣$/.test(r.streak) ? "down" : ""}">${r.streak}</td>
        <td class="num ${cls(r.streak_amt)}">${sgn(r.streak_amt)}</td>
      </tr>`).join("");
    return `
    <article class="card">
      <div class="card-head"><h3>${label}</h3><span class="muted small">資料日 ${d.date}｜單位：億元</span></div>
      <div class="card-body">
        <div class="chips">
          <span class="chip"><i class="dot" style="background:var(--s1)"></i>外資 <b class="${cls(last[1])}">${sgn(last[1])}</b></span>
          <span class="chip"><i class="dot" style="background:var(--s2)"></i>投信 <b class="${cls(last[2])}">${sgn(last[2])}</b></span>
          <span class="chip"><i class="dot" style="background:var(--s3)"></i>自營商 <b class="${cls(last[3])}">${sgn(last[3])}</b></span>
          <span class="chip"><i class="dot" style="background:var(--area)"></i>累計買賣超（下圖）</span>
        </div>
        <div class="chart tall" data-inst="${mkt}"></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>${label.replace("三大法人", "")}（${md(d.date)}）</th><th>買進</th><th>賣出</th><th>買賣超</th><th>連買賣日數</th><th>連買賣金額</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    </article>`;
  }

  function drawInstChart(el, d) {
    if (!el || !d || !d.series.length) return;
    const dates = d.series.map((r) => r[0]);
    const f = d.series.map((r) => r[1]), t = d.series.map((r) => r[2]), dl = d.series.map((r) => r[3]);
    let acc = 0;
    const cum = d.series.map((r) => +(acc += r[1] + r[2] + r[3]).toFixed(2));
    const start = Math.max(0, 100 - (60 / dates.length) * 100);
    const bar = (name, data, color) => ({
      name, type: "bar", stack: "net", data, xAxisIndex: 0, yAxisIndex: 0, barMaxWidth: 10,
      itemStyle: { color, borderColor: css("--surface"), borderWidth: 0.5 }, emphasis: { focus: "series" },
    });
    const c = mkChart(el);
    c.setOption({
      animation: false,
      grid: [
        { left: 8, right: 56, top: 24, height: "52%" },
        { left: 8, right: 56, top: "72%", bottom: 46 },
      ],
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      tooltip: {
        trigger: "axis", ...tooltipStyle(),
        axisPointer: { type: "shadow" },
        formatter: (ps) => {
          const i = ps[0].dataIndex;
          const row = (n, v, col) => `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${col};margin-right:6px"></span>${n} <b style="float:right;margin-left:16px">${sgn(v)}</b><br>`;
          return `<b>${dates[i]}</b><br>` + row("外資", f[i], css("--s1")) + row("投信", t[i], css("--s2")) + row("自營商", dl[i], css("--s3"))
            + `合計 <b style="float:right">${sgn(f[i] + t[i] + dl[i])}</b><br>累計 <b style="float:right">${sgn(cum[i])}</b>`;
        },
      },
      dataZoom: [
        { type: "slider", xAxisIndex: [0, 1], start, end: 100, height: 18, bottom: 4, borderColor: css("--border"),
          textStyle: baseText(), fillerColor: "rgba(85,152,231,.15)", dataBackground: { lineStyle: { color: css("--area") }, areaStyle: { color: css("--area") } } },
      ],
      xAxis: [
        { type: "category", data: dates, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: css("--border") } } },
        { type: "category", data: dates, gridIndex: 1, axisLabel: { ...baseText(), formatter: (v) => v.slice(5).replace("-", "/") }, axisTick: { show: false }, axisLine: { lineStyle: { color: css("--border") } } },
      ],
      yAxis: [
        { type: "value", gridIndex: 0, position: "right", name: "億", nameTextStyle: baseText(), axisLabel: baseText(), splitLine: { lineStyle: { color: css("--grid") } } },
        { type: "value", gridIndex: 1, position: "right", splitNumber: 2, name: "累計", nameTextStyle: baseText(), axisLabel: { ...baseText(), formatter: (v) => (Math.abs(v) >= 10000 ? +(v / 10000).toFixed(2) + "兆" : v + "億") }, splitLine: { lineStyle: { color: css("--grid") } } },
      ],
      series: [
        bar("外資", f, css("--s1")),
        bar("投信", t, css("--s2")),
        bar("自營商", dl, css("--s3")),
        { name: "累計買賣超", type: "line", data: cum, xAxisIndex: 1, yAxisIndex: 1, showSymbol: false,
          lineStyle: { width: 2, color: css("--muted") }, itemStyle: { color: css("--muted") }, areaStyle: { color: css("--area"), opacity: 0.5 } },
      ],
    });
  }

  // ------------------------------------------------------------ 融資融券
  const MG = { amt: "#f08a24", short: "#2e9e3e", ratio: "#e53935" };
  const wan = (v) => (v == null ? "--" : v >= 1e4 ? +(v / 1e4).toFixed(1) + "萬" : fmt(v, 0));
  const arrow = (v, d, unit = "") => (v == null ? "" : `<b class="${cls(v)}">(${v > 0 ? "▲" : v < 0 ? "▼" : ""}${fmt(Math.abs(v), d)}${unit})</b>`);
  // 以「→」後的當前狀態決定顏色：增＝紅、減＝綠
  const streakCls = (t) => { const cur = String(t).split("→").pop(); return cur.includes("增") ? "up" : cur.includes("減") ? "down" : ""; };

  // 圖表上方資訊列：日期、券餘、資餘、券資比（點選圖表時更新）
  function marginInfo(d, i) {
    const s = d.series, r = s[i], p = i > 0 ? s[i - 1] : null;
    return `<span class="mg-date">${r[0].replace(/-/g, "/")}</span>` +
      `<span class="chip"><i class="dot" style="background:${MG.short}"></i>券餘 <b>${wan(r[2])}張</b> ${p ? arrow(r[2] - p[2], 0) : ""}</span>` +
      `<span class="chip"><i class="dot" style="background:${MG.amt}"></i>資餘 <b>${fmt(r[1], 0)}億元</b> ${p ? arrow(r[1] - p[1], 1, "億") : ""}</span>` +
      `<span class="chip"><i class="dot" style="background:${MG.ratio}"></i>券資比 <b>${fmt(r[3])}%</b> ${p && r[3] != null && p[3] != null ? arrow(r[3] - p[3], 2) : ""}</span>`;
  }

  function marginCard(label, mkt, d) {
    if (!d) return `<article class="card"><div class="card-head"><h3>${label}</h3></div><div class="empty">尚無資料</div></article>`;
    const tr = (name, r, d0, unit) => `
      <tr>
        <td class="c">${name}</td>
        <td class="num">${fmt(r.bal, d0)}</td>
        <td class="num ${cls(r.chg)}">${sgn(r.chg, d0)}</td>
        <td class="num ${cls(r.pct)}">${r.pct == null ? "--" : sgn(r.pct) + "%"}</td>
        <td class="c ${streakCls(r.streak)}">${r.streak}</td>
      </tr>`;
    return `
    <article class="card">
      <div class="card-head"><h3>${label}</h3><span class="muted small">資料日 ${d.date}</span></div>
      <div class="card-body">
        <div class="chips mg-info" data-mg="${mkt}">${marginInfo(d, d.series.length - 1)}</div>
        <div class="chart tall" data-margin="${mkt}"></div>
        <div class="tbl-wrap">
          <table class="tbl mg-tbl">
            <thead><tr><th>項目</th><th>餘額</th><th>增減</th><th>增減率</th><th>連續增減</th></tr></thead>
            <tbody>
              ${tr("融資(億元)", d.fin, 2)}
              ${tr("融券(張)", d.short, 0)}
              <tr><td class="c">券資比</td><td class="num">${fmt(d.ratio)}%</td><td class="num ${cls(d.ratio_chg)}">${sgn(d.ratio_chg)}</td><td class="num">--</td><td class="c">--</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </article>`;
  }

  function drawMarginChart(el, d, box) {
    if (!el || !d || !d.series.length) return;
    const dates = d.series.map((r) => r[0]);
    const amt = d.series.map((r) => r[1]), short = d.series.map((r) => r[2]), ratio = d.series.map((r) => r[3]);
    const start = Math.max(0, 100 - (55 / dates.length) * 100);
    const ln = (name, data, color, x, y) => ({ name, type: "line", data, xAxisIndex: x, yAxisIndex: y, symbol: "none", showSymbol: false,
      emphasis: { disabled: true }, smooth: false, lineStyle: { width: 1.6, color }, itemStyle: { color } });
    const c = mkChart(el);
    c.setOption({
      animation: false,
      grid: [{ left: 8, right: 8, top: 10, height: "56%", containLabel: true }, { left: 8, right: 8, top: "70%", bottom: 46, containLabel: true }],
      axisPointer: { link: [{ xAxisIndex: "all" }] },
      tooltip: { trigger: "axis", showContent: false, axisPointer: { type: "line", lineStyle: { color: css("--muted"), type: "dashed" } } },
      dataZoom: [{ type: "slider", xAxisIndex: [0, 1], start, end: 100, height: 18, bottom: 4, borderColor: css("--border"), brushSelect: false,
        textStyle: baseText(), fillerColor: "rgba(85,152,231,.15)" }],
      xAxis: [
        { type: "category", data: dates, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: css("--border") } } },
        { type: "category", data: dates, gridIndex: 1, axisLabel: { ...baseText(), formatter: (v) => v.slice(5).replace("-", "/") }, axisTick: { show: false }, axisLine: { lineStyle: { color: css("--border") } } },
      ],
      yAxis: [
        { type: "value", gridIndex: 0, position: "left", scale: true, splitNumber: 4, axisLabel: { ...baseText(), color: MG.short, formatter: (v) => wan(v) }, splitLine: { lineStyle: { color: css("--grid") } } },
        { type: "value", gridIndex: 0, position: "right", scale: true, splitNumber: 4, axisLabel: { ...baseText(), color: MG.amt, formatter: (v) => fmt(v, 0) + "億" }, splitLine: { show: false } },
        { type: "value", gridIndex: 1, position: "right", scale: true, splitNumber: 2, axisLabel: { ...baseText(), color: MG.ratio, formatter: (v) => v.toFixed(2) + "%" }, splitLine: { lineStyle: { color: css("--grid") } } },
      ],
      series: [ln("券餘", short, MG.short, 0, 0), ln("資餘", amt, MG.amt, 0, 1), ln("券資比", ratio, MG.ratio, 1, 2)],
    });
    const last = dates.length - 1;
    c.on("updateAxisPointer", (e) => {
      const ax = (e.axesInfo || []).find((a) => a.axisDim === "x");
      if (ax && ax.value != null && box) box.innerHTML = marginInfo(d, Math.max(0, Math.min(last, ax.value)));
    });
    c.getZr().on("globalout", () => { if (box) box.innerHTML = marginInfo(d, last); });
  }

  // ------------------------------------------------------------ 排行
  const RANK = [
    ["f_buy", "外資買超", "buy"], ["t_buy", "投信買超", "buy"], ["d_buy", "自營商買超", "buy"],
    ["f_sell", "外資賣超", "sell"], ["t_sell", "投信賣超", "sell"], ["d_sell", "自營商賣超", "sell"],
  ];

  function rankList(list) {
    if (!list || !list.length) return '<div class="empty">無資料</div>';
    return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>股票</th><th>代號</th><th>張數</th></tr></thead><tbody>${
      list.map((r, i) => `<tr class="lp" data-code="${esc(r[1])}"><td class="rk">${i + 1}</td><td>${esc(r[0])}</td><td class="muted">${r[1]}</td><td class="num ${cls(r[2])}">${fmt(r[2], 0)}</td></tr>`).join("")
    }</tbody></table></div>`;
  }

  function rankWide(lists) {
    const n = Math.max(...RANK.map(([k]) => (lists[k] || []).length));
    let body = "";
    for (let i = 0; i < n; i++) {
      body += `<tr><td class="rk">${i + 1}</td>` + RANK.map(([k], j) => {
        const r = (lists[k] || [])[i];
        const sep = j === 3 ? " sep" : "";
        return r ? `<td class="lp ${sep.trim()}" data-code="${esc(r[1])}" title="${r[1]}（長按開啟技術分析）">${esc(r[0])}</td><td class="num ${cls(r[2])}">${fmt(r[2], 0)}</td>` : `<td class="${sep.trim()}"></td><td></td>`;
      }).join("") + "</tr>";
    }
    return `<div class="tbl-wrap"><table class="tbl">
      <thead>
        <tr><th rowspan="2">#</th>${RANK.map(([, t, s], j) => `<th colspan="2" class="${s}${j === 3 ? " sep" : ""}">${t}</th>`).join("")}</tr>
        <tr>${RANK.map((_, j) => `<th class="${j === 3 ? "sep" : ""}">股票</th><th>張數</th>`).join("")}</tr>
      </thead><tbody>${body}</tbody></table></div>`;
  }

  function rankCard(top) {
    if (!top) return '<article class="card"><div class="empty">尚無資料</div></article>';
    let sel = "f_buy";
    try { sel = localStorage.getItem("angus.rank") || sel; } catch (e) { /* ignore */ }
    return `
    <article class="card" id="rankCard">
      <div class="rank-narrow">
        <div class="seg" role="group" aria-label="排行類別">${RANK.map(([k, t]) => `<button type="button" data-k="${k}" aria-pressed="${k === sel}">${t}</button>`).join("")}</div>
        <div class="card-body" id="rankBody">${rankList(top.lists[sel])}</div>
      </div>
      <div class="rank-wide card-body">${rankWide(top.lists)}</div>
    </article>`;
  }

  // ------------------------------------------------------------ 投信買最多、外資／投信一直買
  const TRUST_COLS = ["當日", "2日", "3日", "5日", "10日", "1<br>個月", "3<br>個月", "半年"];
  const STREAK = [[0, "無"], [2, "連二日"], [3, "連三日"], [5, "連五日"], [10, "連十日"]];
  const stk = (code, name) => `<td class="stk"><a href="#/tech?code=${esc(code)}">${esc(name)}</a></td>`;

  function trustRows(list, min) {
    const rows = min ? list.filter((r) => r[10] >= min) : list;
    if (!rows.length) return `<tr><td colspan="9" class="empty">無符合條件的股票</td></tr>`;
    return rows.map((r) => `<tr>${stk(r[0], r[1])}${
      r.slice(2, 10).map((v) => `<td class="num ${cls(v)}">${fmt(v)}</td>`).join("")}</tr>`).join("");
  }

  function trustCard(d) {
    let min = 0;
    try { min = +(localStorage.getItem("angus.trustStreak") || 0); } catch (e) { /* ignore */ }
    return `
    <article class="card">
      <div class="card-head ir-head">
        <label class="ir-filter">投信連買
          <select id="trustStreak">${STREAK.map(([n, t]) => `<option value="${n}"${n === min ? " selected" : ""}>${t}</option>`).join("")}</select>
        </label>
        <span class="muted small" id="trustCount"></span>
      </div>
      <div class="tbl-wrap ir-wrap ir-scroll"><table class="tbl ir-tbl ir-trust">
        <thead><tr><th class="stk">股票</th>${TRUST_COLS.map((t) => `<th>${t}</th>`).join("")}</tr></thead>
        <tbody id="trustBody">${trustRows(d.trust, min)}</tbody>
      </table></div>
    </article>`;
  }

  function syncCard(d) {
    const grp = (a) => `<td class="sep">${a[0]}</td><td class="num up">${fmt(a[1], 0)}</td>`;
    const body = d.sync.length
      ? d.sync.map((r) => `<tr><td class="muted">${esc(r[0])}</td>${stk(r[0], r[1])}${grp(r.slice(2, 4))}${grp(r.slice(6, 8))}</tr>`).join("")
      : `<tr><td colspan="6" class="empty">今日無外資、投信同步連續買超的股票</td></tr>`;
    const sub = () => `<th class="sep">日數</th><th>張數</th>`;
    return `
    <article class="card">
      <div class="tbl-wrap ir-wrap"><table class="tbl ir-tbl">
        <thead>
          <tr><th rowspan="2">代號</th><th rowspan="2" class="stk">名稱</th><th colspan="2" class="sep buy">外資連續買超</th><th colspan="2" class="sep buy">投信連續買超</th></tr>
          <tr>${sub()}${sub()}</tr>
        </thead>
        <tbody>${body}</tbody>
      </table></div>
    </article>`;
  }

  async function renderInstRank(box) {
    let d;
    try { d = await App.loadData("instrank"); } catch (e) {
      box.innerHTML = '<article class="card"><div class="empty">尚無資料（每個交易日 22:00 更新）</div></article>';
      return;
    }
    box.innerHTML = `
      <div class="section-title"><h2>投信買最多</h2><span class="muted small">資料日 ${d.date}｜投信買超佔發行張數比例（%）｜依半年排序</span></div>
      <div class="stack">${trustCard(d)}</div>
      <div class="section-title"><h2>外資／投信一直買</h2><span class="muted small">資料日 ${d.date}｜外資與投信同步連續買超（皆 ≥ 2 日）</span></div>
      <div class="stack">${syncCard(d)}</div>`;
    const sel = box.querySelector("#trustStreak");
    const count = () => {
      const n = +sel.value;
      box.querySelector("#trustCount").textContent = `共 ${n ? d.trust.filter((r) => r[10] >= n).length : d.trust.length} 檔`;
    };
    sel.addEventListener("change", () => {
      box.querySelector("#trustBody").innerHTML = trustRows(d.trust, +sel.value);
      box.querySelector(".ir-scroll").scrollTop = 0;
      count();
      try { localStorage.setItem("angus.trustStreak", sel.value); } catch (e) { /* ignore */ }
    });
    count();
  }

  // 長按排行中的股票 → 技術分析
  function longPress(root) {
    let timer = null, x0 = 0, y0 = 0, el = null;
    const cancel = () => { clearTimeout(timer); timer = null; if (el) el.classList.remove("pressing"); el = null; };
    root.addEventListener("pointerdown", (e) => {
      const t = e.target.closest(".lp[data-code]");
      if (!t || (e.pointerType === "mouse" && e.button !== 0)) return;
      cancel();
      el = t; x0 = e.clientX; y0 = e.clientY;
      el.classList.add("pressing");
      timer = setTimeout(() => {
        const code = el.dataset.code;
        cancel();
        if (navigator.vibrate) navigator.vibrate(15);
        location.hash = "#/tech?code=" + encodeURIComponent(code);
      }, 500);
    });
    root.addEventListener("pointermove", (e) => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) cancel(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => root.addEventListener(ev, cancel));
    root.addEventListener("scroll", cancel, true);
    root.addEventListener("contextmenu", (e) => { if (e.target.closest(".lp[data-code]")) e.preventDefault(); });
  }

  // ------------------------------------------------------------ 大盤即時更新（經 Google Apps Script 中轉查證交所 MIS）
  const numv = (x) => { const v = parseFloat(String(x ?? "").replace(/,/g, "")); return isFinite(v) ? v : null; };
  function streakOf(closes) { // 與 scripts/update_data.py index_streak 相同
    const diffs = closes.slice(1).map((b, i) => b - closes[i]);
    if (!diffs.length) return "";
    const last = Math.sign(diffs[diffs.length - 1]);
    if (!last) return "平盤";
    let n = 0;
    for (let i = diffs.length - 1; i >= 0 && Math.sign(diffs[i]) === last; i--) n++;
    return n > 1 ? `連${n}${last > 0 ? "漲" : "跌"}` : `首日${last > 0 ? "上漲" : "下跌"}`;
  }
  async function liveIndex(d) {
    const [q, oT, oO] = await Promise.allSettled([
      App.twQuotes(["tse_t00.tw", "otc_o00.tw"]),
      App.live({ t: "ohlc", m: "TSE" }, 2), App.live({ t: "ohlc", m: "OTC" }, 2)]);
    if (q.status !== "fulfilled") throw q.reason;
    let changed = false;
    for (const [mkt, code, o] of [["tse", "t00", oT], ["otc", "o00", oO]]) {
      const m = (q.value.rows || []).find((x) => x.c === code);
      const c = m && numv(m.z), y = m && numv(m.y);
      if (c == null || y == null) continue; // 開盤前尚無成交
      const iso = `${m.d.slice(0, 4)}-${m.d.slice(4, 6)}-${m.d.slice(6)}`;
      const old = d[mkt] || {};
      const same = old.date === iso;
      const rel = (x) => (x == null ? null : [+(x - y).toFixed(2), +((x - y) / y * 100).toFixed(2)]);
      const hi = numv(m.h) ?? c, lo = numv(m.l) ?? c;
      const card = { ...old, date: iso, close: c, open: numv(m.o) ?? old.open, high: hi, low: lo, prev: y,
        chg: rel(c), high_chg: rel(hi), low_chg: rel(lo) };
      if (!same) { // 新的交易日：連續漲跌以歷史收盤重算，尚未取得的欄位先清空
        const hist = (d[`${mkt}_daily`] || []).filter((r) => r[0] < iso).map((r) => r[4]).slice(-30);
        Object.assign(card, { streak: streakOf([...hist, c]), breadth: null, volume: null, count: null, value: null, series: [] });
      }
      const ok = o.status === "fulfilled" && String(o.value.key || "").endsWith(m.d) ? o.value : null;
      if (ok) {
        card.series = (ok.rows || []).map((r) => [`${r[0].slice(0, 2)}:${r[0].slice(2, 4)}`, numv(r[1]), +((numv(r[2]) || 0) / 100).toFixed(2)]);
        card.value = numv(ok.tz) != null ? +(numv(ok.tz) / 1e8).toFixed(2) : card.value;
        card.volume = numv(ok.tv) ?? card.volume;
        card.count = numv(ok.tr) ?? card.count;
        card.unit = "億";
      }
      d[mkt] = card;
      changed = true;
    }
    if (changed) {
      d.updated = App.taipei() + "（即時）";
      App.liveSave("index", { updated: d.updated, tse: d.tse, otc: d.otc });
    }
    return changed;
  }
  // 盤後漲跌家數：收盤後網站資料尚未更新（上櫃常到 15 點後才公布）時，經 Apps Script 直接查證交所／櫃買中心
  async function liveBreadth(d) {
    const now = App.taipei(), day = now.slice(0, 10);
    if (now.slice(11, 16) < "13:30") return false;
    const need = ["tse", "otc"].filter((m) => d[m] && d[m].date === day && !d[m].breadth);
    if (!need.length) return false;
    const j = await App.live({ t: "breadth", d: day.replace(/-/g, "") }, 1);
    let changed = false;
    for (const m of need) if (j && j[m]) { d[m] = { ...d[m], breadth: j[m] }; changed = true; }
    if (changed) App.liveSave("index", { updated: d.updated, tse: d.tse, otc: d.otc });
    return changed;
  }
  const breadthPending = (d) => ["tse", "otc"].some((m) => d[m] && d[m].date === App.taipei().slice(0, 10) && !d[m].breadth);
  function paintIndex(view, d) {
    for (const [title, key] of [["加權指數", "tse"], ["櫃買指數", "otc"]]) {
      const el = view.querySelector(`[data-card="${title}"]`);
      if (!el || !d[key]) continue;
      const old = el.querySelector(".chart");
      const inst = old && echarts.getInstanceByDom(old);
      if (inst) inst.dispose();
      el.outerHTML = indexCard(title, d[key]);
      drawIndexChart(view.querySelector(`[data-chart="${title}"]`), d[key]);
    }
    const t = view.querySelector(".idx-updated");
    if (t) t.textContent = "更新時間 " + (d.updated || "--");
  }

  // ------------------------------------------------------------ 資金流向（各產業淨流入／流出）
  // 每檔淨流入 = 成交金額 ×（外盤 − 內盤）÷（外盤 + 內盤）：外盤＝以委賣價成交（主動買）、內盤＝以委買價成交（主動賣）；
  // 依產業別加總（億元）。資料取全部上市櫃普通股的 Yahoo 奇摩即時報價（經 Apps Script）
  let flowCache = null;
  // 上市類股指數漲跌幅（證交所 MIS：t01～t31）；以名稱對應產業別
  const IDX_CH = Array.from({ length: 31 }, (_, i) => `tse_t${String(i + 1).padStart(2, "0")}.tw`).join("|");
  const indKey = (s) => String(s || "").replace(/類指數$/, "").replace(/(工業|業)$/, "");
  async function fetchIndIdx() {
    const j = await App.live({ t: "mis", ex_ch: IDX_CH });
    const m = {};
    for (const r of j.rows || []) {
      const z = numv(r.z), y = numv(r.y);
      if (r.n && z != null && y) m[indKey(r.n)] = (z / y - 1) * 100;
    }
    return m;
  }
  async function fetchFlow() {
    const db = await App.loadData("screen");
    const list = Object.entries(db.rows).filter(([, r]) => r.i);
    if (!list.length) return { empty: true };
    const symOf = ([c, r]) => `${c}.${r.m === "otc" ? "TWO" : "TW"}`;
    const groups = [];
    for (let i = 0; i < list.length; i += 250) groups.push(list.slice(i, i + 250));
    const idxP = fetchIndIdx().catch(() => null);
    const res = await Promise.all(groups.map((g) => App.live({ t: "tw", s: g.map(symOf).join(",") }, 2).catch(() => ({ rows: [] }))));
    const by = new Map(res.flatMap((j) => j.rows || []).map((r) => [r.c, r]));
    const sum = new Map();
    let at = "", n = 0;
    for (const [c, r] of list) {
      const q = by.get(c);
      if (!q) continue;
      const amt = numv(q.amt), inM = numv(q.inM), outM = numv(q.outM);
      if (amt == null || inM == null || outM == null || !(inM + outM)) continue;
      const net = (amt / 100) * ((outM - inM) / (inM + outM)), name = r.i;
      const o = sum.get(name) || { name, net: 0, amt: 0, n: 0 };
      o.net += net; o.amt += amt / 100; o.n++; n++;
      sum.set(name, o);
      const t = `${q.d || ""} ${q.t || ""}`.trim();
      if (t > at) at = t;
    }
    const idx = (await idxP) || (flowCache && flowCache.idx) || {}; // 指數查詢失敗時沿用上一次
    return { rows: [...sum.values()].sort((a, b) => b.net - a.net), idx, at, n, ts: Date.now() };
  }
  const pctCell = (p) => p == null ? '<span class="fp muted">--</span>' : `<span class="fp ${cls(p)}">${p > 0 ? "+" : ""}${p.toFixed(2)}%</span>`;
  function flowHtml(f, all) {
    if (!f) return '<div class="empty">資金流向讀取中…</div>';
    if (f.empty) return '<div class="empty">尚無產業別資料，下次資料更新後即可顯示</div>';
    if (f.error) return `<div class="empty">資金流向讀取失敗：${esc(f.error)}</div>`;
    if (!f.rows.length) return '<div class="empty">尚無成交資料</div>';
    const rows = all || f.rows.length <= 10 ? f.rows : [...f.rows.slice(0, 5), ...f.rows.slice(-5)];
    const max = Math.max(...f.rows.map((r) => Math.abs(r.net))) || 1;
    const day = f.at && f.at.length >= 8 ? `${+f.at.slice(4, 6)}/${+f.at.slice(6, 8)} ${f.at.slice(9, 14)}` : "";
    return `
      <div class="flow-row flow-head"><span>產業</span><span class="fp">指數漲跌</span><span></span><span class="fv">淨流向</span></div>
      <div class="flow-list">${rows.map((r) => `
        <div class="flow-row" title="成交金額 ${fmt(r.amt)} 億（${r.n} 檔）">
          <span class="fn">${esc(r.name)}</span>
          ${pctCell((f.idx || {})[indKey(r.name)])}
          <span class="fbar"><i class="${r.net >= 0 ? "up" : "down"}" style="width:${(Math.abs(r.net) / max) * 100}%;${r.net >= 0 ? "left:50%" : "right:50%"}"></i></span>
          <span class="fv ${cls(r.net)}">${sgn(r.net)}億</span>
        </div>`).join("")}</div>
      <div class="flow-foot"><span class="muted small">${day ? "資料時間 " + day + "｜" : ""}外盤 − 內盤成交金額，依產業別加總｜指數漲跌為上市類股指數</span>
        ${f.rows.length > 10 ? `<button type="button" class="flow-more">${all ? "只看前後 5 名" : `展開全部 ${f.rows.length} 個產業`}</button>` : ""}</div>`;
  }
  function bindFlow(view) {
    const box = view.querySelector("#flowBox");
    if (!box) return;
    let all = false, busy = false;
    const paint = () => { box.innerHTML = flowHtml(flowCache, all); };
    box.addEventListener("click", (e) => { if (e.target.closest(".flow-more")) { all = !all; paint(); } });
    paint();
    const load = async () => {
      if (busy || !view.isConnected) return;
      busy = true;
      try { flowCache = await fetchFlow(); } catch (e) { if (!flowCache) flowCache = { error: String(e.message || e) }; }
      finally { busy = false; }
      if (view.isConnected) paint();
    };
    // 開啟時讀取一次；交易時間內每 60 秒更新（畫面隱藏時暫停）
    if (!flowCache || Date.now() - (flowCache.ts || 0) > 60000 || !flowCache.rows) load();
    const timer = setInterval(() => { if (!view.isConnected) clearInterval(timer); else if (!document.hidden && App.marketOpen()) load(); }, 60000);
  }

  // ------------------------------------------------------------ 頁面
  async function render(view) {
    disposeCharts();
    const d = await App.loadData("home");
    const cached = await App.liveLoad("index", d.updated); // 比網站資料新的大盤即時暫存
    if (cached) {
      // 即時暫存沒有的欄位（漲跌家數等盤後才有的資料）以同一交易日的網站資料補上
      const fill = (live, site) => {
        if (!live || !site || live.date !== site.date) return live || site;
        const out = { ...live };
        for (const [k, v] of Object.entries(site)) if (out[k] == null && v != null) out[k] = v;
        return out;
      };
      Object.assign(d, { tse: fill(cached.tse, d.tse), otc: fill(cached.otc, d.otc), updated: cached.updated });
    }
    App.setUpdated(d.updated);
    view.innerHTML = `
      <div class="section-title"><h2>大盤指數</h2><span class="muted small idx-updated">更新時間 ${d.updated || "--"}</span></div>
      <div class="grid-2 stack">
        ${indexCard("加權指數", d.tse)}
        ${indexCard("櫃買指數", d.otc)}
      </div>

      <div class="section-title"><h2>資金流向</h2><span class="muted small">各產業淨流入／流出（億元）</span></div>
      <article class="card flow-card"><div id="flowBox"></div></article>

      <div class="section-title"><h2>三大法人買賣超統計</h2></div>
      <div class="grid-2 stack">
        ${instCard("上市三大法人", "tse", d.inst_tse)}
        ${instCard("上櫃三大法人", "otc", d.inst_otc)}
      </div>

      <div class="section-title"><h2>法人買賣超排行</h2><span class="muted small">${d.top ? "資料日 " + d.top.date + "｜上市＋上櫃普通股｜單位：張｜長按股票開啟技術分析" : ""}</span></div>
      <div class="stack">${rankCard(d.top)}</div>

      <div class="section-title"><h2>融資融券統計</h2><span class="muted small">融資：億元｜融券：張｜券資比 = 融券 ÷ 融資（張）</span></div>
      <div class="grid-2 stack">
        ${marginCard("上市融資融券", "tse", d.margin_tse)}
        ${marginCard("上櫃融資融券", "otc", d.margin_otc)}
      </div>

      <div id="instRank"></div>
    `;
    renderInstRank(view.querySelector("#instRank"));
    // 點選指數名稱或價格 → 開啟近半年日 K
    const openK = (el) => { if (el) IdxK.open(el.dataset.idx, el.dataset.idx === "加權指數" ? d.tse_daily : d.otc_daily); };
    view.addEventListener("click", (e) => openK(e.target.closest(".idx-open")));
    view.addEventListener("keydown", (e) => { if (e.key === "Enter") openK(e.target.closest(".idx-open")); });
    drawIndexChart(view.querySelector('[data-chart="加權指數"]'), d.tse || {});
    drawIndexChart(view.querySelector('[data-chart="櫃買指數"]'), d.otc || {});
    App.hasLive().then((ok) => { if (ok) bindFlow(view); else { const b = view.querySelector("#flowBox"); if (b) b.innerHTML = '<div class="empty">需要即時資料連線（Apps Script）</div>'; } });
    // 交易時間：開啟即以即時資料更新大盤，之後每 30 秒更新（離開本頁或畫面隱藏時暫停）
    if (await App.hasLive()) {
      let busy = false;
      const tick = async (first) => {
        if (busy || !view.isConnected || (!first && document.hidden) || !App.marketOpen()) return;
        busy = true;
        try { if (await liveIndex(d) && view.isConnected) paintIndex(view, d); } catch (e) { /* 下次再試 */ } finally { busy = false; }
      };
      tick(true);
      const timer = setInterval(() => { if (!view.isConnected) clearInterval(timer); else tick(); }, 30000);
      // 收盤後補漲跌家數：開啟時查一次，尚未公布則每 3 分鐘再查（畫面隱藏時暫停，回到畫面時立即查）
      let bBusy = false;
      const bTick = async () => {
        if (bBusy || !view.isConnected || document.hidden || !breadthPending(d)) return;
        bBusy = true;
        try { if (await liveBreadth(d) && view.isConnected) paintIndex(view, d); } catch (e) { /* 下次再試 */ } finally { bBusy = false; }
      };
      bTick();
      const bTimer = setInterval(() => { if (!view.isConnected) clearInterval(bTimer); else bTick(); }, 180000);
      const onVis = () => { if (!view.isConnected) document.removeEventListener("visibilitychange", onVis); else if (!document.hidden) bTick(); };
      document.addEventListener("visibilitychange", onVis);
    }
    drawMarginChart(view.querySelector('[data-margin="tse"]'), d.margin_tse, view.querySelector('[data-mg="tse"]'));
    drawMarginChart(view.querySelector('[data-margin="otc"]'), d.margin_otc, view.querySelector('[data-mg="otc"]'));
    drawInstChart(view.querySelector('[data-inst="tse"]'), d.inst_tse);
    drawInstChart(view.querySelector('[data-inst="otc"]'), d.inst_otc);

    const rcard = view.querySelector("#rankCard");
    if (rcard) longPress(rcard);
    const rc = view.querySelector("#rankCard .seg");
    if (rc) rc.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      rc.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      view.querySelector("#rankBody").innerHTML = rankList(d.top.lists[b.dataset.k]);
      try { localStorage.setItem("angus.rank", b.dataset.k); } catch (err) { /* ignore */ }
    });
  }

  window.addEventListener("resize", () => charts.forEach((c) => { if (!c.isDisposed()) c.resize(); }));
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (location.hash === "" || location.hash.startsWith("#/home")) window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

  App.register({ id: "home", title: "首頁", icon: "🏠", render });
})();
