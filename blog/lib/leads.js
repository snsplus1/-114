// 자료 목록: 출처에서 가져온 글의 제목과 주소를 저장하고, 글로 쓴 것을 표시한다. 이 PC에만 저장한다.
import { SOURCES, mySource, originOf, readSource, mergeLeads, urlKey, inTime, isHome, posted } from './source.js';
import { StopError, dropNewWin } from './util.js';

const $ = id => document.getElementById(id), MAX = 1000;
let leads = [], picked = new Set(), api;
const say = t => { $('srcMsg').textContent = t; };
const save = () => chrome.storage.local.set({ leads });
const sources = () => [...SOURCES, ...api.s().srcMine.map(x => mySource(x))];
const shownLeads = () => leads.filter(x => !x.off && inTime(x, +api.s().srcDays) && !(api.s().srcHide && posted(x))).sort((a, b) => (b.seen || 0) - (a.seen || 0) || (b.day || b.at).localeCompare(a.day || a.at));

function button(text, fn, cls = '') { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.onclick = fn; return b; }
export function renderLeads() {
  // 출처 버튼은 누를 때마다 켜지고 꺼진다. 끈 출처만 기억하므로 새로 추가한 출처는 켜져 있다
  $('srcList').replaceChildren(...sources().map(x => {
    const b = button(x.name, () => { const off = api.s().srcOff; api.s().srcOff = off.includes(x.id) ? off.filter(k => k !== x.id) : [...off, x.id]; paint(); api.persist(); });
    const paint = () => { const on = !api.s().srcOff.includes(x.id); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };
    paint();
    return b;
  }));
  $('srcMine').replaceChildren(...api.s().srcMine.map((x, i) => {
    const li = document.createElement('li'), t = document.createElement('span');
    t.textContent = `${x.name} · ${x.url}`;
    li.append(t, button('삭제', () => { api.s().srcOff = api.s().srcOff.filter(k => k !== x.url); api.s().srcMine.splice(i, 1); api.persist(); renderLeads(); }));
    return li;
  }));
  const list = shownLeads();
  picked = new Set([...picked].filter(u => list.some(x => x.url === u)));
  $('leadRows').replaceChildren(...list.map(x => {
    const li = document.createElement('li'), box = document.createElement('input'), main = document.createElement('div'), a = document.createElement('a'), info = document.createElement('span');
    box.type = 'checkbox'; box.checked = picked.has(x.url); box.setAttribute('aria-label', `${x.title} 고르기`);
    box.onchange = () => { box.checked ? picked.add(x.url) : picked.delete(x.url); count(); };
    a.href = x.url; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = x.title;
    info.className = 'hint'; info.textContent = `${x.day || '날짜 없음'} · ${x.src}`;
    main.append(a, info);
    if (x.done) { const d = document.createElement('b'); d.textContent = `✔ ${x.state || '포스팅함'} ${x.done.slice(5)}`; main.append(d); li.className = 'done'; }
    li.append(box, main);
    return li;
  }));
  $('leadBox').hidden = !leads.some(x => !x.off);
  count();
}
function count() {
  const all = leads.filter(x => !x.off);
  $('leadCount').textContent = `자료 ${all.length}개 중 ${$('leadRows').children.length}개 표시 · 포스팅함 ${all.filter(posted).length}개 · 고른 자료 ${picked.size}개`;
}
async function fetchFrom(list) {
  if (api.busy()) return;
  if (!list.length) { say('자료를 가져올 출처를 하나 이상 켜 주세요.'); return; }
  if (!api.s().srcWord.trim() && list.some(x => x.needWord)) { say('검색어를 넣어 주세요.'); $('srcWord').focus(); return; }
  // 권한은 버튼을 누른 직후에만 물어볼 수 있다
  const ok = await chrome.permissions.request({ origins: [...new Set(list.map(originOf))] }).catch(() => false);
  if (!ok) { say('사이트 읽기를 허용해야 자료를 가져올 수 있습니다.'); return; }
  await api.run(async ctl => {
    const notes = [], seen = Date.now(), [back] = await chrome.tabs.query({ active: true, currentWindow: true });
    let check = null; // 사람 확인이 필요해 남겨 둔 탭
    for (const src of list) {
      say(`${src.name}에서 자료를 가져오는 중입니다.`);
      try {
        const { total, items } = await readSource(src, api.s().srcWord, +api.s().srcDays, ctl), at = new Date().toLocaleDateString('sv');
        const r = mergeLeads(leads, items.map(x => ({ ...x, at })), seen);
        leads = r.list;
        if (leads.length > MAX) { const old = leads.filter(x => !x.done).slice(MAX - leads.length); leads = leads.filter(x => !old.includes(x)); } // 글로 쓴 표시는 남긴다
        await save();
        notes.push(!total ? `${src.name}: 화면에서 글 목록을 찾지 못했습니다.` : `${src.name}: 자료 ${r.added + r.again}개${r.again ? ` (새 자료 ${r.added}개)` : ''}${r.done ? `, 이미 포스팅한 자료 ${r.done}개 제외` : ''}${total > items.length ? `, 기간 지난 자료 ${total - items.length}개 제외` : ''}`);
      } catch (e) {
        if (e instanceof StopError) { notes.push('중지했습니다.'); break; }
        check ??= e.tab ?? null;
        notes.push(`${src.name}: ${e.message}`);
      }
      renderLeads();
    }
    api.s().srcHide = $('srcHide').checked = true; api.persist(); renderLeads(); // 포스팅한 자료는 숨긴다. 체크를 풀면 볼 수 있다
    const go = check ?? back?.id; // 보던 탭으로 돌아간다
    if (go != null) await chrome.tabs.update(go, { active: true }).catch(() => {});
    say(notes.join('\n'));
    for (const n of notes) api.log(`자료 가져오기 - ${n}`);
  });
}
// 글을 쓰고 나면 그 자료에 표시한다. 목록에 없는 주소도 적어 두어 다음에 가져왔을 때 표시되게 한다.
export async function markLeads(refs, state) {
  const done = new Date().toLocaleDateString('sv');
  for (const { href, title } of refs) {
    const key = urlKey(href), hit = leads.find(x => urlKey(x.url) === key);
    if (hit) Object.assign(hit, { done, state }); else leads.unshift({ title: title || href, url: href, day: '', last: '', src: '직접 넣은 주소', at: done, done, state });
  }
  await save(); renderLeads();
}
// 서울시, 소상공인24처럼 글마다 화면 제목이 같은 곳이 있어 목록에서 본 제목을 쓴다. 줄여 적힌 제목은 쓰지 않는다
export const leadTitle = href => { const x = leads.find(l => urlKey(l.url) === urlKey(href)); return x && x.src !== '직접 넣은 주소' && !/(…|\.{2,})$/.test(x.title) ? x.title : ''; };
// 옮겨 간 주소로 바뀌면 목록의 주소도 바꾼다
export function moveLead(from, to) { const x = leads.find(l => urlKey(l.url) === urlKey(from)); if (x) { x.url = to; save(); renderLeads(); } }

