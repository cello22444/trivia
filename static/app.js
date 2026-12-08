/* 常识刷题 */
(() => {
'use strict';

const KEY_P = 'trv_progress_v1';
const KEY_S = 'trv_settings_v1';
const KEY_D = 'trv_daily_v1';
const GROUP = 10;

const STATIC_BASE = window.__STATIC_BASE__ || '';
const FALLBACK_BASE = window.__FALLBACK_BASE__ || '';
const DATA_VER = window.__DATA_VER__ || '';

const S = {
  data: null,
  banks: [],
  byKey: {},
  qmap: {},
  progress: {},
  daily: { d: {} },
  settings: { bank: '', groups: 3 },
  session: null,
};

const $ = id => document.getElementById(id);
const el = (t, c, h) => { const n = document.createElement(t); if (c) n.className = c; if (h != null) n.innerHTML = h; return n; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };

/* ---------- 存储 ---------- */
function loadJSON(k, def) {
  try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (e) { return def; }
}
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('当前打开方式无法保存进度'); } }

function dateKey(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function addToday(n) { const k = dateKey(); S.daily.d[k] = (S.daily.d[k] || 0) + (n || 1); saveJSON(KEY_D, S.daily); }
function todayCount() { return S.daily.d[dateKey()] || 0; }
function goalWords() { return (S.settings.groups || 3) * GROUP; }
function goalReached(k) { return (S.daily.d[k] || 0) >= goalWords(); }
function streakDays() {
  let n = 0; const cur = new Date();
  if (!goalReached(dateKey(cur))) cur.setDate(cur.getDate() - 1);
  for (let i = 0; i < 400; i++) {
    if (goalReached(dateKey(cur))) { n++; cur.setDate(cur.getDate() - 1); } else break;
  }
  return n;
}
function p(key) { return S.progress[key] || {}; }
function isWrong(key) { return p(key).last === 'no'; }

function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.add('hidden'), ms || 1900);
}

/* ---------- 数据 ---------- */
async function fetchJsonAny(bases, tries) {
  tries = tries || 3;
  for (let bi = 0; bi < bases.length; bi++) {
    const base = bases[bi];
    if (!base) continue;
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(base);
        if (!r.ok) throw new Error('http ' + r.status);
        return await r.json();
      } catch (e) {
        await new Promise(res => setTimeout(res, 400 * (i + 1)));
      }
    }
  }
  return null;
}

async function loadData() {
  if (window.__QUESTIONS__) { applyData(window.__QUESTIONS__); return; }
  const cached = await idbGet(CACHE_KEY);
  if (cached && cached.banks && cached.banks.length) { applyData(cached); return; }
  let d = null;
  const q = DATA_VER ? '?v=' + DATA_VER : '';
  if (STATIC_BASE) d = await fetchJsonAny([STATIC_BASE + '/data/questions.json' + q, FALLBACK_BASE + '/data/questions.json' + q]);
  else d = await fetchJsonAny(['/data/questions.json' + q]);
  if (!d) { toast('题库加载失败，请刷新重试', 4000); return; }
  applyData(d);
  idbPut(CACHE_KEY, d);
}

const CACHE_KEY = 'trv_q_d3e9837524';

function idbOpen() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no idb'));
    const req = indexedDB.open('trvdb', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('kv'); };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
function withTimeout(p, ms, fb) {
  return Promise.race([p.catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]);
}
function idbGet(k) {
  return withTimeout(idbOpen().then(db => new Promise(res => {
    const tx = db.transaction('kv', 'readonly').objectStore('kv').get(k);
    tx.onsuccess = () => res(tx.result || null);
    tx.onerror = () => res(null);
  })), 900, null);
}
function idbPut(k, v) {
  return withTimeout(idbOpen().then(db => new Promise(res => {
    const os = db.transaction('kv', 'readwrite').objectStore('kv');
    os.put(v, k);
    os.transaction.oncomplete = () => res(true);
    os.transaction.onerror = () => res(false);
  })), 15000, false);
}

function applyData(d) {
  S.data = d;
  S.banks = d.banks || [];
  S.byKey = {};
  S.qmap = {};
  S.banks.forEach(b => {
    S.byKey[b.key] = b;
    b.items.forEach(it => { S.qmap[b.key + ':' + it.id] = it; });
  });
  if (!S.settings.bank || !S.byKey[S.settings.bank]) S.settings.bank = S.banks[0] ? S.banks[0].key : '';
}

