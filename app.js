"use strict";
const POINTS = window.POINTS, CARDS = window.CARDS, FIGURES = window.FIGURES, QUIZ = window.QUIZ || [], BANK = window.QUIZ_BANK || [];
const cardById = Object.fromEntries(CARDS.map(c => [c.id, c]));
const pointByNo = Object.fromEntries(POINTS.map(p => [p.no, p]));
const SEG = { a: "什么是项目，谁管谁", b: "项目跑偏了怎么办", c: "开始之前想清楚什么",
  d: "项目的钱怎么管", e: "项目的时间怎么算、怎么排", f: "事故和环境怎么管",
  g: "找谁来干，开工前谁准备", h: "论述框架" };
const SEG_RANGE = { a: "第1–3条", b: "第4–7条", c: "第8–9条", d: "第10–11条",
  e: "第12–16条", f: "第17–19条", g: "第20–24条", h: "三大目标" };
const SEG_ORDER = ["a", "b", "c", "d", "e", "f", "g", "h"];
const cardsOfPoints = nos => nos.flatMap(n => CARDS.filter(c => c.point === n).map(c => c.id));
const ROUNDS = [
  { id: "s1", label: "开局 · 项目、组织与控制（第1–6条）", points: [1, 2, 3, 4, 5, 6], cards: () => cardsOfPoints([1, 2, 3, 4, 5, 6]), shuffle: false },
  { id: "s2", label: "必考计算（先13参数，再12计算）", points: [13, 12], cards: () => cardsOfPoints([13, 12]), shuffle: false },
  { id: "s3", label: "策划与管钱（第8–11条）", points: [8, 9, 10, 11], cards: () => cardsOfPoints([8, 9, 10, 11]), shuffle: false },
  { id: "s4", label: "采购发包与施工准备（第20–24条）", points: [20, 21, 22, 23, 24], cards: () => cardsOfPoints([20, 21, 22, 23, 24]), shuffle: false },
  { id: "s5", label: "进度收尾（第14–16条）", points: [14, 15, 16], cards: () => cardsOfPoints([14, 15, 16]), shuffle: false },
  { id: "s6", label: "风险、安全、环境（第7、17–19条）", points: [7, 17, 18, 19], cards: () => cardsOfPoints([7, 17, 18, 19]), shuffle: false },
  { id: "s7", label: "论述框架（三大目标）", points: [25], cards: () => cardsOfPoints([25]), shuffle: false },
  { id: "night", label: "睡前错卡回炉（只看不会的）", points: [], cards: scanCards, shuffle: true },
  { id: "scan", label: "次日早晨 · 扫错卡", points: [], cards: scanCards, shuffle: true },
];
function scanCards() {
  const wrong = CARDS.filter(c => ["fuzzy", "forgot"].includes((S.cards[c.id] || {}).grade)).map(c => c.id);
  const must = CARDS.filter(c => [12, 13, 25].includes(c.point)).map(c => c.id);
  return [...new Set([...wrong, ...must])];
}
const KEY = "epm-crash-v2";
let S = load();
let view = "home";           // home | card | settle | overview | detail | quizHome | quiz | quizResult
let flipped = false;
let detailNo = null;
let detailBack = "overview";  // detail 返回的 view
let detailSub = null;
let quizIdx = 0;
let filter = "all";
let undoSnap = null;
let toastTimer = null;

function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function freshState() {
  return { cards: {}, roundIdx: 0, queue: ROUNDS[0].cards(), roundStats: { remembered: 0, fuzzy: 0, forgot: 0 },
           roundWrong: [], overviewScroll: 0, startedAt: Date.now(), lastAt: Date.now() };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.queue)) {
      /* 新增卡迁移：旧进度保留，没见过的新卡排进当前队列末尾 */
      s.cards = s.cards || {};
      CARDS.forEach(c => { if (!s.cards[c.id] && !s.queue.includes(c.id)) s.queue.push(c.id); });
      s.queue = s.queue.filter(id => cardById[id]);
      return s;
    }
  } catch (e) {}
  return freshState();
}
function save() { S.lastAt = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])); }
function md(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"); }
/* 保险：一条里塞了多个编号项（如“②…；③…”）自动拆成独立分点，一点一行 */
function splitSqueezed(arr) {
  const out = [];
  (arr || []).forEach(s => {
    const parts = String(s).split(/；(?=[①-⑩])/);
    parts.forEach((t, i) => {
      t = t.trim();
      if (i < parts.length - 1 && !/[。！？]$/.test(t)) t += "。";
      if (t) out.push(t);
    });
  });
  return out;
}
function backList(c) { return `<ol>${splitSqueezed(c.back).map(b => `<li>${md(String(b).replace(/^\s*\d+\s*[.、．)]\s*/, ""))}</li>`).join("")}</ol>`; }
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

