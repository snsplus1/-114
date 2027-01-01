importScripts('read.js', 'backup-core.js');
const HOME = 'https://p.nice314.com', APP = '플레이스 순위추적';
const USERS = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec'; // 다른 세븐프로그램과 같은 승인 서버
const GAP = [3000, 7000]; // 사람이 찾는 속도로 천천히 읽는다
const box = chrome.storage.local, ses = chrome.storage.session;
const wait = ms => new Promise(r => setTimeout(r, ms)), rest = () => wait(GAP[0] + Math.random() * (GAP[1] - GAP[0]));
const z = n => String(n).padStart(2, '0'), today = (d = new Date()) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, clock = (d = new Date()) => `${z(d.getHours())}:${z(d.getMinutes())}`;
const SET = { at: '09:00', on: true, kakao: true, chrome: true };
const settings = async () => ({ ...SET, ...(await box.get('set')).set });
const server = async () => (await box.get('server')).server || HOME; // server는 시험할 때만 쓴다
const CAPTCHA = '네이버가 확인 화면을 띄웠습니다. 네이버 지도를 열어 직접 확인한 뒤 다시 읽어 주세요.';

// 저장이 겹쳐 서로 지우지 않게 한 줄로 세운다
let saving = Promise.resolve();
const change = (key, f) => (saving = saving.catch(() => {}).then(async () => { const v = await f((await box.get(key))[key]); await box.set({ [key]: v }); return v; }));

/* ---------- 사용자 등록과 승인 ---------- */
async function check() {
  const { usage: u } = await box.get('usage'); if (!u?.email) return { none: true };
  const r = await fetch(USERS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: 'n2m-usage-v1', q: 1, type: 'check', app: APP, email: u.email, deviceId: u.deviceId, firstUse: u.firstUse, version: chrome.runtime.getManifest().version }), signal: AbortSignal.timeout(30000) }).then(x => x.json()).catch(() => null);
  if (typeof r?.blocked !== 'boolean') return { ...u, offline: true }; // 연결하지 못하면 마지막 상태를 쓴다
  return change('usage', v => ({ ...v, blocked: r.blocked, pending: !!r.pending, expired: !!r.expired, endDate: r.endDate || '', pcs: r.pcs || 0, checked: today() }));
}
async function register(email) {
  await change('usage', u => ({ firstUse: today(), deviceId: crypto.randomUUID(), blocked: true, pending: true, ...u, email }));
  return check();
}
const allowed = async () => { let { usage: u } = await box.get('usage'); if (!u?.email) return false; if (u.blocked || u.checked !== today()) u = await check(); return !u.blocked; };

/* ---------- 정한 시각에 읽기 ---------- */
const arm = async () => { await chrome.alarms.create('tick', { periodInMinutes: 1, delayInMinutes: 0.1 }); };
chrome.runtime.onInstalled.addListener(arm); chrome.runtime.onStartup.addListener(arm);
chrome.alarms.onAlarm.addListener(() => { tick(); });
async function tick() {
  if (busy) return;
  const { queue } = await ses.get('queue'); if (queue?.length) return run(); // 크롬이 잠깐 끈 뒤에는 이어서 읽는다
  const s = await settings(), { auto = {}, places = [] } = await box.get(['auto', 'places']);
  if (!s.on || clock() < s.at || !places.some(p => p.words.length)) return;
  const a = auto.day === today() ? auto : { day: today(), tries: 0, next: 0 };
  if (a.done || a.tries >= 3 || Date.now() < a.next || !await allowed()) return;
  await box.set({ auto: { ...a, tries: a.tries + 1, next: Date.now() + 3600000 } });
  await enqueue(places.map(p => p.id), true);
}
async function enqueue(ids, auto = false, words = null) { // words가 있으면 그 키워드만 읽는다
  const { places = [] } = await box.get('places'), { queue = [] } = await ses.get('queue');
  const add = places.filter(p => ids.includes(p.id) && !queue.some(q => q.id === p.id && !q.words && !words)).map(p => ({ n: crypto.randomUUID(), id: p.id, words, auto }));
  await ses.set({ queue: [...queue, ...add] }); run();
}