export async function initLeads(a) {
  api = a;
  leads = ((await chrome.storage.local.get('leads')).leads || []).map(x => ({ ...x, title: dropNewWin(x.title).trim() || x.title })).filter(x => x.done || !isHome(x.url)); // 전에 잘못 들어온 언론사 첫 화면을 뺀다
  $('srcGo').onclick = () => fetchFrom(sources().filter(x => !api.s().srcOff.includes(x.id)));
  $('srcWord').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) $('srcGo').click(); };
  $('srcAdd').onclick = () => {
    const url = $('srcUrl').value.trim();
    let u; try { u = new URL(url.replaceAll('{검색어}', 'a')); } catch { /* 아래에서 안내 */ }
    if (!u || !/^https?:$/.test(u.protocol)) { say('https://로 시작하는 주소를 넣어 주세요.'); return; }
    if (sources().some(x => x.url('a', 0, 0, 1) === url.replaceAll('{검색어}', 'a'))) { say('이미 있는 주소입니다.'); return; }
    api.s().srcMine.push({ name: $('srcName').value.trim() || u.hostname.replace(/^www\./, ''), url });
    $('srcUrl').value = $('srcName').value = ''; api.persist(); renderLeads(); say('출처를 추가했습니다. [켜진 출처에서 가져오기]를 누르면 자료를 가져옵니다.');
  };
  $('leadAll').onclick = () => { const l = shownLeads().filter(x => !x.done), on = l.some(x => !picked.has(x.url)); picked = new Set(on ? l.map(x => x.url) : []); renderLeads(); };
  $('leadUse').onclick = () => {
    const urls = shownLeads().filter(x => picked.has(x.url)).map(x => x.url);
    if (!urls.length) { say('목록에서 글로 쓸 자료를 먼저 골라 주세요.'); return; }
    if (urls.length > api.max) { say(`한 번에 ${api.max}개까지 넣을 수 있습니다. 지금 ${urls.length}개를 골랐습니다.`); return; }
    api.use(urls); say(`주소 ${urls.length}개를 아래 칸에 넣었습니다. [시작]을 누르면 본문을 가져와 글을 씁니다.`);
  };
  $('leadDel').onclick = () => { // 글로 쓴 자료는 다시 가져올 때 알아보도록 표시만 남긴다
    if (!picked.size) { say('지울 자료를 먼저 골라 주세요.'); return; }
    const n = picked.size; leads = leads.filter(x => x.done || !picked.has(x.url)); for (const x of leads) if (picked.has(x.url)) x.off = true;
    picked.clear(); save(); renderLeads(); say(`자료 ${n}개를 목록에서 지웠습니다.`);
  };
  renderLeads();
}