const STORY = [
  ["1–3", "什么是项目，谁管谁", "先认清项目，再看工作和组织怎么安排", [1, 2, 3]],
  ["4–7", "项目跑偏了怎么办", "控制目标、比较计划和实际、应对风险", [4, 5, 6, 7]],
  ["8–9", "开始之前想清楚什么", "先想清建设什么，再想怎么建设", [8, 9]],
  ["10–11", "项目的钱怎么管", "不同阶段看不同费用文件，抓住重点阶段", [10, 11]],
  ["12–16", "项目的时间怎么算、怎么排", "先学参数再算网络计划，计算必考", [12, 13, 14, 15, 16]],
  ["17–19", "事故和环境怎么管", "事故原因、处理原则、环评事前", [17, 18, 19]],
  ["20–24", "找谁来干，开工前谁准备", "采购、承发包、介入时间、施工准备", [20, 21, 22, 23, 24]],
  ["论述", "三大目标框架", "进度、费用、质量一起写，结合案例", [25]],
];
function storyHTML(compact) {
  const inner = `<b>怎么背：24条分成七组，一条故事线</b>
    <div class="small">学习顺序网站已排好：先框架、趁清醒攻计算、再串策划和钱、集中攻采购、收尾、晚上只回炉错卡。点数字直接看那条。</div>` +
    STORY.map(([range, name, why, nos], i) => `
    <div class="story-row"><span class="story-no">${range}</span>
      <span class="grow"><b>${name}</b> <span class="small">${why}</span>
      <span class="chips">${nos.map(n => `<button onclick="openDetail(${n})">${n <= 24 ? n : "论"}</button>`).join("")}</span></span>
    </div>${i < STORY.length - 1 ? `<div class="story-arrow">↓</div>` : ""}`).join("");
  return compact
    ? `<details class="panel story fold-story"><summary>怎么背：24条故事线（点开看）</summary>${inner}</details>`
    : `<div class="panel story">${inner}</div>`;
}
function shortPage(p) {
  const t = p.page || "";
  const m = t.match(/(\d+\/\d+\s*页|\d+\s*[–-]\s*\d+\s*页|\d+\s*页起|\d+\s*页)/);
  if (/待核对/.test(t) && m) return m[1].replace(/\s/g, "") + "（待核对）";
  return m ? m[1].replace(/\s/g, "") : "老师未提页码";
}
function subsOf(p) { return (p.knowledge && p.knowledge.subs) || []; }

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
  document.getElementById("tab-study").classList.toggle("on", ["home", "card", "settle"].includes(view));
  document.getElementById("tab-overview").classList.toggle("on", view === "overview" || view === "detail");
  document.getElementById("tab-quiz").classList.toggle("on", view.startsWith("quiz"));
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
  else if (view === "quizHome") renderQuizHome(app);
  else if (view === "quizBankList") renderQuizBankList(app);
  else if (view === "quiz") renderQuiz(app);
  else if (view === "quizResult") renderQuizResult(app);
  else if (view === "quizBankResult") renderQuizBankResult(app);
  renderTop();
}