/* ---------- 읽기. 할 일은 저장해 두고 한 번에 하나씩 한다 ---------- */
let busy = null, halt = false;
const say = state => ses.set({ state: { at: Date.now(), ...state } });
const run = () => (busy ||= work().catch(e => say({ error: '읽는 중에 문제가 생겼습니다. 다시 눌러 주세요.', why: String(e) })).finally(() => { busy = null; }));
async function work() {
  const { tab: old } = await ses.get('tab'); if (old) await chrome.tabs.remove(old).catch(() => {});
  let blocked = false, auto = false, bad = [], { queue = [] } = await ses.get('queue'); halt = false;
  while (queue.length && !blocked && !halt) {
    const q = queue[0], p = (await box.get('places')).places?.find(x => x.id === q.id); auto ||= q.auto;
    if (p) {
      if (!q.words) { // 업소 정보를 먼저 읽는다
        q.words = [...p.words]; await say({ busy: true, id: p.id, text: `${p.name} 정보를 읽고 있습니다` });
        const d = await look(`https://map.naver.com/p/entry/place/${p.placeId}`, 'detail');
        blocked = d?.kind === 'captcha';
        if (d?.detail?.id === p.placeId) await keepDetail(p.id, d.detail); else if (!blocked) bad.push('업소 정보');
        await ses.set({ queue });
      }
      if (!blocked) await volumes(p).catch(() => bad.push('검색량'));
      while (!blocked && !halt && q.words.length) {
        const w = q.words[0]; await say({ busy: true, id: p.id, word: w, text: `${p.name} · ${w}`, left: q.words.length });
        await rest(); if (halt) break; const l = await look('https://map.naver.com/p/search/' + encodeURIComponent(w), 'list', w);
        if (halt) break;
        if (l?.kind === 'captcha') { blocked = true; break; }
        if (l) await keepRank(p, w, l.items); else bad.push(w);
        q.words.shift(); await ses.set({ queue });
      }
    }
    if (blocked || halt) break;
    queue.shift();
    const now = (await ses.get('queue')).queue || []; queue = [...queue, ...now.filter(x => x.n !== q.n && !queue.some(y => y.n === x.n))]; // 읽는 사이에 더한 것
    await ses.set({ queue });
  }
  await ses.set({ queue: [] });
  await say(halt ? { text: '읽기를 멈췄습니다' } : blocked ? { error: CAPTCHA, captcha: true } : { text: bad.length ? `읽지 못한 것: ${[...new Set(bad)].join(', ')}` : '순위를 읽었습니다', warn: !!bad.length });
  const s = await settings();
  if (auto && halt) await box.set({ auto: { day: today(), done: true } });
  else if (auto) {
    const a = (await box.get('auto')).auto || {}, last = blocked && a.tries < 3; // 막히면 한 시간 뒤에 세 번까지 다시 읽는다
    if (!last) { await box.set({ auto: { ...a, done: true } }); await notify(blocked); } else if (s.chrome) tell('네이버 확인이 필요합니다', CAPTCHA);
  } else if (blocked && s.chrome) tell('네이버 확인이 필요합니다', CAPTCHA);
  Backup.auto();
}
const tell = (title, message) => chrome.notifications.create({ type: 'basic', iconUrl: 'icons/128.png', title, message });
chrome.notifications.onClicked.addListener(() => open());

