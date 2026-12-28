"use strict";
const POINTS = window.POINTS, CARDS = window.CARDS, FIGURES = window.FIGURES;
const cardById = Object.fromEntries(CARDS.map(c => [c.id, c]));
const pointByNo = Object.fromEntries(POINTS.map(p => [p.no, p]));
const SEG = { morning: "上午", afternoon: "下午", evening: "晚上" };
const SEG_RANGE = { morning: "第1–9条", afternoon: "第10–16条", evening: "第17–24条+论述" };
const ids = seg => CARDS.filter(c => c.segment === seg).map(c => c.id);
const ROUNDS = [
  { id: "m-learn", label: "上午首学", seg: "morning", cards: () => ids("morning"), shuffle: false },
  { id: "m-recall", label: "上午段末回忆", seg: "morning", cards: () => ids("morning"), shuffle: true },
  { id: "m-review", label: "下午开始前 · 复现上午", seg: "morning", cards: () => ids("morning"), shuffle: true },
  { id: "a-learn", label: "下午首学", seg: "afternoon", cards: () => ids("afternoon"), shuffle: false },
  { id: "a-recall", label: "下午段末回忆", seg: "afternoon", cards: () => ids("afternoon"), shuffle: true },
  { id: "a-review", label: "晚上开始前 · 复现下午", seg: "afternoon", cards: () => ids("afternoon"), shuffle: true },
  { id: "e-learn", label: "晚上首学", seg: "evening", cards: () => ids("evening"), shuffle: false },
  { id: "e-recall", label: "晚上段末回忆", seg: "evening", cards: () => ids("evening"), shuffle: true },
  { id: "night", label: "睡前全量自测", seg: "evening", cards: () => CARDS.map(c => c.id), shuffle: true },
  { id: "scan", label: "次日早晨 · 扫错卡", seg: "evening", cards: scanCards, shuffle: true },
];
function scanCards() {
  const wrong = CARDS.filter(c => ["fuzzy", "forgot"].includes((S.cards[c.id] || {}).grade)).map(c => c.id);
  return [...new Set([...wrong, "12-1", "13-1", "L-1", "L-2"])];
}
const KEY = "epm-crash-v1";
let S = load();
let view = "home";           // home | card | settle | overview | detail
let flipped = false;
let detailNo = null;
let filter = "all";
let undoSnap = null;
let toastTimer = null;