function segState(r) {
  const pts = (r.points || []).filter(n => n <= 24);
  if (!pts.length) return "";
  const rem = pts.filter(n => pointStatus(n) === "remembered").length;
  const now = round() && round().id === r.id;
  return `<div class="seg ${now ? "now" : ""} ${rem === pts.length ? "done" : ""}"><b>${esc(r.label.split("（")[0])}${now ? `<small style="color:var(--red);font-size:12px"> ●现在</small>` : ""}</b>记住 ${rem}/${pts.length} 条</div>`;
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
      <div class="segments">${ROUNDS.slice(0, 7).map(segState).join("")}</div>
      <div class="small">路线：开局框架 → 趁清醒攻必考计算 → 策划管钱 → 集中攻采购 → 进度收尾 → 风险安全环境 → 论述 → 睡前只回炉错卡。计算卡动手在纸上算。</div>
    </div>
    ${storyHTML()}
    <div class="panel"><b>一天走法（每段都这样走）</b>
      <ol class="steps">
        <li>先看上面七组逻辑图5分钟，知道这一段在故事里干什么。</li>
        <li>去总览逐条点开，先看“这条要背几个子知识点”，再看展开。</li>
        <li>回背卡自测：先自己说，说完翻面，老实自评。</li>
        <li>忘了的卡隔5张自动回炉；晚上只看不会和模糊的，别全量重背。</li>
      </ol>
      <div class="small">顺序不用你排，点“继续下一张卡”跟着走。睡前错卡回炉，次日早晨只扫错卡。</div>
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
      <span class="badge page">${esc(shortPage(p))}</span>
      ${card.sub ? `<span class="badge sub-badge">子知识点：${esc(card.sub)}</span>` : ""}
      ${st.red ? `<span class="badge red-card">红卡 · 连续忘了</span>` : ""}
      <span>本轮还剩 ${S.queue.length} 张</span></div>`;
  if (!flipped) {
    app.innerHTML = `${meta}<div class="flashcard">
      <div class="small">先自己说一遍，说完再翻面</div>
      <div class="q">${md(card.front)}</div>
      <p class="hint">${esc(p.method ? p.method.type : "")} · 背面 ${splitSqueezed(card.back).length} 个分点${card.sub ? ` · 考的是子知识点「${esc(card.sub)}」` : ""}。说不全也没关系，翻面学完合上再复述，然后老实自评。</p></div>`;
    setActions(`<button class="btn primary" onclick="flip()">翻面核对</button>`);
  } else {
    app.innerHTML = `${meta}<div class="flashcard">
      <div class="q" style="font-size:19px">${md(card.front)}</div>
      <div class="answer">${figureHTML(card.point)}
      ${backList(card)}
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
  if (!confirm(`重置全部进度？${CARDS.length}张卡的自评和轮次都会清零。`)) return;
  S = freshState(); save(); view = "home"; flipped = false; render();
  toast("已重置，从开局开始");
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
        <span class="sub">${esc(shortPage(pointByNo[c.point]))}</span></span>
        <span class="status ${cs(c.id).grade || ""}">${STATUS_TXT[cs(c.id).grade] || ""}</span></button>`).join("")
      : `<p class="lede">本轮没有错卡。睡前回炉再确认一遍才算数。</p>`}`;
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
  const groups = SEG_ORDER.map(seg => {
    const pts = POINTS.filter(p => p.segment === seg)
      .filter(p => filter === "all" || pointStatus(p.no) !== "remembered");
    if (!pts.length) return "";
    return `<h2 class="group-head">${SEG[seg]} <span>${SEG_RANGE[seg]}</span></h2>` + pts.map(p => {
      const st = pointStatus(p.no);
      return `<button class="point-row" onclick="openDetail(${p.no})">
        <span class="no">${p.no <= 24 ? p.no : "论"}</span>
        <span class="grow"><span class="name">${esc(p.name)}</span>
        <span class="sum">要背${subsOf(p).length}个：${esc(subsOf(p).map(x => x.name).join("、"))}</span>
        <span class="sub">${esc(shortPage(p))} · ${esc(p.method ? p.method.type : "")} · 题${bankStats(p.no).total}道答对${bankStats(p.no).right}${bankStats(p.no).passed ? " · 题已过关" : ""}</span></span>
        <span class="status ${st}">${STATUS_TXT[st]}</span></button>`;
    }).join("");
  }).join("");
  app.innerHTML = `
    <h1>知识点总览</h1>
    <p class="lede">24条全在这，点任意一条看详情。状态和背卡同步：已记住 <b>${rememberedCount()}/24</b> · 已学 ${learnedCount()}/24。页码为老师第二版。</p>
    ${storyHTML(true)}
    <div class="filters">
      <button class="${filter === "all" ? "on" : ""}" onclick="filter='all';render()">全部</button>
      <button class="${filter === "not" ? "on" : ""}" onclick="filter='not';render()">没记住的</button>
    </div>
    ${groups || `<p class="lede">没记住的清单是空的，24条全过关。</p>`}
    <p class="small" style="margin-top:18px">提醒：第8、9章老师录音未提，不能当不考。</p>`;
  setActions("");
  requestAnimationFrame(() => window.scrollTo(0, S.overviewScroll || 0));
}
function knowledgeHTML(p) {
  const subs = subsOf(p);
  if (!subs.length) return "";
  const circ = ["①","②","③","④","⑤","⑥","⑦","⑧"];
  return `<div class="panel knowledge">
    <div class="k-head">这条要背 ${subs.length} 个子知识点</div>
    <ol class="sub-list">${subs.map((x, i) => `<li><span class="circ">${circ[i] || i + 1}</span>${esc(x.name)}</li>`).join("")}</ol>
    ${subs.map((x, i) => `<div class="sub-block" id="sub-${p.no}-${i + 1}">
      <h3><span class="circ">${circ[i] || i + 1}</span>${esc(x.name)}</h3>
      <ul>${splitSqueezed(x.points).map(t => `<li>${md(t)}</li>`).join("")}</ul>
    </div>`).join("")}
  </div>`;
}
function openDetail(no, subIdx) {
  if (view === "overview") { S.overviewScroll = window.scrollY; save(); }
  if (view !== "detail") detailBack = view;
  detailNo = no; detailSub = subIdx || null; view = "detail"; render();
  if (detailSub) {
    const el = document.getElementById("sub-" + no + "-" + detailSub);
    if (el) { el.scrollIntoView({ block: "start" }); el.classList.add("sub-flash"); }
    else window.scrollTo(0, 0);
  } else window.scrollTo(0, 0);
}
function backFromDetail() {
  view = detailBack || "overview";
  render(); window.scrollTo(0, 0);
}
function renderDetail(app) {
  const p = pointByNo[detailNo];
  const cards = CARDS.filter(c => c.point === p.no);
  const st = pointStatus(p.no);
  const teacher = String(p.teacher || "").replace(/\[\d+:\d+\]/g, "");
  app.innerHTML = `
    <button class="backlink" onclick="backFromDetail()">← ${detailBack === "quizResult" || detailBack === "quizBankResult" ? "返回成绩单" : detailBack === "quiz" ? "返回答题" : detailBack === "quizBankList" ? "返回刷题清单" : "返回总览"}</button>
    <h1>${p.no <= 24 ? p.no + ". " : ""}${esc(p.name)}</h1>
    <div class="detail-meta">${esc(shortPage(p))} · ${SEG[p.segment]} · <span class="status ${st}">${STATUS_TXT[st]}</span></div>
    <div class="conclusion">${(p.headline && p.headline.length ? p.headline : [p.summary || ""]).map(l => { const i = l.indexOf("："); return i > 0 && i <= 8 ? `<div><span class="hl-label">${esc(l.slice(0, i + 1))}</span>${esc(l.slice(i + 1))}</div>` : `<div>${esc(l)}</div>`; }).join("")}</div>
    <p class="lede">${esc(p.summary || "")}</p>
    ${p.method ? `<p class="method">这条这样背：<b>${esc(p.method.type)}</b>，${esc(p.method.tip)}。</p>` : ""}
    ${knowledgeHTML(p)}
    ${figureHTML(p.no)}
    ${p.knowledge && p.knowledge.caution ? `<div class="note">易错/待核对：${md(p.knowledge.caution)}</div>` : ""}
    <h2>记忆卡片（自测）</h2>
    <p class="small">先自己说一遍，说完再点「看答案」核对。</p>
    ${cards.map(c => `<div class="panel">
      <div class="small">子知识点：${esc(c.sub || "")} · ${STATUS_TXT[cs(c.id).grade] || "未学"}</div>
      <div style="font-weight:700;font-size:18px;margin:4px 0">${md(c.front)}</div>
      <details class="answer-fold"><summary>看答案（${splitSqueezed(c.back).length}个分点）</summary>
      ${backList(c)}
      ${hookHTML(c)}
      ${c.note ? `<div class="note">提醒：${md(c.note)}</div>` : ""}
      </details>
    </div>`).join("")}
    ${detailQuestionsHTML(p)}
    <details class="fold"><summary>老师强调 · 背到什么程度</summary>
      <div class="teacher">${md(teacher)}</div>
      <p class="small">背到什么程度：${md(p.level)}</p>
    </details>`;
  setActions(`<button class="btn primary" onclick="studyPoint(${p.no})">背这条的卡（${cards.length}张）</button>`);
}
function studyPoint(no) {
  const idsHere = CARDS.filter(c => c.point === no).map(c => c.id);
  S.queue = [...idsHere, ...S.queue.filter(id => !idsHere.includes(id))];
  save(); view = "card"; flipped = false; render();
  toast("已排到最前面，自评完回到主线继续");
}



