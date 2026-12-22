/* Labs for 1.2: pure logic is exported for tests; the DOM part runs only in a browser. */
(function (root) {
  'use strict';

  // ----- compressor alert threshold -----
  // Hand-written demo data, not real measurements. Vibration in mm/s. The two groups overlap from 3.7 to 5.2 on purpose.
  const HEALTHY = [1.6, 1.9, 2.1, 2.3, 2.4, 2.6, 2.7, 2.9, 3.0, 3.2, 3.3, 3.5, 3.6, 3.8, 4.0, 4.3, 4.7, 5.2];
  const FAILING = [3.7, 4.4, 4.9, 5.5, 6.2, 7.1];
  const T_MIN = 1.5, T_MAX = 7.5;

  // An alert fires when the reading is at or above the threshold.
  function confusion(threshold) {
    const falseAlarms = HEALTHY.filter(v => v >= threshold).length;
    const caught = FAILING.filter(v => v >= threshold).length;
    return {falseAlarms, caught, missed: FAILING.length - caught};
  }
  function tradeoffSay(c) {
    if (c.caught === 0) return '門檻高過所有讀值，完全不告警，實際上還是事後維修。';
    if (c.missed === 0 && c.falseAlarms === HEALTHY.length) return '每一台都在告警，等於沒有判斷。';
    if (c.missed === 0) return '即將故障的都抓到了，代價是 ' + c.falseAlarms + ' 台健康機台白跑一趟。告警太多時，人也會開始忽略它。';
    if (c.falseAlarms === 0) return '沒有誤報，每次告警都是真的，代價是漏掉 ' + c.missed + ' 台。';
    return '兩群讀值在這一段重疊，兩種錯誤都有；往哪邊調，都是拿一種換另一種。';
  }

  const api = {HEALTHY, FAILING, T_MIN, T_MAX, confusion, tradeoffSay};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ----- DOM -----
  const {esc, $$, slider} = root.AIOTLab;
  const X = v => 20 + (v - T_MIN) * 320 / (T_MAX - T_MIN);
  const dot = (v, y, id) => '<circle cx="' + X(v).toFixed(1) + '" cy="' + y + '" r="5" data-' + id + '="' + v + '"/>';

  function thresholdLab(el) {
    let t = 5.0;
    const ticks = [2, 3, 4, 5, 6, 7].map(v => '<line x1="' + X(v) + '" y1="118" x2="' + X(v) + '" y2="123" class="ln"/><text x="' + X(v) + '" y="137" class="ts tc">' + v + '</text>').join('');
    const legend = [[26, 'box', '未告警'], [92, 'warn', '誤報'], [146, 'ok', '抓到'], [200, 'bad dash', '漏報']].map(a => '<circle cx="' + a[0] + '" cy="177" r="5" class="' + a[1] + '"/><text x="' + (a[0] + 9) + '" y="182" class="ts">' + a[2] + '</text>').join('');
    el.innerHTML = '<h3>實驗：壓縮機告警門檻要設多少？</h3><p class="small">振動值達到門檻就告警。拖動門檻，看誤報與漏報怎麼變。</p>' +
      slider('s1-12-t', '告警門檻', T_MIN, T_MAX, 0.1, t.toFixed(1), ' mm/s') +
      '<div class="lab-viz"><svg viewBox="0 0 360 190" xmlns="http://www.w3.org/2000/svg" role="img">' +
      '<rect data-zone x="0" y="20" width="0" height="98" class="soft"/>' +
      '<text x="20" y="36" class="ts">健康 18 台</text>' + HEALTHY.map((v, i) => dot(v, i % 2 ? 60 : 46, 'h')).join('') +
      '<text x="20" y="84" class="ts">即將故障 6 台</text>' + FAILING.map(v => dot(v, 100, 'f')).join('') +
      '<line x1="20" y1="118" x2="340" y2="118" class="ln"/>' + ticks + '<text x="180" y="158" class="ts tc">振動值 mm/s（示範資料）</text>' +
      '<line data-line x1="0" y1="20" x2="0" y2="118" class="la"/><text data-label x="0" y="16" class="ts tc"></text>' + legend + '</svg></div>' +
      '<ul class="rank" data-counts></ul><p class="lab-say" aria-live="polite"></p>';
    const input = el.querySelector('input[type=range]'), output = el.querySelector('output');
    const svg = el.querySelector('svg'), zone = el.querySelector('[data-zone]'), line = el.querySelector('[data-line]'), label = el.querySelector('[data-label]');
    const counts = el.querySelector('[data-counts]'), say = el.querySelector('.lab-say');
    // The two tags use the colours of their dots in the picture, and turn green once that error is gone.
    const row = (cls, st, n, of, why) => '<li class="' + (n ? cls : 'ok') + '"><span class="st">' + esc(st) + '</span><b>' + n + '／' + of + ' 台</b><span class="why">' + esc(why) + '</span></li>';
    function draw() {
      const c = confusion(t), x = X(t);
      output.textContent = t.toFixed(1) + ' mm/s';
      zone.setAttribute('x', x); zone.setAttribute('width', 340 - x);
      line.setAttribute('x1', x); line.setAttribute('x2', x);
      label.setAttribute('x', Math.min(285, Math.max(75, x)));
      label.textContent = '門檻 ' + t.toFixed(1) + '，右邊告警';
      $$('[data-h]', svg).forEach(n => n.setAttribute('class', +n.dataset.h >= t ? 'warn' : 'box'));
      $$('[data-f]', svg).forEach(n => n.setAttribute('class', +n.dataset.f >= t ? 'ok' : 'bad dash'));
      svg.setAttribute('aria-label', '門檻 ' + t.toFixed(1) + ' mm/s：抓到 ' + c.caught + ' 台，誤報 ' + c.falseAlarms + ' 台，漏報 ' + c.missed + ' 台');
      counts.innerHTML =
        row('maybe', '誤報', c.falseAlarms, HEALTHY.length, '機器沒事卻告警，白跑一趟') +
        row('bad', '漏報', c.missed, FAILING.length, '沒有告警就突然壞掉');
      say.textContent = tradeoffSay(c);
    }
    input.oninput = () => { t = +input.value; draw(); };
    draw();
  }

  root.AIOTLab.register('s1-12-threshold', thresholdLab);
})(this);
