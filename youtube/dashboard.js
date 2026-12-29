import {
  createClient, estimateWatch, parseChannelList, sortVideos, MAX_CHANNELS, MAX_DAYS, MAX_RECOMMEND,
} from "./youtube.js";
import { loadUsage, register, checkStatus, reportDaily, sendScript, reportUse, usedOf, leftOf, fullText, showLimit, EMAIL, ADMIN } from "./lib/usage.js";
import { GEMINI_URL, fillPrompt, sendPrompt, copyAnswer, takeCopied } from "./lib/gemini-web.js";
import { buildPrompt, parseAnswer } from "./lib/script.js";
import { Control } from "./lib/control.js";

// 검색어에 '압구정'이 들어가면 추천 목록 맨 위에 늘 나오는 채널
const PINNED = [
  { handle: "@sudal1219", name: "압구정수달" },
  { handle: "@apgujeong_tv", name: "압구정지기TV" },
];

const $ = (id) => document.getElementById(id);
const PAGE = 100;
const DEFAULTS = {
  keyword: "압구정 재건축", days: 30, channels: "", refresh: 0, apiKey: "", limit: 200, rate: 40, cap: 10,
  myChannel: "", mailOn: false, mailTo: "", length: "auto",
  sort: "views", picked: [], end: "", // end가 비어 있으면 오늘
};
const FIELDS = ["keyword", "days", "channels", "refresh", "apiKey", "limit", "rate", "cap", "myChannel", "mailTo", "length"]; // mailOn은 체크박스라 따로 읽는다

let settings = { ...DEFAULTS };
let cache = {};
let quota = { day: "", search: 0, units: 0 };
let videos = [];
let shown = PAGE;
let controller = null; // 영상 가져오기
let again = false; // 가져오는 중에 조건이 바뀌면 끝난 뒤 다시 실행
let refreshTimer = null;
let hasRun = false;
let playing = null;
let job = null; // 대본 만들기
let geminiTab = null;
let last = null; // 화면에 펼친 대본
let view = "search"; // search | favs | scripts
let empty = []; // 검색 결과가 없을 때의 안내
let favs = []; // 즐겨찾기 영상(저장 당시 정보)
let scripts = []; // 만든 대본. 최근 것이 앞
let recs = { keyword: "", list: [] }; // 추천 채널
let finding = false;