/* ---------- 模拟题：模拟卷 + 按知识点刷题（进度与背卡分开存，详情页题区同源） ---------- */
const QKEY = "epm-quiz-v1";
const QTYPE = { single: "单选题", judge: "判断改错", short: "简答题", calc: "计算题", essay: "论述题" };
const QTYPE_ORDER = ["single", "judge", "short", "calc", "essay"];
let Q = loadQuiz();
let quizMode = "mock";       // mock | bank | wrong
let quizPoint = null;        // bank 模式当前条号
let quizList = QUIZ;         // 当前刷题列表
function loadQuiz() {
  try {
    const q = JSON.parse(localStorage.getItem(QKEY));
    if (q && q.answers) { q.bank = q.bank || {}; return q; }
  } catch (e) {}
  return { answers: {}, bank: {} };
}
function saveQuiz() { localStorage.setItem(QKEY, JSON.stringify(Q)); }
function qKey(q) { return q.id || ("m" + q.no); }
function qa(q) { return (q.id ? Q.bank[q.id] : Q.answers[q.no]) || {}; }
function setQa(q, patch) {
  if (q.id) Q.bank[q.id] = { ...qa(q), ...patch };
  else Q.answers[q.no] = { ...qa(q), ...patch };
  saveQuiz();
}
function findQ(key) { return BANK.find(q => q.id === key) || QUIZ.find(q => "m" + q.no === key); }
function quizAnswered(q) {
  const a = qa(q);
  if (q.type === "single") return a.choice !== undefined;
  if (q.type === "judge") return a.choice !== undefined && !!a.revealed;
  return !!a.revealed && !!a.self;
}
function quizWrong(q) {
  const a = qa(q);
  if (!quizAnswered(q)) return false;
  if (q.type === "single") return a.choice !== q.answer;
  if (q.type === "judge") return a.choice !== q.verdict;
  return a.self === "forgot";
}
function quizRight(q) { return quizAnswered(q) && !quizWrong(q); }
function bankOf(no) { return BANK.filter(q => q.point === no); }
function bankStats(no) {
  const list = bankOf(no);
  const subs = subsOf(pointByNo[no] || {});
  const covered = new Set(list.map(q => q.subIdx));
  const subRight = subs.filter((s, i) => {
    const qs = list.filter(q => q.subIdx === i + 1);
    return qs.length && qs.every(quizRight);
  }).length;
  return { total: list.length, done: list.filter(quizAnswered).length,
    right: list.filter(quizRight).length, wrong: list.filter(quizWrong).length,
    subsTotal: subs.length, subsCovered: covered.size, subsRight: subRight,
    passed: list.length > 0 && list.every(quizRight) };
}
function bankWrongList() { return BANK.filter(quizWrong); }
function quizDoneCount(list) { return (list || QUIZ).filter(quizAnswered).length; }
function quizTypeDone(t) { return QUIZ.filter(q => q.type === t && quizAnswered(q)).length; }
function goQuizHome() { view = "quizHome"; render(); window.scrollTo(0, 0); }
function goQuizBankList() { view = "quizBankList"; render(); window.scrollTo(0, 0); }
function startQuizList(list, mode, point, idx) {
  quizList = list; quizMode = mode; quizPoint = point || null;
  quizIdx = Math.min(Math.max(idx || 0, 0), Math.max(list.length - 1, 0));
  view = "quiz"; render(); window.scrollTo(0, 0);
}
function startQuiz(idx) { startQuizList(QUIZ, "mock", null, idx); }
function startQuizType(t) {
  const firstOpen = QUIZ.findIndex(q => q.type === t && !quizAnswered(q));
  const first = QUIZ.findIndex(q => q.type === t);
  startQuiz(firstOpen >= 0 ? firstOpen : first);
}
function continueQuiz() {
  const i = QUIZ.findIndex(q => !quizAnswered(q));
  if (i < 0) { view = "quizResult"; render(); window.scrollTo(0, 0); }
  else startQuiz(i);
}
function startBankPoint(no) {
  const list = bankOf(no);
  const i = list.findIndex(q => !quizAnswered(q));
  startQuizList(list, "bank", no, i >= 0 ? i : 0);
}
function startBankWrong() {
  const list = bankWrongList();
  if (!list.length) { toast("没有错题"); return; }
  startQuizList(list, "wrong", null, 0);
}
function resetQuiz() {
  if (!confirm("重做模拟卷？只清模拟卷记录，背卡和刷题进度不动。")) return;
  Q.answers = {}; saveQuiz(); quizIdx = 0;
  view = "quizHome"; render(); window.scrollTo(0, 0);
  toast("模拟卷已清零，重新开始");
}
function resetBankPoint(no) {
  if (!confirm("重刷第" + no + "条的题？只清这条的答题记录。")) return;
  bankOf(no).forEach(q => delete Q.bank[q.id]);
  saveQuiz(); render(); toast("这条的题已清零");
}
function resetBankAll() {
  if (!confirm("重做全部按知识点刷题？只清刷题记录，背卡和模拟卷不动。")) return;
  Q.bank = {}; saveQuiz(); render(); toast("刷题记录已清零");
}
function renderQuizHome(app) {
  const done = quizDoneCount(QUIZ);
  const singleRight = QUIZ.filter(q => q.type === "single" && qa(q).choice === q.answer).length;
  const bankDone = quizDoneCount(BANK);
  const passedPts = POINTS.filter(p => bankStats(p.no).passed).length;
  const wrongN = bankWrongList().length;
  app.innerHTML = `
    <h1>模拟题</h1>
    <p class="lede">老师五种题型：单选、判断改错、简答、计算、论述。答案默认隐藏，先自己答，再看解析。进度存在这台手机浏览器里，刷新不丢。</p>
    <button class="point-row entry-row" onclick="continueQuiz()">
      <span class="grow"><span class="name">模拟卷（${QUIZ.length}题）</span>
      <span class="sub">一整套小模拟：单选8 · 判断改错4 · 简答3 · 计算1 · 论述1</span>
      <span class="sub">已答 ${done}/${QUIZ.length} · 单选答对 ${singleRight}/8</span></span>
      <span class="status ${done === QUIZ.length ? "remembered" : done ? "learned" : "new"}">${done === QUIZ.length ? "答完" : done ? "继续" : "开始"}</span></button>
    <button class="point-row entry-row" onclick="goQuizBankList()">
      <span class="grow"><span class="name">按知识点刷题（${BANK.length}题）</span>
      <span class="sub">24条每条都有题，每个子知识点至少考一道，全答对才算这条过关</span>
      <span class="sub">已答 ${bankDone}/${BANK.length} · 题已过关 ${passedPts}/25 条${wrongN ? " · 错题 " + wrongN + " 道" : ""}</span></span>
      <span class="status ${bankDone ? "learned" : "new"}">${bankDone ? "继续" : "开始"}</span></button>
    ${wrongN ? `<button class="point-row entry-row" onclick="startBankWrong()">
      <span class="grow"><span class="name">只刷错题（${wrongN}道）</span>
      <span class="sub">答对了才从错题清单消失</span></span>
      <span class="status forgot">错题</span></button>` : ""}
    <h2>模拟卷按题型跳着答</h2>
    ${QTYPE_ORDER.map(t => {
      const list = QUIZ.filter(q => q.type === t);
      const d = quizTypeDone(t);
      return `<button class="point-row" onclick="startQuizType('${t}')">
        <span class="grow"><span class="name">${QTYPE[t]}（${list.length}题）</span>
        <span class="sub">已答 ${d}/${list.length}</span></span>
        <span class="status ${d === list.length ? "remembered" : d ? "learned" : "new"}">${d === list.length ? "答完" : d ? "进行中" : "未答"}</span></button>`;
    }).join("")}
    <p class="small" style="margin-top:16px">重做只清对应记录，不清背卡进度：
    <button class="backlink danger" onclick="resetQuiz()">重做模拟卷</button> ·
    <button class="backlink danger" onclick="resetBankAll()">重做刷题</button></p>`;
  setActions(done === QUIZ.length
    ? `<button class="btn primary" onclick="view='quizResult';render();window.scrollTo(0,0)">看模拟卷成绩单</button>`
    : `<button class="btn primary" onclick="goQuizBankList()">按知识点刷题</button>`);
}
function renderQuizBankList(app) {
  const wrongN = bankWrongList().length;
  const groups = SEG_ORDER.map(seg => {
    const pts = POINTS.filter(p => p.segment === seg);
    if (!pts.length) return "";
    return `<h2 class="group-head">${SEG[seg]} <span>${SEG_RANGE[seg]}</span></h2>` + pts.map(p => {
      const st = bankStats(p.no);
      return `<button class="point-row" onclick="startBankPoint(${p.no})">
        <span class="no">${p.no <= 24 ? p.no : "论"}</span>
        <span class="grow"><span class="name">${esc(p.name)}</span>
        <span class="sub">${st.total}道题 · 已答 ${st.done}/${st.total} · 答对 ${st.right} · 子知识点答对 ${st.subsRight}/${st.subsTotal}</span></span>
        <span class="status ${st.passed ? "remembered" : st.done ? "learned" : "new"}">${st.passed ? "题已过关" : st.done ? "进行中" : "未答"}</span></button>`;
    }).join("");
  }).join("");
  app.innerHTML = `
    <button class="backlink" onclick="goQuizHome()">← 回模拟题</button>
    <h1>按知识点刷题</h1>
    <p class="lede">点任意一条，只刷这条的题。每道题标明考哪个子知识点，全答对这条才标「题已过关」。${wrongN ? "现在有错题 " + wrongN + " 道。" : ""}</p>
    ${wrongN ? `<button class="point-row entry-row" onclick="startBankWrong()">
      <span class="grow"><span class="name">只刷错题（${wrongN}道）</span>
      <span class="sub">答对了才消</span></span><span class="status forgot">错题</span></button>` : ""}
    ${groups}`;
  setActions(`<button class="btn primary" onclick="goQuizHome()">回模拟题</button>`);
}
function quizMeta(q) {
  const p = pointByNo[q.point];
  const modeTxt = quizMode === "mock" ? "模拟卷" : quizMode === "wrong" ? "错题重刷" : "按知识点刷题";
  return `<div class="card-meta">
    <span class="badge">${modeTxt} 第${quizIdx + 1}题 / 共${quizList.length}题</span>
    <span class="badge page">${QTYPE[q.type]}</span>
    <span class="badge">对应${q.point <= 24 ? "第" + q.point + "条" : "论述"} · ${esc(p ? p.name : "")}</span>
    ${q.sub && quizRevealed(q) ? `<span class="badge sub-badge">考子知识点：${esc(q.sub)}</span>` : ""}
    <span>本组已答 ${quizDoneCount(quizList)}/${quizList.length}</span></div>
    <div class="bar quiz-bar"><i style="width:${quizList.length ? quizDoneCount(quizList) / quizList.length * 100 : 0}%"></i></div>`;
}
function quizRevealed(q) {
  const a = qa(q);
  return q.type === "single" ? a.choice !== undefined : !!a.revealed;
}
/* 知识点溯源：答完/揭晓后显示出处、老师页码和子知识点原文要点，一点一行。
   未揭晓前不调用，避免剧透。 */