function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function freshState() {
  return { cards: {}, roundIdx: 0, queue: ids("morning"), roundStats: { remembered: 0, fuzzy: 0, forgot: 0 },
           roundWrong: [], overviewScroll: 0, startedAt: Date.now(), lastAt: Date.now() };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.queue)) return s; } catch (e) {}
  return freshState();
}
function save() { S.lastAt = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])); }
function md(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"); }
function cs(id) { return S.cards[id] || {}; }
function pointStatus(no) {
  const csList = CARDS.filter(c => c.point === no).map(c => cs(c.id));
  if (csList.every(c => c.grade === "remembered")) return "remembered";
  if (csList.some(c => c.grade === "forgot")) return "forgot";
  if (csList.some(c => c.grade === "fuzzy")) return "fuzzy";
  if (csList.some(c => c.seen)) return "learned";
  return "new";
}
const STATUS_TXT = { remembered: "记住", fuzzy: "模糊", forgot: "忘了", learned: "已学", new: "未学" };
function rememberedCount() { return POINTS.filter(p => p.no <= 24 && pointStatus(p.no) === "remembered").length; }
function learnedCount() { return POINTS.filter(p => p.no <= 24 && CARDS.filter(c => c.point === p.no).every(c => cs(c.id).seen)).length; }
function round() { return ROUNDS[S.roundIdx] || null; }
function figureHTML(no) {
  const f = FIGURES[no]; if (!f) return "";
  return `<figure class="figure"><figcaption>记忆${f.type} · 速记示意（自创记忆法，不是课本原图）</figcaption>${f.html}</figure>`;
}
function hookHTML(card) {
  const teacher = /老师原话/.test(card.hook);
  return `<div class="hook"><small>${teacher ? "老师原话口诀" : "速记钩子 · 自创记忆法，别写进卷子"}</small>${md(card.hook)}</div>`;
}

function renderTop() {
  const r = round();
  const rem = view === "card" || view === "home" ? S.queue.length : null;
  document.getElementById("top-progress").innerHTML =
    `已记住 <b>${rememberedCount()}/24</b> · 已学 ${learnedCount()}/24` +
    `<div class="bar"><i style="width:${rememberedCount() / 24 * 100}%"></i></div>` +
    (r ? `${esc(r.label)}${rem !== null ? ` · 本轮还剩 ${rem} 张` : ""}` : "全部轮次完成");
  document.getElementById("tab-study").classList.toggle("on", view !== "overview" && view !== "detail");
  document.getElementById("tab-overview").classList.toggle("on", view === "overview" || view === "detail");
}
function setActions(html) { document.getElementById("actionbar").innerHTML = html ? `<div class="inner">${html}</div>` : ""; }

function render() {
  renderTop();
  const app = document.getElementById("app");
  if (view === "home") renderHome(app);
  else if (view === "card") renderCard(app);
  else if (view === "settle") renderSettle(app);
  else if (view === "overview") renderOverview(app);
  else if (view === "detail") renderDetail(app);
  renderTop();
}

function segState(seg) {
  const pts = POINTS.filter(p => p.segment === seg && p.no <= 24);
  const rem = pts.filter(p => pointStatus(p.no) === "remembered").length;
  const r = round();
  const now = r && r.seg === seg;
  const done = pts.length && rem === pts.length;
  return `<div class="seg ${now ? "now" : ""} ${done ? "done" : ""}"><b>${SEG[seg]}${now ? `<small style="color:var(--red);font-size:12px"> ●现在</small>` : ""}</b>${SEG_RANGE[seg]}<br>记住 ${rem}/${pts.length} 条</div>`;
}
function renderHome(app) {
  const r = round();
  if (!r) {
    app.innerHTML = `<h1>全部轮次走完了</h1><p class="lede">已记住 ${rememberedCount()}/24 条。考前只扫没记住的，别全量重背。</p>
      <div class="panel"><div class="big-num">${rememberedCount()}<small style="font-size:20px;color:var(--muted)">/24 条记住</small></div></div>`;
    setActions(`<button class="btn primary" onclick="goOverview('not')">看没记住的</button>`);
    return;
  }
  app.innerHTML = `
    <h1>今天就干这一件事：<br>把24条背到能说出来</h1>
    <p class="lede">先遮住背面自己说，说不全就不许点“记住”。忘了的卡隔5张自动回炉。</p>
    <div class="panel">
      <div class="small">当前轮次</div>
      <div style="font-size:24px;font-weight:800">${esc(r.label)}</div>
      <div>本轮还剩 <b>${S.queue.length} 张</b> · 已记住 <b>${rememberedCount()}/24 条</b> · 已学 ${learnedCount()}/24 条</div>
      <div class="segments">${segState("morning")}${segState("afternoon")}${segState("evening")}</div>
      <div class="small">节奏：三段首学 → 段末回忆 → 间隔复现 → 睡前全量自测 → 次日早晨扫错卡。计算卡（第12、13条）动手在纸上算。</div>
    </div>
    <div class="panel rules"><b>三档标准，不许放水</b>
      <ul>
        <li><b>记住</b>：不看背面，要点说全、顺序不乱、数字界限不错。</li>
        <li><b>模糊</b>：主干想得起来，但漏点、顺序乱、数字拿不准。</li>
        <li><b>忘了</b>：说不出、说反、或看了背面才想起来。</li>
      </ul>
      <div class="small">一条考点所有卡都“记住”，这条才算过关。进度存在这台手机浏览器里，关掉重开接着背。</div>
    </div>
    <p class="small">次要操作：<button class="backlink" onclick="skipRound()">跳到下一轮</button> ·
    <button class="backlink danger" onclick="resetAll()">重置全部进度</button></p>`;
  setActions(`<button class="btn primary" onclick="startCard()">${S.queue.length ? "继续下一张卡" : "开始"}</button>`);
}

function currentCard() { return cardById[S.queue[0]]; }
function renderCard(app) {
  const card = currentCard();
  if (!card) { view = "settle"; render(); return; }
  const p = pointByNo[card.point];
  const st = cs(card.id);
  const meta = `<div class="card-meta">
      <span class="badge">${card.point <= 24 ? "第" + card.point + "条" : "论述"} · ${esc(p.name)}</span>
      <span class="badge page">${esc(p.page || "老师未提页码")}</span>
      <span class="badge">卡 ${esc(card.id)}${card.tag ? " · " + esc(card.tag) : ""}</span>
      ${st.red ? `<span class="badge red-card">红卡 · 连续忘了</span>` : ""}
      <span>本轮还剩 ${S.queue.length} 张</span></div>`;
  if (!flipped) {
    app.innerHTML = `${meta}<div class="flashcard">
      <div class="small">先自己说一遍，说完再翻面</div>
      <div class="q">${md(card.front)}</div>
      <p class="hint">说不全也没关系，翻面学完合上再复述，然后老实自评。</p></div>`;
    setActions(`<button class="btn primary" onclick="flip()">翻面核对</button>`);
  } else {
    app.innerHTML = `${meta}<div class="flashcard">
      <div class="q" style="font-size:19px">${md(card.front)}</div>
      <div class="answer">${figureHTML(card.point)}
      <ol>${card.back.map(b => `<li>${md(b)}</li>`).join("")}</ol>
      ${hookHTML(card)}
      ${card.note ? `<div class="note">提醒：${md(card.note)}</div>` : ""}
      </div></div>`;
    setActions(`
      <button class="btn grade-forgot" onclick="grade('forgot')">忘了<small>隔5张回炉</small></button>
      <button class="btn grade-fuzzy" onclick="grade('fuzzy')">模糊<small>下一轮再现</small></button>
      <button class="btn grade-remembered" onclick="grade('remembered')">记住<small>睡前确认</small></button>`);
  }
  window.scrollTo(0, 0);
}
function flip() {
  const card = currentCard(); if (!card) return;
  S.cards[card.id] = { ...cs(card.id), seen: true }; save();
  flipped = true; render();
}
function grade(g) {
  const card = currentCard(); if (!card) return;
  undoSnap = JSON.stringify(S);
  const prev = cs(card.id);
  const lapses = (prev.lapses || 0) + (g === "forgot" ? 1 : 0);
  const red = g === "forgot" && prev.grade === "forgot" ? true : (g === "remembered" ? false : !!prev.red);
  S.cards[card.id] = { ...prev, seen: true, grade: g, lapses, red,
    streak: g === "remembered" ? (prev.streak || 0) + 1 : 0,
    history: [...(prev.history || []), g] };
  S.roundStats[g]++;
  if (g !== "remembered" && !S.roundWrong.includes(card.id)) S.roundWrong.push(card.id);
  S.queue.shift();
  let msg;
  if (g === "forgot") {
    S.queue.splice(Math.min(5, S.queue.length), 0, card.id);
    msg = red ? "红卡：睡前单独过，次日第一个看它" : "已加入回炉，隔5张再来";
  } else if (g === "fuzzy") msg = "记为模糊，下一轮复现";
  else msg = "记住，睡前全量再确认一次";
  flipped = false; save();
  if (!S.queue.length) view = "settle";
  render(); toast(msg, true);
}
function toast(msg, undo) {
  const t = document.getElementById("toast");
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button onclick="undoGrade()">撤销</button>` : ""}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
}
function undoGrade() {
  if (!undoSnap) return;
  S = JSON.parse(undoSnap); undoSnap = null; save();
  flipped = true; view = "card";
  document.getElementById("toast").hidden = true;
  render();
}
function startCard() {
  if (!S.queue.length) { advanceRound(); return; }
  view = "card"; flipped = false; render();
}
function buildRound(idx) {
  const r = ROUNDS[idx]; if (!r) return [];
  const list = r.cards();
  return r.shuffle ? shuffle(list) : list;
}
function advanceRound() {
  S.roundIdx++;
  while (S.roundIdx < ROUNDS.length && !buildRound(S.roundIdx).length) S.roundIdx++;
  S.queue = S.roundIdx < ROUNDS.length ? buildRound(S.roundIdx) : [];
  S.roundStats = { remembered: 0, fuzzy: 0, forgot: 0 };
  S.roundWrong = [];
  save();
  view = S.roundIdx < ROUNDS.length ? "home" : "settle";
  render();
}
function skipRound() {
  if (!confirm("跳过本轮剩下的卡，直接进下一轮？")) return;
  S.queue = []; advanceRound();
}
function resetAll() {
  if (!confirm("重置全部进度？48张卡的自评和轮次都会清零。")) return;
  S = freshState(); save(); view = "home"; flipped = false; render();
  toast("已重置，从上午首学开始");
}
function renderSettle(app) {
  const r = round();
  const wrong = S.roundWrong.map(id => cardById[id]).filter(Boolean);
  const isLast = !r || S.roundIdx >= ROUNDS.length - 1;
  app.innerHTML = `
    <h1>${r ? esc(r.label) + "完成" : "全部轮次完成"}</h1>
    <div class="panel">
      <div>本轮自评：记住 <b>${S.roundStats.remembered}</b> · 模糊 <b>${S.roundStats.fuzzy}</b> · 忘了 <b>${S.roundStats.forgot}</b></div>
      <div>今天总进度：已记住 <b>${rememberedCount()}/24 条</b> · 已学 ${learnedCount()}/24 条</div>
    </div>
    <h2>错卡清单（${wrong.length}张）</h2>
    ${wrong.length ? wrong.map(c => `<button class="point-row" onclick="openDetail(${c.point})">
        <span class="no">${c.point <= 24 ? c.point : "论"}</span>
        <span class="grow"><span class="name">卡${esc(c.id)} · ${esc(pointByNo[c.point].name)}</span>
        <span class="sub">${esc(pointByNo[c.point].page || "老师未提页码")}</span></span>
        <span class="status ${cs(c.id).grade || ""}">${STATUS_TXT[cs(c.id).grade] || ""}</span></button>`).join("")
      : `<p class="lede">本轮没有错卡。别得意，睡前全量打乱再测一遍才算数。</p>`}`;
  if (wrong.length) {
    setActions(`<button class="btn" onclick="wrongDrill()">错卡回炉（${wrong.length}张）</button>
                <button class="btn primary" onclick="advanceRound()">${isLast ? "完成" : "进入下一轮"}</button>`);
  } else {
    setActions(`<button class="btn primary" onclick="advanceRound()">${isLast ? "完成" : "进入下一轮：" + esc((ROUNDS[S.roundIdx + 1] || {}).label || "")}</button>`);
  }
}
function wrongDrill() {
  S.queue = shuffle(S.roundWrong);
  S.roundWrong = [];
  S.roundStats = { remembered: 0, fuzzy: 0, forgot: 0 };
  save(); view = "card"; flipped = false; render();
}

/* ---------- 知识点总览（单独一栏，与背卡同源状态） ---------- */
function goOverview(f) { if (f) filter = f; view = "overview"; render(); }
function renderOverview(app) {
  const groups = ["morning", "afternoon", "evening"].map(seg => {
    const pts = POINTS.filter(p => p.segment === seg)
      .filter(p => filter === "all" || pointStatus(p.no) !== "remembered");
    if (!pts.length) return "";
    return `<h2 class="group-head">${SEG[seg]} <span>${SEG_RANGE[seg]}</span></h2>` + pts.map(p => {
      const st = pointStatus(p.no);
      return `<button class="point-row" onclick="openDetail(${p.no})">
        <span class="no">${p.no <= 24 ? p.no : "论"}</span>
        <span class="grow"><span class="name">${esc(p.name)}</span>
        <span class="sub">${esc(p.page || "老师未提页码")} · ${CARDS.filter(c => c.point === p.no).length}张卡</span></span>
        <span class="status ${st}">${STATUS_TXT[st]}</span></button>`;
    }).join("");
  }).join("");
  app.innerHTML = `
    <h1>知识点总览</h1>
    <p class="lede">24条全在这，点任意一条看详情。状态和背卡同步：已记住 <b>${rememberedCount()}/24</b> · 已学 ${learnedCount()}/24。</p>
    <div class="filters">
      <button class="${filter === "all" ? "on" : ""}" onclick="filter='all';render()">全部</button>
      <button class="${filter === "not" ? "on" : ""}" onclick="filter='not';render()">没记住的</button>
    </div>
    ${groups || `<p class="lede">没记住的清单是空的，24条全过关。</p>`}
    <p class="small" style="margin-top:18px">提醒：第8、9章老师录音未提，不能当不考。页码是老师说的第二版页码。</p>`;
  setActions("");
  requestAnimationFrame(() => window.scrollTo(0, S.overviewScroll || 0));
}
function openDetail(no) {
  if (view === "overview") { S.overviewScroll = window.scrollY; save(); }
  detailNo = no; view = "detail"; render(); window.scrollTo(0, 0);
}
function renderDetail(app) {
  const p = pointByNo[detailNo];
  const cards = CARDS.filter(c => c.point === p.no);
  const st = pointStatus(p.no);
  app.innerHTML = `
    <button class="backlink" onclick="goOverview()">← 返回总览</button>
    <div class="card-meta"><span class="badge">${p.no <= 24 ? "第" + p.no + "条" : "论述"} · ${SEG[p.segment]}段</span>
      <span class="badge page">${esc(p.page || "老师未提页码")}</span>
      <span class="status ${st}">${STATUS_TXT[st]}</span></div>
    <h1>${esc(p.name)}</h1>
    <p><b>背到什么程度：</b>${md(p.level)}</p>
    ${figureHTML(p.no)}
    ${cards.map(c => `<div class="panel">
      <div class="small">卡 ${esc(c.id)}${c.tag ? " · " + esc(c.tag) : ""} · ${STATUS_TXT[cs(c.id).grade] || "未学"}</div>
      <div style="font-weight:700;font-size:18px;margin:4px 0">${md(c.front)}</div>
      <ol>${c.back.map(b => `<li>${md(b)}</li>`).join("")}</ol>
      ${hookHTML(c)}
      ${c.note ? `<div class="note">提醒：${md(c.note)}</div>` : ""}
    </div>`).join("")}
    <h2>老师怎么强调</h2>
    <div class="teacher">${md(p.teacher)}</div>`;
  setActions(`<button class="btn primary" onclick="studyPoint(${p.no})">背这条的卡（${cards.length}张）</button>`);
}
function studyPoint(no) {
  const idsHere = CARDS.filter(c => c.point === no).map(c => c.id);
  S.queue = [...idsHere, ...S.queue.filter(id => !idsHere.includes(id))];
  save(); view = "card"; flipped = false; render();
  toast("已排到最前面，自评完回到主线继续");
}

document.getElementById("tab-study").onclick = () => { view = S.queue.length ? "home" : "settle"; render(); window.scrollTo(0, 0); };
document.getElementById("tab-overview").onclick = () => goOverview();
save();
(function initFromHash() {
  const h = (typeof location !== "undefined" && location.hash) || "";
  const m = h.match(/^#point-(\d+)$/);
  if (h === "#overview") view = "overview";
  else if (m && pointByNo[+m[1]]) { detailNo = +m[1]; view = "detail"; }
  else if (h === "#card" && S.queue.length) view = "card";
  render();
})();