/* 뒤쪽 탭에서 지도를 열고, 자료가 나올 때까지 최대 30초 본다 */
async function look(url, kind, word) {
  const tab = await chrome.tabs.create({ url, active: false }); await ses.set({ tab: tab.id });
  try {
    let moved = false;
    for (const end = Date.now() + 30000; Date.now() < end;) {
      await wait(1000);
      const got = (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: 'MAIN', func: readFrame }).catch(() => [])).map(r => r.result).filter(Boolean);
      const cap = got.find(r => r.kind === 'captcha'); if (cap) return cap;
      const hit = got.find(r => r.kind === kind && (kind === 'detail' || same(r.query, word))); if (hit) return hit;
      // 결과가 한 곳뿐이면 목록 없이 바로 그 업소가 열린다
      const now = await chrome.tabs.get(tab.id), id = /\/place\/(\d{5,15})/.exec(now.url || '')?.[1];
      if (kind === 'list' && id && Date.now() > end - 18000) {
        const d = got.find(r => r.kind === 'detail' && r.detail.id === id)?.detail;
        if (d) return { kind: 'list', items: [{ rank: 1, id, name: d.name, category: d.category || '', visitor: d.visitor, blog: d.blog, photos: d.photos }] };
      }
      if (kind === 'detail' && id && !moved && Date.now() > end - 18000) { moved = true; await chrome.tabs.update(tab.id, { url: `https://map.naver.com/p/entry/place/${id}` }); }
    }
    return null;
  } catch { return null; } finally { await chrome.tabs.remove(tab.id).catch(() => {}); await ses.remove('tab'); }
}
const same = (a, b) => { const f = s => String(s || '').normalize('NFC').replace(/\s/g, '').toLowerCase(); return !a || f(a) === f(b); };

/* ---------- 기록. h:업소번호 = { 날짜: { at, r: {키워드: [순위, 본 곳 수]}, v 방문자, b 블로그, s 별점, q: {키워드: [PC, 모바일]} } } ---------- */
const KEEP = 400;
const day = (id, f) => change('h:' + id, (h = {}) => { const k = today(), d = h[k] ||= { r: {} }; d.at = clock(); f(d); for (const old of Object.keys(h).sort().slice(0, -KEEP)) delete h[old]; return h; });
async function keepDetail(id, d) {
  await change('places', ps => (ps || []).map(p => p.id === id ? { ...p, name: d.name, category: d.category || '', address: d.address || '', photo: /^https:/.test(d.photo) ? d.photo : '' } : p));
  await day(id, x => Object.assign(x, { v: d.visitor, b: d.blog, s: d.score || null }));
}
async function keepRank(p, w, items) {
  const mine = items.find(i => i.id === p.placeId);
  await day(p.id, x => { x.r[w] = [mine?.rank ?? null, items.length]; });
  await change('t:' + p.id, (t = {}) => ({ ...t, [w]: { at: `${today()} ${clock()}`, items: items.slice(0, 70) } }));
}