function traceHTML(q) {
  const p = pointByNo[q.point];
  if (!p) return "";
  const subs = subsOf(p);
  const idxs = (q.subIdxs && q.subIdxs.length) ? q.subIdxs : (q.subIdx ? [q.subIdx] : []);
  const picked = idxs.map(i => ({ i, s: subs[i - 1] })).filter(x => x.s);
  const stripNum = t => String(t).replace(/^\s*[①-⑩]\s*/, "").replace(/^\s*\d+\s*[.、．)]\s*/, "");
  return `<section class="trace" aria-label="知识点溯源">
    <div class="trace-head">知识点溯源</div>
    <div class="trace-src">出处：${p.no <= 24 ? "第" + p.no + "条" : "论述"}《${esc(p.name)}》${picked.length ? " · 子知识点：" + picked.map(x => esc(x.s.name)).join("；") : ""}<br>
    老师页码（第二版）：${esc(p.page || "老师未提页码")}</div>
    ${picked.map(x => `<div class="trace-sub">
      ${picked.length > 1 ? `<h4>${esc(x.s.name)}</h4>` : ""}
      <ul>${splitSqueezed(x.s.points).map(t => `<li>${md(stripNum(t))}</li>`).join("")}</ul>
    </div>`).join("")}
    <button class="backlink" onclick="openDetail(${q.point}${picked.length ? "," + picked[0].i : ""})">回看这条知识点 →</button>
  </section>`;
}
function quizBodyHTML(q) {
  const a = qa(q), key = qKey(q);
  if (q.type === "single") {
    const picked = a.choice !== undefined;
    return `<div class="q">${md(q.q)}</div>
      <div class="options">${q.options.map((op, i) => {
        let cls = "option";
        if (picked && i === q.answer) cls += " right";
        else if (picked && i === a.choice) cls += " wrong";
        return `<button class="${cls}" ${picked ? "disabled" : ""} onclick="quizPick('${key}',${i})">
          <span class="opt-letter">${"ABCD"[i]}</span><span>${esc(op)}</span>
          ${picked && i === q.answer ? `<span class="opt-mark">✓ 对</span>` : picked && i === a.choice ? `<span class="opt-mark">✗ 错</span>` : ""}</button>`;
      }).join("")}</div>
      ${picked ? `<div class="explain ${a.choice === q.answer ? "ok" : "bad"}"><b>${a.choice === q.answer ? "答对了。" : "答错了，正确答案是 " + "ABCD"[q.answer] + "。"}</b>${md(q.explain)}</div>${traceHTML(q)}` : `<p class="hint">点一个选项，立即判对错。</p>`}`;
  }
  if (q.type === "judge") {
    const picked = a.choice !== undefined;
    return `<div class="q">${md(q.q)}</div>
      <p class="hint">先判断对错。判断为错的，考试要把话改正确，不能只改成“不是”。</p>
      <div class="options two">
        <button class="option ${picked && a.choice === true ? (q.verdict ? "right" : "wrong") : ""}" ${picked ? "disabled" : ""} onclick="quizJudge('${key}',true)"><span>对</span>${picked && a.choice === true ? `<span class="opt-mark">${q.verdict ? "✓" : "✗"}</span>` : ""}</button>
        <button class="option ${picked && a.choice === false ? (!q.verdict ? "right" : "wrong") : ""}" ${picked ? "disabled" : ""} onclick="quizJudge('${key}',false)"><span>错</span>${picked && a.choice === false ? `<span class="opt-mark">${!q.verdict ? "✓" : "✗"}</span>` : ""}</button>
      </div>
      ${picked && !a.revealed ? `<p class="hint">${a.choice === q.verdict ? "判断对了。" : "判断错了。"}${q.verdict ? "这句话是对的。" : "先自己想怎么改，再点下面看参考改法。"}</p>` : ""}
      ${a.revealed ? `<div class="explain ${a.choice === q.verdict ? "ok" : "bad"}">
        <div><b>${q.verdict ? "这句话是对的：" : "参考改法："}</b>${md(q.correction)}</div>
        <div style="margin-top:6px">${md(q.explain)}</div></div>${traceHTML(q)}` : ""}`;
  }
  if (q.type === "calc") {
    const pts = splitSqueezed(q.conclusion);
    return `<div class="q">${md(q.q)}</div>
      <table class="quiz-table"><thead><tr><th>工作</th><th>箭线</th><th>持续时间</th></tr></thead>
      <tbody>${q.works.map(w => `<tr><td><b>${w[0]}</b></td><td>${w[1]}</td><td>${w[2]}天</td></tr>`).join("")}</tbody></table>
      <p class="hint">先在纸上自己算：从前往后加法取大数，从后往前减法取小数。算完再看步骤。</p>
      ${a.revealed ? `
        ${q.steps.map(st => `<div class="quiz-step"><h3>${esc(st.title)}</h3>
          <ol>${st.lines.map(l => `<li>${md(String(l).replace(/^\s*\d+\s*[.、．)]\s*/, ""))}</li>`).join("")}</ol></div>`).join("")}
        <div class="quiz-step"><h3>六个时间参数表</h3>
        <div class="table-scroll"><table class="quiz-table"><thead><tr><th>工作</th><th>ES</th><th>EF</th><th>LS</th><th>LF</th><th>TF</th><th>FF</th></tr></thead>
        <tbody>${q.params.map(r => `<tr${r[5] === Math.min(...q.params.map(x => x[5])) ? ` class="crit"` : ""}><td><b>${r[0]}</b></td>${r.slice(1).map(v => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="small">TF最小的行是关键工作。</p></div>
        <div class="explain ok">${pts.map(l => `<div>${md(l)}</div>`).join("")}</div>
        ${traceHTML(q)}
        ${quizSelfHTML(q, a, "会做", "不会做")}` : ""}`;
  }
  const label = q.type === "essay" ? "看参考框架" : "看参考要点";
  const pts = splitSqueezed(q.points);
  return `<div class="q">${md(q.q)}</div>
    <p class="hint">先自己分点说一遍。参考${q.type === "essay" ? "框架" : "要点"}共 ${pts.length} 点，一点一行。${q.hint ? esc(q.hint) : ""}</p>
    ${a.revealed ? `<ol class="quiz-points">${pts.map(t => `<li>${md(String(t).replace(/^\s*\d+\s*[.、．)]\s*/, ""))}</li>`).join("")}</ol>
      ${traceHTML(q)}
      ${quizSelfHTML(q, a, "记住了", "没记住")}` : ""}`;
}
function quizInlineActions(q) {
  const a = qa(q), key = qKey(q);
  if (q.type === "single") return "";
  if (q.type === "judge") {
    if (a.choice === undefined || a.revealed) return "";
    return `<button class="btn primary inline-btn" onclick="quizReveal('${key}')">看参考改法</button>`;
  }
  const label = q.type === "calc" ? "看计算步骤" : q.type === "essay" ? "看参考框架" : "看参考要点";
  if (!a.revealed) return `<button class="btn primary inline-btn" onclick="quizReveal('${key}')">${label}</button>`;
  if (!a.self) {
    const yes = q.type === "calc" ? "会做" : "记住了", no = q.type === "calc" ? "不会做" : "没记住";
    return `<div class="inline-actions"><button class="btn grade-forgot" onclick="quizSelf('${key}','forgot')">${no}</button><button class="btn grade-remembered" onclick="quizSelf('${key}','remembered')">${yes}</button></div>`;
  }
  return "";
}
function detailQuestionsHTML(p) {
  const list = bankOf(p.no);
  if (!list.length) return "";
  const st = bankStats(p.no);
  return `<h2>这条的题（${list.length}道）</h2>
    <p class="small">每个子知识点至少考一道。已答 ${st.done}/${st.total} · 答对 ${st.right} · 子知识点答对 ${st.subsRight}/${st.subsTotal}${st.passed ? " · <b>题已过关</b>" : " · 全答对才算过关"}。答题状态和模拟题栏刷题同步。</p>
    ${list.map((q, i) => `<div class="panel quiz-embed">
      <div class="card-meta"><span class="badge">第${i + 1}题</span><span class="badge page">${QTYPE[q.type]}</span>
      ${q.sub && quizRevealed(q) ? `<span class="badge sub-badge">考子知识点：${esc(q.sub)}</span>` : ""}
      <span class="status ${quizRight(q) ? "remembered" : quizWrong(q) ? "forgot" : quizAnswered(q) ? "learned" : "new"}">${quizRight(q) ? "答对" : quizWrong(q) ? "答错" : "未答"}</span></div>
      ${quizBodyHTML(q)}
      ${quizInlineActions(q)}
    </div>`).join("")}
    <p class="small"><button class="backlink danger" onclick="resetBankPoint(${p.no})">重刷这条的题</button></p>`;
}
function quizNextBtn() {
  if (quizIdx < quizList.length - 1)
    return `<button class="btn primary" onclick="startQuizList(quizList,quizMode,quizPoint,${quizIdx + 1})">下一题</button>`;
  return quizMode === "mock"
    ? `<button class="btn primary" onclick="view='quizResult';render();window.scrollTo(0,0)">看成绩单</button>`
    : `<button class="btn primary" onclick="view='quizBankResult';render();window.scrollTo(0,0)">看这组结果</button>`;
}
function renderQuiz(app) {
  const q = quizList[quizIdx];
  if (!q) { view = quizMode === "mock" ? "quizResult" : "quizBankResult"; render(); return; }
  const a = qa(q);
  let actions = "";
  if (q.type === "single") {
    actions = a.choice !== undefined ? quizNextBtn()
      : `<button class="btn" onclick="${quizMode === "mock" ? "goQuizHome()" : "goQuizBankList()"}">先回清单</button>`;
  } else if (q.type === "judge") {
    actions = a.choice === undefined ? `<button class="btn" onclick="${quizMode === "mock" ? "goQuizHome()" : "goQuizBankList()"}">先回清单</button>`
      : !a.revealed ? `<button class="btn primary" onclick="quizReveal('${qKey(q)}')">看参考改法</button>`
      : quizNextBtn();
  } else {
    const label = q.type === "calc" ? "看计算步骤" : q.type === "essay" ? "看参考框架" : "看参考要点";
    const yes = q.type === "calc" ? "会做" : "记住了", no = q.type === "calc" ? "不会做" : "没记住";
    actions = !a.revealed ? `<button class="btn primary" onclick="quizReveal('${qKey(q)}')">${label}</button>`
      : !a.self ? `<button class="btn grade-forgot" onclick="quizSelf('${qKey(q)}','forgot')">${no}</button><button class="btn grade-remembered" onclick="quizSelf('${qKey(q)}','remembered')">${yes}</button>`
      : quizNextBtn();
  }
  app.innerHTML = `${quizMeta(q)}<div class="flashcard quiz-card">${quizBodyHTML(q)}</div>
    <p class="small" style="margin-top:12px"><button class="backlink" onclick="${quizMode === "mock" ? "goQuizHome()" : "goQuizBankList()"}">← 回${quizMode === "mock" ? "模拟题" : "刷题"}清单</button>
    ${quizIdx > 0 ? ` · <button class="backlink" onclick="startQuizList(quizList,quizMode,quizPoint,${quizIdx - 1})">上一题</button>` : ""}</p>`;
  setActions(actions);
}
function quizSelfHTML(q, a, yes, no) {
  if (!a.self) return `<p class="hint">对完参考，老实自评，点下面按钮。</p>`;
  return `<div class="explain ${a.self === "remembered" ? "ok" : "bad"}">${a.self === "remembered" ? "自评：" + yes + "。" : "自评：" + no + "，已记入错题，错题清单里能重刷。"}</div>`;
}
function rerenderKeepScroll() {
  const y = window.scrollY;
  render();
  requestAnimationFrame(() => window.scrollTo(0, y));
}
function quizPick(key, i) { const q = findQ(key); if (q) { setQa(q, { choice: i }); rerenderKeepScroll(); } }
function quizJudge(key, v) { const q = findQ(key); if (q) { setQa(q, { choice: v }); rerenderKeepScroll(); } }
function quizReveal(key) { const q = findQ(key); if (q) { setQa(q, { revealed: true }); rerenderKeepScroll(); } }
function quizSelf(key, g) { const q = findQ(key); if (q) { setQa(q, { self: g }); rerenderKeepScroll(); } }
function wrongRowsHTML(list) {
  return list.map(q => `<button class="point-row" onclick="openDetail(${q.point}${q.subIdx ? "," + q.subIdx : ""})">
      <span class="no">${q.point <= 24 ? q.point : "论"}</span>
      <span class="grow"><span class="name">${QTYPE[q.type]} · ${esc(q.q)}</span>
      <span class="sub">对应${q.point <= 24 ? "第" + q.point + "条" : "论述"}${q.sub ? " · 子知识点：" + esc(q.sub) : ""}，点这里回看知识点</span></span>
      <span class="status forgot">错</span></button>`).join("");
}
function renderQuizResult(app) {
  const done = quizDoneCount(QUIZ);
  const single = QUIZ.filter(q => q.type === "single");
  const singleRight = single.filter(q => qa(q).choice === q.answer).length;
  const judge = QUIZ.filter(q => q.type === "judge");
  const judgeRight = judge.filter(q => qa(q).choice === q.verdict).length;
  const selfQs = QUIZ.filter(q => ["short", "calc", "essay"].includes(q.type));
  const selfOk = selfQs.filter(q => qa(q).self === "remembered").length;
  const wrong = QUIZ.filter(quizWrong);
  app.innerHTML = `
    <h1>模拟卷成绩单</h1>
    <div class="panel">
      <div class="big-num">${singleRight}<small style="font-size:20px;color:var(--muted)">/${single.length} 单选答对</small></div>
      <div>判断改错判断对 <b>${judgeRight}/${judge.length}</b> · 简答/计算/论述自评过关 <b>${selfOk}/${selfQs.length}</b></div>
      <div>已答 <b>${done}/${QUIZ.length} 题</b>${done < QUIZ.length ? `，还有 ${QUIZ.length - done} 题没答完` : "，全部答完"}。</div>
    </div>
    <h2>错题清单（${wrong.length}题）</h2>
    ${wrong.length ? wrongRowsHTML(wrong)
      : `<p class="lede">${done === QUIZ.length ? "没有错题。考前再扫一遍没记住的卡，别全量重背。" : "暂时没有错题，先把剩下的题答完。"}</p>`}
    <p class="small" style="margin-top:16px">重做只清模拟卷记录，不清背卡和刷题进度。</p>`;
  setActions(`${done < QUIZ.length ? `<button class="btn" onclick="continueQuiz()">继续答题</button>` : ""}
    <button class="btn" onclick="resetQuiz()">重做模拟卷</button>
    <button class="btn primary" onclick="goQuizHome()">回模拟题</button>`);
}
function renderQuizBankResult(app) {
  const list = quizList;
  const done = quizDoneCount(list), right = list.filter(quizRight).length;
  const wrong = list.filter(quizWrong);
  const isPoint = quizMode === "bank" && quizPoint;
  const st = isPoint ? bankStats(quizPoint) : null;
  const p = isPoint ? pointByNo[quizPoint] : null;
  app.innerHTML = `
    <h1>${isPoint ? "第" + quizPoint + "条刷题结果" : "错题重刷结果"}</h1>
    ${p ? `<p class="lede">${esc(p.name)}</p>` : ""}
    <div class="panel">
      <div class="big-num">${right}<small style="font-size:20px;color:var(--muted)">/${list.length} 答对</small></div>
      <div>已答 <b>${done}/${list.length} 题</b>${done < list.length ? `，还有 ${list.length - done} 题没答完` : "，全部答完"}。</div>
      ${st ? `<div>子知识点覆盖 <b>${st.subsCovered}/${st.subsTotal}</b> · 子知识点答对 <b>${st.subsRight}/${st.subsTotal}</b> · ${st.passed ? "<b>题已过关</b>" : "全答对才算过关"}</div>` : ""}
    </div>
    <h2>错题清单（${wrong.length}题）</h2>
    ${wrong.length ? wrongRowsHTML(wrong) : `<p class="lede">这组没有错题了。</p>`}`;
  const nextPoint = isPoint && quizPoint < 25 ? quizPoint + 1 : null;
  setActions(`
    ${wrong.length ? `<button class="btn" onclick="startQuizList(BANK.filter(quizWrong),'wrong',null,0)">只重刷错题</button>` : ""}
    ${isPoint ? `<button class="btn" onclick="resetBankPoint(${quizPoint});startBankPoint(${quizPoint})">重刷这条</button>` : ""}
    ${nextPoint ? `<button class="btn primary" onclick="startBankPoint(${nextPoint})">刷下一条</button>`
      : `<button class="btn primary" onclick="goQuizBankList()">回刷题清单</button>`}`);
}


document.getElementById("tab-study").onclick = () => { view = S.queue.length ? "home" : "settle"; render(); window.scrollTo(0, 0); };
document.getElementById("tab-overview").onclick = () => goOverview();
document.getElementById("tab-quiz").onclick = () => goQuizHome();
save();
(function initFromHash() {
  const h = (typeof location !== "undefined" && location.hash) || "";
  const m = h.match(/^#point-(\d+)$/);
  if (h === "#overview") view = "overview";
  else if (h === "#quiz") view = "quizHome";
  else if (h === "#quiz-result") view = "quizResult";
  else if (h === "#quiz-bank") view = "quizBankList";
  else if (m && pointByNo[+m[1]]) { detailNo = +m[1]; view = "detail"; }
  else if (h === "#card" && S.queue.length) view = "card";
  render();
  if (view.startsWith("quiz")) window.scrollTo(0, 0);
})();
