/* Lab for s2-13: replay protection on a cold-room door lock. Pure logic is exported for tests; the DOM part runs only in a browser. */
(function (root) {
  'use strict';

  const MODES = [
    {id: 'sig', name: '只有簽章', fields: []},
    {id: 'window', name: '簽章＋時間窗', fields: ['ts']},
    {id: 'seq', name: '簽章＋序號', fields: ['seq']},
    {id: 'nonce', name: '簽章＋nonce', fields: ['nonce']},
    {id: 'both', name: '簽章＋時間窗＋nonce', fields: ['ts', 'nonce']},
  ];
  const CMD = {open: '開門', lock: '上鎖', status: '查電量'};
  const NONCE_CAP = 3;
  const DEFAULT_WINDOW = 30;

  const at = (h, m, s) => h * 3600 + m * 60 + (s || 0);
  function fmt(t) {
    const p = n => String(n).padStart(2, '0');
    return p(Math.floor(t / 3600) % 24) + ':' + p(Math.floor(t / 60) % 60) + ':' + p(t % 60);
  }

  function newLock() {
    return {door: 'locked', last: 40, used: [], clock: at(8, 0)};
  }

  // Every message here carries a valid signature. Checks run in order: time window, sequence, nonce. Returns a new lock state.
  function receive(lock, mode, msg, win) {
    const m = MODES.find(x => x.id === mode);
    if (!m) throw new Error('unknown mode ' + mode);
    const w = win == null ? DEFAULT_WINDOW : win;
    const now = msg.arrive;
    const after = Object.assign({}, lock, {used: lock.used.slice(), clock: now});
    const no = (code, reason) => ({accepted: false, code, reason, after});
    const notes = [];
    if (m.fields.includes('ts')) {
      const diff = Math.abs(now - msg.ts);
      if (diff > w) return no('expired', '訊息時間 ' + fmt(msg.ts) + '，門鎖時鐘 ' + fmt(now) + '，相差 ' + diff + ' 秒，超過 ' + w + ' 秒的時間窗。');
      notes.push('時間相差 ' + diff + ' 秒，在時間窗內');
    }
    if (m.fields.includes('seq')) {
      if (msg.seq <= lock.last) return no('seq', '序號 ' + msg.seq + ' 不大於記住的 ' + lock.last + '。');
      notes.push('序號 ' + msg.seq + ' 大於記住的 ' + lock.last);
      after.last = msg.seq;
    }
    if (m.fields.includes('nonce')) {
      if (lock.used.includes(msg.nonce)) return no('nonce', 'nonce ' + msg.nonce + ' 已經用過。');
      notes.push('nonce ' + msg.nonce + ' 不在記憶中');
      after.used.push(msg.nonce);
      while (after.used.length > NONCE_CAP) after.used.shift();
    }
    if (msg.cmd === 'open') after.door = 'open';
    if (msg.cmd === 'lock') after.door = 'locked';
    return {accepted: true, code: 'ok', reason: '簽章正確' + (notes.length ? '，' + notes.join('，') : '，門鎖沒有其他檢查') + '。', after};
  }

  function outcome(from, accepted) {
    if (from === 'attacker') return accepted ? 'breach' : 'stopped';
    return accepted ? 'pass' : 'false-reject';
  }
  const OUTCOME = {pass: '通過', 'false-reject': '誤擋', stopped: '擋下', breach: '得逞'};

  const msg = (from, cmd, seq, nonce, ts, arrive, label) => ({kind: 'msg', from, cmd, seq, nonce, ts, arrive, label});
  const OPEN41 = msg('app', 'open', 41, 'a7f3', at(8, 0), at(8, 0, 1), '手機開門');
  const LOCK42 = msg('app', 'lock', 42, '9c20', at(8, 0, 15), at(8, 0, 16), '手機上鎖');
  const replay41 = (arrive, label) => Object.assign({}, OPEN41, {from: 'attacker', arrive, label});

  const SCENARIOS = [
    {id: 'replay', name: '錄下再重送', desc: '攻擊者在倉庫附近錄下一則合法的開門訊息，先在幾秒後、再到晚上各送一次。', steps: [
      OPEN41, LOCK42, replay41(at(8, 0, 25), '攻擊者馬上重送'), replay41(at(20, 0), '攻擊者晚上重送'),
    ], lesson: '簽章只證明「是真的」，不證明「是新的」。時間窗只縮短可重放的時間，窗內仍擋不住；序號與 nonce 認得出用過的訊息。'},
    {id: 'hold', name: '扣住晚點才送', desc: '這次攻擊者不是重送，而是干擾訊號，讓門鎖收不到合法訊息，再留到晚上才放出去。', steps: [
      {kind: 'event', at: at(8, 0, 1), label: '手機送出開門，訊號被干擾，門鎖沒有收到'},
      Object.assign({}, OPEN41, {from: 'attacker', arrive: at(20, 0), label: '攻擊者放出扣住的訊息'}),
    ], lesson: '這則訊息門鎖從沒看過，所以序號與 nonce 都放行：它們只分辨「用過沒」，不分辨「多久以前」。要限制時效得靠時間，因此實務常把時間窗和 nonce 搭配使用。'},
    {id: 'reorder', name: '亂序：後發的先到', desc: '手機連送開門（序號 41）與查電量（序號 42），但走不同路徑，查電量先到。', steps: [
      msg('app', 'status', 42, '51be', at(8, 0, 2), at(8, 0, 3), '查電量先到'),
      msg('app', 'open', 41, 'a7f3', at(8, 0), at(8, 0, 6), '開門後到'),
      msg('app', 'open', 43, '3e88', at(8, 0, 10), at(8, 0, 11), '手機再按一次'),
    ], lesson: '「不大於上次就拒絕」的嚴格序號會誤擋後到的合法訊息，使用者只能重按。UDP 這類不保證順序的傳輸常改用滑動視窗：容許小範圍亂序，並記住窗內哪些序號收過。'},
  ];

  function runScenario(id, mode, win) {
    const s = SCENARIOS.find(x => x.id === id);
    if (!s) throw new Error('unknown scenario ' + id);
    let lock = newLock();
    const rows = s.steps.map(step => {
      if (step.kind === 'event') {
        lock = Object.assign({}, lock, {clock: step.at});
        return {step, after: lock};
      }
      const r = receive(lock, mode, step, win);
      lock = r.after;
      return {step, accepted: r.accepted, code: r.code, reason: r.reason, outcome: outcome(step.from, r.accepted), after: r.after};
    });
    return {rows, initial: newLock(), final: lock};
  }

  function compare(id, win) {
    return MODES.map(m => {
      const r = runScenario(id, m.id, win);
      return {mode: m.id, name: m.name, outcomes: r.rows.map(x => x.outcome || null)};
    });
  }

  // Steps whose outcome depends on the protection: the only columns worth comparing.
  function diffSteps(cmp) {
    return cmp[0].outcomes.map((_, i) => i).filter(i => cmp.some(c => c.outcomes[i] !== cmp[0].outcomes[i]));
  }

  // The packet as seen on the wire under one protection mode.
  function packetText(step, mode) {
    const m = MODES.find(x => x.id === mode);
    const parts = [CMD[step.cmd]];
    if (m.fields.includes('ts')) parts.push('ts=' + fmt(step.ts));
    if (m.fields.includes('seq')) parts.push('seq=' + step.seq);
    if (m.fields.includes('nonce')) parts.push('nonce=' + step.nonce);
    parts.push('簽章對');
    return parts.join(' · ');
  }

  const api = {MODES, SCENARIOS, NONCE_CAP, DEFAULT_WINDOW, at, fmt, newLock, receive, outcome, runScenario, compare, diffSteps, packetText};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  // ----- DOM -----
  const {esc, $$, radios, slider} = root.AIOTLab;

  function replayLab(el) {
    let scen = SCENARIOS[0], modeIdx = 0, win = DEFAULT_WINDOW, idx = 0, last = '';
    el.innerHTML = '<h3>實驗：冷藏庫門鎖擋得住重放嗎？</h3><p class="small">選一個情境和一種防護，再把訊息一則則送到門鎖，猜它會接受還是拒絕。換防護時，前面的步驟會重算。</p>' +
      '<div class="chips" role="group" aria-label="情境">' + SCENARIOS.map((s, i) => '<button type="button" data-s="' + i + '">' + esc(s.name) + '</button>').join('') + '</div>' +
      '<div class="lab-form">' + radios('rp-mode', '門鎖的防護', MODES.map(m => m.name), modeIdx) + '</div>' + slider('rp-win', '時間窗', 10, 120, 5, win, ' 秒') +
      '<p class="rp-desc"></p><div class="rp-log"></div><p class="lab-say rp-say" aria-live="polite" hidden></p>' +
      '<p class="rp-state"></p>' +
      '<div class="guess rp-next"><p class="rp-preview"></p><div class="row rp-gs"><button type="button" class="btn ghost" data-g="1">猜接受</button><button type="button" class="btn ghost" data-g="0">猜拒絕</button></div><div class="row rp-ev"><button type="button" class="btn ghost" data-go>繼續</button></div></div>' +
      '<div class="rp-end" hidden></div><p><button type="button" class="linkbtn" data-reset>這個情境重來</button></p>' +
      '<p class="small muted">簡化模型：每則訊息的簽章都驗得過，門鎖只記最近 ' + NONCE_CAP + ' 個 nonce。實機還有重試、回覆確認與金鑰管理。</p>';
    const q = s => el.querySelector(s);
    const desc = q('.rp-desc'), state = q('.rp-state'), log = q('.rp-log'), say = q('.rp-say'), next = q('.rp-next'), preview = q('.rp-preview'), end = q('.rp-end'), reset = q('[data-reset]'), go = q('[data-go]'), gs = q('.rp-gs'), ev = q('.rp-ev'), winBox = q('.lab-slider');
    const guessBtns = $$('[data-g]', el);

    // Only what this protection looks at: the door always, the clock for a time window, the memory for a sequence or a nonce.
    function stateText(m, lock) {
      const parts = ['門<b>' + (lock.door === 'open' ? '開著' : '上鎖') + '</b>'];
      if (m.fields.includes('ts')) parts.push('時鐘 ' + fmt(lock.clock));
      if (m.fields.includes('seq')) parts.push('收過的最大序號 ' + lock.last);
      if (m.fields.includes('nonce')) parts.push('用過的 nonce：' + (lock.used.join('、') || '還沒有'));
      return '<b>門鎖現在：</b>' + parts.join('；');
    }
    function draw() {
      const mode = MODES[modeIdx].id;
      const run = runScenario(scen.id, mode, win);
      const lock = idx ? run.rows[idx - 1].after : run.initial;
      $$('[data-s]', el).forEach(b => b.setAttribute('aria-pressed', String(SCENARIOS[+b.dataset.s] === scen)));
      winBox.hidden = !MODES[modeIdx].fields.includes('ts');
      desc.innerHTML = '<b>情境：' + esc(scen.name) + '</b><br>' + esc(scen.desc);
      state.innerHTML = stateText(MODES[modeIdx], lock);
      const shown = run.rows.slice(0, idx);
      log.innerHTML = shown.length ? '<div class="lanes"><div class="lane-h"><span>傳送方</span><span>門鎖</span></div>' + shown.map((r, i) => {
        if (r.step.kind === 'event') return '<div class="lane"><span class="note">' + (i + 1) + '. ' + esc(r.step.label) + '</span></div>';
        const bad = r.outcome === 'breach' || r.outcome === 'false-reject';
        return '<div class="lane out' + (bad ? ' lost' : '') + '"><span class="pkt">' + esc(packetText(r.step, mode)) + '</span><span class="note">' + (i + 1) + '. ' + esc(r.step.label) + '，' + fmt(r.step.arrive) + ' 抵達。<b>' + (r.accepted ? '✓ 接受' : '✕ 拒絕') + '（' + OUTCOME[r.outcome] + '）</b>：' + esc(r.reason) + '</span></div>';
      }).join('') + '</div>' : '';
      say.textContent = last; say.hidden = !last;
      const step = scen.steps[idx];
      next.hidden = !step;
      if (step) {
        const isEvent = step.kind === 'event';
        preview.innerHTML = isEvent ? '<b>下一步：</b>' + esc(step.label) : '<b>下一則：</b>' + esc(step.label) + '，' + fmt(step.arrive) + ' 抵達<br><code>' + esc(packetText(step, mode)) + '</code>';
        gs.hidden = isEvent;
        ev.hidden = !isEvent;
      }
      end.hidden = !!step;
      if (!step) {
        const cmp = compare(scen.id, win), cols = diffSteps(cmp);
        end.innerHTML = '<p class="lab-say"><b>這個情境的重點：</b>' + esc(scen.lesson) + '</p>' +
          '<p class="small">同一情境換成其他防護（時間窗 ' + win + ' 秒）：</p><div class="tblwrap wide"><table><thead><tr><th>防護</th>' + cols.map(i => '<th>' + (i + 1) + '. ' + esc(scen.steps[i].label) + '</th>').join('') + '</tr></thead><tbody>' +
          cmp.map(c => '<tr><th>' + esc(c.name) + '</th>' + cols.map(i => '<td>' + OUTCOME[c.outcomes[i]] + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
      }
    }
    function advance(g) {
      const mode = MODES[modeIdx].id;
      const r = runScenario(scen.id, mode, win).rows[idx];
      idx++;
      last = '';
      if (g != null) last = (+g === (r.accepted ? 1 : 0) ? '猜對了：' : '和你猜的不同：') + '門鎖' + (r.accepted ? '接受' : '拒絕') + '了這則訊息。';
      draw();
      if (idx >= scen.steps.length) reset.focus({preventScroll: true});
      else if (r.step.kind === 'event') guessBtns[0].focus();
    }
    function restart(s) { if (s) scen = s; idx = 0; last = ''; draw(); }
    guessBtns.forEach(b => b.onclick = () => advance(b.dataset.g));
    go.onclick = () => advance(null);
    reset.onclick = () => { restart(); (scen.steps[0].kind === 'event' ? go : guessBtns[0]).focus(); };
    $$('[data-s]', el).forEach(b => b.onclick = () => restart(SCENARIOS[+b.dataset.s]));
    $$('input[name="rp-mode"]', el).forEach(i => i.onchange = () => { modeIdx = +i.value; last = ''; draw(); });
    const range = q('#rp-win'), out = q('output[for="rp-win"]');
    range.oninput = () => { win = +range.value; out.textContent = win + ' 秒'; last = ''; draw(); };
    draw();
  }

  root.AIOTLab.register('s2-13-replay', replayLab);
})(this);