/* ---------- 월간 검색량. 네이버 검색광고의 공식 기능이고, 사용자가 자기 키를 넣었을 때만 쓴다. 10보다 적으면 -1로 적는다 ---------- */
async function askVolume(words, ad) {
  const t = String(Date.now()), key = await crypto.subtle.importKey('raw', new TextEncoder().encode(ad.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sign = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.GET./keywordstool`)))));
  const q = '/keywordstool?showDetail=1&hintKeywords=' + encodeURIComponent(words.join(',')), opt = { headers: { 'X-Timestamp': t, 'X-API-KEY': ad.key, 'X-Customer': ad.customer, 'X-Signature': sign }, signal: AbortSignal.timeout(15000) };
  let r = await fetch('https://api.naver.com' + q, opt).catch(() => null);
  if (!r || r.status === 404) r = await fetch('https://api.searchad.naver.com' + q, opt).catch(() => null);
  if (!r) throw Error('네이버 검색광고에 연결하지 못했습니다.');
  if (r.status === 401 || r.status === 403) throw Error('검색광고 키가 맞지 않습니다. 세 칸을 다시 확인해 주세요.');
  if (!r.ok) throw Error(`검색량을 받지 못했습니다 (${r.status}).`);
  const n = v => typeof v === 'number' ? v : /</.test(v) ? -1 : +String(v).replace(/\D/g, '') || 0;
  return Object.fromEntries(((await r.json()).keywordList || []).map(k => [flat(k.relKeyword), [n(k.monthlyPcQcCnt), n(k.monthlyMobileQcCnt)]]));
}
const flat = w => w.replace(/\s/g, '').toUpperCase();
async function volumes(p) {
  const { ad } = await settings(); if (!ad?.key || !p.words.length) return;
  const had = (await box.get('h:' + p.id))['h:' + p.id]?.[today()]?.q || {}, need = p.words.filter(w => !had[w]), got = {};
  for (let i = 0; i < need.length; i += 5) Object.assign(got, await askVolume(need.slice(i, i + 5).map(flat), ad));
  if (need.length) await day(p.id, x => { x.q = { ...x.q, ...Object.fromEntries(need.filter(w => got[flat(w)]).map(w => [w, got[flat(w)]])) }; });
}

/* ---------- 알림 ---------- */
async function report() {
  const { places = [] } = await box.get('places'), out = [];
  for (const p of places.filter(p => p.words.length)) {
    const h = (await box.get('h:' + p.id))['h:' + p.id] || {}, days = Object.keys(h).sort(), d = h[today()];
    out.push(`■ ${p.name}`, ...p.words.map(w => {
      const r = d?.r[w]; if (!r) return `${w}  읽지 못함`;
      const b = days.filter(k => k < today() && h[k].r[w]).pop(), y = b && h[b].r[w];
      const m = !y ? '' : r[0] && y[0] ? (y[0] > r[0] ? ` (▲${y[0] - r[0]})` : y[0] < r[0] ? ` (▼${r[0] - y[0]})` : ' (-)') : r[0] ? ' (새로 진입)' : y[0] ? ' (순위 밖으로)' : '';
      return `${w}  ${r[0] ? r[0] + '위' : r[1] + '위 밖'}${m}`;
    }), ...d?.v != null ? [`리뷰  방문자 ${d.v.toLocaleString()} · 블로그 ${d.b.toLocaleString()}`] : [], '');
  }
  return `[플레이스 순위] ${+today().slice(5, 7)}월 ${+today().slice(8)}일 ${clock()}\n\n${out.join('\n').trim()}`;
}
async function talkApi(name, data = {}) {
  const { talk } = await box.get('talk');
  const r = await fetch(`${await server()}/ext/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (talk?.token || '') }, body: JSON.stringify(data), signal: AbortSignal.timeout(40000) }).catch(() => null);
  if (!r) return { error: '인터넷 연결을 확인해 주세요.' };
  const j = await r.json().catch(() => ({ error: `카카오톡 서버가 응답하지 않습니다 (${r.status}).` }));
  if (r.status === 401 && talk) await box.remove('talk');
  return j;
}
async function sendTalk(text) {
  if (!(await box.get('talk')).talk) return { error: '먼저 설정에서 카카오톡을 연결해 주세요.' };
  const r = await talkApi('talk-send', { text }); await box.set({ talkLast: `${today()} ${clock()} ${r.error ? '실패: ' + r.error : '보냄'}` }); return r;
}
async function notify(blocked) {
  const s = await settings(), text = await report() + (blocked ? '\n\n네이버 확인 화면이 나와 모두 읽지 못했습니다.' : '');
  if (s.kakao && (await box.get('talk')).talk) await sendTalk(text);
  if (s.chrome) tell(blocked ? '네이버 확인이 필요합니다' : '지도 순위를 읽었습니다', text.split('\n').filter(x => /위/.test(x) && !x.startsWith('[')).slice(0, 4).join('\n'));
}
/* 카카오 동의는 처음 한 번만 받는다. 카카오 비밀번호는 이 프로그램이 볼 수 없다 */
async function linkTalk() {
  const back = await chrome.identity.launchWebAuthFlow({ url: `${await server()}/login?app=rank`, interactive: true }).catch(() => null);
  const h = new URLSearchParams((back || '').split('#')[1]), code = h.get('code');
  if (!code) return { error: h.get('error') === 'talk' ? '‘카카오톡 메시지 전송’에 동의해야 알림을 받을 수 있습니다. 다시 눌러 동의해 주세요.' : '카카오톡 연결을 마치지 못했습니다. 다시 눌러 주세요.' };
  const r = await talkApi('talk-link', { code }); if (!r.token) return { error: r.error || '카카오톡을 연결하지 못했습니다.' };
  await box.set({ talk: { token: r.token, nick: r.nick } }); return { ok: true };
}

