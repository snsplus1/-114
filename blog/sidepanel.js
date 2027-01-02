import { PERSONAS, PRESETS, DEFAULT_IMAGE_PROMPT } from './lib/prompts.js';
import { fmtTel, Control, StopError, base64ToBlob, dropNewWin } from './lib/util.js';
import { loadSettings, saveSettings, putFiles, getFiles, delFiles } from './lib/store.js';
import { collect } from './lib/scraper.js';
import { TEXT_MODELS, IMAGE_MODELS, listModels, writeArticle, thumbText, splitTitle, fitLine, makeImage, imagePromptFor, boldWords, basePrompt, missingKeys, titleKeys, traits } from './lib/gemini.js';
import { WEB_AI, webPrompt, parseWebAnswer, readClipboard, fillPrompt, sendPrompt, copyAnswer, takeCopied, webImage } from './lib/webai.js';
import { makeCard, sampleCard, cardSections, cardStyle, STYLES } from './lib/card.js';
import { compose, compareSource, cleanPlace, areaOf, lacksArea } from './lib/compose.js';
import { blogId, readMyBlog } from './lib/myblog.js';
import { makeThumbnail, preparePhoto, useFont } from './lib/image.js';
import { readSheet, schedule, placeTimes, freeTime, parseTime, fmt, roundUp10 } from './lib/bulk.js';
import { collectLand, collectMaekyung, parseLandUrl, landLink, singleNo, screenLand, loadDone, markDone, clearDone, addFacts, OFFICE } from './lib/land.js';
import { infoItem, hidePrice, addPrice, dealSection } from './lib/info.js';
import { collectServe, collectBank } from './lib/sites.js';
import { linkList, linkUrl, askLink, readLink, linkParts, shareRoom, LINKS } from './lib/link.js';
import { initLeads, renderLeads, markLeads, moveLead, leadTitle } from './lib/leads.js';
import { noTag, defaultTpl, renderTpl, tplKeys } from './lib/template.js';
import { loadUsage, register, checkStatus, reportDaily, reportPost, reportLog, reportUse, usedOf, leftOf, fullText, showLimit } from './lib/usage.js';
import { findUpdate, findOnline } from './lib/update.js';
import { Editor, planBody, SEL } from './lib/editor.js';

globalThis.nabReady = true; // 모든 파일을 읽었다 (lib/boot.js)
const $ = id => document.getElementById(id);
const DEFAULTS = {
  apiKey: '', saveKey: true, model: TEXT_MODELS[0], imageModel: IMAGE_MODELS[0], textModels: TEXT_MODELS, imageModels: IMAGE_MODELS,
  engine: 'api', sourceMode: 'keyword', keyword: '', source: '', memo: '', preset: '정보성', tone: '전문가형', customPrompts: {}, reduceRepeat: true, boldKeyword: true,
  linkUrl: '', linkText: '', linkFrom: '', linkSrc: [], linkEach: true, linkDone: [], // linkFrom: linkText를 가져온 주소, linkSrc: 가져온 글의 제목과 사이트와 주소, linkEach: 기사마다 글 1개, linkDone: 이미 글로 쓴 주소
  expOn: true, expRaw: false, expText: '', expIntro: '', layoutOn: true, paraLen: 80, lineMin: 20, lineMax: 30, refOn: true, cardOn: true, spotOn: false, spotAddr: '', spotName: '', spotNote: '', spotInfo: '', areaOn: true, blogOn: true, blogUrl: '', seoOn: true, landCard: false, cardStyle: -1, // cardStyle: -1이면 글마다 자동
 srcWord: '', srcDays: '180', srcMine: [], srcOff: [], srcHide: false, // srcOff: 꺼 둔 출처, srcMine: 사용자가 추가한 자료 출처 { name, url }
  landKind: 'promo', landFrom: 'naver', landUrl: '', landMax: 3, officeName: '', officeInfo: '', landPhotos: true, officeOn: true,
  imgMode: 'none', aiCount: 3, webImgCount: 2, imgPeople: true, imagePrompt: DEFAULT_IMAGE_PROMPT, caption: false, mark: false, markOpacity: 65, markY: 0, markText: '', markSize: 'L', ofName: '', ofOwner: '', ofReg: '', ofAddr: '', ofTel: '',
  placeOn: true, placeMiss: 'near', tplMk: true, rev: 0, placeNote: '본 매물의 위치 입니다. 참고용으로 지도표시 위치 부근이라고 생각하시기 바랍니다.',
  thumbMode: 'auto', line1: '', line2: '', line3: '', fontSize: 150,
  tpl: defaultTpl(), desc: null, // desc: 미리 만든 매물설명 { no, name, text, raw, office }
  publishMode: 'DRAFT', confirmFirst: true, autoPub: null, interval: 60, daily: 0, schedTime: '', rows: [], booked: [], // booked: 이 확장에서 예약한 시각(밀리초)
};
const TEXTS = ['apiKey', 'keyword', 'source', 'memo', 'line1', 'line2', 'line3', 'imagePrompt', 'landUrl', 'linkUrl', 'linkText', 'officeName', 'officeInfo', 'markText', 'ofName', 'ofOwner', 'ofReg', 'ofAddr', 'ofTel', 'placeNote', 'expText', 'expIntro', 'spotAddr', 'spotName', 'spotNote', 'spotInfo', 'blogUrl', 'srcWord'];
const NUMBERS = { aiCount: [1, 5], webImgCount: [1, 5], fontSize: [40, 300], interval: [10, 1440], daily: [0, 100], landMax: [1, 100], markOpacity: [0, 100], markY: [-50, 50], paraLen: [40, 300], lineMin: [5, 50], lineMax: [10, 60] };
const CHECKS = ['saveKey', 'reduceRepeat', 'boldKeyword', 'imgPeople', 'caption', 'confirmFirst', 'autoPub', 'landPhotos', 'mark', 'placeOn', 'tplMk', 'officeOn', 'expOn', 'expRaw', 'layoutOn', 'refOn', 'cardOn', 'spotOn', 'areaOn', 'blogOn', 'linkEach', 'seoOn', 'landCard', 'srcHide'];
const SEGS = ['engine', 'sourceMode', 'landFrom', 'landKind', 'imgMode', 'thumbMode', 'publishMode', 'markSize', 'srcDays'];
const PICK = { photos: ['image/*', true], fixed: ['image/*', false], bg: ['image/*', false], font: ['.ttf,.otf,.woff,.woff2', false] };
let s, ctl = null, saveTimer, webTab = null;

function log(text, cls = '') {
  const li = document.createElement('li'), t = document.createElement('time');
  t.textContent = new Date().toTimeString().slice(0, 8);
  li.className = cls;
  li.append(t, text);
  $('log').append(li);
  while ($('log').children.length > 500) $('log').firstChild.remove();
  $('log').scrollTop = $('log').scrollHeight;
  logLines.push(`${new Date().toLocaleDateString('sv').slice(5)} ${t.textContent} ${cls === 'bad' ? '[오류] ' : cls === 'warn' ? '[주의] ' : ''}${text}`);
  if (logLines.length > 1000) logLines.splice(0, logLines.length - 1000);
  logTimer ||= setTimeout(keepLog, 500);
}
// 패널을 닫았다 열거나 다시 시작해도 앞의 로그를 보낼 수 있게 남겨 둔다.
let logLines = [], logTimer = null;
function keepLog() { clearTimeout(logTimer); logTimer = null; return chrome.storage.local.set({ runLog: logLines }).catch(() => {}); }
async function sendLog() {
  const b = $('logSend'), say = t => { $('logMsg').textContent = t; };
  b.disabled = true; say('보내는 중입니다.');
  try {
    if (!logLines.length) throw new Error('보낼 실행 로그가 없습니다.');
    await reportLog(logLines.join('\n'));
    say('실행 로그를 관리자에게 보냈습니다.');
  } catch (e) { say(`보내지 못했습니다. ${e.message}`); }
  b.disabled = false;
}

// ── 설정 ──
function persist(now) {
  clearTimeout(saveTimer); saveTimer = null;
  const go = () => saveSettings({ ...s, apiKey: s.saveKey ? s.apiKey : '' });
  if (now) return go();
  saveTimer = setTimeout(() => { saveTimer = null; go(); }, 300);
}
function options(el, list, value) {
  el.replaceChildren(...[...new Set([...list, value])].map(v => new Option(v, v, false, v === value)));
}
const show = (attr, value) => document.querySelectorAll(`[data-${attr}]`).forEach(e => { e.hidden = !e.dataset[attr].split(' ').includes(value); });

const SITES = { maekyung: collectMaekyung, serve: collectServe, bank: collectBank }; // 로그인해서 내 매물을 읽는 곳
const isMk = c => c.sourceMode === 'source' && c.landFrom in SITES; // 이 글들은 그 매물의 사진만 쓴다
const canLand = c => c.sourceMode === 'source' && c.landFrom !== 'url'; // 매물 글을 쓸 수 있는 곳
const cardsShown = c => (!isMk(c) && c.cardOn) || (canLand(c) && c.landCard);
const isLink = c => c.sourceMode === 'source' && c.landFrom === 'url';
let kind = null; // 소스 입력에서 직접 고른 지침 종류. 비어 있으면 출처에 맞춘다
const promptKey = () => (s.sourceMode !== 'source' ? s.preset : kind || (s.landFrom === 'url' ? '_source' : s.landKind === 'info' ? '_listinfo' : '_listing'));
const PROMPT_KEYS = { _listing: '{keyword} {facts} {note} {extra} {persona}', _listinfo: '{keyword} {facts} {note} {extra} {persona}', _source: '{source} {persona}' };
const webImg = c => c.engine === 'gemini'; // AI 그림을 API 대신 제미나이 웹에서 만든다
const photoStyle = c => ({ caption: c.caption ? c.line3.trim() : '', mark: c.mark ? c.markText.trim() : '', markSize: c.markSize, markOpacity: c.markOpacity, markY: c.markY });