/* ---------- 首页 ---------- */
function curBank() { return S.byKey[S.settings.bank] || S.banks[0]; }

function totalWrong() {
  let n = 0;
  S.banks.forEach(b => b.items.forEach(q => { if (isWrong(b.key + ':' + q.id)) n++; }));
  return n;
}

function renderHome() {
  const wrap = $('bankCards');
  wrap.innerHTML = '';
  S.banks.forEach(b => {
    const due = b.items.filter(q => isWrong(b.key + ':' + q.id)).length;
    const card = el('div', 'bank-card' + (b.key === S.settings.bank ? ' on' : ''));
    card.innerHTML = '<div class="bc-main"><b>' + esc(b.name) + '</b><p>' + b.count + ' 题' +
      (due ? ' · 错题 ' + due : '') + '</p></div><div class="tick"></div>';
    card.addEventListener('click', () => {
      S.settings.bank = b.key;
      saveJSON(KEY_S, S.settings);
      renderHome();
    });
    wrap.appendChild(card);
  });

  $('wrongCount').textContent = totalWrong();
  $('wrongBtn').disabled = !totalWrong();
  renderPlan();
}

function renderPlan() {
  const goal = S.settings.groups || 3;
  const n = todayCount();
  const groups = Math.floor(n / GROUP);
  $('planGroups').textContent = Math.min(groups, goal) + ' / ' + goal;
  $('planWords').textContent = n;
  $('planWordsTotal').textContent = goal * GROUP;
  $('planBar').style.width = Math.min(100, n / (goal * GROUP) * 100) + '%';
  $('planStreak').textContent = streakDays();
  $('segGroups').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === goal));
  $('planHint').textContent = groups >= goal
    ? '今天已完成 ' + groups + ' 组，达标 🎉'
    : '1 组 = ' + GROUP + ' 题，今天还差 ' + (goal * GROUP - n) + ' 题（' + (goal - groups) + ' 组）';
}

/* ---------- 出题 ---------- */
function scoreOf(item, key) {
  const x = p(key);
  let s = (x.box || 0) * 10;
  if (!x.n) s -= 5;
  if (x.last === 'no') s -= 12;
  s -= (x.bad || 0) * 2;
  return s + Math.random() * 6;
}

function bankKeyOf(q) {
  for (let i = 0; i < S.banks.length; i++) {
    if (S.banks[i].items.indexOf(q) >= 0) return S.banks[i].key;
  }
  return S.banks[0] ? S.banks[0].key : '';
}

function startSession(items, title) {
  if (!items.length) { toast('没有可练的题'); return; }
  const scored = items.map(q => ({ q: q, s: scoreOf(q, bankKeyOf(q) + ':' + q.id) }))
    .sort((a, b) => a.s - b.s)
    .slice(0, GROUP * 3);
  const queue = shuffle(scored.map(x => x.q)).slice(0, GROUP);
  S.session = { queue: queue, i: -1, ok: 0, no: 0, wrong: [], answered: false, title: title };
  show('quiz');
  nextQuestion();
}

function nextQuestion() {
  const sess = S.session;
  if (!sess) return;
  sess.i++;
  sess.answered = false;
  if (sess.i >= sess.queue.length) return finish();

  const q = sess.queue[sess.i];
  const bankKey = bankKeyOf(q);
  sess.bankKey = bankKey;
  const bank = S.byKey[bankKey];

  $('qCount').textContent = (sess.i + 1) + ' / ' + sess.queue.length;
  $('qProgress').style.width = Math.round(sess.i / sess.queue.length * 100) + '%';
  $('qOk').textContent = '✓ ' + sess.ok;
  $('qNo').textContent = '✗ ' + sess.no;
  $('qBank').textContent = bank ? bank.name : '';
  $('qNo2').textContent = '第 ' + q.id + ' 题';
  $('qStem').textContent = q.q;

  const box = $('qOptions');
  box.innerHTML = '';
  q.o.forEach((text, i) => {
    const b = el('button', 'opt');
    b.innerHTML = '<span class="k">' + 'ABCD'[i] + '</span><span>' + esc(text) + '</span>';
    b.dataset.i = i;
    b.addEventListener('click', () => answer(b, q, bankKey));
    box.appendChild(b);
  });

  $('qReveal').classList.add('hidden');
  $('rNote').classList.add('hidden');
  $('nextBtn').disabled = true;
  $('nextBtn').textContent = (sess.i + 1 >= sess.queue.length) ? '看结果' : '下一题';
  sess.curQ = q;
  const db = $('dunnoBtn');
  if (db) db.classList.remove('hidden');
}

