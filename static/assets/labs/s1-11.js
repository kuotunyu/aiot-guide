/* Lab for 1.1: pure logic is exported for tests; the DOM part runs only in a browser. */
(function (root) {
  'use strict';

  // ----- edge or cloud: a deliberately simple model -----
  const UPLINK_MBPS = 10;        // assumed uplink for every scenario
  const SOFT_VOLUME_GB = 10;     // above this per day, volume is worth a second look
  const SOFT_STABILITY = 99;     // below this percent, outages are worth a second look
  // Illustrative room for a model on each kind of device, in MB.
  const DEVICES = [
    {name: 'MCU', cap: 1},
    {name: '閘道器', cap: 256},
    {name: '工業電腦', cap: 4000},
  ];

  // FP32 stores a weight in 4 bytes and INT8 in 1, so weights take about a quarter of the space.
  function quantize(fp32MB) { return fp32MB / 4; }

  // kbps: KB per second of raw data; oneWayMs: one-way network delay; limitMs: allowed reaction time;
  // stability: percent of the day connected; modelMB: FP32 size; int8: boolean; device: index into DEVICES.
  function assess(x) {
    const mbps = x.kbps * 8 / 1000;
    const saturated = mbps >= UPLINK_MBPS;
    const sendMs = x.kbps * 8 / (UPLINK_MBPS * 1000) * 1000;   // time to upload one second of data
    const rttMs = 2 * x.oneWayMs + sendMs;
    const perDayGB = x.kbps * 86400 / 1e6;
    const downMin = (100 - x.stability) / 100 * 1440;
    const modelMB = x.int8 ? quantize(x.modelMB) : x.modelMB;
    const cap = DEVICES[x.device].cap;
    const fits = modelMB <= cap;
    const tooSlow = saturated || Math.round(rttMs) > x.limitMs;
    const heavy = perDayGB >= SOFT_VOLUME_GB;
    const shaky = x.stability < SOFT_STABILITY;
    let verdict;
    if (tooSlow && !fits) verdict = 'stuck';
    else if (tooSlow) verdict = 'edge';
    else if (!fits) verdict = 'cloud';
    else if (heavy || shaky) verdict = 'lean-edge';
    else verdict = 'either';
    return {mbps, saturated, sendMs, rttMs, perDayGB, downMin, modelMB, cap, fits, tooSlow, heavy, shaky, verdict};
  }

  const VERDICT = {
    stuck: '兩邊都卡住：雲端來不及，模型也放不進這個裝置。在「更多條件」裡可以試試量化、換較大的裝置，或重新檢視延遲上限。',
    edge: '判斷放邊緣：雲端趕不上要求，而模型放得進現場裝置。',
    cloud: '判斷放雲端：來得及，但模型放不進現場裝置。若要改放邊緣，就得先縮小模型或換硬體。',
    either: '兩邊都可行：這時看成本與管理方便，雲端通常較容易集中維護與更新。',
  };
  // Data volume and outages speak up only when they tip an otherwise open choice.
  function explain(r) {
    if (r.verdict !== 'lean-edge') return VERDICT[r.verdict];
    const why = [];
    if (r.heavy) why.push('全部上傳每天約 ' + fmtVolume(r.perDayGB));
    if (r.shaky) why.push('每天約斷線 ' + +r.downMin.toFixed(1) + ' 分鐘');
    return '兩邊都可行，但偏向邊緣：雲端來得及，不過' + why.join('，') + '。';
  }

  function fmtVolume(gb) { return (gb >= 100 ? gb.toFixed(0) : gb.toFixed(1)) + ' GB'; }
  function fmtMs(ms) { return ms >= 1000 ? +(ms / 1000).toFixed(2) + ' 秒' : Math.round(ms) + ' ms'; }
  function fmtMB(mb) { return mb >= 1000 ? +(mb / 1000).toFixed(2) + ' GB' : +mb.toFixed(2) + ' MB'; }

  const api = {UPLINK_MBPS, DEVICES, quantize, assess, explain, fmtVolume, fmtMs, fmtMB};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ----- DOM -----
  const {esc, $$, radios, slider} = root.AIOTLab;

  const STOPS = {
    kbps: [0.01, 0.1, 1, 5, 10, 20, 50, 100, 200, 500, 1000, 2000],
    oneWayMs: [5, 10, 20, 30, 40, 50, 80, 100, 150, 200, 300, 500],
    limitMs: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 60000],
    stability: [90, 95, 97, 98, 99, 99.5, 99.9, 99.99],
    modelMB: [0.5, 1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 4000, 8000],
  };
  // The first two stay in view; the rest wait under 更多條件.
  const FIELDS = [
    ['oneWayMs', '網路延遲（單程）', v => v + ' ms'],
    ['modelMB', '模型大小（未量化）', fmtMB],
    ['limitMs', '延遲上限（多久內要反應）', fmtMs],
    ['kbps', '每秒資料量', v => v + ' KB/秒'],
    ['stability', '連線穩定度', v => v + '%'],
  ];
  const PRESETS = [
    {name: '壓縮機振動保護', v: {kbps: 20, oneWayMs: 50, limitMs: 100, stability: 99, modelMB: 20, device: 1}},
    {name: '貨車車廂影像', v: {kbps: 500, oneWayMs: 80, limitMs: 1000, stability: 95, modelMB: 200, device: 1}},
    {name: '冷藏庫溫度趨勢', v: {kbps: 0.01, oneWayMs: 20, limitMs: 5000, stability: 99.9, modelMB: 5, device: 0}},
    {name: '探頭上的小模型', v: {kbps: 1, oneWayMs: 50, limitMs: 100, stability: 98, modelMB: 3, device: 0}},
  ];

  function labEdgeCloud(el) {
    const state = Object.assign({int8: false}, PRESETS[0].v);
    let active = 0;
    const sliders = fields => fields.map(([k, label]) => slider('ec-' + k, label, 0, STOPS[k].length - 1, 1, 0, '')).join('');
    el.innerHTML = '<h3>實驗：判斷放邊緣還是雲端</h3><p class="small">選一個情境，再拉滑桿：長條超過直線，那一邊就行不通。試試「探頭上的小模型」，模型縮到多小才放得進現場裝置？</p>'
      + '<div class="chips" role="group" aria-label="情境">' + PRESETS.map((p, i) => '<button type="button" data-p="' + i + '">' + esc(p.name) + '</button>').join('') + '</div>'
      + '<div class="lab-form">' + sliders(FIELDS.slice(0, 2)) + '</div>'
      + '<div class="lab-viz"></div><p class="lab-say" aria-live="polite"></p>'
      + '<details class="more"><summary>更多條件</summary><div class="lab-form">' + sliders(FIELDS.slice(2)) + radios('ec-device', '現場裝置', DEVICES.map(d => d.name), 0) + radios('ec-int8', '模型格式', ['FP32（未量化）', 'INT8（約 1/4）'], 0) + '</div></details>'
      + '<p class="small muted lab-note">簡化模型：往返時間＝單程延遲 × 2＋上傳一秒資料的時間（上行 ' + UPLINK_MBPS + ' Mbps），不含雲端計算；各裝置可放的模型大小是示意值。</p>';
    const say = el.querySelector('.lab-say'), viz = el.querySelector('.lab-viz');

    const picks = name => $$('input[name="' + name + '"]', el);
    function syncControls() {
      FIELDS.forEach(([k]) => { el.querySelector('#ec-' + k).value = STOPS[k].indexOf(state[k]); });
      picks('ec-device')[state.device].checked = true;
      picks('ec-int8')[+state.int8].checked = true;
    }
    // One row per question: a bar against its limit line, with the answer in words at the right.
    function bar(y, text, value, limit, bad, words) {
      const k = 340 / (Math.max(value, limit) * 1.1), x = (limit * k).toFixed(1);
      return '<text x="0" y="' + (y + 16) + '">' + esc(text) + '</text><text x="360" y="' + (y + 16) + '" class="tb ' + (bad ? 'fr' : 'ta') + '" text-anchor="end">' + words + '</text>'
        + '<rect x="0" y="' + (y + 27) + '" width="' + Math.max(3, value * k).toFixed(1) + '" height="18" rx="3" class="' + (bad ? 'bad' : 'ok') + '"/>'
        + '<line x1="' + x + '" y1="' + (y + 23) + '" x2="' + x + '" y2="' + (y + 49) + '" class="la"/>';
    }
    function drawViz(r) {
      const time = r.saturated ? '雲端：上傳要 ' + +r.mbps.toFixed(1) + ' Mbps／上行 ' + UPLINK_MBPS + ' Mbps' : '雲端：往返 ' + fmtMs(r.rttMs) + '／上限 ' + fmtMs(state.limitMs);
      const model = '邊緣：模型 ' + fmtMB(r.modelMB) + '／' + DEVICES[state.device].name + (state.device ? '' : ' ') + '可放 ' + fmtMB(r.cap);
      const w1 = r.tooSlow ? '來不及' : '來得及', w2 = r.fits ? '放得下' : '放不下';
      viz.innerHTML = '<svg viewBox="0 0 360 118" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + esc(time + '，' + w1 + '；' + model + '，' + w2) + '">'
        + (r.saturated ? bar(0, time, r.mbps, UPLINK_MBPS, true, w1) : bar(0, time, r.rttMs, state.limitMs, r.tooSlow, w1))
        + bar(66, model, r.modelMB, r.cap, !r.fits, w2) + '</svg>';
    }
    function draw() {
      $$('[data-p]', el).forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)));
      FIELDS.forEach(([k, , fmt]) => {
        const text = fmt(state[k]);
        const input = el.querySelector('#ec-' + k);
        input.closest('label').querySelector('output').textContent = text;
        input.setAttribute('aria-valuetext', text);
      });
      const r = assess(state);
      say.textContent = explain(r);
      drawViz(r);
    }
    FIELDS.forEach(([k]) => {
      el.querySelector('#ec-' + k).oninput = e => { state[k] = STOPS[k][+e.target.value]; active = -1; draw(); };
    });
    $$('[data-p]', el).forEach(b => b.onclick = () => {
      active = +b.dataset.p;
      Object.assign(state, PRESETS[active].v, {int8: false});
      syncControls(); draw();
    });
    picks('ec-device').forEach((i, n) => { i.onchange = () => { state.device = n; active = -1; draw(); }; });
    picks('ec-int8').forEach((i, n) => { i.onchange = () => { state.int8 = n === 1; active = -1; draw(); }; });
    syncControls(); draw();
  }

  root.AIOTLab.register('s1-11-edge-cloud', labEdgeCloud);
})(this);