function render() {
  for (const id of SEGS) $(id).querySelectorAll('button').forEach(b => { const on = b.dataset.v === s[id]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  show('mode', s.sourceMode); show('img', s.imgMode); show('thumb', s.thumbMode); show('from', s.landFrom);
  const land = s.landFrom !== 'naver' || !!s.landUrl.trim();
  $('timeBox').hidden = s.publishMode !== 'SCHEDULED' || s.sourceMode === 'bulk';
  $('imgOwn').hidden = isMk(s); $('mkOnly').hidden = !isMk(s); $('markBox').hidden = !s.mark; $('placeBox').hidden = !s.placeOn;
  $('photoStyle').hidden = !(s.imgMode === 'manual' || s.sourceMode === 'source');
  for (const [box, id] of [['expFields', 'expOn'], ['layoutBox', 'layoutOn'], ['spotBox', 'spotOn'], ['areaBox', 'areaOn'], ['blogFields', 'blogOn']]) $(box).hidden = !s[id];
  $('cardBox').hidden = !cardsShown(s); $('cardInfo').hidden = isMk(s); $('cardLand').hidden = !canLand(s);
  $('blogBox').hidden = s.sourceMode === 'source' && s.landFrom !== 'url' && land;
  renderBooked(); renderCards();
  $('expBulk').hidden = s.sourceMode !== 'bulk' || !s.expOn; if (s.sourceMode === 'bulk') $('expFields').hidden = true;
  $('landKindInfo').hidden = s.landKind !== 'info'; if (s.landKind === 'info') $('tplSec').hidden = true;
  $('introBox').hidden = s.sourceMode === 'source' && isMk(s);
  $('missLabel').hidden = $('placeMiss').hidden = !s.placeOn && !s.spotOn;
  $('photoLimit').textContent = s.landFrom === 'naver' ? ' (등록된 사진 전부)' : ' (전체)';
  $('sourceLabel').textContent = land ? '매물 글에 덧붙일 내용 (선택)' : '글로 만들 내용 (매물이 열린 화면이면 덧붙일 내용으로 씁니다)';
  $('confirmBox').hidden = s.publishMode !== 'NOW'; $('autoBox').hidden = s.publishMode !== 'SCHEDULED';
  $('memoNeed').hidden = !PRESETS[s.preset].needsMemo;
  const web = WEB_AI[s.engine];
  $('engineHint').textContent = web
    ? `${web.name}에 로그인되어 있으면 API 키 없이 쓸 수 있습니다. ${web.fill ? '입력, 전송, 답변 복사까지 자동입니다.' : '글마다 붙여넣기, 전송, 답변 복사만 직접 하면 나머지는 자동입니다.'}`
    : 'API 키로 처음부터 끝까지 자동 실행합니다. 사용량에 따라 요금이 나올 수 있습니다.';
  $('seoBox').hidden = !web?.seo;
  $('aiApi').hidden = webImg(s); $('aiWeb').hidden = !webImg(s);
  $('secKey').hidden = !!web && (s.imgMode !== 'ai' || isMk(s) || webImg(s));
  $('repeatBox').hidden = !!web;
  $('keyState').textContent = s.apiKey ? '(키 입력됨)' : '(API 키가 필요합니다)';
  $('tone').value = $('tone2').value = s.tone;
  const pk = promptKey();
  if (document.activeElement !== $('prompt')) $('prompt').value = s.customPrompts[pk]?.trim() ? s.customPrompts[pk] : basePrompt(pk);
  $('promptKind').value = pk in PROMPT_KEYS ? pk : '_listing';
  $('promptFor').textContent = { _listing: '매물 홍보 글', _listinfo: '매물 정보성 글', _source: '직접 쓴 내용과 URL 링크 글' }[pk] || `'${pk}' 글`;
  $('promptKeys').textContent = PROMPT_KEYS[pk] || '{keyword} {first_title} {first_content} {scrap_data} {memo} {persona}';
  const q = encodeURIComponent(s.keyword.split(',')[0].trim());
  $('pixabay').href = `https://pixabay.com/ko/images/search/${q}/`;
  $('unsplash').href = `https://unsplash.com/ko/s/%EC%82%AC%EC%A7%84/${q}`;
}
function renderRows() {
  $('rows').replaceChildren(...s.rows.map((r, i) => {
    const tr = document.createElement('tr');
    for (const k of ['keyword', 'memo', 'time']) {
      const inp = document.createElement('input');
      inp.value = r[k];
      inp.setAttribute('aria-label', `${i + 1}행 ${{ keyword: '키워드', memo: '메모', time: '예약시간' }[k]}`);
      if (k === 'time') inp.placeholder = '2026-12-25 09:00';
      inp.disabled = !!ctl;
      inp.oninput = () => { r[k] = inp.value.trim(); persist(); };
      const td = document.createElement('td');
      td.append(inp); tr.append(td);
    }
    const st = document.createElement('td'), del = document.createElement('td'), b = document.createElement('button');
    st.textContent = r.status;
    b.textContent = '삭제'; b.disabled = !!ctl;
    b.onclick = () => { s.rows.splice(i, 1); renderRows(); persist(); };
    del.append(b); tr.append(st, del);
    return tr;
  }));
}
async function renderFiles() {
  for (const k of Object.keys(PICK)) {
    const f = await getFiles(k);
    $(`${k}Name`).textContent = f.length > 1 ? `${f.length}장 선택됨` : f[0]?.name || '선택 안 함';
  }
}

// 주소 칸에는 사무소 목록을 넣어 두고 거기서 매물을 열어 작업하기도 한다. 매물이 열려 있으면 그 매물이 먼저다.
// 주소가 매물 한 건을 가리키면 그 주소를 쓴다.
const screenFirst = screen => !!screen?.no && !singleNo(landLink(s.landUrl) || new URL('https://land.naver.com/'), 1);
function goLand() {
  const u = landLink(s.landUrl);
  $('landGoMsg').textContent = u ? '' : s.landUrl.trim() ? '네이버 부동산 주소가 아닙니다.' : '주소를 먼저 붙여 넣어 주세요.';
  if (u) chrome.tabs.create({ url: u.href, active: true });
}
// 소스 칸에 네이버 부동산 주소만 붙여 넣으면 주소 칸으로 옮긴다.
function moveLandUrl() {
  if (!parseLandUrl(s.source)) return;
  s.landFrom = 'naver';
  s.landUrl = $('landUrl').value = s.source.trim();
  s.source = $('source').value = '';
  render();
}
// URL 링크: 주소에 있는 본문을 가져와 칸에 넣는다. c가 있으면 [시작]에서 부른 것이다.
// 붙여 넣은 글에서 주소만 남긴다. 10개가 넘으면 앞의 10개만 쓴다.
function tidyLinks() {
  const { urls, raw, bad, extra, dup } = linkList(s.linkUrl);
  if (!urls.length || bad.length) return;
  const over = raw.length - LINKS, t = raw.slice(0, LINKS).join('\n');
  if (t !== s.linkUrl.trim()) { s.linkUrl = $('linkUrl').value = t; persist(); }
  if (extra || dup || over > 0) $('linkMsg').textContent = `주소 ${Math.min(raw.length, LINKS)}개만 남겼습니다.${dup ? ` 같은 주소 ${dup}개는 하나로 합쳤습니다.` : ''}${over > 0 ? ` 10개가 넘어 뒤의 ${over}개는 뺐습니다.` : ''}`;
}
// 예약한 시각을 기억해, [시작]을 다시 눌러도 간격을 지킨다.
const isoLocal = d => fmt(d).replace(' ', 'T');
function book(time) { s.booked = [...s.booked.filter(b => b > Date.now() - 86400000), +time]; persist(true); renderBooked(); }
function renderBooked() {
  const l = s.booked.filter(b => b > Date.now()).sort((a, b) => a - b);
  $('bookBox').hidden = s.publishMode !== 'SCHEDULED' || !l.length;
  $('bookList').textContent = `이 확장에서 예약한 글 ${l.length}개: ${l.slice(-6).map(b => fmt(new Date(b)).slice(5)).join(', ')}. 새 글은 이 시각들과 간격을 두고 예약합니다. 네이버에서 예약을 취소했으면 기록을 지워 주세요.`;
}
// 글을 쓰는 중에 예약 시간을 바꾸면 아직 예약하지 않은 글의 시간을 다시 정한다.
let run = null, timeTimer = null; // run: 예약발행 중인 작업 { jobs, onTime }
function applyTime() {
  if (!timeTimer) return;
  clearTimeout(timeTimer); timeTimer = null;
  const left = run?.jobs.filter(j => !j.locked) || [], t = parseTime($('schedTime').value);
  if (!left.length || !t) return;
  if (t < Date.now() + 10 * 60000) { log(`예약 시간(${fmt(t)})은 지금부터 10분 이후여야 해서 바꾸지 않았습니다.`, 'warn'); return; }
  const next = placeTimes(left.length, t, s.interval, s.booked);
  if (next.every((d, i) => +d === +left[i].time)) return;
  next.forEach((d, i) => { left[i].time = d; });
  log(`예약 시간을 바꿨습니다: ${next.map(d => fmt(d).slice(5)).join(', ')}`, 'ok');
  run.onTime?.();
}
// 카드 디자인 고르기. 고른 것을 다시 누르면 자동으로 돌아간다.
let cardsDrawn = false;
function renderCards() {
  $('cardPick').textContent = STYLES[s.cardStyle] ? `'${STYLES[s.cardStyle].name}' 디자인을 씁니다. 한 번 더 누르면 자동으로 돌아갑니다.` : '고르지 않아 글마다 10가지 중 하나를 자동으로 씁니다.';
  for (const [i, b] of [...$('cardGrid').children].entries()) b.setAttribute('aria-pressed', i === s.cardStyle);
  if (cardsDrawn || !cardsShown(s)) return;
  cardsDrawn = true;
  $('cardGrid').append(...STYLES.map((st, i) => {
    const b = document.createElement('button'), im = document.createElement('img');
    b.type = 'button'; im.alt = ''; b.append(im, st.name); b.setAttribute('aria-pressed', i === s.cardStyle);
    b.onclick = () => { s.cardStyle = s.cardStyle === i ? -1 : i; renderCards(); persist(); if (!$('cardImg').hidden) $('cardPreview').click(); };
    sampleCard('', i).then(x => { im.src = URL.createObjectURL(x); }, () => im.remove());
    return b;
  }));
}
async function readBlog(c, again) {
  const id = blogId(s.blogUrl);
  if (!id) throw new Error('내 블로그 주소를 확인해 주세요. 예: https://blog.naver.com/내아이디');
  const posts = await readMyBlog(id, c, log, again), t = `내 블로그 최근 글 ${posts.length}개 분석: ${traits(posts)}`;
  $('blogMsg').textContent = t;
  return { posts, t };
}
const lock = on => { for (const id of ['start', 'checkEditor', 'descMake', 'linkGet']) $(id).disabled = on; $('stop').disabled = !on; };
async function getLink(c = null) {
  if (!c && ctl) return;
  tidyLinks();
  const say = t => { $('linkMsg').textContent = t; }, { urls, bad } = linkList(s.linkUrl);
  if (!urls.length || bad.length) { say(s.linkUrl.trim() ? '주소를 확인해 주세요. https://로 시작하는 주소를 넣습니다.' : '주소를 먼저 넣어 주세요.'); return; }
  if (!c) { ctl = new Control(); lock(true); }
  try {
    if (!c && !await askLink(urls)) throw new Error('사이트 읽기를 허용해야 본문을 가져올 수 있습니다. 허용하지 않으려면 본문을 아래 칸에 직접 붙여 넣어 주세요.');
    say('본문을 가져오는 중입니다.');
    const got = [], fails = [], from = s.linkUrl.trim();
    for (const [i, u] of urls.entries()) {
      if (urls.length > 1) say(`본문을 가져오는 중입니다. (${i + 1}/${urls.length})`);
      try { const r = await readLink(u, c || ctl), t = leadTitle(u.href); got.push({ ...r, ...(t ? { title: t, text: r.text.replace(/^제목: .*/, () => `제목: ${t}`) } : {}), href: u.href }); } catch (e) {
        (c || ctl).check();
        if (e.moved) { s.linkUrl = $('linkUrl').value = s.linkUrl.split('\n').map(l => (linkUrl(l)?.href === u.href ? e.moved : l)).join('\n'); persist(); moveLead(u.href, e.moved); }
        fails.push(`${u.hostname}: ${e.message}`);
        if (urls.length === 1) throw e;
      }
    }
    if (!got.length) throw new Error(fails.join(' / '));
    s.linkText = $('linkText').value = got.length === 1 ? got[0].text : got.map((r, i) => `[자료 ${i + 1}] ${r.text}`).join('\n\n');
    if (!c) s.linkDone = []; // 직접 다시 가져오면 이미 쓴 기사도 다시 쓴다
    s.linkFrom = fails.length ? '' : from; s.linkSrc = got.map(r => ({ title: r.title, site: r.site, href: r.href }));
    say(`${got.length > 1 ? `${got.length}개의 ` : ''}본문을 가져왔습니다. (${s.linkText.length.toLocaleString()}자${got.some(r => r.cut) ? ', 길어서 뒷부분은 뺐습니다' : ''})${fails.length ? ` 가져오지 못한 주소: ${fails.join(' / ')}` : ''}`);
    if (c) for (const f of fails) log(`본문을 가져오지 못한 주소가 있어 뺍니다. ${f}`, 'warn');
    await persist(true);
  } catch (e) {
    say(e.message);
    if (c) throw e;
  } finally { if (!c) { ctl = null; lock(false); } }
}
async function renderLand() { $('landState').textContent = `지금까지 작업한 매물 ${Object.keys(await loadDone()).length}건`; }
async function clearLand() {
  const b = $('landClear');
  if (!b.dataset.sure) { // 지우면 같은 매물을 다시 쓰게 되므로 한 번 더 확인
    b.dataset.sure = '1'; b.textContent = '정말 지우기';
    setTimeout(() => { delete b.dataset.sure; b.textContent = '작업 기록 지우기'; }, 4000);
    return;
  }
  await clearDone(); renderLand(); log('매물 작업 기록을 지웠습니다. 전에 쓴 매물도 다시 작업할 수 있습니다.');
}

async function init() {
  $('landGo').onclick = goLand;
  $('landUrl').onkeydown = e => { if (e.key === 'Enter') goLand(); };
  $('landHelp').onclick = () => { const p = $('landHelpText'); p.hidden = !p.hidden; $('landHelp').setAttribute('aria-expanded', !p.hidden); };
  $('version').textContent = `버전 ${chrome.runtime.getManifest().version}`;
  $('regForm').onsubmit = async e => {
    e.preventDefault();
    try { await register($('regEmail').value); $('regMsg').textContent = ''; } catch (x) { $('regMsg').textContent = x.message; return; }
    initUsage();
  };
  initUsage();
  logLines = [...(await chrome.storage.local.get('runLog')).runLog || [], ...logLines];
  s = { ...DEFAULTS, ...await loadSettings() };
  s.autoPub ??= !s.confirmFirst; // 자동발행이 없던 때의 '내가 확인하기' 설정을 잇는다
  initUpdate();
  if (s.rev < 1) s.placeMiss = 'near'; // 장소는 번지를 따지지 않고 바로 추가한다
  if (s.rev < 2) { s.desc = null; s.rev = 2; } // 예전 방식으로 만들어 둔 설명은 버리고 템플릿으로 다시 만든다
  if (s.rev < 3) { // 저장해 둔 템플릿에서 태그 줄을 지운다
    for (const x of s.tpl.slots) if (x?.body) x.body = noTag(x.body);
    s.tpl.footer = noTag(s.tpl.footer); if (s.desc) s.desc.text = noTag(s.desc.text); s.rev = 3;
  }
  fixActive();
  if (/SSP Waterfall/i.test(s.desc?.text || '')) s.desc = null; // 광고 설정값이 섞여 저장된 설명은 버린다
  if (!PRESETS[s.preset]) s.preset = DEFAULTS.preset;
  options($('model'), s.textModels, s.model);
  options($('imageModel'), s.imageModels, s.imageModel);
  options($('preset'), Object.keys(PRESETS), s.preset);
  for (const id of ['tone', 'tone2']) { options($(id), Object.keys(PERSONAS), s.tone); $(id).onchange = e => { s.tone = e.target.value; render(); persist(); }; }
  $('placeMiss').value = s.placeMiss;
  for (const id of ['model', 'imageModel', 'preset', 'placeMiss']) $(id).onchange = e => { s[id] = e.target.value; render(); persist(); };
  for (const id of TEXTS) { $(id).value = s[id]; $(id).oninput = () => { s[id] = id === 'apiKey' ? $(id).value.trim() : $(id).value; if (id === 'source') moveLandUrl(); if (['apiKey', 'keyword', 'landUrl'].includes(id)) render(); persist(); }; }
  for (const [id, [lo, hi]] of Object.entries(NUMBERS)) {
    $(id).value = s[id];
    $(id).onchange = () => { s[id] = Math.min(hi, Math.max(lo, $(id).value.trim() === '' || isNaN(+$(id).value) ? (id in { markOpacity: 1, markY: 1, paraLen: 1, lineMin: 1, lineMax: 1 } ? DEFAULTS[id] : lo) : Math.round(+$(id).value))); $(id).value = s[id]; if (id === 'lineMin' && s.lineMax < s.lineMin + 5) s.lineMax = $('lineMax').value = s.lineMin + 5; if (id === 'lineMax' && s.lineMin > s.lineMax - 5) s.lineMin = $('lineMin').value = s.lineMax - 5; if (id === 'interval') $('interval2').value = s[id]; persist(); };
  }
  initTpl();
  $('interval2').value = s.interval;
  $('interval2').onchange = () => { $('interval').value = $('interval2').value; $('interval').onchange(); };
  $('landClear').onclick = clearLand;
  for (const id of CHECKS) { $(id).checked = s[id]; $(id).onchange = () => { s[id] = $(id).checked; render(); if (id === 'tplMk') remake(''); if (id === 'srcHide') renderLeads(); persist(); }; }
  for (const id of SEGS) $(id).onclick = e => { if (e.target.dataset.v) { s[id] = e.target.dataset.v; if (['sourceMode', 'landFrom', 'landKind'].includes(id)) { kind = null; $('promptMsg').textContent = ''; } render(); if (id === 'srcDays') renderLeads(); persist(); } };
  $('prompt').oninput = async () => {
    const t = $('prompt').value, k = promptKey();
    if (t.trim() && t !== basePrompt(k)) s.customPrompts[k] = t; else delete s.customPrompts[k];
    try { await persist(true); $('promptMsg').textContent = t.trim() ? '자동 저장했습니다.' : '비워 두면 기본 지침을 씁니다. 자동 저장했습니다.'; } catch (e) { $('promptMsg').textContent = `저장하지 못했습니다. ${e.message}`; }
  };
  $('prompt').onblur = render;
  $('promptKind').onchange = e => { kind = e.target.value; $('promptMsg').textContent = ''; render(); };
  $('resetPrompt').onclick = () => { delete s.customPrompts[promptKey()]; render(); persist(true); $('promptMsg').textContent = '기본 지침으로 되돌리고 저장했습니다.'; };
  // 고친 직후 패널을 닫아도 남은 내용을 저장한다.
  const flush = () => { if (saveTimer) persist(true); if (logTimer) keepLog(); };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  $('linkGet').onclick = () => getLink();
  $('linkUrl').onpaste = () => setTimeout(tidyLinks); $('linkUrl').onchange = tidyLinks;
  $('blogRead').onclick = async () => {
    if (ctl) return;
    ctl = new Control(); lock(true); $('blogMsg').textContent = '최근 글을 읽는 중입니다.';
    try { await readBlog(ctl, true); } catch (e) { $('blogMsg').textContent = e.message; }
    ctl = null; lock(false);
  };
  $('bookClear').onclick = () => { s.booked = []; renderBooked(); persist(true); };
  for (const b of document.querySelectorAll('[data-step]')) b.onclick = () => { const e = $(b.dataset.step); e.value = (+e.value || DEFAULTS[e.id]) + +b.dataset.by; e.onchange(); };
  $('cardPreview').onclick = guard(async () => { setImg('cardImg', await sampleCard(s.ofName.trim(), STYLES[s.cardStyle] ? s.cardStyle : Math.floor(Math.random() * STYLES.length))); });
  $('resetImagePrompt').onclick = () => { s.imagePrompt = $('imagePrompt').value = DEFAULT_IMAGE_PROMPT; persist(); };
  $('showKey').onclick = () => { const p = $('apiKey').type === 'password'; $('apiKey').type = p ? 'text' : 'password'; $('showKey').textContent = p ? '숨기기' : '보기'; };
  const soon = isoLocal(freeTime(new Date(Date.now() + 3600000), s.interval, s.booked));
  $('bulkStart').value = soon;
  $('schedTime').value = parseTime(s.schedTime) > Date.now() + 10 * 60000 ? s.schedTime : soon; // 고른 시간은 패널을 다시 열어도 남긴다
  $('schedTime').onchange = () => { s.schedTime = $('schedTime').value; persist(); if (run) { clearTimeout(timeTimer); timeTimer = setTimeout(applyTime, 800); } };

  for (const b of document.querySelectorAll('[data-pick]')) b.onclick = () => {
    const k = b.dataset.pick, [accept, multiple] = PICK[k], p = $('picker');
    Object.assign(p, { accept, multiple, value: '' });
    p.onchange = async () => {
      if (!p.files.length) return;
      const files = [...p.files];
      if (k === 'font') { try { await useFont(files[0]); } catch { log('글꼴 파일을 읽지 못했습니다.', 'bad'); return; } }
      await putFiles(k, files); renderFiles();
    };
    p.click();
  };
  // 설치한 글꼴은 따로 여는 탭의 목록에서 고른다. 고르면 그 탭이 저장하고 알려 준다.
  $('fontDir').onclick = () => chrome.tabs.create({ url: 'fonts.html' });
  new BroadcastChannel('font').onmessage = async () => {
    const [f] = await getFiles('font');
    try { await useFont(f); log(`글꼴을 바꿨습니다: ${f.name.replace(/\.ttf$/, '')}`, 'ok'); } catch { log('글꼴 파일을 읽지 못했습니다.', 'bad'); }
    renderFiles();
  };
  for (const b of document.querySelectorAll('[data-clear]')) b.onclick = async () => { await delFiles(b.dataset.clear); if (b.dataset.clear === 'font') await useFont(null); renderFiles(); };
  const [font] = await getFiles('font');
  if (font) await useFont(font).catch(() => log('저장된 글꼴을 읽지 못해 기본 글꼴을 사용합니다.', 'warn'));

  $('loadModels').onclick = guard(async () => {
    const m = await listModels(needKey());
    if (!m.text.length) throw new Error('사용할 수 있는 모델이 없습니다.');
    s.textModels = m.text; s.imageModels = m.image.length ? m.image : IMAGE_MODELS;
    if (!s.textModels.includes(s.model)) s.model = s.textModels[0];
    if (!s.imageModels.includes(s.imageModel)) s.imageModel = s.imageModels[0];
    options($('model'), s.textModels, s.model); options($('imageModel'), s.imageModels, s.imageModel);
    persist(); log(`모델 목록 갱신: 글 ${m.text.length}개, 이미지 ${m.image.length}개`, 'ok');
  });
  $('testImage').onclick = guard(async () => {
    needKey(); log('테스트 이미지를 만드는 중입니다.');
    const b = await makeImage(s, { keyword: s.keyword || '아파트 단지', section_title: '풍경', paragraph_content: '' }, new Control());
    setImg('testResult', b); log('이미지 테스트 성공', 'ok');
  });
  $('thumbPreview').onclick = guard(async () => {
    const lines = s.thumbMode === 'manual' ? [fitLine(s.line1), fitLine(s.line2), s.line3] : ['자동 문구 1행', '자동 문구 2행', s.line3];
    const url = setImg('thumbImg', await thumbnail(lines));
    $('thumbSave').href = url; $('thumbSave').hidden = false;
  });

  $('template').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff키워드,메모,예약시간\r\n김포 아파트 전세,,2026-12-25 09:00\r\n'], { type: 'text/csv' }));
    a.download = '대량포스팅_양식.csv'; a.click();
  };
  $('pickSheet').onclick = () => { $('sheet').value = ''; $('sheet').click(); };
  $('sheet').onchange = guard(async () => {
    const f = $('sheet').files[0];
    if (!f) return;
    const rows = await readSheet(f);
    if (!rows.length) throw new Error('파일에서 키워드를 찾지 못했습니다. 첫 번째 열에 키워드를 적어 주세요.');
    s.rows = rows; renderRows(); persist(); log(`${rows.length}개 키워드를 불러왔습니다.`, 'ok');
  });
  $('addRow').onclick = () => { s.rows.push({ keyword: '', memo: '', time: '', status: '대기' }); renderRows(); persist(); };
  $('clearRows').onclick = () => { s.rows = []; renderRows(); persist(); };
  $('arrange').onclick = guard(async () => {
    const rows = s.rows.filter(r => r.keyword && r.status !== '완료'), start = parseTime($('bulkStart').value);
    if (!rows.length) throw new Error('배치할 키워드가 없습니다.');
    if (!start) throw new Error('시작 시간을 입력해 주세요.');
    (s.daily > 0 ? schedule(rows.length, start, s.interval, s.daily) : placeTimes(rows.length, start, s.interval, s.booked)).forEach((d, i) => { rows[i].time = fmt(d); });
    renderRows(); persist();
  });
  $('start').onclick = start;
  $('checkEditor').onclick = checkEditor;
  $('logSend').onclick = sendLog;
  $('stop').onclick = () => { ctl?.stop(); log('중지하는 중입니다.', 'warn'); };
  await initLeads({
    s: () => s, persist, log, max: LINKS, busy: () => !!ctl,
    run: async fn => { ctl = new Control(); lock(true); try { await fn(ctl); } finally { ctl = null; lock(false); } },
    use: urls => { // 고른 자료의 주소를 넣고 앞에 가져온 본문은 비운다. 직접 고른 자료는 이미 쓴 것이라도 다시 쓴다
      s.linkUrl = $('linkUrl').value = urls.join('\n'); s.linkText = $('linkText').value = ''; s.linkFrom = ''; s.linkSrc = [];
      s.linkDone = s.linkDone.filter(h => !urls.some(u => linkUrl(u)?.href === h)); $('linkMsg').textContent = ''; $('linkBox').open = true; persist();
    },
  });
  render(); renderRows(); renderFiles(); renderLand();
  $('linkBox').open = !!(s.linkUrl.trim() || s.linkText.trim()); // 넣어 둔 주소나 본문이 있으면 펼쳐 둔다
  if (!s.apiKey && s.engine === 'api') $('secKey').open = true;
}
const guard = fn => async () => { try { await fn(); } catch (e) { log(e.message, 'bad'); } };
function needKey() { if (!s.apiKey) { $('secKey').open = true; throw new Error('Gemini API 키를 입력해 주세요.'); } return s.apiKey; }
function setImg(id, blob) {
  const el = $(id);
  if (el.src) URL.revokeObjectURL(el.src);
  el.src = URL.createObjectURL(blob); el.hidden = false;
  return el.src;
}
const thumbnail = async lines => makeThumbnail(lines.map(l => l.trim()), { bg: (await getFiles('bg'))[0], size: s.fontSize });

// ── 실행 ──
// 보증금, 월세, 전용면적처럼 매물 항목이 줄마다 적힌 글인지
const looksListing = t => (t.match(/^[^\p{L}\p{N}\n]*(보증금|월세|매매가|전세|전용평|전용면적|해당층|관리비|입주가능일)\s*[:：]/gmu) || []).length >= 3;

function buildJobs(screen) {
  if (!WEB_AI[s.engine]) needKey();
  else if (s.imgMode === 'ai' && !isMk(s) && !webImg(s) && !s.apiKey) { $('secKey').open = true; throw new Error('AI 이미지 생성에는 Gemini API 키가 필요합니다. 키를 넣거나 이미지를 없음 또는 직접 선택으로 바꿔 주세요.'); }
  if (s.spotOn && !s.spotAddr.trim() && !s.spotName.trim()) throw new Error('특정 장소의 주소나 업소명을 입력하거나 체크를 꺼 주세요.');
  const sched = s.publishMode === 'SCHEDULED', preset = PRESETS[s.preset];
  let jobs;
  const mk = isMk(s), link = isLink(s), text = (link ? s.linkText : s.source).trim(), land = s.sourceMode === 'source' && !link && (mk || !!s.landUrl.trim() || !text || !!screen?.no); // 화면에 매물이 열려 있으면 내용은 덧붙일 글로 쓴다
  if (s.mark && !s.markText.trim() && (land || s.imgMode === 'manual')) throw new Error('사진에 넣을 워터마크 글자를 입력해 주세요.');
  if (land) {
    if (!mk && !screenFirst(screen) && s.landUrl.trim() && !landLink(s.landUrl)) throw new Error('네이버 부동산 주소(land.naver.com)를 넣어 주세요.');
    jobs = Array.from({ length: s.landMax }, () => ({ land: true, source: looksListing(text) ? '' : text, keyword: '', memo: '' })); // 실제 매물은 시작한 뒤 채운다
  } else if (s.sourceMode === 'source') {
    if (link && text.length < 20) throw new Error('가져올 글의 주소를 넣거나 본문 칸에 글을 20자 이상 적어 주세요.');
    if (text.length < 20) throw new Error('글로 만들 내용은 20자 이상 적어 주세요. 비워 두면 지금 화면에 열린 네이버 부동산 매물로 글을 씁니다.');
    if (link) {
      const parts = linkParts(text, s.linkSrc), room = shareRoom(parts.map(p => p.text.length));
      if (s.linkEach && parts.length > 1) {
        const left = parts.filter(p => !s.linkDone.includes(p.src?.href));
        if (!left.length) throw new Error('이 기사들은 모두 글로 썼습니다. 다시 쓰려면 [본문 가져오기]를 누른 뒤 시작해 주세요.');
        if (left.length < parts.length) log(`이미 글로 쓴 기사 ${parts.length - left.length}개는 건너뜁니다. 다시 쓰려면 [본문 가져오기]를 눌러 주세요.`, 'warn');
        jobs = left.map(p => ({ source: p.text, link, refs: p.src ? [p.src] : [], name: p.src?.title || p.text.replace(/^제목: /, '').split('\n')[0], href: p.src?.href, keyword: '', memo: '' }));
      } else jobs = [{ source: parts.length > 1 ? parts.map((p, i) => `[자료 ${i + 1}] ${p.text.slice(0, room[i])}`).join('\n\n') : text, link, keyword: '', memo: '' }];
    } else jobs = [{ source: text, link, keyword: '', memo: '', hold: !link && looksListing(text) ? '매물 글로 보이지만 열려 있는 매물이 없어 매물 사진, 지도, 매물 정보 표가 빠졌습니다. 네이버 부동산에서 매물을 연 화면을 띄운 채로 시작해 주세요.' : '' }];
  } else if (s.sourceMode === 'keyword') {
    const kws = [...new Set(s.keyword.split(',').map(k => k.trim()).filter(Boolean))];
    if (!kws.length) throw new Error('키워드를 입력해 주세요.');
    if (preset.needsMemo && kws.length > 1) throw new Error(`'${s.preset}'은 글마다 메모가 필요합니다. 키워드를 하나만 쓰거나 대량 목록에서 행마다 메모를 적어 주세요.`);
    jobs = kws.map(keyword => ({ keyword, memo: s.memo.trim() }));
  } else {
    const rows = s.rows.filter(r => r.keyword && !['완료', '확인필요'].includes(r.status));
    if (!rows.length) throw new Error('실행할 행이 없습니다. 목록에 키워드를 추가해 주세요.');
    jobs = rows.map(row => ({ row, keyword: row.keyword, memo: row.memo, time: sched ? parseTime(row.time) : null }));
  }
  if (sched && s.sourceMode !== 'bulk') {
    const t = parseTime($('schedTime').value);
    if (!t) throw new Error('예약 시간을 입력해 주세요.');
    placeTimes(jobs.length, t, s.interval, s.booked).forEach((d, i) => { jobs[i].time = d; });
    if (+jobs[0].time !== +roundUp10(t)) jobs[0].moved = `이미 예약한 글과 ${s.interval}분 간격이 되도록 예약 시간을 ${fmt(roundUp10(t))}에서 ${fmt(jobs[0].time)}으로 바꿨습니다.`;
  }
  for (const j of jobs) {
    const name = j.keyword || '소스 글';
    if (preset.needsMemo && !j.source && !j.land && j.memo.length < 20) throw new Error(`'${name}': '${s.preset}'은 직접 겪은 일이나 매물 정보를 메모에 20자 이상 적어야 합니다.`);
    if (!sched) continue;
    if (!j.time) throw new Error(`'${name}': 예약시간을 2026-12-25 09:00 형식으로 입력해 주세요.`);
    j.time = roundUp10(j.time);
    if (j.time < Date.now() + 10 * 60000) throw new Error(`'${name}': 예약시간(${fmt(j.time)})은 지금부터 10분 이후여야 합니다.`);
  }
  return jobs;
}

// 발행 알림 메일. 실패해도 글 작업에는 영향을 주지 않고 다음에 다시 보낸다.
function notify(post) {
  reportPost(post).then(async () => { log('발행 알림 메일을 보냈습니다.', 'ok'); const u = await loadUsage(); if (u.quota) gate(u); }, () => log('발행 알림 메일을 보내지 못했습니다. 다음에 사용할 때 다시 보냅니다.', 'warn'));
}
// 등록 전이면 이메일 입력 화면, 사용 중지된 기기면 안내만 보여 준다.
function gate(u) {
  const ok = !!u.email && !u.blocked;
  $('app').hidden = $('bar').hidden = !ok;
  $('reg').hidden = !!u.email; $('blocked').hidden = !u.email || !u.blocked;
  $('usageInfo').textContent = u.email ? `사용자: ${u.email} · 처음 사용 ${u.firstUse} · ${u.useDays || 1}일째${u.endDate ? ` · ${u.endDate}까지` : ''}${u.quota ? ` · 이번 달 ${usedOf(u)} / ${u.quota.n}건 사용` : ''}` : '';
  $('blockedTitle').textContent = u.expired ? '사용 기간이 끝났습니다' : u.pending ? '관리자 승인을 기다리고 있습니다' : u.pcs ? '사용할 수 있는 PC 수를 넘었습니다' : '사용이 중지된 기기입니다';
  $('blockedText').textContent = u.expired ? `사용 기간이 ${u.endDate}에 끝났습니다. 계속 쓰려면 관리자에게 문의해 주세요.` : u.pending ? '등록이 접수되었습니다. 관리자가 승인한 뒤 이 패널을 닫았다가 다시 열면 사용할 수 있습니다.' : u.pcs ? `관리자가 허용한 PC ${u.pcs}대를 이미 쓰고 있어 이 PC에서는 사용할 수 없습니다. PC를 바꾸려면 관리자에게 문의해 주세요.` : '관리자가 이 기기 또는 등록한 이메일의 사용을 중지했습니다. 관리자에게 문의해 주세요.';
  $('blockedInfo').textContent = u.email ? `이메일: ${u.email} · 기기 ID: ${u.deviceId}` : '';
  return ok;
}
// ── 버전 확인 ── 패널을 열 때, [시작]을 누를 때, 열어 둔 동안 10분마다 확인한다.
async function showUpdate() {
  const u = await findUpdate().catch(() => null) || await findOnline(); // PC에 받은 새 버전이 먼저, 없으면 인터넷에 나온 새 버전
  $('update').hidden = !u;
  if (!u) return null;
  $('updateGo').hidden = !!u.online;
  $('updateText').textContent = u.online ? `지금 ${u.now} → 새 버전 ${u.next}. 세븐프로그램 업데이터를 열어 블로그 자동 포스팅의 [업데이트]를 누른 뒤, 이 패널을 다시 열어 [지금 적용]을 눌러 주세요. 설정은 그대로 남습니다.` : u.ready ? `지금 ${u.now} → 새 버전 ${u.next}. 적용하면 이 패널이 닫힙니다. 확장 아이콘을 눌러 다시 열어 주세요. 설정은 그대로 남습니다.` : `새 버전 ${u.next}의 파일을 받는 중입니다. 잠시 뒤 자동으로 다시 확인합니다.`;
  $('updateGo').disabled = !u.ready || !!ctl;
  return u;
}
globalThis.updateBusy = () => !!ctl; // 작업 중에는 복구하지 않는다 (backup.js)
// 설정이 바뀌었으면 하루 한 번 자동으로 백업한다 (backup-core.js)
const autoBackup = () => { if (!ctl) Backup.auto(); };
setTimeout(autoBackup, 5000);
setInterval(autoBackup, 1800000);
function initUpdate() {
  $('updateGo').onclick = async () => {
    const u = await showUpdate();
    if (!u?.ready || ctl) return;
    await persist(true);
    chrome.runtime.reload();
  };
  showUpdate();
  setInterval(async () => { const u = await showUpdate(); if (u && !u.ready) setTimeout(showUpdate, 30000); }, 600000);
  setTimeout(showUpdate, 30000);
  window.addEventListener('focus', showUpdate); // 업데이터를 쓰고 돌아오면 바로 [지금 적용]을 보여 준다
}
async function initUsage() {
  if (!gate(await loadUsage())) { if (!$('blocked').hidden) gate(await checkStatus()); return; }
  await reportDaily().catch(() => {}); // 실패하면 다음에 열 때 다시 보낸다
  if (!ctl) gate(await checkStatus());
}

// ── 매물설명 템플릿 ──
const officeOf = (c, it) => Object.fromEntries([['name', 'ofName'], ['owner', 'ofOwner'], ['reg', 'ofReg'], ['addr', 'ofAddr'], ['tel', 'ofTel']].map(([k, id]) => [k, k === 'tel' ? fmtTel(c[id].trim() || it?.office?.[k]) : c[id].trim() || it?.office?.[k]]));
// 고른 칸이 비어 있으면 내용이 있는 첫 템플릿을 쓴다.
const fixActive = () => { if (!s.tpl.slots[s.tpl.active]?.body) s.tpl.active = s.tpl.slots.findIndex(x => x?.body); };
// 본문에 넣을 매물설명. 네이버와 매경이 같다: 템플릿으로 만들고, '템플릿 사용'을 끄면 원문을 그대로 쓴다.
function descFor(cfg, it) {
  if (!it) return '';
  if (cfg.desc?.no === it.no && cfg.desc.edited && cfg.desc.text.trim()) return cfg.desc.text; // 그 매물의 설명을 직접 고친 경우
  if (!it.raw || !cfg.tplMk) return it.memo || '';
  return renderTpl(cfg.tpl, it.raw, officeOf(cfg, it));
}
function renderTplUI() {
  const t = s.tpl, name = (x, i) => `${i + 1}. ${x?.body ? x.name || '이름 없음' : '(비어 있음)'}`, slot = $('tplSlot').value || String(Math.max(0, t.active));
  $('tplActive').replaceChildren(...t.slots.flatMap((x, i) => (x?.body ? [new Option(name(x, i), i)] : [])));
  if (t.active < 0) $('tplActive').append(new Option('(저장된 템플릿 없음)', -1));
  $('tplActive').value = t.slots[t.active]?.body ? t.active : -1;
  $('tplSlot').replaceChildren(...t.slots.map((x, i) => new Option(name(x, i), i)));
  $('tplSlot').value = slot;
  editSlot();
  $('tplFooter').value = t.footer;
}
function editSlot() { const x = s.tpl.slots[$('tplSlot').value]; $('tplName').value = x?.name || ''; $('tplBody').value = x?.body || ''; }
function renderDesc() {
  $('descBox').hidden = !s.desc;
  $('descText').value = s.desc?.text || '';
  $('descFor').textContent = s.desc ? `${s.desc.name} (${s.desc.no})` : '';
}
// 템플릿이 바뀌면 미리 만든 설명도 다시 만든다.
function remake(msg) {
  if (s.desc) { s.desc.text = s.tplMk ? renderTpl(s.tpl, s.desc.raw, officeOf(s, s.desc)) : s.desc.raw.description || ''; s.desc.edited = false; }
  renderTplUI(); renderDesc(); persist();
  $('tplMsg').textContent = msg;
}
function initTpl() {
  $('tplKeys').textContent = `쓸 수 있는 칸: ${tplKeys().map(k => `{${k}}`).join(' ')} / 값이 없을 때 대신 쓸 글: {관리비|건물내규에 따름} / 값이 없는 '항목: {칸}' 줄은 빠집니다.`;
  $('tplSlot').onchange = editSlot;
  $('tplActive').onchange = () => { s.tpl.active = +$('tplActive').value; if (s.tpl.active >= 0) $('tplSlot').value = s.tpl.active; remake(''); };
  // 고치는 즉시 저장하고 그 템플릿을 사용한다. 저장 버튼을 누르지 않아도 된다.
  const auto = () => {
    const i = +$('tplSlot').value, body = $('tplBody').value;
    if (body.trim()) { s.tpl.slots[i] = { name: $('tplName').value.trim() || `템플릿 ${i + 1}`, body }; s.tpl.active = i; }
    s.tpl.footer = $('tplFooter').value;
    persist(); $('tplMsg').textContent = body.trim() ? `자동 저장했습니다. ${i + 1}번 템플릿을 사용합니다.` : '';
  };
  for (const id of ['tplBody', 'tplName']) { $(id).oninput = auto; $(id).onchange = () => { if ($('tplBody').value.trim()) remake($('tplMsg').textContent); }; }
  $('tplFooter').oninput = () => { s.tpl.footer = $('tplFooter').value; persist(); $('tplMsg').textContent = '반복문구를 자동 저장했습니다.'; };
  $('tplFooter').onchange = () => remake($('tplMsg').textContent);
  $('tplSave').onclick = () => {
    const i = +$('tplSlot').value, body = $('tplBody').value;
    if (!body.trim()) { $('tplMsg').textContent = '템플릿 내용이 비어 있습니다.'; return; }
    s.tpl.slots[i] = { name: $('tplName').value.trim() || `템플릿 ${i + 1}`, body }; s.tpl.active = i;
    remake(`${i + 1}번 칸에 저장했고, 이 템플릿을 사용합니다.`);
  };
  $('tplClear').onclick = () => { const i = +$('tplSlot').value; s.tpl.slots[i] = null; fixActive(); remake(`${i + 1}번 칸을 비웠습니다.`); };
  $('tplFooterSave').onclick = () => { s.tpl.footer = $('tplFooter').value; remake('반복문구를 저장했습니다.'); };
  $('descText').oninput = () => { s.desc.text = $('descText').value; s.desc.edited = true; persist(); };
  $('descMake').onclick = makeDesc;
  renderTplUI(); renderDesc();
}
// 지금 화면(또는 적어 둔 주소)의 매물을 읽어 매물설명을 미리 만든다.
async function makeDesc() {
  if (ctl) return;
  ctl = new Control();
  $('start').disabled = $('checkEditor').disabled = $('descMake').disabled = true; $('stop').disabled = false;
  $('tplMsg').textContent = '매물 정보를 읽는 중입니다.';
  try {
    const screen = await screenLand().catch(e => { if (!s.landUrl.trim()) throw e; return null; }), url = screenFirst(screen) || !s.landUrl.trim() ? screen.url : s.landUrl.trim();
    if (!landLink(url)) throw new Error('네이버 부동산 주소(land.naver.com)를 넣어 주세요.');
    const [it] = await collectLand({ url, max: 1, office: s.officeName.trim(), mine: { names: [s.ofName, s.markText], reg: s.ofReg, tel: s.ofTel }, again: true }, ctl, log);
    if (!it) throw new Error('매물 정보를 읽지 못했습니다.');
    const { description, feature, photos, ...rest } = it.raw;
    s.desc = { no: it.no, name: it.name, raw: { ...rest, description, feature }, office: it.office, text: '' };
    remake('매물설명을 만들었습니다. 고친 뒤 시작을 누르면 그대로 들어갑니다.');
  } catch (e) { $('tplMsg').textContent = e.message; }
  ctl = null;
  $('start').disabled = $('checkEditor').disabled = $('descMake').disabled = false; $('stop').disabled = true;
}

let starting = false;
async function start() {
  if (ctl || starting) return;
  starting = true;
  if (isLink(s)) { tidyLinks(); if (!s.linkText.trim() || linkList(s.linkUrl).bad.length) $('linkBox').open = true; }
  // 주소가 바뀌었거나 아직 본문을 가져오지 않았으면 먼저 가져온다. 권한은 버튼을 누른 직후에만 물어볼 수 있다.
  const linkNew = isLink(s) && s.linkUrl.trim() && (!s.linkText.trim() || (s.linkFrom && (s.linkFrom !== s.linkUrl.trim() || (s.linkSrc.length > 1 && !s.linkSrc[0].href)))), ll = linkNew && linkList(s.linkUrl), lu = linkNew && ll.urls.length && !ll.bad.length && ll.urls;
  if (linkNew && (!lu || !await askLink(lu).catch(() => false))) { starting = false; log(lu ? '사이트 읽기를 허용해야 본문을 가져올 수 있습니다.' : '가져올 글의 주소를 확인해 주세요.', 'bad'); return; }
  showUpdate().then(u => { if (u) log(`새 버전 ${u.next}이 있습니다. 작업이 끝난 뒤 패널 위쪽의 안내대로 업데이트해 주세요.`, 'warn'); });
  log('사용자 확인 중입니다.');
  let left;
  try { const u = await checkStatus(); if (!gate(u)) return; left = leftOf(u); if (left < 1) { log('이번 달 사용 한도를 모두 썼습니다.', 'bad'); showLimit(fullText(u)); return; } } finally { starting = false; }
  let jobs;
  moveLandUrl();
  const screen = s.sourceMode === 'source' && s.landFrom === 'naver' ? await screenLand().catch(() => null) : null;
  if (linkNew) {
    ctl = new Control(); lock(true);
    log('링크의 본문을 가져오는 중입니다.');
    try { await getLink(ctl); log(`링크 본문 ${s.linkText.length.toLocaleString()}자를 가져왔습니다.`, 'ok'); } catch (e) { log(e.message, e instanceof StopError ? 'warn' : 'bad'); finish(); return; }
    ctl = null; lock(false);
  }
  try { jobs = buildJobs(screen); } catch (e) { log(e.message, 'bad'); return; }
  ctl = new Control();
  lock(true);
  $('log').replaceChildren();
  renderRows();
  await persist(true);
  const cfg = structuredClone(s), result = { ok: 0, bad: 0 };
  if (jobs[0].land && looksListing(s.source)) log("'매물 글에 덧붙일 내용'에 다른 매물의 설명이 남아 있어 쓰지 않습니다. 칸을 비워 주세요.", 'warn'); // 다른 매물의 가격과 층이 글에 섞이지 않게 한다
  if (jobs[0].land) {
    try {
      const mk = isMk(cfg);
      const opt = { url: cfg.landUrl, max: cfg.landMax, office: cfg.officeName.trim(), mine: { names: [cfg.ofName, cfg.markText], reg: cfg.ofReg, tel: cfg.ofTel }, withPhotos: cfg.landPhotos, withPlace: cfg.placeOn, style: photoStyle(cfg) };
      if (!mk && (!opt.url.trim() || screenFirst(screen))) {
        const now = screen || await screenLand();
        opt.url = now.url;
        log(now.no ? `지금 화면의 매물 ${now.no}을 가져옵니다.` : '지금 화면에 열린 매물이 없어 화면의 매물 목록에서 가져옵니다.', 'ok');
      }
      const items = await (SITES[cfg.landFrom] || collectLand)(opt, ctl, log);
      jobs = items.map((listing, i) => ({ ...jobs[i], listing: cfg.landKind === 'info' ? infoItem(listing) : listing, keyword: listing.name }));
      if (items.length && cfg.landKind === 'info') log('정보성 글로 씁니다. 금액은 대략만 적고 매물설명 원문은 넣지 않습니다.');
      if (!items.length) log('새로 작업할 매물이 없습니다.', 'ok');
    } catch (e) { log(e.message, e instanceof StopError ? 'warn' : 'bad'); jobs = []; }
    if (!jobs.length) { finish(); return; }
  }
  if (cfg.sourceMode !== 'bulk') {
    if (cfg.expOn && !cfg.expText.trim()) { if (!jobs[0].listing) log('의견 메모가 없어 AI가 글 내용만으로 내 생각을 씁니다. 직접 겪은 일을 한 줄이라도 적으면 더 좋은 글이 됩니다.'); }
    else if (cfg.expOn && jobs.length > 1) log(`같은 의견 메모를 글 ${jobs.length}개에 씁니다. 글마다 다르게 쓰려면 한 건씩 실행해 주세요.`, 'warn');
  }
  if (!jobs[0].listing) {
    if (jobs[0].link && linkList(cfg.linkUrl).urls.length === 1) log('자료가 글 하나뿐입니다. 보도자료나 기사를 함께 넣으면 짜깁기로 보일 위험이 줄어듭니다.', 'warn');
    if (cfg.tone === '통통작가형') log("말투가 '통통작가형'입니다. 신뢰가 필요한 정보 글에는 '전문가형'이 어울립니다.", 'warn');
    if (cfg.customPrompts[jobs[0].source ? '_source' : cfg.preset]?.trim()) log('직접 고친 글쓰기 지침을 쓰고 있습니다. 새 기본 지침을 쓰려면 [기본값으로 되돌리기]를 눌러 주세요.');
  }
  if (cfg.publishMode === 'SCHEDULED') {
    if (jobs[0].moved) log(jobs[0].moved, 'warn');
    if (cfg.sourceMode === 'bulk' && jobs.some((j, i) => +freeTime(j.time, cfg.interval, [...cfg.booked, ...jobs.slice(0, i).map(x => +x.time)]) !== +j.time)) log(`예약시간이 ${cfg.interval}분보다 가까운 글이 있습니다. 목록에 적은 시간대로 예약합니다.`, 'warn');
    else log(`예약 시간: ${jobs.map(j => fmt(j.time).slice(5)).join(', ')}`);
  }
  log(`글 ${jobs.length}개 작업을 시작합니다. 끝날 때까지 이 패널과 글쓰기 탭을 닫지 마세요.`);
  run = cfg.publishMode === 'SCHEDULED' && cfg.sourceMode !== 'bulk' ? { jobs } : null;
  if (jobs.length > left) log(`이번 달에 ${left}건을 더 쓸 수 있어 ${left}건까지만 작업합니다.`, 'warn');
  for (let i = 0; i < jobs.length; i++) {
    if (result.ok >= left) { log('이번 달 사용 한도를 모두 써서 남은 글은 작업하지 않습니다.', 'warn'); showLimit(fullText(await loadUsage())); break; }
    const job = jobs[i], mark = t => { if (job.row) { job.row.status = t; renderRows(); persist(true); } if (job.listing && ['완료', '확인필요'].includes(t)) markDone(job.listing.no, { name: job.listing.name, naver: job.listing.naver, sig: job.listing.sig, status: t, at: new Date().toISOString() }).then(renderLand); };
    const wrote = state => { if (job.href) { s.linkDone = [...s.linkDone, job.href].slice(-100); persist(true); } const refs = job.refs?.length ? job.refs : job.link && linkList(cfg.linkUrl).urls.length ? cfg.linkSrc : []; if (refs.length) markLeads(refs.filter(r => r.href), state).catch(() => {}); }; // 중간에 멈춰도 다음에 남은 기사부터 이어 쓴다
    mark('진행중');
    log(`[${i + 1}/${jobs.length}] ${job.keyword || job.name || '소스 글'}`);
    try {
      mark(await runJob(job, cfg, i === jobs.length - 1) ? '완료' : '확인필요');
      result.ok++;
      wrote(job.out); job.locked = true;
    } catch (e) {
      if (e.unsure && job.time) book(job.time); // 예약되었을 수 있으니 그 시각을 비워 둔다
      if (e.unsure) { mark('확인필요'); wrote('확인 필요'); } else mark(e instanceof StopError ? '중지됨' : '실패');
      if (ctl.signal.aborted) { log('중지했습니다. 글쓰기 탭에 남은 내용은 직접 확인해 주세요.', 'warn'); break; }
      log(e.message, 'bad');
      result.bad++;
      job.locked = true;
      if (/Gemini 오류 (400|401|402|403|429)|로그인/.test(e.message)) { log('같은 문제가 반복될 수 있어 남은 작업을 멈춥니다.', 'warn'); break; }
    }
  }
  run = null; clearTimeout(timeTimer); timeTimer = null;
  if (cfg.publishMode === 'SCHEDULED' && cfg.sourceMode !== 'bulk') s.schedTime = $('schedTime').value = isoLocal(freeTime(parseTime($('schedTime').value) || new Date(), s.interval, s.booked)); // 다음 글의 예약 시간
  log(`작업 종료: 성공 ${result.ok}개, 실패 ${result.bad}개`, result.bad ? 'warn' : 'ok');
  finish();
}
function finish() {
  ctl = null;
  lock(false); $('ask').hidden = $('web').hidden = true; webTab = null;
  showUpdate();
  renderRows();
}

// 글을 쓰지 않고 글쓰기 화면의 칸과 버튼을 찾을 수 있는지만 확인한다.
async function checkEditor() {
  if (ctl) return;
  ctl = new Control();
  $('start').disabled = $('checkEditor').disabled = true; $('stop').disabled = false;
  const ed = new Editor(ctl, log), names = { title: '제목', body: '본문', quote: '인용구', hr: '구분선', bold: '굵게', image: '사진', save: '저장', publish: '발행' };
  try {
    log('편집기를 점검합니다.');
    await ed.open();
    const missing = [];
    for (const [k, n] of Object.entries(names)) if (!await ed.page('count', SEL[k])) missing.push(n);
    if (missing.length) log(`찾지 못한 항목: ${missing.join(', ')}`, 'bad'); else log('편집기 점검 통과: 필요한 칸과 버튼을 모두 찾았습니다.', 'ok');
    await ed.close();
  } catch (e) { log(e.message, 'bad'); await ed.detach(); }
  ctl = null;
  $('start').disabled = $('checkEditor').disabled = false; $('stop').disabled = true;
}

// 완료가 확인되면 true, 사용자가 직접 확인해야 하면 false
async function runJob(job, cfg, last) {
  let posts = null;
  if (!job.source && !job.listing) {
    log('네이버 블로그 글을 수집하는 중입니다.');
    posts = await collect(job.keyword, ctl, log);
    $('collected').hidden = false;
    $('posts').replaceChildren(...posts.map(p => { const li = document.createElement('li'); li.textContent = p.title; return li; }));
  }
  const info = !job.listing && (!!job.source || cfg.preset === '정보성'), note = cfg.sourceMode === 'bulk' ? '' : cfg.expText.trim();
  // 맛집 후기처럼 부동산과 관계없는 글 종류에는 메모를 적었을 때만 넣는다.
  const opinion = cfg.expOn && (note || info || job.listing || cfg.preset === '부동산매물홍보형') ? { memo: note || (job.listing ? '' : job.memo || ''), raw: cfg.expRaw && !!note, own: !!note } : null;
  let blog = null;
  if (!job.listing && cfg.blogOn) {
    if (!cfg.blogUrl.trim()) log('내 블로그 주소가 비어 있어 블로그 성향을 반영하지 않습니다.');
    else try { const r = await readBlog(ctl); blog = r.posts; log(r.t, 'ok'); } catch (e) { ctl.check(); log(`${e.message} 블로그 성향 없이 씁니다.`, 'warn'); }
  }
  const spot = info && cfg.spotOn && cfg.areaOn ? areaOf(cfg.spotAddr, cfg.spotName) : null, area = spot && { ...spot, info: cfg.spotInfo.trim() };
  if (area) log(`소제목마다 '${area.name}' 이야기를 넣게 합니다.`);
  const args = { opinion, blog, area, keyword: job.keyword, link: job.link, source: job.source, memo: job.memo, listing: job.listing, posts, s: cfg };
  let art;
  if (WEB_AI[cfg.engine]) art = await askWeb(args, job);
  else { log(`AI가 글을 쓰는 중입니다. (${cfg.model})`); art = await writeArticle(args, ctl, log); }
  art.title = dropNewWin(art.title).trim(); art.body = dropNewWin(art.body);
  const miss = missingKeys(art), keys = titleKeys(art.title);
  if (miss.length) log(`본문에 없는 제목 키워드: ${miss.join(', ')}. 발행 전에 확인해 주세요.`, 'warn');
  else if (keys.length) log(`제목 키워드가 본문에 모두 들어갔습니다: ${keys.join(', ')}`, 'ok');
  const lacks = [], mine = { opinion, intro: opinion && info && cfg.sourceMode !== 'bulk' ? cfg.expIntro : '', office: cfg.ofName.trim() };
  if (!job.listing) {
    const src = [job.source, job.memo, ...(posts || []).flatMap(p => [p.title, p.content])].filter(Boolean).join('\n');
    const main = art.body.split(/^## 참고 자료/m)[0], { copied } = compareSource(main, src), { numbers } = compareSource(main, `${src}\n${note}\n${job.keyword}\n${area ? `${area.name} ${area.info}` : ''}`);
    const same = blog ? compareSource(main, blog.map(p => p.content).join('\n')).copied : 0;
    if (same >= 15) log(`내 블로그의 최근 글과 똑같은 표현이 ${same}%입니다. 발행 전에 고쳐 써 주세요.`, 'warn');
    const dry = area ? lacksArea(art.body, area) : [];
    if (dry.length) log(`'${area.name}' 이야기가 없는 소제목: ${dry.join(' / ')}. 발행 전에 한 문장씩 넣어 주세요.`, 'warn'); else if (area) log(`모든 소제목 설명에 '${area.name}' 이야기가 들어갔습니다.`, 'ok');
    if (copied >= 15) log(`자료와 똑같은 표현이 ${copied}%입니다. 발행 전에 고쳐 써 주세요.`, 'warn'); else if (job.source) log(`자료와 똑같은 표현 ${copied}%`, 'ok');
    if (numbers.length) log(`자료에 없는 숫자가 있습니다. 맞는지 확인해 주세요: ${numbers.slice(0, 8).join(', ')}`, 'warn');
    art.body = compose(art.body, { ...mine, info, refOn: cfg.refOn, refs: job.refs || (job.link && linkList(cfg.linkUrl).urls.length ? cfg.linkSrc : []), source: src }, log);
  }
  if (job.listing) {
    if (opinion) art.body = compose(art.body, mine, log);
    const it = job.listing, of = officeOf(cfg, it);
    let deals = '';
    if (it.info) {
      const fix = t => hidePrice(t, it.price), was = art.title + art.body;
      art.title = fix(art.title); art.body = fix(art.body); if (art.thumb) art.thumb = art.thumb.map(fix);
      if (was !== art.title + art.body) log('글에 적힌 정확한 금액을 대략의 금액으로 바꿨습니다.');
      if (!art.body.includes(it.price.key)) art.body = addPrice(art.body, it.price.text);
      try { deals = await dealSection(it, log); } catch (e) { ctl.check(); log(`실거래가 표 없이 씁니다. ${e.message}`, 'warn'); }
    }
    art.body = addFacts(art.body, it, cfg.officeOn ? of : null, cfg.officeInfo, deals);
    if (!cfg.officeOn) log('중개사무소 정보 표는 넣지 않습니다. (설정에서 꺼짐)');
    if (it.strict) lacks.push(...it.missing, ...(cfg.officeOn ? OFFICE : []).filter(([, f]) => !(of[f] || '').trim()).map(([k]) => k));
    if (lacks.length) log(`법정 표시사항 중 빈 항목: ${lacks.join(', ')}. 표에 '확인 필요'로 적었으니 발행 전에 채워 주세요.`, 'warn');
    for (const n of it.notes) log(n, 'warn');
  }
  $('article').hidden = false; $('artTitle').textContent = art.title; $('artBody').textContent = art.body;
  log(`글 완성: ${art.title} (${art.body.length}자)`, 'ok');

  const media = await prepareMedia(job, cfg, art);
  ctl.check();
  const ed = new Editor(ctl, log);
  let close = false;
  try {
    log('네이버 글쓰기 화면을 여는 중입니다.');
    await ed.open();
    ed.placeMiss = cfg.placeMiss;
    ed.tels = (fmtTel(officeOf(cfg, job.listing).tel).match(/[\d-]{9,}/g) || []).map(t => t.replace(/\D/g, '')); // 누르면 전화가 걸리게 할 내 번호
    if (!cfg.boldKeyword) log('본문 키워드 굵게가 꺼져 있어 일반 글자로 씁니다.');
    if (job.listing && !job.listing.info) { const t = cfg.tpl.slots[cfg.tpl.active]; log(`매물설명: ${cfg.desc?.no === job.listing.no && cfg.desc.edited && cfg.desc.text.trim() ? '직접 고쳐 둔 글' : cfg.tplMk && t?.body ? `템플릿 '${t.name || cfg.tpl.active + 1}'` : '설명 원문 그대로 (템플릿 사용 안 함)'}`); }
    const more = job.listing ? (job.source || '').trim() : ''; // 덧붙일 내용은 매물설명 바로 밑에 적은 그대로 넣는다
    if (more) log(`덧붙일 내용 ${more.split('\n').filter(l => l.trim()).length}줄을 ${job.listing.info ? '글 앞부분' : '매물설명 밑'}에 넣습니다.`);
    const problems = await ed.write(art.title, planBody(art.body, { ...media, memoHead: job.listing?.info ? '먼저 알아두면 좋은 내용' : undefined, memo: [job.listing?.info ? '' : descFor(cfg, job.listing).trim(), more].filter(Boolean).join('\n\n'), place: job.listing ? (cfg.placeOn ? job.listing.place : '') : cfg.spotOn ? cleanPlace(cfg.spotAddr) || cfg.spotName.trim() : '', shop: job.listing ? null : cfg.spotName.trim(), placeNote: job.listing ? cfg.placeNote : cfg.spotNote, placeEnd: !job.listing, shape: cfg.layoutOn ? { para: cfg.paraLen, min: cfg.lineMin, max: cfg.lineMax } : null }), cfg.boldKeyword ? art.keywords : []);
    for (const why of [job.hold, media.hold].filter(Boolean)) { problems.push(why); log(why, 'warn'); } // 빠진 것이 있으면 바로 발행하지 않고 임시저장한다
    if (lacks.length) problems.push('법정 표시사항 누락');
    let mode = cfg.publishMode;
    if (mode !== 'DRAFT' && problems.length) { log(`문제가 ${problems.length}건 있어 발행하지 않고 임시저장합니다.`, 'warn'); mode = 'DRAFT'; }
    if (mode !== 'DRAFT') {
      applyTime();
      let put = +job.time, busy = Promise.resolve();
      await ed.openPublishPanel(mode, job.time);
      const ask = () => `'${art.title}' 글을 ${mode === 'NOW' ? '지금 발행' : `${fmt(job.time)}에 예약`}할까요? 글쓰기 탭에서 내용을 확인해 주세요.`;
      // 확인을 기다리는 동안 예약 시간을 바꾸면 네이버 화면의 시간도 바꾼다
      const sync = () => (busy = busy.catch(() => {}).then(async () => { while (mode === 'SCHEDULED' && put !== +job.time) { const t = job.time; await ed.readyPanel(mode, t); await ed.setTime(t); put = +t; } }));
      if (run) run.onTime = () => { $('askText').textContent = ask(); sync().catch(e => log(e.message, 'bad')); };
      if ((mode === 'SCHEDULED' ? !cfg.autoPub : cfg.confirmFirst) && !await confirm(ask())) {
        if (run) run.onTime = null;
        log('발행을 취소하고 임시저장합니다.', 'warn'); mode = 'DRAFT';
        if (await ed.page('count', SEL.panelButtons)) await ed.click('publish', '발행'); // 설정창 닫기
        await ctl.sleep(500);
      } else {
        applyTime(); job.locked = true; if (run) run.onTime = null;
        await sync();
        await ed.readyPanel(mode, job.time);
        if (mode === 'SCHEDULED') await ed.checkTime(job.time);
        const url = await ed.publish();
        const post = mode === 'NOW' ? await ed.postAddress(art.title).catch(() => '') : '';
        if (mode === 'SCHEDULED') book(job.time);
        log(mode === 'NOW' ? `발행 완료: ${post || url}` : `예약 등록 완료: ${fmt(job.time)}`, 'ok');
        notify({ title: art.title, url: post, state: mode === 'NOW' ? '발행됨' : `${fmt(job.time)} 예약 (주소는 발행된 뒤에 생깁니다)` });
        close = !last; job.out = mode === 'NOW' ? '발행함' : '예약함';
        return true;
      }
    }
    const saved = await ed.saveDraft(); job.out = saved ? '임시저장함' : '확인 필요';
    if (saved && cfg.publishMode === 'DRAFT') reportUse(crypto.randomUUID(), `${art.title} (임시저장)`).then(async () => gate(await loadUsage()), () => {}); // 발행하려다 문제가 있어 임시저장한 글은 세지 않는다
    if (saved) log('임시저장 완료', 'ok');
    else log('저장 버튼을 눌렀지만 완료 메시지를 확인하지 못했습니다. 글쓰기 화면의 저장 목록을 확인해 주세요.', 'warn');
    close = saved && !last;
    return saved && mode === cfg.publishMode;
  } finally {
    if (close) await ed.close(); else await ed.detach();
  }
}

async function prepareMedia(job, cfg, art) {
  const media = { photos: [...(job.listing?.photos || [])], aiImages: {}, cards: {} };
  if (cfg.thumbMode !== 'none') {
    const two = cfg.thumbMode === 'manual' ? [fitLine(cfg.line1), fitLine(cfg.line2)] : art.thumb || (WEB_AI[cfg.engine] ? splitTitle(art.title) : await thumbText(cfg, art.title, job.keyword, ctl));
    if ([...two, cfg.line3].some(l => l.trim())) { media.thumb = await thumbnail([...two, cfg.line3]); setImg('thumbImg', media.thumb); log(`썸네일: ${two.join(' / ')}`, 'ok'); }
  }
  const cardsFor = async body => {
    const list = cardSections(body), style = cardStyle(art.title, cfg.cardStyle);
    for (const [i, x] of list.entries()) media.cards[x.head] = await makeCard({ no: i + 1, head: x.head, text: x.text, name: cfg.ofName.trim(), style });
    if (list.length) log(`소제목 카드뉴스 ${list.length}장을 만들었습니다. (${STYLES[style].name})`, 'ok'); else log('소제목이 없어 카드뉴스를 만들지 못했습니다.', 'warn');
  };
  // 매물 글: AI가 쓴 소제목에만 카드를 넣는다. 매물 정보와 사무소 정보는 표로 들어간다.
  if (job.listing && cfg.landCard) await cardsFor(art.body.split(/^## 매물 정보$/m)[0]);
  if (isMk(cfg)) return media;
  if (cfg.imgMode === 'manual') {
    const files = await getFiles('photos');
    if (!files.length && !job.listing?.photos?.length) media.hold = "이미지를 '직접 선택'으로 두었지만 고른 사진이 없습니다.";
    for (const f of files) media.photos.push(await preparePhoto(f, photoStyle(cfg)));
  } else if (cfg.imgMode === 'ai') {
    const parts = cardSections(art.body).slice(0, webImg(cfg) ? cfg.webImgCount : cfg.aiCount).map(x => `${x.head}\n${x.text}`);
    if (webImg(cfg) && parts.length) { // 그림은 글과 다른 새 대화에서 차례로 만든다
      const opts = { url: WEB_AI.gemini.url, active: true };
      webTab = ((webTab !== null && await chrome.tabs.update(webTab, opts).catch(() => null)) || await chrome.tabs.create(opts)).id;
      log(`제미나이 웹에서 이미지 ${parts.length}개를 만듭니다. 끝날 때까지 제미나이 탭을 그대로 두세요.`);
    }
    for (const [i, p] of parts.entries()) {
      const [head, ...rest] = p.split('\n');
      log(`이미지 생성 ${i + 1}/${parts.length}: ${head.slice(0, 24)}`);
      try {
        const vars = { keyword: job.keyword || art.title, section_title: head, paragraph_content: rest.join(' ').trim().slice(0, 200) };
        media.aiImages[head] = await preparePhoto(webImg(cfg) ? base64ToBlob(await webImage(webTab, imagePromptFor(cfg, vars), ctl), 'image/jpeg') : await makeImage(cfg, vars, ctl));
        if (webImg(cfg)) log(`제미나이 웹에서 이미지를 가져왔습니다. (${i + 1}/${parts.length})`, 'ok');
      } catch (e) { ctl.check(); log(`이미지 생성을 건너뜁니다. ${e.message}`, 'warn'); break; }
    }
  }
  if (cfg.cardOn && !job.listing) await cardsFor(art.body);
  const [fixed] = await getFiles('fixed');
  if (fixed) media.fixed = await preparePhoto(fixed);
  return media;
}

// 웹 AI: 프롬프트를 넘겨 주고, 사용자가 복사한 답변을 받는다.
function askWeb(args, job) {
  const ai = WEB_AI[args.s.engine], prompt = webPrompt(args), err = t => { $('webError').textContent = t; };
  if (ai.seo && args.s.seoOn) log('검색 노출에 맞게 다시 쓴 최종 글만 답하게 요청합니다.');
  $('webTitle').textContent = `${ai.name}로 글쓰기: ${job.keyword || job.name || '소스 글'}`;
  $('webCopy').textContent = ai.fill ? '처음부터 다시 시도' : `프롬프트 복사하고 ${ai.name} 열기`;
  $('webStep2').textContent = ai.fill ? '프롬프트 입력과 전송, 답변 복사는 자동입니다. 끝날 때까지 제미나이 탭을 그대로 두세요.' : '열린 탭에 붙여넣기(Ctrl+V)하고 보냅니다.';
  $('webStep3').textContent = ai.fill ? '자동으로 이어지지 않으면 답변 아래 복사 버튼을 직접 누릅니다.' : '답변이 끝나면 답변 아래 복사 버튼을 누릅니다.';
  err(''); $('webCopy').disabled = false; $('webTake').disabled = true; $('web').hidden = false;
  log(ai.fill ? `${ai.name}로 글을 쓰는 중입니다.` : `${ai.name} 차례입니다. 아래 안내대로 진행해 주세요.`, ai.fill ? '' : 'warn');
  const c = ctl;
  return new Promise((res, rej) => {
    let timer = null, round = 0;
    const end = () => { round = -1; clearInterval(timer); $('web').hidden = true; ctl?.signal.removeEventListener('abort', stop); };
    const stop = () => { end(); rej(new StopError()); };
    ctl.signal.addEventListener('abort', stop, { once: true });
    const accept = copied => {
      let art;
      try { art = parseWebAnswer(copied, prompt); } catch (e) { err(e.message); return; }
      if (!/^#+\s/m.test(art.body)) log('답변에 소제목이 없습니다. 드래그 대신 답변 아래 복사 버튼을 쓰면 소제목이 유지됩니다.', 'warn');
      art.keywords = boldWords(art, args.keyword, args.listing);
      end(); res(art);
    };
    const open = async () => {
      const mine = ++round;
      // 입력칸에 직접 넣지 못할 때를 대비해 클립보드에도 복사해 둔다.
      let copied = true;
      try { if (!ai.fill || navigator.userActivation?.isActive) await navigator.clipboard.writeText(prompt); } catch { copied = false; }
      if (!copied && !ai.fill) { err('프롬프트를 복사하지 못했습니다. 버튼을 다시 눌러 주세요.'); return; }
      err(''); $('webTake').disabled = false; $('webCopy').disabled = true; clearInterval(timer);
      try {
        // 글이 여러 개면 같은 탭에서 새 대화를 연다.
        const opts = { url: ai.url, active: true };
        const tab = webTab !== null && await chrome.tabs.update(webTab, opts).catch(() => null);
        webTab = (tab || await chrome.tabs.create(opts)).id;
        if (!ai.fill) return;
        let sent = false;
        if (!await fillPrompt(webTab, prompt, c)) err('프롬프트를 자동으로 넣지 못했습니다. 제미나이에 로그인되어 있는지 확인하고 [처음부터 다시 시도]를 눌러 주세요.');
        else {
          sent = await sendPrompt(webTab, c);
          if (sent) log(`${ai.name}에 프롬프트를 보냈습니다. 답변을 기다립니다.`, 'ok');
          else err('전송 버튼을 자동으로 누르지 못했습니다. 직접 전송해 주세요.');
        }
        if (mine !== round) return;
        const limit = Date.now() + 300000;
        timer = setInterval(async () => {
          if (sent && Date.now() < limit) await copyAnswer(webTab);
          else if (sent) { sent = false; err('5분 동안 답변을 복사하지 못했습니다. 제미나이 탭을 확인해 주세요.'); }
          const got = await takeCopied(webTab);
          if (got && mine === round) accept(got);
        }, 700);
      } catch (e) { if (!(e instanceof StopError)) err(`탭을 열지 못했습니다: ${e.message}`); } finally { $('webCopy').disabled = false; }
    };
    $('webCopy').onclick = open;
    if (ai.fill) open();
    $('webTake').onclick = async () => {
      try { accept(await readClipboard()); } catch { err('클립보드를 읽지 못했습니다. 답변을 다시 복사한 뒤 눌러 주세요.'); }
    };
  });
}

function confirm(text) {
  $('askText').textContent = text; $('ask').hidden = false;
  log('발행 전 확인을 기다립니다. 아래 버튼을 눌러 주세요.', 'warn');
  return new Promise((res, rej) => {
    const done = v => { $('ask').hidden = true; ctl.signal.removeEventListener('abort', stop); res(v); };
    const stop = () => { $('ask').hidden = true; rej(new StopError()); };
    ctl.signal.addEventListener('abort', stop, { once: true });
    $('askYes').onclick = () => done(true);
    $('askNo').onclick = () => done(false);
  });
}

init();
