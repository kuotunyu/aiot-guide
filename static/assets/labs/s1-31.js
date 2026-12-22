/* Labs for 3.1: pure logic is exported for tests; the DOM part runs only in a browser. */
(function (root) {
  'use strict';

  // ----- a finer scale does not remove the bias -----
  const TRUE_TEMP = 4.0; // degC, what the reference thermometer says
  const RAW = [6.04, 6.31, 5.92, 6.12, 5.79, 6.18, 6.02, 6.27, 5.88, 6.08, 6.16, 5.98]; // degC, made-up probe values before rounding to the scale
  const STEPS = [0.5, 0.1, 0.01]; // degC per division

  // Round to the scale; the extra rounding removes binary noise such as 6.300000000000001.
  function quantize(v, step) { return +(Math.round(v / step) * step).toFixed(6); }
  function readings(step) { return RAW.map(v => quantize(v, step)); }
  function stats(values, truth) {
    const n = values.length, mean = values.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(values.reduce((a, v) => a + (v - mean) * (v - mean), 0) / (n - 1));
    return {mean, error: mean - truth, sd};
  }

  // ----- Pt100, linear approximation -----
  function pt100R(t, alpha) { return 100 * (1 + alpha * t); }

  const api = {TRUE_TEMP, RAW, STEPS, quantize, readings, stats, pt100R};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ----- DOM -----
  const {$$, radios, slider} = root.AIOTLab;

  function scaleLab(el) {
    el.innerHTML = '<h3>實驗：刻度調細會變準嗎</h3><p class="small">冷藏庫實際是 4.0°C，這支探頭連讀 12 次都偏高。把解析度調細，看平均誤差有沒有變小。</p>'
      + '<div class="lab-viz"></div>'
      + '<div class="lab-form">' + radios('s131-step', '解析度（最小刻度）', STEPS.map(s => s + '°C'), 0) + '</div>'
      + '<p class="lab-say" aria-live="polite"></p><p class="small muted">固定的示範讀值；平均與標準差取到小數 1 位。</p>';
    const X = t => 25 + (t - 3.5) * 100, BASE = 160; // 100 px per degC, axis from 3.5 to 7
    function draw(i) {
      const step = STEPS[i], vals = readings(step), s = stats(vals, TRUE_TEMP);
      const err = '+' + s.error.toFixed(1) + '°C', sd = s.sd.toFixed(1) + '°C', zero = X(TRUE_TEMP), mean = X(s.mean);
      let ticks = '', labels = '';
      // Marks closer than 3px would merge into a black bar: draw a pale band with the 0.1 degC marks on it instead.
      const dense = step * 100 < 3, mark = dense ? 0.1 : step;
      const band = dense ? '<rect x="' + X(3.5) + '" y="' + BASE + '" width="350" height="8" class="fa"/><text x="160" y="' + (BASE - 12) + '" class="tc">刻度太密，不逐條畫</text>' : '';
      for (let k = Math.round(3.5 / mark); k <= Math.round(7 / mark); k++) ticks += 'M' + X(k * mark).toFixed(1) + ',' + BASE + 'v8';
      for (const t of [4, 5, 6, 7]) {
        ticks += 'M' + X(t) + ',' + BASE + 'v14';
        labels += '<text x="' + X(t) + '" y="' + (BASE + 32) + '" class="tc">' + t + '°C</text>';
      }
      // Equal readings pile up; a reading closer than one dot to another moves up a row.
      const rows = [];
      const dots = [...vals].sort((a, b) => a - b).map(v => {
        let r = 0;
        while (rows[r] !== undefined && X(v) - rows[r] < 11) r++;
        rows[r] = X(v);
        return '<circle cx="' + X(v).toFixed(1) + '" cy="' + (BASE - 7 - r * 10) + '" r="5" class="acc"/>';
      }).join('');
      el.querySelector('.lab-viz').innerHTML = '<svg viewBox="20 0 372 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="刻度尺：真值 4.0 度，12 筆讀值集中在 6 度附近，平均誤差 ' + err + '">'
        + '<line x1="' + zero + '" y1="24" x2="' + zero + '" y2="' + BASE + '" class="ln"/><line x1="' + mean.toFixed(1) + '" y1="24" x2="' + mean.toFixed(1) + '" y2="' + BASE + '" class="la dash"/>'
        + '<text x="' + zero + '" y="17" class="tc">真值 4.0</text><text x="' + mean.toFixed(1) + '" y="17" class="tc ta">平均 ' + s.mean.toFixed(1) + '</text>'
        + '<line x1="' + zero + '" y1="52" x2="' + mean.toFixed(1) + '" y2="52" class="la sw"/><text x="' + ((zero + mean) / 2).toFixed(1) + '" y="43" class="tb tc fw">平均誤差 ' + err + '</text>'
        + band + '<line x1="' + X(3.5) + '" y1="' + BASE + '" x2="' + X(7) + '" y2="' + BASE + '" class="ln"/><path d="' + ticks + '" class="ln"/>' + labels + dots + '</svg>';
      const shown = vals.slice(0, 2).map(v => v.toFixed(step === 0.01 ? 2 : 1)).join('、');
      el.querySelector('.lab-say').innerHTML = i === 0
        ? '<b>平均誤差 ' + err + '，標準差 ' + sd + '。</b>記住這兩個數字，再把解析度調細。'
        : '<b>平均誤差還是 ' + err + '，標準差還是 ' + sd + '。</b>刻度變細只讓讀值分得更細（' + shown + '…）；要消除偏差得靠校正。';
    }
    $$('[name="s131-step"]', el).forEach(r => { r.onchange = () => draw(+r.value); });
    draw(0);
  }

  function pt100Lab(el) {
    const num = v => (v < 0 ? '−' : '') + Math.abs(v), ohm = v => String(+v.toFixed(2));
    el.innerHTML = '<h3>實驗：Pt100 代公式</h3><p class="small">拉動溫度或 α，看算式怎麼代入。</p>'
      + slider('s131-t', '溫度 T', -50, 150, 5, 100, '°C') + slider('s131-alpha', '電阻溫度係數 α', 0.0035, 0.0045, 0.00005, 0.004, '/°C')
      + '<div class="lab-viz"></div><p class="lab-say" aria-live="polite"></p><p class="small muted">線性近似是簡化模型，精確換算要查標準表。</p>';
    const ti = el.querySelector('#s131-t'), ai = el.querySelector('#s131-alpha');
    const X = t => 42 + (t + 50) * 1.5, Y = v => 200 - (v - 70) * 1.8;
    const ticksX = [-50, 0, 50, 100, 150].map(t => '<line x1="' + X(t) + '" y1="200" x2="' + X(t) + '" y2="206" class="ln"/><text x="' + X(t) + '" y="222" class="ts tc">' + num(t) + '</text>').join('');
    const ticksY = [80, 100, 120, 140, 160].map(v => '<line x1="36" y1="' + Y(v) + '" x2="42" y2="' + Y(v) + '" class="ln"/><text x="33" y="' + (Y(v) + 5) + '" class="ts" text-anchor="end">' + v + '</text>').join('');
    function draw() {
      const temp = +ti.value, alpha = +(+ai.value).toFixed(5);
      ti.parentElement.querySelector('output').textContent = num(temp) + '°C';
      ai.parentElement.querySelector('output').textContent = alpha + '/°C';
      const r = pt100R(temp, alpha), x = X(temp), y = Y(r).toFixed(1);
      el.querySelector('.lab-viz').innerHTML = '<svg viewBox="0 0 360 246" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pt100 電阻隨溫度直線上升：' + num(temp) + ' 度時 ' + ohm(r) + ' 歐姆">'
        + '<line x1="42" y1="200" x2="342" y2="200" class="ln"/><line x1="42" y1="200" x2="42" y2="24" class="ln"/>' + ticksX + ticksY
        + '<text x="6" y="17" class="ts">電阻（Ω）</text><text x="192" y="242" class="ts tc">溫度（°C）</text>'
        + '<polyline points="42,' + y + ' ' + x + ',' + y + ' ' + x + ',200" class="ln dash"/>'
        + '<line x1="' + X(-50) + '" y1="' + Y(pt100R(-50, alpha)).toFixed(1) + '" x2="' + X(150) + '" y2="' + Y(pt100R(150, alpha)).toFixed(1) + '" class="la"/>'
        + '<circle cx="' + x + '" cy="' + y + '" r="6" class="acc"/></svg>';
      el.querySelector('.lab-say').innerHTML = 'R＝100×(1＋' + alpha + '×' + (temp < 0 ? '(' + num(temp) + ')' : temp) + ')＝<b>' + ohm(r) + ' Ω</b>';
    }
    ti.oninput = ai.oninput = draw;
    draw();
  }

  root.AIOTLab.register('s1-31-scale', scaleLab);
  root.AIOTLab.register('s1-31-pt100', pt100Lab);
})(this);