/* ---------- 화면에서 부탁하는 것 ---------- */
async function open() {
  const url = chrome.runtime.getURL('app.html'), [t] = await chrome.tabs.query({ url });
  if (t) { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } else await chrome.tabs.create({ url });
}
chrome.action.onClicked.addListener(open);
const idle = async f => { if (busy || (await ses.get('queue')).queue?.length) return { error: '순위를 읽는 중입니다. 끝난 뒤에 다시 눌러 주세요.' }; let r; busy = (async () => { r = await f(); })().finally(() => { busy = null; }); await busy; return r; };
const DO = {
  register: m => register(m.email), check,
  // 지도 주소로 업소 찾기
  place: m => idle(async () => { const d = await look(m.url, 'detail'); return d?.detail ? { detail: d.detail } : { error: d ? CAPTCHA : '업소를 찾지 못했습니다. 네이버 지도에서 ‘공유’를 눌러 복사한 주소인지 확인해 주세요.' }; }),
  // 검색 목록에서 고르기
  find: m => idle(async () => { const l = await look('https://map.naver.com/p/search/' + encodeURIComponent(m.word), 'list', m.word); return l?.items ? { items: l.items.slice(0, 70) } : { error: l ? CAPTCHA : '검색 결과를 읽지 못했습니다. 검색어를 바꿔 다시 해 주세요.' }; }),
  read: async m => { if (!await allowed()) return { error: '관리자 승인을 기다리고 있습니다.' }; await enqueue(m.ids, false, m.words || null); return { ok: true }; },
  stop: async () => { halt = true; const { tab } = await ses.get('tab'); if (tab) await chrome.tabs.remove(tab).catch(() => {}); if (!busy) { await ses.set({ queue: [] }); await say({ text: '읽기를 멈췄습니다' }); } return { ok: true }; },
  add: async m => {
    const { places = [] } = await box.get('places'), was = places.find(p => p.placeId === m.place.id); if (was) return { error: '이미 등록한 업소입니다.', id: was.id };
    const id = crypto.randomUUID().slice(0, 8), d = m.place;
    await change('places', (ps = []) => [...ps, { id, placeId: d.id, name: d.name, category: d.category || '', address: '', photo: '', words: [] }]);
    if (d.desc !== undefined) await keepDetail(id, d); return { id };
  },
  words: async m => { await change('places', ps => ps.map(p => p.id === m.id ? { ...p, words: m.words } : p)); return { ok: true }; },
  drop: m => idle(async () => { await change('places', ps => ps.filter(p => p.id !== m.id)); await box.remove(['h:' + m.id, 't:' + m.id]); return { ok: true }; }),
  set: async m => { const was = await settings(); await change('set', s => ({ ...s, ...m.set })); if (m.set.at && m.set.at !== was.at) await box.set({ auto: m.set.at <= clock() ? { day: today(), done: true } : {} }); await arm(); return { ok: true }; },
  ad: async m => { if (!m.ad) { await change('set', ({ ad, ...s } = {}) => s); return { ok: true }; } try { await askVolume(['공유오피스'], m.ad); } catch (e) { return { error: e.message }; } await change('set', s => ({ ...s, ad: m.ad })); return { ok: true }; },
  talk: linkTalk, send: async () => sendTalk(await report()), report: async () => ({ text: await report() }),
  talkCut: async () => { await talkApi('talk-cut'); await box.remove('talk'); return { ok: true }; },
};
chrome.runtime.onMessage.addListener((m, from, reply) => { if (from.id !== chrome.runtime.id || !Object.hasOwn(DO, m.type)) return; DO[m.type](m).then(r => reply(r ?? {}), e => reply({ error: '처리하지 못했습니다. 다시 눌러 주세요.', why: String(e) })); return true; });
arm();