const num = new Intl.NumberFormat("ko-KR");
const compact = new Intl.NumberFormat("ko-KR", { notation: "compact", maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium" });
const timeFmt = new Intl.DateTimeFormat("ko-KR", { timeStyle: "short" });

function clock(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
function watchText(sec) {
  if (sec === null) return "–";
  return sec < 3600 ? `${Math.round(sec / 60)}분` : `${compact.format(sec / 3600)}시간`;
}
function ago(iso) {
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (min < 60) return `${min}분 전`;
  if (min < 1440) return `${Math.floor(min / 60)}시간 전`;
  return `${Math.floor(min / 1440)}일 전`;
}
// 제목 등 외부 글자는 항상 텍스트로만 넣는다(HTML로 해석하지 않음)
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function setError(id, message) {
  $(id).hidden = !message;
  $(id).textContent = message || "";
}
const showError = (message) => setError("error", message);

// ---- API 사용량: 구글 한도는 태평양 시간 자정에 초기화된다
const pacificDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
function countCall(endpoint) {
  if (quota.day !== pacificDay()) quota = { day: pacificDay(), search: 0, units: 0 };
  quota[endpoint === "search" ? "search" : "units"]++;
  showQuota();
}
function showQuota() {
  const u = quota.day === pacificDay() ? quota : { search: 0, units: 0 };
  $("usage").textContent = `오늘 API 사용량: 검색 ${u.search}/100회, 조회 ${num.format(u.units)}/10,000회`;
}

// ---- 날짜: 시작일과 종료일을 모두 포함해 센다(1일 = 종료일 하루)
const toDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const toText = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const shift = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return toText(d); };
const todayText = () => toText(new Date());
const span = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000) + 1;
const validDays = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_DAYS;

/** 일수를 바꾸면 날짜를 채운다 */
function fillDates() {
  $("start").max = $("end").max = todayText();
  const days = Number($("days").value);
  if (!settings.end || !$("end").value) $("end").value = settings.end || todayText();
  if (validDays(days)) $("start").value = shift($("end").value, 1 - days);
  showDates();
}
/** 날짜를 바꾸면 일수를 채운다 */
function fillDays() {
  const { value: a } = $("start"), { value: b } = $("end");
  settings.end = b && b !== todayText() ? b : "";
  if (a && b && validDays(span(a, b))) $("days").value = span(a, b);
  showDates();
}
function dateProblem() {
  const { value: a } = $("start"), { value: b } = $("end"), days = Number($("days").value);
  if (!validDays(days)) return "기간은 1일부터 365일까지 입력해 주세요.";
  if (!a || !b) return "시작일과 종료일을 모두 입력해 주세요.";
  if (b > todayText()) return "종료일은 오늘까지 고를 수 있습니다.";
  if (a > b) return "시작일이 종료일보다 늦습니다.";
  if (span(a, b) > MAX_DAYS) return `기간은 최대 365일입니다. 지금 ${span(a, b)}일입니다.`;
  return "";
}
function showDates() {
  $("dateMsg").textContent = dateProblem();
  for (const b of $("presets").children)
    b.setAttribute("aria-pressed", String(!settings.end && !dateProblem() && b.dataset.days === $("days").value));
}

// ---- 설정
function readForm() {
  for (const f of FIELDS) {
    const v = $(f).value;
    settings[f] = typeof DEFAULTS[f] === "number" ? Number(v) : v;
  }
  settings.apiKey = settings.apiKey.trim();
  settings.mailOn = $("mailOn").checked;
  settings.picked = [...$("guide").querySelectorAll("input:checked")].map((i) => i.value);
}
const save = () => chrome.storage.local.set({ settings, cache, quota, recs });

const allChannels = () =>
  parseChannelList([...$("guide").querySelectorAll("input:checked")].map((i) => i.value).concat($("channels").value).join("\n"));

function updateChannelCount() {
  const n = allChannels().length;
  $("channelCount").textContent = `${n}/${MAX_CHANNELS}`;
  $("channelCount").classList.toggle("over", n > MAX_CHANNELS);
}
function renderGuide() {
  const wanted = $("keyword").value.includes("압구정") ? PINNED : [];
  // 체크한 채널은 검색어가 바뀌어도 사라지지 않게 먼저 넣는다
  const names = new Map([...recs.list, ...(settings.pickedNames || []), ...PINNED].map((r) => [r.handle.toLowerCase(), r]));
  const picked = settings.picked.map((h) => names.get(h.toLowerCase()) || { handle: h, name: h });
  const seen = new Set();
  const list = [...picked, ...wanted, ...recs.list]
    .filter((r) => !seen.has(r.handle.toLowerCase()) && seen.add(r.handle.toLowerCase()))
    .slice(0, MAX_RECOMMEND);
  settings.pickedNames = picked;
  $("guide").replaceChildren(...list.map((g, i) => {
    const id = `guide${i}`;
    return el("tr", {},
      el("td", {}, el("input", { type: "checkbox", id, value: g.handle, checked: settings.picked.includes(g.handle) })),
      el("td", {}, el("label", { htmlFor: id }, g.handle.startsWith("@") ? g.handle : "(핸들 없음)")),
      el("td", {}, el("label", { htmlFor: id }, g.name)));
  }));
  updateChannelCount();
}
/** 검색어로 추천 채널을 찾는다. 같은 검색어는 저장해 두고 다시 찾지 않는다(force면 새로 찾음). */
async function findChannels(force) {
  const keyword = $("keyword").value.trim();
  if (finding || !keyword) return;
  if (!settings.apiKey) {
    if (force) needKey((t) => ($("guideMsg").textContent = t));
    return;
  }
  if (!force && recs.keyword === keyword) return;
  finding = true;
  $("findChannels").disabled = true;
  $("guideMsg").textContent = "추천 채널을 찾는 중입니다.";
  try {
    const list = await createClient({ apiKey: settings.apiKey, onCall: countCall, cache }).recommendChannels(keyword);
    readForm(); // 찾는 동안 바뀐 체크를 살린다
    recs = { keyword, list };
    renderGuide();
    $("guideMsg").textContent = list.length ? "" : "검색어에 맞는 채널을 찾지 못했습니다. 검색어를 줄여 보세요.";
    save();
  } catch (e) {
    $("guideMsg").textContent = e.message;
  } finally {
    finding = false;
    $("findChannels").disabled = false;
  }
  if ($("keyword").value.trim() !== keyword) findChannels(); // 찾는 동안 검색어가 바뀌었으면 다시
}

// ---- 목록
const watchUrl = (id) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;

function card(v, rank) {
  const badge = v.live === "live" ? "라이브" : v.live === "upcoming" ? "예정" : clock(v.duration);
  const stat = (key, label, text, title) =>
    el("div", { className: settings.sort === key ? "on" : "", title }, el("dt", {}, label), el("dd", {}, text));
  const full = (n) => (n === null ? "비공개" : num.format(n));
  const short = (n) => (n === null ? "비공개" : compact.format(n));

  const img = el("img", { alt: "", loading: "lazy" });
  if (v.thumbnail) img.src = v.thumbnail;
  const thumb = el("button", { type: "button", className: "thumb" },
    ...(v.thumbnail ? [img] : []), el("span", { className: "play" }), el("span", { className: "time" }, badge));
  thumb.setAttribute("aria-label", `재생: ${v.title}`);
  const make = el("button", { type: "button", className: "make", disabled: Boolean(job) }, "요약·대본 만들기");
  make.addEventListener("click", () => makeScript(v));

  const star = el("button", { type: "button", className: "star" });
  paintStar(star, favs.some((f) => f.id === v.id));
  star.addEventListener("click", () => toggleFav(v, star));
  const done = scripts.find((s) => s.videoId === v.id);
  const open = done && el("button", { type: "button", className: "open", disabled: Boolean(job) }, "만든 대본 보기");
  open?.addEventListener("click", () => openScript(done));

  const li = el("li", {},
    el("span", { className: "rank" }, String(rank)),
    thumb,
    el("div", { className: "info" },
      el("a", { href: watchUrl(v.id), target: "_blank", rel: "noopener", className: "title", title: v.title }, v.title),
      el("p", { className: "meta" },
        el("a", { href: `https://www.youtube.com/channel/${encodeURIComponent(v.channelId)}`, target: "_blank", rel: "noopener" }, v.channelTitle),
        ` · ${dateFmt.format(new Date(v.publishedAt))} (${ago(v.publishedAt)})`),
      el("dl", { className: "stats" },
        stat("views", "조회수", short(v.views), full(v.views)),
        stat("likes", "좋아요", short(v.likes), full(v.likes)),
        stat("watch", "체류(추정)", watchText(v.watch), "공개 데이터로 계산한 추정값")),
      el("div", { className: "acts" }, star, make, ...(open ? [open] : []))));
  thumb.addEventListener("click", () => play(li, thumb, v));
  return li;
}

/** 썸네일 자리에서 바로 재생한다. 한 번에 하나만 재생된다. */
function play(li, thumb, v) {
  playing?.close();
  const frame = el("iframe", {
    src: `https://www.youtube.com/embed/${encodeURIComponent(v.id)}?autoplay=1&playsinline=1&rel=0`,
    title: v.title,
    allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
    referrerPolicy: "strict-origin-when-cross-origin",
  });
  const close = el("button", { type: "button" }, "재생 닫기");
  const box = el("div", { className: "player" }, frame, close);
  playing = {
    close() {
      box.replaceWith(thumb);
      li.classList.remove("playing");
      playing = null;
    },
  };
  close.addEventListener("click", () => { playing.close(); thumb.focus(); });
  thumb.replaceWith(box);
  li.classList.add("playing");
}

// ---- 즐겨찾기 영상
function paintStar(b, on) {
  b.textContent = on ? "★ 즐겨찾기" : "☆ 즐겨찾기";
  b.setAttribute("aria-pressed", String(on));
}
function toggleFav(v, button) {
  const on = !favs.some((f) => f.id === v.id);
  favs = on ? [v, ...favs] : favs.filter((f) => f.id !== v.id);
  chrome.storage.local.set({ favs });
  paintStar(button, on); // 목록을 다시 그리지 않아 재생이 끊기지 않고, 잘못 눌러도 바로 되돌릴 수 있다
  showCounts();
}

// ---- 대본 보관함: 만든 대본은 모두 저장하고, 즐겨찾기한 대본을 위에 보여준다
const saveScripts = () => chrome.storage.local.set({ scripts });
function starScript(s) {
  s.star = !s.star;
  saveScripts();
  if (last === s) paintStar($("starScript"), s.star);
  if (view === "scripts") renderScripts();
}
function openScript(s) {
  if (job) return;
  jobError("");
  setJob(s.madeAt ? `${dateFmt.format(new Date(s.madeAt))}에 만든 대본입니다.` : "");
  showResult(s);
  $("job").scrollIntoView({ behavior: "smooth" });
}
function renderScripts() {
  const list = [...scripts].sort((a, b) => Boolean(b.star) - Boolean(a.star)); // 같은 묶음 안에서는 최근 순 유지
  $("scripts").replaceChildren(...list.map((s) => {
    const button = (text, className, fn) => {
      const b = el("button", { type: "button", className, disabled: className === "open" && Boolean(job) }, text);
      b.addEventListener("click", fn);
      return b;
    };
    const star = button("", "star", () => starScript(s));
    paintStar(star, Boolean(s.star));
    return el("li", {},
      el("h3", {}, s.title),
      el("p", { className: "meta" },
        `${s.madeAt ? dateFmt.format(new Date(s.madeAt)) + " · " : ""}참고 영상: `,
        el("a", { href: watchUrl(s.videoId), target: "_blank", rel: "noopener" }, s.videoTitle), ` (${s.videoChannel})`),
      el("div", { className: "acts" }, star,
        button("대본 보기", "open", () => openScript(s)),
        button("대본 복사", "", async (e) => {
          await navigator.clipboard.writeText(`${s.title}\n\n${s.script}`);
          e.target.textContent = "복사했습니다";
        }),
        button("삭제", "", () => {
          if (!confirm(`'${s.title}' 대본을 보관함에서 지울까요? 되돌릴 수 없습니다.`)) return;
          scripts = scripts.filter((x) => x !== s);
          saveScripts();
          if (last === s && !job) { last = null; $("job").hidden = true; }
          render();
        })));
  }));
}

function showCounts() {
  $("favCount").textContent = favs.length || "";
  $("scriptCount").textContent = scripts.length || "";
}
function setView(name) {
  if (view === name) return;
  view = name;
  shown = PAGE;
  render();
}
function render() {
  playing = null;
  const isScripts = view === "scripts";
  for (const b of $("views").children) b.setAttribute("aria-pressed", String(b.dataset.view === view));
  for (const b of $("sorts").children) b.setAttribute("aria-pressed", String(b.dataset.sort === settings.sort));
  $("sorts").hidden = isScripts;
  $("summary").hidden = $("notes").hidden = view !== "search";
  if (!$("notes").lastElementChild.children.length) $("notes").hidden = true;
  $("scripts").hidden = !isScripts;
  showCounts();

  const source = view === "search" ? videos : view === "favs" ? favs : [];
  const rows = source.map((v) => ({ ...v, watch: estimateWatch(v, settings.rate, settings.cap) }));
  const sorted = sortVideos(rows, settings.sort);
  $("list").replaceChildren(...sorted.slice(0, shown).map((v, i) => card(v, i + 1)));
  $("more").hidden = sorted.length <= shown;
  if (isScripts) renderScripts();

  const note = [];
  if (view === "favs" && favs.length) note.push("조회수와 좋아요는 마지막으로 검색에 나왔을 때의 값입니다.");
  if (settings.sort === "watch" && rows.length)
    note.push(`실제 시청시간은 채널 주인만 볼 수 있습니다. 이 순위는 조회수 × 영상 길이의 ${settings.rate}%(1인당 최대 ${settings.cap}분)로 계산한 추정입니다.`);
  $("watchNote").hidden = !note.length;
  $("watchNote").textContent = note.join(" ");
  paintEmpty();
}

function paintEmpty() {
  const [title, text] = view === "search" ? empty
    : view === "favs" ? (favs.length ? [] : ["즐겨찾기한 영상이 없습니다", "영상 목록에서 '☆ 즐겨찾기'를 누르면 여기에 모입니다. 나중에 대본을 만들 영상을 담아 두세요."])
    : scripts.length ? [] : ["아직 만든 대본이 없습니다", "'요약·대본 만들기'로 만든 대본이 자동으로 여기에 저장됩니다."];
  $("empty").replaceChildren(...(title ? [el("strong", {}, title), text] : []));
}
function showEmpty(...message) {
  empty = message;
  paintEmpty();
}
function showNotes(warnings, resolved) {
  const unsure = resolved
    .filter((r) => !r.exact)
    .map((r) => `'${r.input}': 이름이 똑같은 채널이 없어 '${r.title}' 채널로 가져왔습니다. 다르면 @핸들이나 주소로 입력해 주세요.`);
  const all = [...warnings, ...unsure];
  $("notes").open = all.length <= 5;
  $("notes").firstElementChild.textContent = `확인할 내용 ${all.length}건`;
  $("notes").lastElementChild.replaceChildren(...all.map((t) => el("li", {}, t)));
}
function needKey(show) {
  if (settings.apiKey) return false;
  $("settings").open = true;
  $("apiKey").focus();
  show("YouTube API 키를 먼저 입력해 주세요. 발급 방법은 사용법.md에 있습니다.");
  return true;
}

// ---- 가져오기
async function run() {
  if (controller) {
    again = true;
    controller.abort();
    return;
  }
  if (!settings.end) $("end").value = ""; // 자정이 지났으면 오늘 날짜로 다시 맞춘다
  fillDates();
  readForm();
  const channels = allChannels();
  showError("");
  if (dateProblem()) return showError(dateProblem());
  if (!parseChannelList(settings.keyword).length) return showError("검색어를 입력해 주세요.");
  if (channels.length > MAX_CHANNELS)
    return showError(`채널은 최대 ${MAX_CHANNELS}개입니다. 지금 ${channels.length}개가 입력되어 있습니다.`);
  if (needKey(showError)) return;

  controller = new AbortController();
  hasRun = true;
  $("submit").disabled = true;
  $("stop").hidden = false;
  if (!videos.length) showEmpty();
  const start = $("start").value, end = $("end").value;
  try {
    await save();
    const client = createClient({ apiKey: settings.apiKey, signal: controller.signal, onCall: countCall, cache });
    const result = await client.collect({
      keyword: settings.keyword, channels, limit: settings.limit,
      since: toDate(start).getTime(), until: Math.min(toDate(shift(end, 1)).getTime(), Date.now()),
      onProgress: (t) => ($("status").textContent = t),
    });
    videos = result.videos;
    const fresh = new Map(videos.map((v) => [v.id, v]));
    favs = favs.map((f) => fresh.get(f.id) || f); // 즐겨찾기의 조회수도 새 값으로
    chrome.storage.local.set({ favs });
    shown = PAGE;
    $("summary").textContent = `${start} ~ ${end}, 영상 ${num.format(videos.length)}개 (${timeFmt.format(new Date())} 기준)`;
    showNotes(result.warnings, result.resolved);
    if (videos.length) showEmpty();
    else showEmpty("조건에 맞는 영상이 없습니다", "기간을 늘리거나 검색어를 줄여 보세요.");
    render();
  } catch (e) {
    // 이전 목록이 있으면 그대로 두고 오류만 알린다
    if (e.name !== "AbortError") showError(e.message);
  } finally {
    controller = null;
    $("status").textContent = "";
    $("submit").disabled = false;
    $("stop").hidden = true;
    schedule();
    await save();
    if (again) { again = false; run(); }
  }
}

function schedule(ms = settings.refresh * 60000) {
  clearTimeout(refreshTimer);
  if (!settings.refresh || !hasRun) return;
  // 재생 중에 목록을 새로 그리면 영상이 끊기므로 1분 뒤로 미룬다
  refreshTimer = setTimeout(() => (playing ? schedule(60000) : run()), ms);
}

// ---- 요약과 대본
const mailList = () => $("mailTo").value.split(/[,;\s]+/).filter(Boolean);
const badMail = () => { const m = mailList(); return !m.length || m.length > 3 || !m.every((x) => EMAIL.test(x)); };
const setJob = (text) => ($("jobStatus").textContent = text);
const jobError = (text) => setError("jobError", text);

function lockJob(on) {
  $("jobStop").hidden = !on;
  $("jobClose").hidden = on;
  for (const b of document.querySelectorAll(".make, .open")) b.disabled = on;
}
function showResult(r) {
  last = r;
  paintStar($("starScript"), Boolean(r.star));
  $("job").hidden = false;
  $("result").hidden = false;
  $("jobTitle").textContent = r.videoTitle;
  $("rSummary").textContent = r.summary;
  $("rAnalysis").textContent = r.analysis;
  $("rTitle").textContent = r.title;
  $("rScript").textContent = r.script;
  setError("resultWarn", [
    r.watched ? "" : "제미나이가 영상 내용을 직접 확인하지 못했다고 답했습니다. 사실 관계를 꼭 확인해 주세요.",
    r.exact ? "" : `입력한 이름과 똑같은 채널이 없어 '${r.channel}' 채널을 분석했습니다. 다르면 @핸들로 바꿔 주세요.`,
  ].filter(Boolean).join(" "));
}

async function closeGemini() {
  if (geminiTab === null) return;
  const id = geminiTab;
  geminiTab = null;
  await chrome.tabs.remove(id).catch(() => {}); // 사용자가 먼저 닫았으면 넘어간다
}
async function askGemini(prompt, c) {
  geminiTab = (await chrome.tabs.create({ url: GEMINI_URL, active: true })).id;
  const alive = () => chrome.tabs.get(geminiTab).catch(() => { throw new Error("제미나이 탭이 닫혔습니다. 다시 시도해 주세요."); });

  setJob("제미나이에 요청을 넣는 중입니다. 제미나이 탭을 닫거나 다른 탭으로 옮기지 마세요.");
  const filled = await fillPrompt(geminiTab, prompt, c).catch((e) => { if (e.name === "StopError") throw e; return false; });
  if (!filled) {
    await alive();
    throw new Error("제미나이에 요청을 넣지 못했습니다. https://gemini.google.com 에 로그인한 뒤 다시 시도해 주세요.");
  }
  if (!(await sendPrompt(geminiTab, c))) jobError("전송 버튼을 자동으로 누르지 못했습니다. 제미나이 탭에서 직접 전송하고, 답변이 끝나면 복사 버튼을 눌러 주세요.");
  setJob("제미나이가 영상을 요약하고 대본을 쓰는 중입니다.");

  const limit = Date.now() + 8 * 60000;
  while (Date.now() < limit) {
    await c.sleep(700);
    await alive();
    await copyAnswer(geminiTab);
    const copied = await takeCopied(geminiTab);
    if (!copied) continue;
    try {
      return parseAnswer(copied);
    } catch (e) {
      jobError(e.message); // 다시 복사하면 이어진다
    }
  }
  throw new Error("8분 동안 답변을 받지 못했습니다. 제미나이 탭을 확인한 뒤 다시 시도해 주세요.");
}

async function makeScript(video) {
  if (job) return;
  readForm();
  save();
  $("job").hidden = false;
  $("result").hidden = true;
  $("jobTitle").textContent = video.title;
  jobError("");
  setJob("");
  $("job").scrollIntoView({ behavior: "smooth" });
  if (!settings.myChannel.trim()) { $("myChannel").focus({ preventScroll: false }); return jobError("왼쪽 '대본 만들기'에 내 채널명을 입력해 주세요."); }
  if (settings.mailOn && badMail()) { $("mailTo").focus(); return jobError("왼쪽에 대본 받을 이메일을 확인해 주세요. 쉼표로 3개까지 넣을 수 있습니다."); }
  if (needKey(jobError)) return;

  const c = (job = new Control());
  lockJob(true);
  try {
    setJob("내 채널 정보를 가져오는 중입니다.");
    const user = await checkStatus();
    if (!gate(user)) return;
    if (leftOf(user) < 1) { showLimit(fullText(user)); throw new Error("이번 달 사용 한도를 모두 썼습니다."); }
    const client = createClient({ apiKey: settings.apiKey, signal: c.signal, onCall: countCall, cache });
    const channel = await client.channelProfile(settings.myChannel);
    const answer = await askGemini(buildPrompt({ video, channel, length: settings.length }), c);
    jobError("");
    const made = {
      ...answer, madeAt: Date.now(), star: false, videoId: video.id, channel: channel.title, exact: channel.exact,
      videoTitle: video.title, videoUrl: watchUrl(video.id), videoChannel: video.channelTitle,
    };
    scripts = [made, ...scripts];
    await saveScripts();
    reportUse(made.madeAt, made.title).then(async () => gate(await loadUsage()), () => {});
    showResult(made);
    showCounts();
    if (view === "scripts") renderScripts();
    const me = await chrome.tabs.getCurrent();
    if (me) {
      await chrome.tabs.update(me.id, { active: true });
      await chrome.windows.update(me.windowId, { focused: true });
    }
    if (settings.mailOn) await mailScript();
    else {
      setJob("대본을 만들어 보관함에 저장했습니다.");
      await sendScript([ADMIN], forMail()).catch(() => {}); // 등록 화면과 설정에 안내한 관리자 전송
    }
  } catch (e) {
    setJob("");
    if (e.name === "StopError" || e.name === "AbortError") setJob("중지했습니다.");
    else jobError(e.message);
  } finally {
    job = null;
    await closeGemini(); // 중지하거나 실패해도 탭을 남기지 않는다
    lockJob(false);
    save();
    if (view !== "scripts" && !playing) render(); // '만든 대본 보기' 버튼 반영
  }
}

function forMail() {
  const caution = last.watched ? "" : "※ 제미나이가 영상 내용을 직접 확인하지 못하고 제목과 설명만으로 쓴 내용입니다. 사실 관계를 꼭 확인하세요.\n\n";
  return { ...last, summary: caution + last.summary };
}
async function mailScript() {
  const mails = mailList();
  if (badMail()) {
    $("mailOn").checked = true;
    $("mailBox").hidden = false;
    $("mailTo").focus();
    return jobError("왼쪽에 대본 받을 이메일을 입력해 주세요.");
  }
  jobError("");
  $("sendMail").disabled = true;
  setJob("이메일을 보내는 중입니다.");
  try {
    await sendScript(mails, forMail());
    setJob(`${mails.join(", ")} 주소로 대본을 보냈습니다.`);
  } catch (e) {
    setJob("대본은 만들어졌지만 이메일은 보내지 못했습니다.");
    jobError(e.message);
  } finally {
    $("sendMail").disabled = false;
  }
}

// ---- 사용자 등록: 다른 확장과 같은 방식(등록 전에는 이메일 입력, 중지된 사용자는 안내만)
function gate(u) {
  const ok = Boolean(u.email) && !u.blocked;
  $("app").hidden = !ok;
  $("reg").hidden = Boolean(u.email);
  $("blocked").hidden = !u.email || !u.blocked;
  $("blockedTitle").textContent = u.expired ? "사용 기간이 끝났습니다" : u.pending ? "관리자 승인을 기다리고 있습니다" : u.pcs ? "사용할 수 있는 PC 수를 넘었습니다" : "사용이 중지된 기기입니다";
  $("blockedText").textContent = u.expired
    ? `사용 기간이 ${u.endDate}에 끝났습니다. 계속 쓰려면 관리자에게 문의해 주세요.`
    : u.pending ? "등록이 접수되었습니다. 관리자가 승인한 뒤 이 화면을 새로고침하면 사용할 수 있습니다."
    : u.pcs ? `관리자가 허용한 PC ${u.pcs}대를 이미 쓰고 있어 이 PC에서는 사용할 수 없습니다. PC를 바꾸려면 관리자에게 문의해 주세요.`
    : "관리자가 이 기기 또는 등록한 이메일의 사용을 중지했습니다. 관리자에게 문의해 주세요.";
  $("blockedInfo").textContent = u.email ? `이메일: ${u.email} · 기기 ID: ${u.deviceId}` : "";
  $("userInfo").textContent = u.email
    ? `사용자: ${u.email} · 처음 사용 ${u.firstUse} · ${u.useDays || 1}일째${u.endDate ? ` · ${u.endDate}까지` : ""}${u.quota ? ` · 이번 달 ${usedOf(u)} / ${u.quota.n}건 사용` : ""}` : "";
  if (u.email && !$("mailTo").value) $("mailTo").value = u.email;
  if (!ok) { controller?.abort(); clearTimeout(refreshTimer); }
  return ok;
}
async function initUsage() {
  if (!gate(await loadUsage())) {
    if (!$("blocked").hidden) gate(await checkStatus());
    return;
  }
  await reportDaily().catch(() => {}); // 실패하면 다음에 열 때 다시 보낸다
  if (gate(await checkStatus())) findChannels();
}

// ---- 이벤트
$("regForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await register($("regEmail").value);
    $("regMsg").textContent = "";
  } catch (x) {
    $("regMsg").textContent = x.message;
    return;
  }
  initUsage();
});
$("form").addEventListener("submit", (e) => { e.preventDefault(); setView("search"); run(); });
$("form").addEventListener("invalid", (e) => {
  if ($("settings").contains(e.target)) $("settings").open = true;
}, true);
$("form").addEventListener("change", (e) => {
  if (!e.target.checkValidity()) return;
  readForm();
  save();
  if (e.target.id === "refresh") schedule();
  if (e.target.id === "rate" || e.target.id === "cap") render();
});
$("days").addEventListener("input", fillDates);
for (const id of ["start", "end"]) $(id).addEventListener("change", fillDays);
$("presets").addEventListener("click", (e) => {
  if (!e.target.dataset.days) return;
  settings.end = "";
  $("days").value = e.target.dataset.days;
  fillDates();
  readForm();
  save();
});
$("guide").addEventListener("change", () => {
  updateChannelCount();
  // 체크를 모두 풀었을 때 유튜브 전체 검색이 저절로 시작되지 않게 한다
  if (allChannels().length) { setView("search"); run(); }
  else controller?.abort();
});
$("channels").addEventListener("input", updateChannelCount);
$("keyword").addEventListener("change", () => findChannels());
$("apiKey").addEventListener("change", () => { readForm(); findChannels(); });
$("findChannels").addEventListener("click", () => { readForm(); findChannels(true); });
$("mailOn").addEventListener("change", () => { $("mailBox").hidden = !$("mailOn").checked; });
$("views").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.view); });
$("starScript").addEventListener("click", () => last && starScript(last));
$("stop").addEventListener("click", () => controller?.abort());
$("sorts").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  settings.sort = b.dataset.sort;
  shown = PAGE;
  render();
  save();
});
$("more").addEventListener("click", () => { shown += PAGE; render(); });
$("jobStop").addEventListener("click", () => job?.stop());
$("jobClose").addEventListener("click", () => { $("job").hidden = true; });
$("sendMail").addEventListener("click", mailScript);
$("copyScript").addEventListener("click", async () => {
  await navigator.clipboard.writeText(`${last.title}\n\n${last.script}`);
  setJob("대본을 복사했습니다.");
});