function answer(btn, q, bankKey) {
  const sess = S.session;
  if (sess.answered) return;
  sess.answered = true;
  const key = bankKey + ':' + q.id;
  const correct = btn ? (Number(btn.dataset.i) === q.a) : false;

  const opts = $('qOptions').querySelectorAll('.opt');
  opts.forEach(b => {
    b.disabled = true;
    const i = Number(b.dataset.i);
    if (i === q.a) b.classList.add('correct');
    else if (b === btn) b.classList.add('wrong');
    else b.classList.add('dim');
  });
  const db = $('dunnoBtn');
  if (db) db.classList.add('hidden');

  const x = p(key);
  x.n = (x.n || 0) + 1;
  x.box = x.box || 0;
  x.last = correct ? 'ok' : 'no';
  x.seen = Date.now();
  if (correct) { sess.ok++; x.ok = (x.ok || 0) + 1; x.box = Math.min(4, x.box + 1); }
  else { sess.no++; x.bad = (x.bad || 0) + 1; x.box = Math.max(0, x.box - 1); sess.wrong.push({ q: q, key: key }); }
  S.progress[key] = x;
  saveJSON(KEY_P, S.progress);
  addToday(1);

  $('qOk').textContent = '✓ ' + sess.ok;
  $('qNo').textContent = '✗ ' + sess.no;
  $('rAns').textContent = q.o[q.a];
  if (q.t) { $('rNote').textContent = q.t; $('rNote').classList.remove('hidden'); }
  $('qReveal').classList.remove('hidden');
  $('nextBtn').disabled = false;
}

function finish() {
  const sess = S.session;
  const total = (sess.ok + sess.no) || sess.queue.length;
  const acc = total ? Math.round(sess.ok / total * 100) : 0;
  $('rScore').textContent = acc + '%';
  $('rSummary').textContent = '共 ' + total + ' 题 · 正确 ' + sess.ok + ' · 错误 ' + sess.no;
  const goal = S.settings.groups || 3;
  const g = Math.floor(todayCount() / GROUP);
  $('rPlan').innerHTML = g >= goal
    ? '今日 <b>' + g + '/' + goal + '</b> 组 · 达标 🎉'
    : '今日 <b>' + g + '/' + goal + '</b> 组 · 还差 ' + (goal * GROUP - todayCount()) + ' 题';

  const list = $('rList');
  list.innerHTML = '';
  if (sess.wrong.length) {
    list.appendChild(el('p', 'hint', '这些题记一下：'));
    sess.wrong.forEach(w => {
      const q = w.q;
      const row = el('div', 'rrow');
      row.innerHTML = '<p>' + esc(q.q) + '</p><p class="ans">✓ ' + esc(q.o[q.a]) + '</p>';
      list.appendChild(row);
    });
  } else {
    list.appendChild(el('p', 'hint', '全对，这一组很稳。'));
  }
  $('retryWrong').style.display = sess.wrong.length ? '' : 'none';
  show('result');
  renderHome();
}

/* ---------- 统计 ---------- */
function renderStats() {
  const body = $('statsBody');
  body.innerHTML = '';
  S.banks.forEach(b => {
    let seen = 0, wrong = 0, done = 0;
    b.items.forEach(q => {
      const x = p(b.key + ':' + q.id);
      if (x.n) seen++;
      if (x.last === 'no') wrong++;
      if ((x.box || 0) >= 3) done++;
    });
    const blk = el('div', 'sblock');
    blk.innerHTML = '<h3>' + esc(b.name) + '</h3>' +
      '<div class="srow"><span>共 ' + b.count + ' 题</span><span>练过 ' + seen + '</span></div>' +
      '<div class="bar"><i style="width:' + (b.count ? seen / b.count * 100 : 0) + '%"></i></div>' +
      '<div class="srow" style="margin-top:8px"><span>已掌握（连对 3 次）</span><span>' + done + '</span></div>' +
      '<div class="bar"><i style="width:' + (b.count ? done / b.count * 100 : 0) + '%"></i></div>' +
      '<div class="srow" style="margin-top:8px"><span>当前错题</span><span>' + wrong + '</span></div>';
    body.appendChild(blk);
  });

  const goal = S.settings.groups || 3;
  const hb = el('div', 'sblock');
  hb.innerHTML = '<h3>每日打卡</h3>' +
    '<div class="srow"><span>今天</span><span>' + Math.floor(todayCount() / GROUP) + ' / ' + goal + ' 组（' + todayCount() + ' 题）</span></div>' +
    '<div class="bar"><i style="width:' + Math.min(100, todayCount() / (goal * GROUP) * 100) + '%"></i></div>' +
    '<div class="srow" style="margin-top:8px"><span>连续达标</span><span>' + streakDays() + ' 天</span></div>';
  body.appendChild(hb);
}