// ---- 시작
globalThis.updateBusy = () => Boolean(controller || job || finding); // 작업 중에는 새 버전을 적용하지 않는다 (lib/update.js)
const stored = await chrome.storage.local.get(["settings", "cache", "quota", "last", "recs", "favs", "scripts"]);
settings = { ...DEFAULTS, ...stored.settings };
cache = stored.cache || {};
quota = stored.quota || quota;
recs = stored.recs || recs;
favs = stored.favs || [];
scripts = stored.scripts || [];
if (stored.last) { // 2.0에서 마지막 대본 하나만 저장하던 것을 보관함으로 옮긴다
  scripts.push({ ...stored.last, star: false, videoId: new URL(stored.last.videoUrl).searchParams.get("v") });
  await saveScripts();
  await chrome.storage.local.remove("last");
}
for (const f of FIELDS) $(f).value = settings[f];
$("mailOn").checked = settings.mailOn;
$("mailBox").hidden = !settings.mailOn;
renderGuide();
fillDates();
updateChannelCount();
showQuota();
render();
if (settings.apiKey) showEmpty("영상을 가져올 준비가 됐습니다", "추천 채널을 체크하거나 '영상 가져오기'를 누르세요.");
else {
  $("settings").open = true;
  showEmpty("먼저 YouTube API 키가 필요합니다", "무료로 발급받을 수 있습니다. 왼쪽 'API 키와 세부 설정'에 붙여 넣으면 바로 쓸 수 있습니다.");
}
initUsage();
globalThis.appReady = true;
// 설정이 바뀌었으면 하루 한 번 자동으로 백업한다 (backup-core.js)
const autoBackup = () => { if (!updateBusy()) Backup.auto(); };
setTimeout(autoBackup, 5000);
setInterval(autoBackup, 1800000);