/* ---------- 视图 ---------- */
function show(name) {
  ['home', 'quiz', 'result', 'stats'].forEach(v => $('view-' + v).classList.toggle('hidden', v !== name));
  window.scrollTo(0, 0);
}

/* ---------- 事件 ---------- */
function bind() {
  $('startBtn').addEventListener('click', () => {
    const b = curBank();
    if (b) startSession(b.items, b.name);
  });

  $('wrongBtn').addEventListener('click', () => {
    const all = [];
    S.banks.forEach(b => b.items.forEach(q => { if (isWrong(b.key + ':' + q.id)) all.push(q); }));
    if (!all.length) { toast('还没有错题'); return; }
    startSession(all, '错题复习');
  });

  $('goStats').addEventListener('click', () => { show('stats'); renderStats(); });
  $('closeStats').addEventListener('click', () => { show('home'); renderHome(); });
  $('quitQuiz').addEventListener('click', () => { S.session = null; show('home'); renderHome(); });
  $('nextBtn').addEventListener('click', nextQuestion);
  $('dunnoBtn').addEventListener('click', () => {
    const sess = S.session;
    if (!sess || sess.answered) return;
    answer(null, sess.curQ, bankKeyOf(sess.curQ));
  });
  $('again').addEventListener('click', () => { const b = curBank(); startSession(b.items, b.name); });
  $('backHome').addEventListener('click', () => { show('home'); renderHome(); });
  $('retryWrong').addEventListener('click', () => {
    const list = ((S.session && S.session.wrong) || []).map(w => w.q);
    if (list.length) startSession(list, '错题重练');
  });
  $('resetProgress').addEventListener('click', () => {
    if (!confirm('清空练习记录与打卡？（题库不受影响）')) return;
    S.progress = {}; S.daily = { d: {} };
    saveJSON(KEY_P, S.progress); saveJSON(KEY_D, S.daily);
    renderStats(); renderHome(); toast('已清空');
  });
  $('segGroups').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    S.settings.groups = Number(b.dataset.v);
    saveJSON(KEY_S, S.settings);
    renderPlan(); renderStats();
  });

  document.addEventListener('keydown', e => {
    if ($('view-quiz').classList.contains('hidden')) return;
    if (e.key >= '1' && e.key <= '4') {
      const b = $('qOptions').querySelectorAll('.opt')[Number(e.key) - 1];
      if (b && !b.disabled) b.click();
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (!$('nextBtn').disabled) { e.preventDefault(); nextQuestion(); }
    }
  });
}

/* ---------- 启动 ---------- */
async function main() {
  S.progress = loadJSON(KEY_P, {});
  const daily = loadJSON(KEY_D, { d: {} });
  S.daily = daily && daily.d ? daily : { d: {} };
  const st = loadJSON(KEY_S, null);
  if (st) {
    if (st.bank) S.settings.bank = st.bank;
    if (st.groups) S.settings.groups = st.groups;
  }
  await loadData();
  bind();
  renderHome();
  show('home');

  const qs = new URLSearchParams(location.search);
  if (qs.get('stats')) { show('stats'); renderStats(); }
  if (qs.get('bank') && S.byKey[qs.get('bank')]) {
    S.settings.bank = qs.get('bank');
    renderHome();
  }
  if (qs.get('demo')) {
    const b = curBank();
    if (b) startSession(b.items, b.name);
    const ans = Number(qs.get('ans') || 0);
    if (ans) setTimeout(() => {
      const bs = $('qOptions').querySelectorAll('.opt');
      const btn = bs[Math.max(0, Math.min(3, ans - 1))];
      if (btn) btn.click();
    }, 150);
  }
}

main();
})();
